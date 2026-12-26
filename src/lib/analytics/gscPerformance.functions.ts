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
import { cachedReport, type CacheControl } from "@/lib/analytics/gscCache.server";
import { EFFECT_DAYS, type DayRow } from "@/lib/analytics/contentEffect";
import {
  EMPTY_TOTALS,
  EU_WITHOUT_PL,
  FOCUS_QUERIES_MAX,
  MARKETS,
  PERIOD_DAYS,
  comparePages,
  comparisonPeriods,
  findOpportunities,
  findSharedQueries,
  mergeQueries,
  pageMovements,
  sumTotals,
  toTotals,
  type Comparison,
  type DateRange,
  type Market,
  type Opportunity,
  type PageMovement,
  type PageTotals,
  type QueryPerformance,
  type SearchRow,
  type SearchTotals,
  type SharedQuery,
} from "@/lib/analytics/gscPerformance";
import { HISTORY_WEEKS, positionWeeks, type PositionWeek } from "@/lib/analytics/positionHistory";
import { buildMatcher, matches } from "@/lib/seo/contentAnalysis/keyphrase";

/**
 * Najwięcej, ile oddaje jedno zapytanie. API sortuje wiersze od najczęściej
 * klikanych, więc niższy limit ucinałby najpierw zapytania bez kliknięć - czyli
 * dokładnie te, które są okazją.
 */
const ROWS_MAX = 25_000;

type Dimension = "query" | "page" | "date" | "brandedClassification";

interface Filter {
  dimension: "page" | "query" | "country";
  operator: "includingRegex" | "notEquals";
  expression: string;
}

interface ReportQuery {
  dimensions?: Dimension[];
  filters?: Filter[];
  rowLimit?: number;
  /** `generativeAi` - przeglądy AI i tryb AI; bez pozycji i bez zapytań. */
  scope?: "overall" | "generativeAi";
  type?: "web" | "discover";
  market?: Market;
}

/** Warunek rynku. Lista krajów to osobne pole API; wykluczanie działa tylko filtrami. */
function marketFilter(market: Market): { filters?: Filter[]; filterLists?: unknown[] } {
  if (market === "pl") return { filterLists: [{ dimension: "country", expressions: ["POL"] }] };
  if (market === "eu")
    return { filterLists: [{ dimension: "country", expressions: EU_WITHOUT_PL }] };
  if (market === "outside") {
    return {
      filters: ["POL", ...EU_WITHOUT_PL].map((expression) => ({
        dimension: "country",
        operator: "notEquals",
        expression,
      })),
    };
  }
  return {};
}

async function report(siteUrl: string, range: DateRange, query: ReportQuery): Promise<SearchRow[]> {
  const { dimensions = [], filters = [], rowLimit = 1, scope, type, market = "all" } = query;
  const groups = [filters.length > 0 ? { filters } : {}, marketFilter(market)].filter(
    (group) => Object.keys(group).length > 0,
  );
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
        ...(type ? { type } : {}),
        ...(groups.length > 0 ? { dimensionFilterGroups: groups } : {}),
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
async function optional<T>(cache: CacheControl, read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (e) {
    if (isGscNotConfigured(e)) throw e;
    cache.skip();
    console.warn("[gsc] optional report failed", e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Ostatnie `days` dni kończące się w `endDate` (włącznie). */
function lastDays(endDate: string, days: number): DateRange {
  const start = new Date(`${endDate}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { startDate: start.toISOString().slice(0, 10), endDate };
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
  market: z.enum(MARKETS).default("all"),
};

const toDays = (rows: readonly SearchRow[]): DayRow[] =>
  rows.map((r) => ({ date: r.keys[0] ?? "", clicks: r.clicks, impressions: r.impressions }));

/* ── Jedna treść ─────────────────────────────────────────────────────────── */

const contentInput = z.object({ ...periodInput, pageUrl: z.string().url().max(2000) });

export interface ContentPerformance {
  configured: boolean;
  periods: Comparison<DateRange>;
  totals: Comparison<SearchTotals>;
  /** `null` - Google nie udostępnia raportu AI dla tej właściwości. */
  ai: Comparison<SearchTotals> | null;
  /** Kanał Discover; `null` - brak danych o nim. */
  discover: Comparison<SearchTotals> | null;
  queries: QueryPerformance[];
  /** Najważniejsze zapytania strony, na które odpowiada też inna strona serwisu. */
  shared: SharedQuery[];
  /** Dzień po dniu: ta strona i cały serwis jako tło, na którym widać efekt zmiany. */
  daily: { page: DayRow[]; site: DayRow[] } | null;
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

    const { siteUrl, pageUrl, days, compare, market } = data;
    const periods = comparisonPeriods(days, compare, new Date());
    const end = periods.current.endDate;
    try {
      return await cachedReport(
        ["content", tenantId, siteUrl, pageUrl, days, compare, market, end],
        (cache) => readContent(cache, { siteUrl, pageUrl, market, periods }),
      );
    } catch (e) {
      if (!isGscNotConfigured(e)) throw e;
      const none = { current: EMPTY_TOTALS, previous: EMPTY_TOTALS };
      return {
        configured: false,
        periods,
        totals: none,
        ai: null,
        discover: null,
        queries: [],
        shared: [],
        daily: null,
      };
    }
  });

async function readContent(
  cache: CacheControl,
  {
    siteUrl,
    pageUrl,
    market,
    periods,
  }: { siteUrl: string; pageUrl: string; market: Market; periods: Comparison<DateRange> },
): Promise<ContentPerformance> {
  const page: Filter = {
    dimension: "page",
    operator: "includingRegex",
    expression: pageFilterExpression(pageUrl),
  };
  const filters = [page];
  const span = lastDays(periods.current.endDate, EFFECT_DAYS);
  const byDay = { dimensions: ["date" as const], rowLimit: EFFECT_DAYS, market };
  const [totals, ai, discover, queryRows, daily] = await Promise.all([
    compared(periods, (r) => totalsOf(report(siteUrl, r, { filters, market }))),
    optional(
      cache,
      compared(periods, (r) =>
        totalsOf(report(siteUrl, r, { filters, market, scope: "generativeAi" })),
      ),
    ),
    optional(
      cache,
      compared(periods, (r) => totalsOf(report(siteUrl, r, { filters, market, type: "discover" }))),
    ),
    compared(periods, (r) =>
      report(siteUrl, r, { dimensions: ["query"], filters, market, rowLimit: CONTENT_QUERIES }),
    ),
    optional(
      cache,
      Promise.all([report(siteUrl, span, { ...byDay, filters }), report(siteUrl, span, byDay)]),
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
          cache,
          report(siteUrl, periods.current, {
            dimensions: ["query", "page"],
            filters: [
              {
                dimension: "query",
                operator: "includingRegex",
                expression: `^(${top.join("|")})$`,
              },
            ],
            market,
            rowLimit: 250,
          }),
        );
  return {
    configured: true,
    periods,
    totals,
    ai,
    discover,
    queries,
    shared: findSharedQueries(rivals ?? []),
    daily: daily && { page: toDays(daily[0]), site: toDays(daily[1]) },
  };
}

/* ── Pozycja na frazę w czasie ───────────────────────────────────────────── */

const historyInput = z.object({
  siteUrl: periodInput.siteUrl,
  market: periodInput.market,
  pageUrl: contentInput.shape.pageUrl,
  lang: z.enum(["pl", "en"]),
  keyphrase: z.string().trim().min(1).max(200),
});

export interface KeyphraseHistory {
  weeks: PositionWeek[];
  /** Zapytania uznane za tę frazę - z odmianą i innym szykiem słów. */
  queries: string[];
}

/** `null` - brak połączenia z Search Console. */
export const getKeyphraseHistory = createServerFn({ method: "POST" })
  .middleware([requireStepUp])
  .validator((i: unknown) => historyInput.parse(i))
  .handler(async ({ data, context }): Promise<KeyphraseHistory | null> => {
    const ctx: GatewayCtx = context;
    // Bramka roli - zakresu danych pilnują dwa `assertSiteUrlBelongsToTenant` niżej.
    await requireAnalyticsAdmin(ctx);
    const { assertSiteUrlBelongsToTenant } = await import("@/lib/server/tenant.server");
    const tenantId = await callerTenantId(ctx);
    await assertSiteUrlBelongsToTenant(data.siteUrl, tenantId);
    await assertSiteUrlBelongsToTenant(data.pageUrl, tenantId);

    const { siteUrl, pageUrl, market, lang, keyphrase } = data;
    const { endDate } = comparisonPeriods(28, "previous", new Date()).current;
    try {
      return await cachedReport(
        ["history", tenantId, siteUrl, pageUrl, market, lang, keyphrase, endDate],
        async () => {
          const rows = await report(siteUrl, lastDays(endDate, HISTORY_WEEKS * 7), {
            dimensions: ["query", "date"],
            filters: [
              {
                dimension: "page",
                operator: "includingRegex",
                expression: pageFilterExpression(pageUrl),
              },
            ],
            market,
            rowLimit: ROWS_MAX,
          });
          const matcher = buildMatcher(lang, [keyphrase]);
          const own = rows.filter(({ keys }) => matcher && matches(matcher, keys[0] ?? ""));
          return {
            weeks: positionWeeks(own, endDate),
            queries: [...new Set(own.map(({ keys }) => keys[0]))],
          };
        },
      );
    } catch (e) {
      if (!isGscNotConfigured(e)) throw e;
      return null;
    }
  });

/* ── Cały serwis ─────────────────────────────────────────────────────────── */

const siteInput = z.object(periodInput);

export interface SitePerformance {
  configured: boolean;
  periods: Comparison<DateRange>;
  totals: Comparison<SearchTotals>;
  ai: Comparison<SearchTotals> | null;
  discover: Comparison<SearchTotals> | null;
  /** Zapytania bez nazwy marki - najlepsza miara dopływu nowych czytelników. */
  branded: { brand: Comparison<SearchTotals>; other: Comparison<SearchTotals> } | null;
  opportunities: Opportunity[];
  shared: SharedQuery[];
  movements: PageMovement[];
  /** Strony, które Google pokazuje w odpowiedziach AI i w Discover. */
  aiPages: PageTotals[];
  discoverPages: PageTotals[];
}

const SITE_PAGES = 5000;
/** Tyle stron mieści się na ekranie; pełną listę daje przegląd treści. */
const SOURCE_PAGES = 20;

const pickBranded = (rows: readonly SearchRow[], kind: "BRANDED" | "NON_BRANDED"): SearchTotals =>
  toTotals(rows.find((r) => r.keys[0] === kind));

const sumPages = (rows: Comparison<SearchRow[]>): Comparison<SearchTotals> => ({
  current: sumTotals(rows.current),
  previous: sumTotals(rows.previous),
});

/** Trzy źródła ruchu w rozbiciu na strony: wyniki, odpowiedzi AI, Discover. */
async function readPages(
  cache: CacheControl,
  siteUrl: string,
  periods: Comparison<DateRange>,
  market: Market,
) {
  const byPage = { dimensions: ["page" as const], rowLimit: SITE_PAGES, market };
  const [search, ai, discover] = await Promise.all([
    compared(periods, (r) => report(siteUrl, r, byPage)),
    optional(
      cache,
      compared(periods, (r) => report(siteUrl, r, { ...byPage, scope: "generativeAi" })),
    ),
    optional(
      cache,
      compared(periods, (r) => report(siteUrl, r, { ...byPage, type: "discover" })),
    ),
  ]);
  return { search, ai, discover };
}

export const getSitePerformance = createServerFn({ method: "POST" })
  .middleware([requireStepUp])
  .validator((i: unknown) => siteInput.parse(i))
  .handler(async ({ data, context }): Promise<SitePerformance> => {
    const ctx: GatewayCtx = context;
    // Bramka roli - zakresu danych pilnuje `assertSiteUrlBelongsToTenant` niżej.
    await requireAnalyticsAdmin(ctx);
    const { assertSiteUrlBelongsToTenant } = await import("@/lib/server/tenant.server");
    const tenantId = await callerTenantId(ctx);
    await assertSiteUrlBelongsToTenant(data.siteUrl, tenantId);

    const { siteUrl, days, compare, market } = data;
    const periods = comparisonPeriods(days, compare, new Date());
    try {
      return await cachedReport(
        ["site", tenantId, siteUrl, days, compare, market, periods.current.endDate],
        (cache) => readSite(cache, { siteUrl, market, periods }),
      );
    } catch (e) {
      if (!isGscNotConfigured(e)) throw e;
      return {
        configured: false,
        periods,
        totals: { current: EMPTY_TOTALS, previous: EMPTY_TOTALS },
        ai: null,
        discover: null,
        branded: null,
        opportunities: [],
        shared: [],
        movements: [],
        aiPages: [],
        discoverPages: [],
      };
    }
  });

async function readSite(
  cache: CacheControl,
  { siteUrl, market, periods }: { siteUrl: string; market: Market; periods: Comparison<DateRange> },
): Promise<SitePerformance> {
  const [totals, ai, brandRows, pairs, pages] = await Promise.all([
    compared(periods, (r) => totalsOf(report(siteUrl, r, { market }))),
    optional(
      cache,
      compared(periods, (r) => totalsOf(report(siteUrl, r, { market, scope: "generativeAi" }))),
    ),
    optional(
      cache,
      compared(periods, (r) =>
        report(siteUrl, r, { dimensions: ["brandedClassification"], market, rowLimit: 10 }),
      ),
    ),
    report(siteUrl, periods.current, { dimensions: ["query", "page"], market, rowLimit: ROWS_MAX }),
    readPages(cache, siteUrl, periods, market),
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
    discover: pages.discover && sumPages(pages.discover),
    branded:
      brandRows && brandRows.current.length > 0
        ? { brand: split("BRANDED", brandRows), other: split("NON_BRANDED", brandRows) }
        : null,
    opportunities: findOpportunities(pairs),
    shared: findSharedQueries(pairs),
    movements: pageMovements(pages.search),
    aiPages: pages.ai ? comparePages(pages.ai).slice(0, SOURCE_PAGES) : [],
    discoverPages: pages.discover ? comparePages(pages.discover).slice(0, SOURCE_PAGES) : [],
  };
}

/* ── Przegląd treści ─────────────────────────────────────────────────────── */

export interface PageMetrics {
  page: string;
  search: Comparison<SearchTotals>;
  ai: Comparison<SearchTotals>;
  discover: Comparison<SearchTotals>;
}

export interface SitePageMetrics {
  configured: boolean;
  periods: Comparison<DateRange>;
  pages: PageMetrics[];
}

/** Ruch każdej strony serwisu - do zestawienia z oceną treści. */
export const getPageMetrics = createServerFn({ method: "POST" })
  .middleware([requireStepUp])
  .validator((i: unknown) => siteInput.parse(i))
  .handler(async ({ data, context }): Promise<SitePageMetrics> => {
    const ctx: GatewayCtx = context;
    // Bramka roli - zakresu danych pilnuje `assertSiteUrlBelongsToTenant` niżej.
    await requireAnalyticsAdmin(ctx);
    const { assertSiteUrlBelongsToTenant } = await import("@/lib/server/tenant.server");
    const tenantId = await callerTenantId(ctx);
    await assertSiteUrlBelongsToTenant(data.siteUrl, tenantId);

    const { siteUrl, days, compare, market } = data;
    const periods = comparisonPeriods(days, compare, new Date());
    try {
      return await cachedReport(
        ["pages", tenantId, siteUrl, days, compare, market, periods.current.endDate],
        async (cache) => {
          const { search, ai, discover } = await readPages(cache, siteUrl, periods, market);
          return { configured: true, periods, pages: joinSources(search, ai, discover) };
        },
      );
    } catch (e) {
      if (!isGscNotConfigured(e)) throw e;
      return { configured: false, periods, pages: [] };
    }
  });

function joinSources(
  ...sources: [
    search: Comparison<SearchRow[]>,
    ai: Comparison<SearchRow[]> | null,
    discover: Comparison<SearchRow[]> | null,
  ]
): PageMetrics[] {
  const none: Comparison<SearchTotals> = { current: EMPTY_TOTALS, previous: EMPTY_TOTALS };
  const [search, ai, discover] = sources.map(
    (rows) => new Map((rows ? comparePages(rows) : []).map((p) => [p.page, p.totals])),
  );
  return [...new Set([...search.keys(), ...ai.keys(), ...discover.keys()])].map((page) => ({
    page,
    search: search.get(page) ?? none,
    ai: ai.get(page) ?? none,
    discover: discover.get(page) ?? none,
  }));
}
