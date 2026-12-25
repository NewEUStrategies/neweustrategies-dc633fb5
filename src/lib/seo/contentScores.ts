// Zapisane oceny treści i ich zestawienie z ruchem z Google. Czyste funkcje:
// odczyt i zapis robią hooki (`components/admin/seo/content-results`).
import { z } from "zod";
import type { TablesInsert } from "@/integrations/supabase/types";
import {
  EMPTY_TOTALS,
  trendOf,
  type Comparison,
  type DateRange,
  type SearchTotals,
  type Trend,
} from "@/lib/analytics/gscPerformance";
import type { PageMetrics } from "@/lib/analytics/gscPerformance.functions";
import type { ScoredTraffic } from "@/lib/analytics/scoreValidity";
import { ENGINE_VERSION } from "@/lib/seo/contentAnalysis/norms";
import type {
  AnalysisEntityKind,
  AnalysisLang,
  CheckGroup,
  ContentAnalysis,
} from "@/lib/seo/contentAnalysis/types";

export const GOOD_SCORE = 80;

export interface ContentKey {
  kind: AnalysisEntityKind;
  id: string;
}

export const scoreKey = ({ kind, id }: ContentKey, lang: AnalysisLang): string =>
  `${kind}/${id}/${lang}`;

/* ── Zapis i odczyt ──────────────────────────────────────────────────────── */

/** Najemcę, dzień i godzinę ustawia baza - nigdy przeglądarka. */
export function scoreRow(
  { kind, id }: ContentKey,
  analysis: ContentAnalysis,
  contentUpdatedAt: string,
): TablesInsert<"content_scores"> {
  const groups = Object.fromEntries(analysis.groups.map((g) => [g.group, g.score])) as Record<
    CheckGroup,
    number | null
  >;
  return {
    entity_type: kind,
    entity_id: id,
    lang: analysis.lang,
    score: analysis.score,
    ...groups,
    open_checks: analysis.checks.filter((c) => c.status === "warn" || c.status === "todo").length,
    engine_version: ENGINE_VERSION,
    content_updated_at: contentUpdatedAt,
  };
}

const points = z.number().nullable();
const overviewSchema = z.array(
  z.object({
    entity_type: z.enum(["post", "page"]),
    entity_id: z.string(),
    lang: z.enum(["pl", "en"]),
    score: points,
    previous_score: points,
    seo: points,
    aeo: points,
    geo: points,
    readability: points,
    trust: points,
    open_checks: z.number(),
    scored_at: z.string(),
    stale: z.boolean(),
  }),
);

export interface StoredScore {
  score: number | null;
  previous: number | null;
  groups: Record<CheckGroup, number | null>;
  openChecks: number;
  scoredAt: string;
  /** Ocena starszej wersji treści, celów albo silnika. */
  stale: boolean;
}

/** Odpowiedź `content_score_overview` jako mapa po `scoreKey`. */
export function parseScoreOverview(data: unknown): Map<string, StoredScore> {
  return new Map(
    overviewSchema.parse(data).map((row) => {
      const { seo, aeo, geo, readability, trust } = row;
      return [
        scoreKey({ kind: row.entity_type, id: row.entity_id }, row.lang),
        {
          score: row.score,
          previous: row.previous_score,
          groups: { seo, aeo, geo, readability, trust },
          openChecks: row.open_checks,
          scoredAt: row.scored_at,
          stale: row.stale,
        },
      ];
    }),
  );
}

/* ── Ruch według treści ──────────────────────────────────────────────────── */

export interface ContentItem extends ContentKey {
  title: { pl: string; en: string };
  slug: string;
  /** Ścieżka bez języka i bez ukośnika na początku; `""` = strona główna. */
  path: string;
  publishedAt: string | null;
  updatedAt: string;
  noindex: boolean;
}

/** Wersja angielska istnieje dopiero z własnym tytułem - inaczej pokazuje polską. */
export const hasLanguage = (item: ContentItem, lang: AnalysisLang): boolean =>
  item.title[lang].trim() !== "";

export const contentPath = (item: ContentItem, lang: AnalysisLang): string =>
  `/${[lang === "en" ? "en" : "", item.path].filter(Boolean).join("/")}`;

/** Google trzyma osobno www, http i ukośnik na końcu - dla redakcji to jedna strona. */
export function pathKey(url: string): string | null {
  try {
    return decodeURI(new URL(url).pathname).replace(/\/+$/, "") || "/";
  } catch {
    return null;
  }
}

function addTotals(a: SearchTotals, b: SearchTotals): SearchTotals {
  const impressions = a.impressions + b.impressions;
  if (impressions === 0) return EMPTY_TOTALS;
  const clicks = a.clicks + b.clicks;
  const weight = (t: SearchTotals) => (t.position ?? 0) * t.impressions;
  const positioned =
    (a.position === null ? 0 : a.impressions) + (b.position === null ? 0 : b.impressions);
  return {
    clicks,
    impressions,
    ctr: clicks / impressions,
    position: positioned > 0 ? (weight(a) + weight(b)) / positioned : null,
  };
}

const addComparison = (
  a: Comparison<SearchTotals>,
  b: Comparison<SearchTotals>,
): Comparison<SearchTotals> => ({
  current: addTotals(a.current, b.current),
  previous: addTotals(a.previous, b.previous),
});

export type ContentTraffic = Omit<PageMetrics, "page">;

const NO_TRAFFIC: ContentTraffic = {
  search: { current: EMPTY_TOTALS, previous: EMPTY_TOTALS },
  ai: { current: EMPTY_TOTALS, previous: EMPTY_TOTALS },
  discover: { current: EMPTY_TOTALS, previous: EMPTY_TOTALS },
};

export function trafficByPath(pages: readonly PageMetrics[]): Map<string, ContentTraffic> {
  const out = new Map<string, ContentTraffic>();
  for (const { page, ...traffic } of pages) {
    const key = pathKey(page);
    if (key === null) continue;
    const seen = out.get(key);
    out.set(
      key,
      seen
        ? {
            search: addComparison(seen.search, traffic.search),
            ai: addComparison(seen.ai, traffic.ai),
            discover: addComparison(seen.discover, traffic.discover),
          }
        : traffic,
    );
  }
  return out;
}

/* ── Kolejki pracy ───────────────────────────────────────────────────────── */

export const QUEUES = ["improve", "losing", "promote", "unseen", "fresh", "steady"] as const;
/**
 * Co zrobić z treścią, gdy znamy i ocenę, i ruch:
 * `improve` - ludzie ją widzą, a ma braki, `losing` - traci ruch,
 * `promote` - dobrze przygotowana, a mało widoczna, `unseen` - Google jej nie
 * pokazuje, `fresh` - za młoda na wnioski, `steady` - nic pilnego.
 */
export type Queue = (typeof QUEUES)[number];

export interface ContentResult {
  item: ContentItem;
  path: string;
  score: StoredScore | null;
  traffic: ContentTraffic;
  trend: Trend;
  queue: Queue;
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function contentResults(
  items: readonly ContentItem[],
  lang: AnalysisLang,
  scores: ReadonlyMap<string, StoredScore>,
  traffic: { byPath: ReadonlyMap<string, ContentTraffic>; period: DateRange } | null,
): ContentResult[] {
  const joined = items
    .filter((item) => hasLanguage(item, lang))
    .map((item) => {
      const path = contentPath(item, lang);
      return {
        item,
        path,
        score: scores.get(scoreKey(item, lang)) ?? null,
        traffic: traffic?.byPath.get(path) ?? NO_TRAFFIC,
      };
    });
  // „Dużo" i „mało" wyświetleń znaczy: w tym serwisie. Stały próg byłby za
  // wysoki dla młodej witryny i za niski dla dużej.
  const typical = median(
    joined.map((r) => r.traffic.search.current.impressions).filter((n) => n > 0),
  );
  return joined.map((row) => {
    const trend = trendOf(row.traffic.search);
    return {
      ...row,
      trend,
      queue: traffic ? queueOf(row, trend, typical, traffic.period) : "steady",
    };
  });
}

function queueOf(
  { item, score, traffic }: Pick<ContentResult, "item" | "score" | "traffic">,
  trend: Trend,
  typical: number,
  period: DateRange,
): Queue {
  const { impressions } = traffic.search.current;
  if (item.publishedAt && item.publishedAt.slice(0, 10) > period.startDate) return "fresh";
  if (impressions === 0) return "unseen";
  if (trend === "losing" || trend === "answeredAbove") return "losing";
  const value = score?.score ?? null;
  if (value === null) return "steady";
  if (value < GOOD_SCORE) return impressions >= typical ? "improve" : "steady";
  return impressions < typical ? "promote" : "steady";
}

/* ── Sprawdzenie oceny ruchem ────────────────────────────────────────────── */

/**
 * Treści, na których wolno sprawdzać ocenę: ta sama wersja przez cały okres
 * i dostępna dla Google. Świeżo zmieniona strona zbierała ruch jeszcze z poprzednią oceną.
 */
export function comparableForValidity(
  results: readonly ContentResult[],
  period: DateRange,
): ScoredTraffic[] {
  return results.flatMap(({ item, score, traffic }) => {
    if (!score || score.score === null || score.stale || item.noindex) return [];
    const changed = item.updatedAt.slice(0, 10) >= period.startDate;
    const young = !item.publishedAt || item.publishedAt.slice(0, 10) >= period.startDate;
    if (changed || young) return [];
    return [{ score: score.score, groups: score.groups, clicks: traffic.search.current.clicks }];
  });
}

/* ── Zaległe oceny ───────────────────────────────────────────────────────── */

/** Treści, których ocena w którymś języku nie istnieje albo się zestarzała. */
export function scoreBacklog<T extends ContentItem>(
  items: readonly T[],
  scores: ReadonlyMap<string, StoredScore>,
): Array<{ item: T; langs: AnalysisLang[] }> {
  return items.flatMap((item) => {
    const langs = (["pl", "en"] as const).filter((lang) => {
      if (!hasLanguage(item, lang)) return false;
      const stored = scores.get(scoreKey(item, lang));
      return !stored || stored.stale;
    });
    return langs.length > 0 ? [{ item, langs }] : [];
  });
}

/* ── Sortowanie tabeli ───────────────────────────────────────────────────── */

export const SORT_KEYS = ["score", "clicks", "impressions", "ai", "discover"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

const SORT_VALUE: Record<SortKey, (r: ContentResult) => number | null> = {
  score: (r) => r.score?.score ?? null,
  clicks: (r) => r.traffic.search.current.clicks,
  impressions: (r) => r.traffic.search.current.impressions,
  ai: (r) => r.traffic.ai.current.impressions,
  discover: (r) => r.traffic.discover.current.clicks,
};

/** Brak oceny idzie na koniec w obu kierunkach - nie jest ani najlepszy, ani najgorszy. */
export function sortResults(
  rows: readonly ContentResult[],
  key: SortKey,
  ascending: boolean,
): ContentResult[] {
  const value = SORT_VALUE[key];
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return ascending ? x - y : y - x;
  });
}
