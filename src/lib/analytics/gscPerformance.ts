// Interpretacja danych Google Search Console - czyste funkcje bez sieci.
//
// Zasada nadrzędna: najpierw pytamy, czy zmiana jest większa niż szum, dopiero
// potem ją nazywamy. Przy małych liczbach „-50% kliknięć" bywa zwykłym
// przypadkiem (4 → 2), a pochopna przebudowa działającej strony kosztuje
// więcej niż brak reakcji. Źródła progów: docs/CONTENT_ANALYSIS.md.

export interface SearchTotals {
  clicks: number;
  impressions: number;
  ctr: number;
  /** `null` - Google nie zmierzył pozycji (brak wyświetleń albo raport AI). */
  position: number | null;
}

export interface Comparison<T> {
  current: T;
  previous: T;
}

export interface SearchRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position?: number;
}

export const EMPTY_TOTALS: SearchTotals = { clicks: 0, impressions: 0, ctr: 0, position: null };

/** Wiersz bez wymiarów → sumy. Google liczy je po WSZYSTKICH zapytaniach, także ukrytych. */
export function toTotals(row: SearchRow | undefined): SearchTotals {
  if (!row || row.impressions <= 0) return EMPTY_TOTALS;
  const position = row.position !== undefined && row.position >= 1 ? row.position : null;
  return { clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position };
}

/** Suma stron. Discover i AI nie ukrywają stron, więc suma wierszy jest pełna. */
export function sumTotals(rows: readonly SearchRow[]): SearchTotals {
  const clicks = rows.reduce((sum, r) => sum + r.clicks, 0);
  const impressions = rows.reduce((sum, r) => sum + r.impressions, 0);
  if (impressions <= 0) return EMPTY_TOTALS;
  return { clicks, impressions, ctr: clicks / impressions, position: null };
}

/* ── Rynki ───────────────────────────────────────────────────────────────── */

export const MARKETS = ["all", "pl", "eu", "outside"] as const;
export type Market = (typeof MARKETS)[number];

/** Państwa UE poza Polską, kody ISO 3166-1 alpha-3. */
export const EU_WITHOUT_PL: readonly string[] =
  "AUT BEL BGR CYP CZE DEU DNK ESP EST FIN FRA GRC HRV HUN IRL ITA LTU LUX LVA MLT NLD PRT ROU SVK SVN SWE".split(
    " ",
  );

/* ── Okresy ──────────────────────────────────────────────────────────────── */

export type CompareMode = "previous" | "year";
/** Pełne tygodnie: 30 dni miałoby raz 8, raz 10 dni weekendu, co samo robi „trend". */
export const PERIOD_DAYS = [7, 28, 84] as const;
export type PeriodDays = (typeof PERIOD_DAYS)[number];

export interface DateRange {
  startDate: string;
  endDate: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Tyle dni Google zwykle domyka dane; świeższe dni są niepełne i zaniżają okres. */
const DATA_LAG_DAYS = 3;
/** 52 pełne tygodnie, żeby dzień tygodnia wypadł na ten sam dzień. */
const YEAR_DAYS = 364;

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Dzisiejsza data w strefie, w której Search Console tnie doby. */
function pacificToday(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
  return Date.parse(`${parts}T00:00:00Z`);
}

export function comparisonPeriods(
  days: PeriodDays,
  mode: CompareMode,
  now: Date,
): Comparison<DateRange> {
  const end = pacificToday(now) - DATA_LAG_DAYS * DAY_MS;
  const start = end - (days - 1) * DAY_MS;
  const shift = (mode === "year" ? YEAR_DAYS : days) * DAY_MS;
  return {
    current: { startDate: isoDay(start), endDate: isoDay(end) },
    previous: { startDate: isoDay(start - shift), endDate: isoDay(end - shift) },
  };
}

/* ── Właściwość ─────────────────────────────────────────────────────────── */

const DOMAIN_PROPERTY = "sc-domain:";

/**
 * Właściwość Search Console obejmująca adres. Domenowa ma pierwszeństwo: łączy
 * http, https, `www` i subdomeny, więc nie gubi części ruchu tej samej strony.
 */
export function propertyFor(pageUrl: string, properties: readonly string[]): string | null {
  let host: string;
  try {
    host = new URL(pageUrl).hostname;
  } catch {
    return null;
  }
  const covering = properties.filter((property) => {
    if (!property.startsWith(DOMAIN_PROPERTY)) return pageUrl.startsWith(property);
    const domain = property.slice(DOMAIN_PROPERTY.length);
    return host === domain || host.endsWith(`.${domain}`);
  });
  return covering.find((p) => p.startsWith(DOMAIN_PROPERTY)) ?? covering[0] ?? null;
}

/* ── Szum a zmiana ───────────────────────────────────────────────────────── */

/**
 * Czy dwie liczby zdarzeń różnią się bardziej, niż tłumaczy przypadek (95%).
 * Przedział dla ilorazu dwóch zmiennych Poissona na skali logarytmicznej;
 * +0,5 pozwala porównać z zerem.
 */
export function isSignificantChange(current: number, previous: number): boolean {
  if (current === previous) return false;
  const c = current + 0.5;
  const p = previous + 0.5;
  return Math.abs(Math.log(c / p)) > 1.96 * Math.sqrt(1 / c + 1 / p);
}

export type Movement = "up" | "down" | "flat";

export function movement(current: number, previous: number): Movement {
  if (!isSignificantChange(current, previous)) return "flat";
  return current > previous ? "up" : "down";
}

export function changePercent(current: number, previous: number): number | null {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}

export type Trend =
  | "growing"
  /** Wyświetlenia rosną, kliknięcia nie - nowe zapytania, na razie na dalekich pozycjach. */
  | "visibility"
  /** Kliknięcia spadają mimo stałych wyświetleń - odpowiedź pada nad wynikami. */
  | "answeredAbove"
  | "losing"
  /** Mniej wyświetleń, kliknięcia bez zmian - odpadły zapytania nie na temat. */
  | "focusing"
  | "steady";

export function trendOf({ current, previous }: Comparison<SearchTotals>): Trend {
  const clicks = movement(current.clicks, previous.clicks);
  const impressions = movement(current.impressions, previous.impressions);
  if (clicks === "up") return "growing";
  if (clicks === "down") return impressions === "down" ? "losing" : "answeredAbove";
  if (impressions === "up") return "visibility";
  return impressions === "down" ? "focusing" : "steady";
}

/* ── Oczekiwany CTR ──────────────────────────────────────────────────────── */

/**
 * CTR według pozycji 1-20 (Advanced Web Ranking, lipiec 2026, USA, komputery).
 * To punkt odniesienia, nie norma: na telefonach i dla nazw własnych CTR jest
 * kilkukrotnie wyższy, a z przeglądem AI - o połowę niższy.
 */
export const CTR_BY_POSITION: readonly number[] = [
  0.2002, 0.1036, 0.0389, 0.0171, 0.0108, 0.0073, 0.0046, 0.0047, 0.0054, 0.0058, 0.0067, 0.007,
  0.0082, 0.0088, 0.008, 0.0067, 0.0064, 0.0055, 0.0052, 0.0027,
];

/** Oczekiwany CTR dla średniej (ułamkowej) pozycji, z interpolacją między miejscami. */
export function expectedCtr(position: number, curve: readonly number[] = CTR_BY_POSITION): number {
  const last = curve.length - 1;
  const at = Math.min(Math.max(position, 1) - 1, last);
  const low = Math.floor(at);
  const high = Math.min(low + 1, last);
  return curve[low] + (curve[high] - curve[low]) * (at - low);
}

const OWN_CURVE_MIN_IMPRESSIONS = 1000;
const OWN_CURVE_MIN_QUERIES = 5;

/**
 * Krzywa CTR z własnych danych serwisu tam, gdzie jest ich dość; reszta z
 * benchmarku. Własna krzywa zna swoją markę, język i układ wyników.
 */
export function siteCtrCurve(rows: readonly SearchRow[]): readonly number[] {
  const buckets = CTR_BY_POSITION.map(() => ({ clicks: 0, impressions: 0, queries: 0 }));
  for (const row of rows) {
    const bucket = buckets[Math.round(row.position ?? 0) - 1];
    if (!bucket) continue;
    bucket.clicks += row.clicks;
    bucket.impressions += row.impressions;
    bucket.queries++;
  }
  return CTR_BY_POSITION.map((benchmark, i) => {
    const { clicks, impressions, queries } = buckets[i];
    return impressions >= OWN_CURVE_MIN_IMPRESSIONS && queries >= OWN_CURVE_MIN_QUERIES
      ? clicks / impressions
      : benchmark;
  });
}

/** Czy kliknięć jest wyraźnie mniej, niż przeciętnie na tej pozycji (połowa i ponad szum). */
export function isWeakSnippet(
  { clicks, impressions, position }: SearchTotals,
  curve?: readonly number[],
): boolean {
  if (position === null || position > 10.5) return false;
  const expected = impressions * expectedCtr(position, curve);
  return clicks < expected / 2 && expected - clicks > 1.96 * Math.sqrt(expected);
}

/* ── Okazje ──────────────────────────────────────────────────────────────── */

export interface Opportunity {
  kind: "snippet" | "content";
  query: string;
  page: string;
  clicks: number;
  impressions: number;
  position: number;
  /** Szacowane dodatkowe kliknięcia w tym samym okresie przy tym samym popycie. */
  potential: number;
}

const OPPORTUNITY_MIN_IMPRESSIONS = 50;

/**
 * Macierz pozycja × CTR dla par zapytanie-strona:
 *  - wysoko i mało kliknięć → popraw tytuł i opis,
 *  - pozycje 4-20 → rozbuduj treść i linkowanie (zysk zaczyna się w pierwszej trójce),
 *  - wysoko i dużo kliknięć → utrzymuj (nie trafia na listę),
 *  - dalej niż 20 → pomiń; to zwykle nietrafiony temat, a nie okazja.
 */
export function findOpportunities(
  rows: readonly SearchRow[],
  curve: readonly number[] = siteCtrCurve(rows),
  limit = 20,
): Opportunity[] {
  const out: Opportunity[] = [];
  for (const row of rows) {
    const { clicks, impressions } = row;
    const position = row.position ?? 0;
    if (impressions < OPPORTUNITY_MIN_IMPRESSIONS || position < 1 || position > 20.5) continue;
    const base = {
      query: row.keys[0] ?? "",
      page: row.keys[1] ?? "",
      clicks,
      impressions,
      position,
    };
    if (isWeakSnippet({ clicks, impressions, ctr: row.ctr, position }, curve)) {
      const potential = Math.round(impressions * expectedCtr(position, curve) - clicks);
      if (potential > 0) out.push({ ...base, kind: "snippet", potential });
    } else if (position > 3.5) {
      const potential = Math.round(impressions * expectedCtr(3, curve) - clicks);
      if (potential > 0) out.push({ ...base, kind: "content", potential });
    }
  }
  return out.sort((a, b) => b.potential - a.potential).slice(0, limit);
}

export interface SharedQuery {
  query: string;
  impressions: number;
  pages: Array<{ page: string; clicks: number; impressions: number; position: number }>;
}

/** Wersja językowa tej samej strony nie konkuruje z oryginałem. */
const samePageKey = (url: string): string =>
  url.replace(/^(https?:\/\/[^/]+)\/en(?=\/|$)/i, "$1").replace(/[/#?]+$/, "");

/** Druga strona musi zebrać co najmniej tyle wyświetleń zapytania, żeby mówić o rywalizacji. */
const SHARED_QUERY_MIN_SHARE = 0.2;
const SHARED_QUERY_MIN_IMPRESSIONS = 10;

/** Zapytania, na które Google wystawia na przemian kilka stron serwisu. */
export function findSharedQueries(rows: readonly SearchRow[], limit = 20): SharedQuery[] {
  const byQuery = new Map<string, Map<string, SharedQuery["pages"][number]>>();
  for (const row of rows) {
    const [query = "", page = ""] = row.keys;
    if (!query || !page) continue;
    const pages = byQuery.get(query) ?? new Map<string, SharedQuery["pages"][number]>();
    byQuery.set(query, pages);
    const key = samePageKey(page);
    const seen = pages.get(key);
    if (!seen) {
      pages.set(key, {
        page,
        clicks: row.clicks,
        impressions: row.impressions,
        position: row.position ?? 0,
      });
      continue;
    }
    seen.clicks += row.clicks;
    seen.impressions += row.impressions;
  }
  const out: SharedQuery[] = [];
  for (const [query, pageMap] of byQuery) {
    const impressions = [...pageMap.values()].reduce((sum, p) => sum + p.impressions, 0);
    const pages = [...pageMap.values()]
      .filter(
        (p) =>
          p.impressions >= SHARED_QUERY_MIN_IMPRESSIONS &&
          p.impressions / impressions >= SHARED_QUERY_MIN_SHARE,
      )
      .sort((a, b) => b.impressions - a.impressions);
    if (pages.length >= 2) out.push({ query, impressions, pages });
  }
  return out.sort((a, b) => b.impressions - a.impressions).slice(0, limit);
}

export interface PageMovement {
  page: string;
  trend: Exclude<Trend, "steady">;
  totals: Comparison<SearchTotals>;
}

/** Strony, których wynik zmienił się bardziej niż szum - tylko o nich warto rozmawiać. */
export function pageMovements(
  { current, previous }: Comparison<readonly SearchRow[]>,
  limit = 20,
): PageMovement[] {
  const out: PageMovement[] = [];
  for (const { page, totals } of comparePages({ current, previous })) {
    const trend = trendOf(totals);
    if (trend !== "steady") out.push({ page, trend, totals });
  }
  const size = ({ totals }: PageMovement) =>
    Math.abs(totals.current.clicks - totals.previous.clicks) * 100 +
    Math.abs(totals.current.impressions - totals.previous.impressions);
  return out.sort((a, b) => size(b) - size(a)).slice(0, limit);
}

/* ── Diagnoza jednej treści ──────────────────────────────────────────────── */

export const DIAGNOSES = [
  "tooFresh",
  "invisible",
  "fewData",
  "growing",
  "visibility",
  "answeredAbove",
  "lostRank",
  "lostDemand",
  "focusing",
  "weakSnippet",
  "nearTop",
  "deep",
  "leading",
] as const;
export type DiagnosisId = (typeof DIAGNOSES)[number];
export type DiagnosisTone = "good" | "watch" | "act" | "wait";

export const DIAGNOSIS_TONE: Record<DiagnosisId, DiagnosisTone> = {
  tooFresh: "wait",
  fewData: "wait",
  growing: "good",
  leading: "good",
  visibility: "watch",
  focusing: "watch",
  answeredAbove: "act",
  invisible: "act",
  lostRank: "act",
  lostDemand: "watch",
  weakSnippet: "act",
  nearTop: "act",
  deep: "act",
};

/** Google: skutki zmian widać po dniach albo miesiącach; młodszej treści nie oceniamy. */
const FRESH_DAYS = 28;
/** Poniżej tylu wyświetleń w okresie średnia pozycja i CTR skaczą z dnia na dzień. */
const MIN_IMPRESSIONS = 100;
/** O tyle miejsc musi się pogorszyć średnia pozycja, żeby mówić o utracie rankingu. */
const RANK_LOSS = 1;

export function diagnoseContent(
  totals: Comparison<SearchTotals>,
  publishedAt: string | null | undefined,
  now: Date,
): DiagnosisId {
  const { current, previous } = totals;
  const age = publishedAt ? (now.getTime() - Date.parse(publishedAt)) / DAY_MS : Infinity;
  if (age < FRESH_DAYS) return "tooFresh";
  if (current.impressions === 0 && previous.impressions === 0) return "invisible";
  const trend = trendOf(totals);
  if (current.impressions < MIN_IMPRESSIONS && previous.impressions < MIN_IMPRESSIONS) {
    return trend === "growing" ? "growing" : "fewData";
  }
  if (trend === "losing") {
    const lost =
      current.position === null ||
      previous.position === null ||
      current.position - previous.position > RANK_LOSS;
    return lost ? "lostRank" : "lostDemand";
  }
  if (trend === "answeredAbove") {
    // Spadek o miejsce lub więcej sam tłumaczy utratę kliknięć - bez udziału AI.
    return current.position !== null &&
      previous.position !== null &&
      current.position - previous.position > RANK_LOSS
      ? "lostRank"
      : "answeredAbove";
  }
  if (trend !== "steady") return trend;
  if (isWeakSnippet(current)) return "weakSnippet";
  const position = current.position ?? Infinity;
  if (position <= 3.5) return "leading";
  return position <= 20.5 ? "nearTop" : "deep";
}

/* ── Strony według źródła ────────────────────────────────────────────────── */

export interface PageTotals {
  page: string;
  totals: Comparison<SearchTotals>;
}

/** Strony z porównaniem okresów, od najczęściej wyświetlanej. */
export function comparePages({
  current,
  previous,
}: Comparison<readonly SearchRow[]>): PageTotals[] {
  const before = new Map(previous.map((r) => [r.keys[0] ?? "", r]));
  const now = new Map(current.map((r) => [r.keys[0] ?? "", r]));
  return [...new Set([...now.keys(), ...before.keys()])]
    .filter((page) => page !== "")
    .map((page) => ({
      page,
      totals: { current: toTotals(now.get(page)), previous: toTotals(before.get(page)) },
    }))
    .sort((a, b) => b.totals.current.impressions - a.totals.current.impressions);
}

/** Zapytania strony z porównaniem do poprzedniego okresu. */
export interface QueryPerformance {
  query: string;
  totals: Comparison<SearchTotals>;
}

export function mergeQueries({
  current,
  previous,
}: Comparison<readonly SearchRow[]>): QueryPerformance[] {
  const before = new Map(previous.map((r) => [r.keys[0] ?? "", r]));
  return current.map((row) => ({
    query: row.keys[0] ?? "",
    totals: { current: toTotals(row), previous: toTotals(before.get(row.keys[0] ?? "")) },
  }));
}

/** Najwyżej trzy zapytania do pracy naraz - więcej rozmywa treść i pomiar skutku. */
export const FOCUS_QUERIES_MAX = 3;
