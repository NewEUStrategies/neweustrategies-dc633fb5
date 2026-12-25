// Agregacja lustra pikseli reklamowych dla /admin/analytics -> „Piksele Ads".
// Odczyt pod `requireAdmin`. Zdarzenia zlicza baza (`admin_ad_pixels_daily`,
// najemca z sesji); na bazie sprzed migracji 20261225110300 handler czyta surowe
// wiersze, a do najemcy zawęża je RLS `analytics_events_admin_read`.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin } from "@/integrations/supabase/require-staff";
import {
  AD_PIXEL_EVENTS,
  aggregateAdPixelRows,
  type AdPixelRawRow,
  type AdPixelSummary,
} from "./adPixels";
import { isMissingFunction, readNewestRows } from "./windowRows.server";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";

/** Granica odczytu awaryjnego; liczenie w bazie jej nie ma. */
const SAMPLE_CAP = 20_000;

const dailySchema = z.array(
  z.object({
    day: z.string(),
    event_name: z.string(),
    platforms: z.string().nullable(),
    conversion: z.string().nullable(),
    count: z.number(),
  }),
);

const inputSchema = z.object({
  days: z.number().int().min(1).max(180).default(30),
});

export interface AdPixelsAnalyticsResult extends AdPixelSummary {
  capped: boolean;
}

export const getAdPixelsAnalytics = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .validator((i: unknown) => inputSchema.parse(i ?? {}))
  .handler(async ({ data, context }): Promise<AdPixelsAnalyticsResult> => {
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();

    const { data: raw, error: aggErr } = await (context.supabase as unknown as RpcCallable).rpc(
      "admin_ad_pixels_daily",
      { p_since: since },
    );
    if (!aggErr) {
      const rows = dailySchema.parse(raw).map((r) => ({
        event_name: r.event_name,
        created_at: r.day,
        meta: { platforms: r.platforms, conversion: r.conversion },
        count: r.count,
      }));
      return { ...aggregateAdPixelRows(rows, data.days), capped: false };
    }
    if (!isMissingFunction(aggErr)) throw new Error(aggErr.message);

    const { count, error: countErr } = await context.supabase
      .from("analytics_events")
      .select("*", { count: "exact", head: true })
      .in("event_name", [...AD_PIXEL_EVENTS])
      .gte("created_at", since);
    if (countErr) throw new Error(countErr.message);
    const { rows, capped } = await readNewestRows(
      (from, to) =>
        context.supabase
          .from("analytics_events")
          .select("event_name, created_at, meta")
          .in("event_name", [...AD_PIXEL_EVENTS])
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to),
      { total: count, cap: SAMPLE_CAP },
    );
    return { ...aggregateAdPixelRows(rows as AdPixelRawRow[], data.days), capped };
  });
