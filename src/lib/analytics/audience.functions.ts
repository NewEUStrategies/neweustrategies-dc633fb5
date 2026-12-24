// Analityka audytorium - zalogowani vs anonimowi.
// Liczy post_views w bazie (`post_views_audience_segments`); na bazie sprzed
// migracji 20261224110000 agreguje surowe wiersze w JS (najwyżej 50k na okno).
// Admin-gated + tenant scope przez resolveUserTenantId.
// Niezmiennik panelu: suma słupków serii = kpi.views_total. Okno KPI jest
// kroczące (teraz minus days*24 h), siatka wykresu kalendarzowa, więc brzegowe
// kubełki domykają częściową pierwszą dobę - szczegóły przy agregacji niżej.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStepUp } from "@/integrations/supabase/require-staff";
import { requireAnalyticsAdmin } from "@/lib/analytics/gateway.server";
import { isMissingFunction, readNewestRows } from "@/lib/analytics/windowRows.server";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

export type SegmentKey = "logged" | "anon";

export interface AudienceKpi {
  views_total: number;
  views_logged: number;
  views_anon: number;
  unique_readers: number;
  unique_logged: number;
  unique_anon: number;
  window_days: number;
}

export interface AudienceDayPoint {
  day: string; // YYYY-MM-DD
  logged: number;
  anon: number;
}

export interface AudienceTopPost {
  post_id: string;
  title: string;
  slug: string | null;
  views: number;
  uniques: number;
}

export interface AudienceSegmentsResult {
  kpi: AudienceKpi;
  series: AudienceDayPoint[];
  top_logged: AudienceTopPost[];
  top_anon: AudienceTopPost[];
  truncated: boolean;
}

/** Wpis w rankingu przed dołączeniem tytułu. */
const topPostSchema = /* @__PURE__ */ (() =>
  z.object({ post_id: z.string(), views: z.number(), uniques: z.number() }))();

/** Wynik `post_views_audience_segments`. */
const segmentsSchema = /* @__PURE__ */ (() =>
  z.object({
    views_logged: z.number(),
    views_anon: z.number(),
    unique_logged: z.number(),
    unique_anon: z.number(),
    daily: z.array(z.object({ day: z.string(), logged: z.number(), anon: z.number() })),
    top_logged: z.array(topPostSchema),
    top_anon: z.array(topPostSchema),
  }))();
type SegmentsAggregate = z.infer<typeof segmentsSchema>;

interface ViewRow {
  post_id: string;
  user_id: string | null;
  viewer_hash: string;
  viewed_at: string;
}

/** To samo, co liczy SQL, z surowych wierszy - tylko dla bazy sprzed migracji. */
function aggregateViews(rows: readonly ViewRow[]): SegmentsAggregate {
  const daily = new Map<string, { day: string; logged: number; anon: number }>();
  const posts = {
    logged: new Map<string, { views: number; hashes: Set<string> }>(),
    anon: new Map<string, { views: number; hashes: Set<string> }>(),
  };
  const uniqLogged = new Set<string>();
  const uniqAnon = new Set<string>();
  let viewsLogged = 0;

  for (const r of rows) {
    const segment: SegmentKey = r.user_id != null ? "logged" : "anon";
    const dayKey = String(r.viewed_at).slice(0, 10);
    const day = daily.get(dayKey) ?? { day: dayKey, logged: 0, anon: 0 };
    day[segment] += 1;
    daily.set(dayKey, day);
    if (r.user_id != null) {
      viewsLogged += 1;
      uniqLogged.add(r.user_id);
    } else {
      uniqAnon.add(r.viewer_hash);
    }
    const post = posts[segment].get(r.post_id) ?? { views: 0, hashes: new Set<string>() };
    post.views += 1;
    post.hashes.add(r.viewer_hash);
    posts[segment].set(r.post_id, post);
  }

  const top = (segment: SegmentKey) =>
    [...posts[segment].entries()]
      .sort((a, b) => b[1].views - a[1].views)
      .slice(0, 10)
      .map(([post_id, v]) => ({ post_id, views: v.views, uniques: v.hashes.size }));

  return {
    views_logged: viewsLogged,
    views_anon: rows.length - viewsLogged,
    unique_logged: uniqLogged.size,
    unique_anon: uniqAnon.size,
    daily: [...daily.values()],
    top_logged: top("logged"),
    top_anon: top("anon"),
  };
}

/** Granica odczytu awaryjnego; liczenie w bazie jej nie ma. */
const ROW_CAP = 50_000;

export const getAudienceSegments = createServerFn({ method: "POST" })
  .middleware([requireStepUp])
  .validator((i: unknown) =>
    z.object({ days: z.number().int().min(1).max(365).default(28) }).parse(i ?? {}),
  )
  .handler(async ({ data, context }): Promise<AudienceSegmentsResult> => {
    // Admin gate (tenant-scoped przez has_role -> current_tenant_id()) - wspólna
    // bramka analityki, PRZED klientem service role i ustaleniem najemcy.
    await requireAnalyticsAdmin(context);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveUserTenantId } = await import("@/lib/server/userTenant.server");
    const tenantId = await resolveUserTenantId(supabaseAdmin, context.userId);

    // Jedno „teraz" na całe wywołanie: granica okna i siatka serii MUSZĄ być
    // liczone z tego samego znacznika, inaczej przy wywołaniu o północy licznik
    // i wykres opisywałyby dwa różne okna.
    const now = Date.now();
    const since = new Date(now - data.days * 86_400_000).toISOString();

    let agg: SegmentsAggregate;
    let truncated = false;
    const { data: raw, error: aggErr } = await (supabaseAdmin as unknown as RpcCallable).rpc(
      "post_views_audience_segments",
      { p_tenant: tenantId, p_since: since },
    );
    if (!aggErr) {
      agg = segmentsSchema.parse(raw);
    } else if (isMissingFunction(aggErr)) {
      const { count, error: countErr } = await supabaseAdmin
        .from("post_views")
        .select("*", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .gte("viewed_at", since);
      if (countErr) throw new Error(countErr.message);
      const read = await readNewestRows<ViewRow>(
        (from, to) =>
          supabaseAdmin
            .from("post_views")
            .select("post_id, user_id, viewer_hash, viewed_at")
            .eq("tenant_id", tenantId)
            .gte("viewed_at", since)
            .order("viewed_at", { ascending: false })
            .order("id", { ascending: false })
            .range(from, to),
        { total: count, cap: ROW_CAP },
      );
      agg = aggregateViews(read.rows);
      truncated = read.capped;
    } else {
      // Awaria odczytu nie może wyglądać jak okno bez ani jednej odsłony.
      throw new Error(aggErr.message);
    }

    // SIATKA SERII I OKNO KPI TO JEDNO OKNO. Okno KPI biegnie od `since`
    // (teraz minus `days`*24 h, godzina w godzinę - dokładnie tak filtruje
    // zapytanie wyżej), a siatka wykresu ma `days` punktów KALENDARZOWYCH,
    // ostatni to dzisiaj. Pierwsza doba okna jest więc częściowa: przy
    // wywołaniu w południe `since` wypada wczoraj po południu, a pierwszy
    // słupek to dopiero północ dnia następnego.
    //
    // KTÓRA STRONA MA RACJĘ: OKNO KPI. Trzy powody. (1) To ono jest
    // kontraktem odczytu - `gte("viewed_at", since)` decyduje, co w ogóle
    // przyszło z bazy, a `views_total` ma opisywać właśnie te dane; zawężenie
    // KPI do północy CICHO wyrzucałoby wiersze, które użytkownik wyprosił,
    // pytając o „ostatnie N dni". (2) Liczba nad wykresem musi być sumą
    // słupków - inaczej panel sam sobie przeczy i nie da się tego wyjaśnić
    // patrzącemu. (3) Wariant odwrotny (dodatkowy, `days+1`-szy słupek na
    // częściową dobę) dorysowałby słupek z natury niższy od pozostałych, czyli
    // sugerowałby spadek ruchu, którego nie było.
    //
    // Dlatego BRZEGOWE KUBEŁKI DOMYKAJĄ OKNO: wiersz z częściowej pierwszej
    // doby wchodzi do pierwszego punktu siatki, a wiersz z sekundy „po"
    // dzisiejszym dniu (przestawiony zegar klienta) do ostatniego. Suma serii
    // jest wtedy TOŻSAMA z `views_total` przy każdym `days` i o każdej porze.
    const gridDays: string[] = [];
    for (let i = data.days - 1; i >= 0; i--) {
      gridDays.push(new Date(now - i * 86_400_000).toISOString().slice(0, 10));
    }
    const pierwszyDzien = gridDays[0];
    const ostatniDzien = gridDays[gridDays.length - 1];
    const doSiatki = (day: string): string => {
      if (day < pierwszyDzien) return pierwszyDzien;
      if (day > ostatniDzien) return ostatniDzien;
      return day;
    };

    const perDay = new Map<string, { logged: number; anon: number }>();
    for (const d of agg.daily) {
      const day = doSiatki(d.day);
      const bucket = perDay.get(day) ?? { logged: 0, anon: 0 };
      bucket.logged += d.logged;
      bucket.anon += d.anon;
      perDay.set(day, bucket);
    }

    // Uzupełnij brakujące dni zerami, żeby wykres był spójny. Siatka jest ta
    // sama, po której domykaliśmy brzegi - dlatego żaden zliczony wiersz nie
    // może wypaść poza wykres.
    const series: AudienceDayPoint[] = gridDays.map((d) => {
      const b = perDay.get(d) ?? { logged: 0, anon: 0 };
      return { day: d, logged: b.logged, anon: b.anon };
    });

    const topIds = new Set([...agg.top_logged, ...agg.top_anon].map((p) => p.post_id));

    // Pobierz tytuły / slugi dla top postów.
    const titles = new Map<string, { title: string; slug: string | null }>();
    if (topIds.size > 0) {
      const { data: posts } = await supabaseAdmin
        .from("posts")
        .select("id, title_pl, title_en, slug")
        .eq("tenant_id", tenantId)
        .in("id", [...topIds]);
      (posts ?? []).forEach((p) => {
        titles.set(p.id, {
          title: (p.title_pl || p.title_en || "").trim() || "(bez tytułu)",
          slug: p.slug ?? null,
        });
      });
    }
    const decorate = (r: { post_id: string; views: number; uniques: number }): AudienceTopPost => {
      const t = titles.get(r.post_id);
      return {
        post_id: r.post_id,
        title: t?.title ?? "(bez tytułu)",
        slug: t?.slug ?? null,
        views: r.views,
        uniques: r.uniques,
      };
    };

    return {
      kpi: {
        views_total: agg.views_logged + agg.views_anon,
        views_logged: agg.views_logged,
        views_anon: agg.views_anon,
        unique_readers: agg.unique_logged + agg.unique_anon,
        unique_logged: agg.unique_logged,
        unique_anon: agg.unique_anon,
        window_days: data.days,
      },
      series,
      top_logged: agg.top_logged.map(decorate),
      top_anon: agg.top_anon.map(decorate),
      truncated,
    };
  });
