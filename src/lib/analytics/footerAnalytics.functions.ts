// Kliknięcia i konwersje w stopce dla panelu admin/analytics -> Stopka. Dane
// pochodzą z public.analytics_events zbieranych przez /api/public/track.
//
// Liczy je baza (`admin_footer_analytics`): bramka admina i najemca z sesji,
// tylko cztery zdarzenia stopki, całe okno. Na bazie sprzed migracji
// 20261224110200 handler liczy w pamięci: `COUNT(*)` (prawdziwy rozmiar okna do
// `totals.total`) i najnowsze `SAMPLE_CAP` wierszy do rozbić. Rozjazd między
// jednym a drugim jest jawny przez `sampled` i `capped` - panel musi odróżnić
// „tyle było" od „tyle zmierzyłem".
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin } from "@/integrations/supabase/require-staff";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";
import { isMissingFunction, readNewestRows } from "./windowRows.server";

const inputSchema = z.object({
  days: z.number().int().min(1).max(180).default(30),
});

export interface FooterAnalyticsRow {
  href: string;
  label: string;
  group: string;
  event_name: string;
  clicks: number;
  last_at: string | null;
}

export interface FooterAnalyticsResult {
  totals: {
    /**
     * PRAWDZIWA liczba zdarzeń stopki w oknie - z osobnego `COUNT(*)`, więc
     * niezależna od `SAMPLE_CAP`. To jest odpowiedź na pytanie „ile było",
     * a nie „ile zmierzyłem": pole nazwane „total" nie może zaniżać sumy
     * dokładnie wtedy, gdy ruch jest duży, bo w panelu wygląda to identycznie
     * jak realny spadek kliknięć.
     */
    total: number;
    link_clicks: number;
    legal_clicks: number;
    newsletter_clicks: number;
    newsletter_signups: number;
  };
  rows: FooterAnalyticsRow[];
  daily: Array<{ date: string; clicks: number; signups: number }>;
  windowDays: number;
  /**
   * Ile wierszy realnie weszło do agregacji (rozbicie po nazwie zdarzenia,
   * ranking `rows`, szereg `daily`) - odpowiedź na „ile zmierzyłem". Równe
   * `totals.total`, dopóki okno mieści się w `SAMPLE_CAP`.
   *
   * Oba pola przycięcia (`sampled`, `capped`) są OPCJONALNE tylko z powodu
   * zgodności: handler wypełnia je ZAWSZE, ale konsumenci (panel „stopka"
   * i jego atrapy) powstali przed ich wprowadzeniem. Po uzgodnieniu obu stron
   * można je uszczelnić na wymagane.
   */
  sampled?: number;
  /**
   * `true`, gdy okno miało więcej zdarzeń niż `SAMPLE_CAP` i rozbicia policzono
   * z NAJNOWSZEJ próbki. Panel ma po czym rozpoznać, że słupki i ranking są
   * próbką, a `totals.total` - całością.
   */
  capped?: boolean;
}

/** Granica agregacji w pamięci na bazie bez funkcji; liczenie w SQL jej nie ma. */
const SAMPLE_CAP = 10_000;

const FOOTER_EVENTS = [
  "footer_link_click",
  "footer_legal_click",
  "footer_newsletter_click",
  "footer_newsletter_signup",
] as const;

/** Wynik `admin_footer_analytics`. */
const aggregateSchema = z.object({
  totals: z.object({
    total: z.number(),
    link_clicks: z.number(),
    legal_clicks: z.number(),
    newsletter_clicks: z.number(),
    newsletter_signups: z.number(),
  }),
  rows: z.array(
    z.object({
      event_name: z.string(),
      href: z.string(),
      label: z.string(),
      group: z.string(),
      clicks: z.number(),
      last_at: z.string().nullable(),
    }),
  ),
  daily: z.array(z.object({ date: z.string(), clicks: z.number(), signups: z.number() })),
});

interface RawEvent {
  event_name: string;
  meta: Record<string, unknown> | null;
  created_at: string;
  entity_id: string | null;
}

function metaString(meta: Record<string, unknown> | null, key: string): string {
  const v = meta?.[key];
  return typeof v === "string" ? v : "";
}

export const getFooterAnalytics = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator((i: unknown) => inputSchema.parse(i ?? {}))
  .handler(async ({ data, context }): Promise<FooterAnalyticsResult> => {
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();

    const { data: raw, error: aggErr } = await (context.supabase as unknown as RpcCallable).rpc(
      "admin_footer_analytics",
      { p_since: since },
    );
    if (!aggErr) {
      const agg = aggregateSchema.parse(raw);
      return { ...agg, windowDays: data.days, sampled: agg.totals.total, capped: false };
    }
    if (!isMissingFunction(aggErr)) throw new Error(aggErr.message);

    // Rozmiar okna z osobnego, taniego `COUNT(*)` (head: true - bez wierszy).
    // Filtry MUSZĄ być identyczne jak w odczycie niżej, inaczej licznik
    // opisywałby inne okno niż rozbicia. Liczymy PRZED odczytem danych, żeby
    // ostatnim łańcuchem tabeli pozostało zapytanie o wiersze.
    const { count: windowCount, error: countErr } = await context.supabase
      .from("analytics_events")
      .select("*", { count: "exact", head: true })
      .in("event_name", [...FOOTER_EVENTS])
      .gte("created_at", since);

    if (countErr) throw new Error(countErr.message);

    const { rows, capped } = await readNewestRows(
      (from, to) =>
        context.supabase
          .from("analytics_events")
          .select("event_name, meta, created_at, entity_id")
          .in("event_name", [...FOOTER_EVENTS])
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to),
      { total: windowCount, cap: SAMPLE_CAP },
    );
    const events = rows as RawEvent[];
    // Baza bez licznika: spadamy na rozmiar próbki, zaniżenie mówi `capped`.
    const windowTotal = windowCount ?? events.length;

    const totals = {
      total: windowTotal,
      link_clicks: 0,
      legal_clicks: 0,
      newsletter_clicks: 0,
      newsletter_signups: 0,
    };

    type Bucket = FooterAnalyticsRow;
    const bucketMap = new Map<string, Bucket>();
    const dailyMap = new Map<string, { clicks: number; signups: number }>();

    for (const e of events) {
      const name = e.event_name;
      if (name === "footer_link_click") totals.link_clicks += 1;
      else if (name === "footer_legal_click") totals.legal_clicks += 1;
      else if (name === "footer_newsletter_click") totals.newsletter_clicks += 1;
      else if (name === "footer_newsletter_signup") totals.newsletter_signups += 1;

      const meta = e.meta ?? null;
      const href = metaString(meta, "href") || e.entity_id || "-";
      const label = metaString(meta, "label") || href;
      const group = metaString(meta, "group") || "unknown";
      const key = `${name}::${href}`;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.clicks += 1;
        if (!existing.last_at || existing.last_at < e.created_at) existing.last_at = e.created_at;
      } else {
        bucketMap.set(key, {
          event_name: name,
          href,
          label,
          group,
          clicks: 1,
          last_at: e.created_at,
        });
      }

      const day = e.created_at.slice(0, 10);
      const d = dailyMap.get(day) ?? { clicks: 0, signups: 0 };
      if (name === "footer_newsletter_signup") d.signups += 1;
      else d.clicks += 1;
      dailyMap.set(day, d);
    }

    const rowsOut = [...bucketMap.values()].sort((a, b) => b.clicks - a.clicks).slice(0, 100);
    const daily = [...dailyMap.entries()]
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));

    return {
      totals,
      rows: rowsOut,
      daily,
      windowDays: data.days,
      sampled: events.length,
      capped,
    };
  });
