/**
 * Wyniki treści i całego serwisu w Google: sumy, porównanie okresów, widoczność
 * w odpowiedziach AI, zapytania z marką i bez, okazje, rywalizujące strony.
 *
 * Zapytania, które mogą nie zadziałać na każdej właściwości (raport AI, podział
 * na markę), są DODATKIEM: ich błąd oddaje `null`, a nie gasi całego raportu.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireStepUp } from "@/integrations/supabase/require-staff";
import { requireAnalyticsAdmin } from "@/lib/analytics/gateway.server";
import {
  callerTenantId,
  gwFetch,
  isGscNotConfigured,
  type GatewayCtx,
} from "@/lib/analytics/gscGateway.server";
import {
  EMPTY_TOTALS,
  FOCUS_QUERIES_MAX,
  PERIOD_DAYS,
  comparisonPeriods,
  findOpportunities,
  findSharedQueries,
  mergeQueries,
  pageMovements,
  toTotals,
  type Comparison,
  type DateRange,
  type Opportunity,
  type PageMovement,
  type QueryPerformance,
  type SearchRow,
  type SearchTotals,
  type SharedQuery,
} from "@/lib/analytics/gscPerformance";

type Dimension = "query" | "page" | "brandedClassification";

interface Filter {
  dimension: "page" | "query";
  operator: "includingRegex";
  expression: string;
}

interface ReportQuery {
  dimensions?: Dimension[];
  filters?: Filter[];
  rowLimit?: number;
  /** `generativeAi` - przeglądy AI i tryb AI; bez pozycji i bez zapytań. */
  scope?: "overall" | "generativeAi";
}

async function report(siteUrl: string, range: DateRange, query: ReportQuery): Promise<SearchRow[]> {
  const { dimensions = [], filters = [], rowLimit = 1, scope } = query;
  const res = await gwFetch<{ rows?: SearchRow[] }>(
    `/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    {
      method: "POST",
      retry: true,
      body: JSON.stringify({
        ...range,
        dimensions,
        rowLimit,
        ...(scope ? { scope } : {}),
        ...(filters.length > 0 ? { dimensionFilterGroups: [{ filters }] } : {}),
      }),
    },
  );
  return res.rows ?? [];
}

async function compared<T>(
  periods: Comparison<DateRange>,
  read: (range: DateRange) => Promise<T>,
): Promise<Comparison<T>> {
  const [current, previous] = await Promise.all([read(periods.current), read(periods.previous)]);
  return { current, previous };
}

/** Część raportu, bez której reszta nadal ma sens. */
async function optional<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (e) {
    if (isGscNotConfigured(e)) throw e;
    console.warn("[gsc] optional report failed", e instanceof Error ? e.message : String(e));
    return null;
  }
}

const totalsOf = async (rows: Promise<SearchRow[]>): Promise<SearchTotals> =>
  toTotals((await rows)[0]);

const escapeRegex = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");

/** Adres strony niezależnie od `www` i końcowego ukośnika - warianty tej samej treści. */
export function pageFilterExpression(pageUrl: string): string {
  const url = new URL(pageUrl);
  const host = escapeRegex(url.hostname.replace(/^www\./, ""));
  const path = escapeRegex(url.pathname.replace(/\/+$/, ""));
  return `^https?://(www\\.)?${host}${path}/?$`;
}

const periodInput = {
  siteUrl: z.string().min(1),
  days: z.literal(PERIOD_DAYS).default(28),
  compare: z.enum(["previous", "year"]).default("previous"),
};

/* ── Jedna treść ─────────────────────────────────────────────────────────── */

const contentInput = z.object({ ...periodInput, pageUrl: z.string().url().max(2000) });

export interface ContentPerformance {
  configured: boolean;
  periods: Comparison<DateRange>;
  totals: Comparison<SearchTotals>;
  /** `null` - Google nie udostępnia raportu AI dla tej właściwości. */
  ai: Comparison<SearchTotals> | null;
  queries: QueryPerformance[];
  /** Najważniejsze zapytania strony, na które odpowiada też inna strona serwisu. */
  shared: SharedQuery[];
}

const CONTENT_QUERIES = 100;

export const getContentPerformance = createServerFn({ method: "POST" })
  .middleware([requireStepUp])
  .validator((i: unknown) => contentInput.parse(i))
  .handler(async ({ data, context }): Promise<ContentPerformance> => {
    const ctx: GatewayCtx = context;
    // Bramka roli - zakresu danych pilnują dwa `assertSiteUrlBelongsToTenant` niżej.
    await requireAnalyticsAdmin(ctx);
    const { assertSiteUrlBelongsToTenant } = await import("@/lib/server/tenant.server");
    const tenantId = await callerTenantId(ctx);
    await assertSiteUrlBelongsToTenant(data.siteUrl, tenantId);
    await assertSiteUrlBelongsToTenant(data.pageUrl, tenantId);

    const periods = comparisonPeriods(data.days, data.compare, new Date());
    const page: Filter = {
      dimension: "page",
      operator: "includingRegex",
      expression: pageFilterExpression(data.pageUrl),
    };
    try {
      const [totals, ai, queryRows] = await Promise.all([
        compared(periods, (r) => totalsOf(report(data.siteUrl, r, { filters: [page] }))),
        optional(
          compared(periods, (r) =>
            totalsOf(report(data.siteUrl, r, { filters: [page], scope: "generativeAi" })),
          ),
        ),
        compared(periods, (r) =>
          report(data.siteUrl, r, {
            dimensions: ["query"],
            filters: [page],
            rowLimit: CONTENT_QUERIES,
          }),
        ),
      ]);
      const queries = mergeQueries(queryRows);
      const top = [...queries]
        .sort((a, b) => b.totals.current.impressions - a.totals.current.impressions)
        .slice(0, FOCUS_QUERIES_MAX + 2)
        .map((q) => escapeRegex(q.query));
      const rivals =
        top.length === 0
          ? []
          : await optional(
              report(data.siteUrl, periods.current, {
                dimensions: ["query", "page"],
                filters: [
                  {
                    dimension: "query",
                    operator: "includingRegex",
                    expression: `^(${top.join("|")})$`,
                  },
                ],
                rowLimit: 250,
              }),
            );
      return {
        configured: true,
        periods,
        totals,
        ai,
        queries,
        shared: findSharedQueries(rivals ?? []),
      };
    } catch (e) {
      if (!isGscNotConfigured(e)) throw e;
      const none = { current: EMPTY_TOTALS, previous: EMPTY_TOTALS };
      return { configured: false, periods, totals: none, ai: null, queries: [], shared: [] };
    }
  });

/* ── Cały serwis ─────────────────────────────────────────────────────────── */

const siteInput = z.object(periodInput);

export interface SitePerformance {
  configured: boolean;
  periods: Comparison<DateRange>;
  totals: Comparison<SearchTotals>;
  ai: Comparison<SearchTotals> | null;
  /** Zapytania bez nazwy marki - najlepsza miara dopływu nowych czytelników. */
  branded: { brand: Comparison<SearchTotals>; other: Comparison<SearchTotals> } | null;
  opportunities: Opportunity[];
  shared: SharedQuery[];
  movements: PageMovement[];
}

/** Dość dla redakcyjnego serwisu; większe raporty należą do eksportu, nie do ekranu. */
const SITE_PAIRS = 5000;
const SITE_PAGES = 1000;

const pickBranded = (rows: readonly SearchRow[], kind: "BRANDED" | "NON_BRANDED"): SearchTotals =>
  toTotals(rows.find((r) => r.keys[0] === kind));

export const getSitePerformance = createServerFn({ method: "POST" })
  .middleware([requireStepUp])
  .validator((i: unknown) => siteInput.parse(i))
  .handler(async ({ data, context }): Promise<SitePerformance> => {
    const ctx: GatewayCtx = context;
    // Bramka roli - zakresu danych pilnuje `assertSiteUrlBelongsToTenant` niżej.
    await requireAnalyticsAdmin(ctx);
    const { assertSiteUrlBelongsToTenant } = await import("@/lib/server/tenant.server");
    await assertSiteUrlBelongsToTenant(data.siteUrl, await callerTenantId(ctx));

    const { siteUrl } = data;
    const periods = comparisonPeriods(data.days, data.compare, new Date());
    try {
      const [totals, ai, brandRows, pairs, pages] = await Promise.all([
        compared(periods, (r) => totalsOf(report(siteUrl, r, {}))),
        optional(compared(periods, (r) => totalsOf(report(siteUrl, r, { scope: "generativeAi" })))),
        optional(
          compared(periods, (r) =>
            report(siteUrl, r, { dimensions: ["brandedClassification"], rowLimit: 10 }),
          ),
        ),
        report(siteUrl, periods.current, { dimensions: ["query", "page"], rowLimit: SITE_PAIRS }),
        compared(periods, (r) =>
          report(siteUrl, r, { dimensions: ["page"], rowLimit: SITE_PAGES }),
        ),
      ]);
      const split = (kind: "BRANDED" | "NON_BRANDED", rows: Comparison<SearchRow[]>) => ({
        current: pickBranded(rows.current, kind),
        previous: pickBranded(rows.previous, kind),
      });
      return {
        configured: true,
        periods,
        totals,
        ai,
        branded:
          brandRows && brandRows.current.length > 0
            ? { brand: split("BRANDED", brandRows), other: split("NON_BRANDED", brandRows) }
            : null,
        opportunities: findOpportunities(pairs),
        shared: findSharedQueries(pairs),
        movements: pageMovements(pages),
      };
    } catch (e) {
      if (!isGscNotConfigured(e)) throw e;
      return {
        configured: false,
        periods,
        totals: { current: EMPTY_TOTALS, previous: EMPTY_TOTALS },
        ai: null,
        branded: null,
        opportunities: [],
        shared: [],
        movements: [],
      };
    }
  });
