// Data layer for the PUBLIC block views (Gutenberg-style engine).
//
// One react-query module replaces the per-component useEffect+setState+raw
// supabase forks that used to live inside src/components/blocks/*. Rules
// (mirroring the builder engine, see src/lib/builder/postListQuery.ts):
//   * queryKey derived ONLY from the block's content inputs (+ lang where the
//     result depends on it) - the SSR prefetch and the client render resolve
//     the identical cache entry, so hydration never refetches or flashes;
//   * consumed via useQuery - with the loader prefetch (prefetchBlockQueries)
//     the data is already in the cache during SSR, so crawlers receive the
//     rendered lists instead of skeletons;
//   * staleTime 2 min / gcTime 10 min - same freshness contract as builder
//     widgets.
import { queryOptions, type FetchQueryOptions, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { hasSsrQueryData } from "@/lib/ssr/homeSsrBudget";
import { newsletterInlineSettingsQueryOptions } from "@/hooks/useNewsletterSettings";
import { blocksInOrder, visibleBlocks } from "@/lib/blocks/nested";
import type { BlocksDoc } from "@/lib/blocks/types";
import type { PublicPoll } from "@/lib/community/publicQueries";
import { SPONSORED_LIST_COLS } from "@/lib/content/sponsored";
import { menuWithItemsQueryOptions } from "@/lib/menus/queries";
import { TAXONOMY_DIMS } from "@/lib/queries/archives";
import { postsNarrowedToTaxonomy, type TaxonomyNarrowing } from "@/lib/queries/taxonomyPivot";
import { SITE_TIME_ZONE } from "@/lib/i18n/format";
import type { PostParentPage } from "@/lib/routing/postHref";
import { readPostsWithParentPage } from "@/lib/routing/postParentPageRead";
import { eventDayKey, instantFromWallClock, wallClockInZone } from "@/lib/events/timezone";

const STALE_TIME = 2 * 60_000;
const GC_TIME = 10 * 60_000;

type Lang = "pl" | "en";

// ---------------------------------------------------------------------------
// Row shapes
// ---------------------------------------------------------------------------

export interface BlockPostRow {
  id: string;
  slug: string;
  title_pl: string | null;
  title_en: string | null;
  excerpt_pl: string | null;
  excerpt_en: string | null;
  cover_image_url: string | null;
  published_at: string | null;
  parent_page_id: string | null;
  /**
   * Strona-rodzic z osadzenia w tym samym `select` (zapytania listowe) - z niej
   * widok liczy adres kanoniczny karty (`postHref`). Brak pola albo `null`
   * (odczyt zapasowy, tryb `trending`, sąsiad wpisu) = `/post/<slug>`.
   */
  parent_page?: PostParentPage | null;
}

export interface TaxonomyItem {
  label: string;
  href: string;
  /** Liczba wpisów; brak = nieznana. */
  count?: number;
}

export interface TagRow {
  slug: string;
  name: string;
}

export interface NavCategoryRow {
  id: string;
  slug: string;
  name_pl: string | null;
  name_en: string | null;
}

export interface PostNeighbor {
  post: BlockPostRow;
  href: string;
}

/**
 * Kolumny wiersza wpisu w blokach - jedyny literał kolumn tej warstwy i zarazem
 * odczyt zapasowy list. Wariant z osadzeniem strony-rodzica dokleja
 * `readPostsWithParentPage` (`lib/routing/postParentPageRead.ts`).
 */
const POST_SELECT = `id, slug, title_pl, title_en, excerpt_pl, excerpt_en, cover_image_url, published_at, parent_page_id, ${SPONSORED_LIST_COLS}`;

/**
 * Id kategorii dla sluga. Trzy stany, bo trzy są potrzebne wołającym:
 *   * `null`      - pusty slug, czyli BRAK zawężenia,
 *   * `undefined` - slug nieznany, czyli wynik pusty BEZ pytania o wpisy,
 *   * string      - identyfikator kategorii do zawężenia w bazie.
 *
 * Odczyt sluga zostaje osobnym zapytaniem (zamiast dwuskokowego osadzenia
 * `post_categories!inner(categories!inner(slug))`) właśnie po to, żeby nieznany
 * slug nadal kończył się bez dotykania tabeli wpisów.
 */
async function categoryIdForSlug(categorySlug: string): Promise<string | null | undefined> {
  if (!categorySlug) return null;
  const { data: cat, error } = await supabase
    .from("categories")
    .select("id")
    .eq("slug", categorySlug)
    .maybeSingle();
  if (error) throw error;
  return cat?.id ?? undefined;
}

/**
 * Zapytanie o wpisy, zawężone do terminu taksonomii albo nie - jedno miejsce na
 * ten wybór. `columns: string` (nie literał): te same kolumny lecą w dwóch
 * wariantach, z osadzeniem strony-rodzica i bez - powód w `postListQuery.ts`.
 */
function postsQuery(narrowing: TaxonomyNarrowing | null, columns: string) {
  return narrowing === null
    ? supabase.from("posts").select(columns)
    : postsNarrowedToTaxonomy(columns, narrowing);
}

/**
 * Lista wpisów bloku: `refine` dokłada filtry, sortowanie i limit na zapytaniu
 * z `postsQuery`, a odczyt leci z osadzeniem strony-rodzica (adres kanoniczny
 * karty bez osobnego round-tripu po ścieżki).
 *
 * Błąd odczytu Z OSADZENIEM nie jest błędem bloku: leci to samo zapytanie bez
 * osadzenia i wiersze wracają bez `parent_page` (karty z adresem zapasowym
 * `/post/<slug>`). Błąd TEGO odczytu rzuca jak dotąd - blok wchodzi w stan
 * błędu, a nie udaje listy bez wpisów. `data: null` to nadal pusta lista.
 */
async function readBlockPosts(
  narrowing: TaxonomyNarrowing | null,
  refine: (
    query: ReturnType<typeof postsQuery>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<BlockPostRow[]> {
  const { data, error } = await readPostsWithParentPage(
    (columns: string) => refine(postsQuery(narrowing, columns)),
    POST_SELECT,
  );
  if (error) throw error;
  return (data ?? []) as BlockPostRow[];
}

// ---------------------------------------------------------------------------
// latest-posts
// ---------------------------------------------------------------------------

export interface LatestPostsInput {
  count: number;
  category: string;
}

export const latestPostsBlockQueryOptions = (input: LatestPostsInput) =>
  queryOptions({
    queryKey: ["public", "blocks", "latest-posts", input] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<BlockPostRow[]> => {
      const safeCount = Math.max(1, Math.min(50, input.count));
      const catId = await categoryIdForSlug(input.category);
      if (catId === undefined) return [];
      return readBlockPosts(catId === null ? null : { kind: "category", termIds: [catId] }, (q) =>
        q
          .eq("status", "published")
          .is("deleted_at", null)
          .order("published_at", { ascending: false })
          .limit(safeCount),
      );
    },
  });

// ---------------------------------------------------------------------------
// poll (osadzona ankieta Community)
// ---------------------------------------------------------------------------

export const pollBlockQueryOptions = (pollId: string) =>
  queryOptions({
    queryKey: ["public", "blocks", "poll", pollId] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<PublicPoll | null> => {
      // Tylko open/closed - draft nie może wyciec do treści publicznej.
      // Wyniki głosowania są per-user (anti-anchoring RPC) i dociągają się
      // wyłącznie na kliencie w PollBlockView; tu jest cacheowalna definicja.
      const { data, error } = await supabase
        .from("polls")
        .select("id, question_pl, question_en, options, status, ends_at")
        .eq("id", pollId)
        .in("status", ["open", "closed"])
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        ...data,
        options: Array.isArray(data.options)
          ? (data.options as Array<{ pl: string; en: string }>)
          : [],
      } as PublicPoll;
    },
  });

// ---------------------------------------------------------------------------
// taxonomy lists (categories / archives) + tags
// ---------------------------------------------------------------------------

export const blockCategoriesQueryOptions = (lang: Lang) =>
  queryOptions({
    queryKey: ["public", "blocks", "categories", lang] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<TaxonomyItem[]> => {
      const { data, error } = await supabase
        .from("categories")
        .select("slug, name_pl, name_en")
        .order(lang === "en" ? "name_en" : "name_pl");
      if (error) throw error;
      return (data ?? []).map((c) => ({
        label: (lang === "en" ? c.name_en : c.name_pl) || c.name_pl || c.name_en || c.slug,
        href: categoryHref(c.slug),
      }));
    },
  });

const categoryHref = (slug: string) => `/category/${slug}`;

/**
 * Ile opublikowanych wpisów ma każda kategoria (razem z podkategoriami), pod
 * adresem jej strony. Liczy ta sama funkcja, co filtry wyszukiwarki, a zapytanie
 * leci tylko wtedy, gdy redaktor włączył „Pokaż liczbę wpisów".
 */
export const categoryPostCountsQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "blocks", "category-post-counts"] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await supabase.rpc("search_facets", {});
      if (error) throw error;
      const taxonomies: readonly string[] = TAXONOMY_DIMS;
      return Object.fromEntries(
        (data ?? [])
          .filter((row) => taxonomies.includes(row.dim))
          .map((row) => [categoryHref(row.slug), Number(row.cnt)]),
      );
    },
  });

export const blockArchivesQueryOptions = (lang: Lang) =>
  queryOptions({
    queryKey: ["public", "blocks", "archives", lang] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<TaxonomyItem[]> => {
      const { data, error } = await supabase
        .from("posts")
        .select("published_at")
        .eq("status", "published")
        .is("deleted_at", null)
        .not("published_at", "is", null)
        .order("published_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      const grouped = new Map<string, number>();
      for (const r of data ?? []) {
        if (!r.published_at) continue;
        const d = new Date(r.published_at);
        if (!Number.isFinite(d.getTime())) continue;
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        grouped.set(key, (grouped.get(key) ?? 0) + 1);
      }
      const fmt = new Intl.DateTimeFormat(lang === "en" ? "en" : "pl", {
        year: "numeric",
        month: "long",
        timeZone: "UTC",
      });
      return [...grouped.entries()].map(([key, count]) => {
        const [y, mo] = key.split("-").map(Number);
        const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
        return {
          label: fmt.format(new Date(Date.UTC(y, mo - 1, 1))),
          href: `/search?from=${key}-01&to=${key}-${lastDay}&sort=newest`,
          count,
        };
      });
    },
  });

export const blockTagsQueryOptions = (limit: number) =>
  queryOptions({
    queryKey: ["public", "blocks", "tags", { limit }] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<TagRow[]> => {
      const { data, error } = await supabase
        .from("tags")
        .select("slug, name")
        .order("name")
        .limit(Math.max(1, Math.min(200, limit)));
      if (error) throw error;
      return data ?? [];
    },
  });

// ---------------------------------------------------------------------------
// navigation: wybrane menu serwisu, a bez niego kategorie
// ---------------------------------------------------------------------------

/**
 * Klucz menu wybranego w bloku; pusty = kategorie. „primary" to dawna wartość
 * domyślna bloku, która nigdy nie wskazywała menu.
 */
export const navigationMenuKey = (stored: string): string => (stored === "primary" ? "" : stored);

export const blockNavigationQueryOptions = () =>
  queryOptions({
    queryKey: ["public", "blocks", "navigation"] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<NavCategoryRow[]> => {
      const { data, error } = await supabase
        .from("categories")
        .select("id, slug, name_pl, name_en")
        .order("name_pl", { ascending: true })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });

// ---------------------------------------------------------------------------
// post-navigation-link (prev/next neighbor of the current post)
// ---------------------------------------------------------------------------

export interface PostNeighborInput {
  currentId: string;
  publishedAt: string;
  direction: "prev" | "next";
}

export const postNeighborQueryOptions = (input: PostNeighborInput) =>
  queryOptions({
    queryKey: ["public", "blocks", "post-neighbor", input] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<PostNeighbor | null> => {
      const next = input.direction === "next";
      let q = supabase
        .from("posts")
        .select(POST_SELECT)
        .eq("status", "published")
        .is("deleted_at", null)
        .neq("id", input.currentId)
        .order("published_at", { ascending: next })
        .limit(1);
      q = next ? q.gt("published_at", input.publishedAt) : q.lt("published_at", input.publishedAt);
      const { data, error } = await q;
      if (error) throw error;
      const row = (data ?? [])[0];
      if (!row) return null;
      if (row.parent_page_id) {
        const { data: path, error: pathError } = await supabase.rpc("page_full_path", {
          _page_id: row.parent_page_id,
        });
        if (pathError) throw pathError;
        return {
          post: row,
          href: `/${typeof path === "string" && path ? path : "blog"}/${row.slug}`,
        };
      }
      return { post: row, href: `/post/${row.slug}` };
    },
  });

// ---------------------------------------------------------------------------
// query-loop
// ---------------------------------------------------------------------------

export interface QueryLoopInput {
  categorySlug: string;
  limit: number;
  orderBy: "date" | "title";
  lang: Lang;
}

export const queryLoopBlockQueryOptions = (input: QueryLoopInput) =>
  queryOptions({
    queryKey: ["public", "blocks", "query-loop", input] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<BlockPostRow[]> => {
      const catId = await categoryIdForSlug(input.categorySlug);
      if (catId === undefined) return [];
      return readBlockPosts(
        catId === null ? null : { kind: "category", termIds: [catId] },
        (query) => {
          const base = query
            .eq("status", "published")
            .is("deleted_at", null)
            .limit(Math.max(1, Math.min(24, input.limit)));
          return input.orderBy === "title"
            ? base.order(input.lang === "en" ? "title_en" : "title_pl", { ascending: true })
            : base.order("published_at", { ascending: false });
        },
      );
    },
  });

// ---------------------------------------------------------------------------
// related-posts (current-post context driven)
// ---------------------------------------------------------------------------

export interface RelatedPostsInput {
  currentId: string | null;
  strategy: "category" | "tag" | "author" | "latest";
  categorySlugs: readonly string[];
  tagSlugs: readonly string[];
  authorId: string | null;
  limit: number;
}

export const relatedPostsBlockQueryOptions = (input: RelatedPostsInput) =>
  queryOptions({
    queryKey: ["public", "blocks", "related", input] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<BlockPostRow[]> => {
      const cap = Math.max(1, Math.min(12, input.limit));
      // Zawężenie niesie identyfikatory TERMINÓW - kategorii albo tagów
      // wybranych w widżecie. Ich liczba jest ograniczona konfiguracją bloku,
      // a nie liczbą wpisów, więc lista w `.in(...)` przestaje rosnąć z danymi.
      let narrowing: TaxonomyNarrowing | null = null;

      if (input.strategy === "category" && input.categorySlugs.length > 0) {
        const { data: cats, error } = await supabase
          .from("categories")
          .select("id")
          .in("slug", [...input.categorySlugs]);
        if (error) throw error;
        narrowing = { kind: "category", termIds: (cats ?? []).map((r) => r.id) };
      } else if (input.strategy === "tag" && input.tagSlugs.length > 0) {
        const { data: tags, error } = await supabase
          .from("tags")
          .select("id")
          .in("slug", [...input.tagSlugs]);
        if (error) throw error;
        narrowing = { kind: "tag", termIds: (tags ?? []).map((r) => r.id) };
      }
      if (narrowing !== null && narrowing.termIds.length === 0) return [];

      return readBlockPosts(narrowing, (query) => {
        let q = query
          .eq("status", "published")
          .is("deleted_at", null)
          .order("published_at", { ascending: false })
          .limit(cap);
        if (input.currentId) q = q.neq("id", input.currentId);
        if (input.strategy === "author" && input.authorId) q = q.eq("author_id", input.authorId);
        return q;
      });
    },
  });

// ---------------------------------------------------------------------------
// author-bio (published posts count badge)
// ---------------------------------------------------------------------------

export const authorPostsCountQueryOptions = (authorId: string) =>
  queryOptions({
    queryKey: ["public", "blocks", "author-posts-count", authorId] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<number> => {
      const { count, error } = await supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("author_id", authorId)
        .eq("status", "published")
        .is("deleted_at", null);
      if (error) throw error;
      return typeof count === "number" ? count : 0;
    },
  });

// ---------------------------------------------------------------------------
// author-bio (fetch author profile when block explicitly overrides ctx)
// ---------------------------------------------------------------------------

export interface AuthorProfileRow {
  id: string;
  slug: string | null;
  display_name: string | null;
  avatar_url: string | null;
  bio_pl: string | null;
  bio_en: string | null;
  job_title: string | null;
  twitter_url: string | null;
  linkedin_url: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  spotify_url: string | null;
  website_url: string | null;
}

// contact_email is intentionally NOT selected: it is PII scoped to owner/staff
// (see migration revoking anon SELECT on that column). Public author-bio blocks
// expose only non-sensitive fields.
const AUTHOR_PROFILE_SELECT =
  "id, slug, display_name, avatar_url, bio_pl, bio_en, job_title, twitter_url, linkedin_url, facebook_url, instagram_url, spotify_url, website_url";

export const authorProfileByIdQueryOptions = (authorId: string) =>
  queryOptions({
    queryKey: ["public", "blocks", "author-profile", authorId] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<AuthorProfileRow | null> => {
      const { data, error } = await supabase
        .from("profiles_public")
        .select(AUTHOR_PROFILE_SELECT)
        .eq("id", authorId)
        .maybeSingle();
      if (error) throw error;
      return (data as AuthorProfileRow | null) ?? null;
    },
  });

// ---------------------------------------------------------------------------
// more-posts (latest / trending / same category as current post)
// ---------------------------------------------------------------------------

export interface MorePostsInput {
  strategy: "latest" | "trending" | "category";
  limit: number;
  categorySlug: string | null;
}

export const morePostsBlockQueryOptions = (input: MorePostsInput) =>
  queryOptions({
    queryKey: ["public", "blocks", "more-posts", input] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    queryFn: async (): Promise<BlockPostRow[]> => {
      const lim = Math.min(Math.max(input.limit, 2), 12);
      if (input.strategy === "trending") {
        const { data, error } = await supabase.rpc("trending_posts", {
          _days: 7,
          _limit: lim + 1,
        });
        if (error) throw error;
        // Funkcja SQL oddaje tylko `parent_page_id` (bez sluga strony), więc
        // wiersz nie niesie `parent_page` i karta zostaje przy `/post/<slug>`.
        return (data ?? []).map((p) => ({
          id: p.id,
          slug: p.slug,
          title_pl: p.title_pl,
          title_en: p.title_en,
          excerpt_pl: null,
          excerpt_en: null,
          cover_image_url: p.cover_image_url,
          published_at: p.published_at,
          parent_page_id: p.parent_page_id,
        }));
      }
      const catId =
        input.strategy === "category" && input.categorySlug
          ? await categoryIdForSlug(input.categorySlug)
          : null;
      if (input.strategy === "category" && (catId === null || catId === undefined)) return [];
      return readBlockPosts(
        catId === null || catId === undefined ? null : { kind: "category", termIds: [catId] },
        (q) =>
          q
            .eq("status", "published")
            .is("deleted_at", null)
            .order("published_at", { ascending: false })
            .limit(lim + 1),
      );
    },
  });

// ---------------------------------------------------------------------------
// calendar (published days of a month)
// ---------------------------------------------------------------------------
// MIESIĄC I DZIEŃ SĄ WARSZAWSKIE, NIE MASZYNOWE. Strona wpisu datuje
// publikację w strefie redakcji (`SITE_TIME_ZONE`), a `new Date(rok, mies, 1)`
// i `getDate()` liczą w strefie procesu: na Workers UTC, w przeglądarce strefa
// czytelnika. Wpis z 01:30 1 kwietnia (Warszawa) wypadał wtedy z okna
// kwietnia i zapalał 31 marca, a SSR i klient liczyły różne okna i różny
// „bieżący miesiąc". Granice, dzień w siatce i miesiąc domyślny idą więc przez
// wspólne helpery strefy (`lib/events/timezone.ts`) z `SITE_TIME_ZONE`.

export interface CalendarInput {
  year: number;
  month: number;
}

const pad = (value: number, size = 2): string => String(value).padStart(size, "0");

/** Północ 1. dnia miesiąca w strefie serwisu, jako chwila ISO. */
function siteMonthStart(year: number, month: number): string {
  const wall = `${pad(year, 4)}-${pad(month)}-01T00:00`;
  // Północ zawsze istnieje w Warszawie (zmiana czasu jest o 02:00/03:00), więc
  // gałąź ratunkowa w UTC jest tylko bezpiecznikiem na rok spoza zakresu `Date`.
  return (
    instantFromWallClock(wall, SITE_TIME_ZONE)?.iso ??
    new Date(Date.UTC(year, month - 1, 1)).toISOString()
  );
}

/** Okno `[start, end)` miesiąca w strefie serwisu - granice zapytania kalendarza. */
function siteMonthWindow(input: CalendarInput): { start: string; end: string } {
  const next =
    input.month === 12 ? { year: input.year + 1, month: 1 } : { ...input, month: input.month + 1 };
  return {
    start: siteMonthStart(input.year, input.month),
    end: siteMonthStart(next.year, next.month),
  };
}

/**
 * Dzień miesiąca (1-31), w którym wpis wyszedł - w strefie serwisu, tak jak
 * datuje go strona wpisu - albo `null`, gdy chwila leży poza miesiącem
 * `target` albo jest nieczytelna. Klucz doby (YYYY-MM-DD) to początek zegara
 * `wallClockInZone`, a nie `eventDayKey`: zapytanie kalendarza woła to dla
 * każdego z do 500 wierszy (`calendarFirstPostPerDay`), a `eventDayKey` buduje
 * nowy `Intl.DateTimeFormat` przy każdym wywołaniu (setki ms CPU na render
 * SSR). Formater zegara jest buforowany per strefa; doba wychodzi ta sama.
 */
export function calendarPublishedDay(publishedAt: string, target: CalendarInput): number | null {
  const key = wallClockInZone(publishedAt, SITE_TIME_ZONE).slice(0, 10);
  if (!key.startsWith(`${pad(target.year, 4)}-${pad(target.month)}-`)) return null;
  return Number(key.slice(8, 10));
}

/**
 * Wpis, który linkuje dzień siatki: PIERWSZY wiersz danej doby w kolejności
 * `rows` (zapytanie sortuje rosnąco, więc najwcześniejsza publikacja dnia),
 * kluczem dzień 1-31 miesiąca `target`. Wiersz spoza miesiąca albo z
 * nieczytelną datą odpada (`calendarPublishedDay` = `null`). Kolejność mapy to
 * kolejność pierwszych wystąpień.
 *
 * JEDNA reguła dla zapytania i widoku: zapytanie przycina nią wiersze, zanim
 * trafią do cache'u (a z nim do stanu odwodnionego w HTML), a `CalendarView`
 * bierze z niej adres dnia - także z wierszy, których nikt nie przyciął
 * (stan odwodniony sprzed tej zmiany, atrapy testów), z tym samym wynikiem.
 */
export function calendarFirstPostPerDay<T extends { published_at: string }>(
  rows: readonly T[],
  target: CalendarInput,
): Map<number, T> {
  const byDay = new Map<number, T>();
  for (const row of rows) {
    const day = calendarPublishedDay(row.published_at, target);
    if (day !== null && !byDay.has(day)) byDay.set(day, row);
  }
  return byDay;
}

/**
 * Wiersz kalendarza. `parent_page` - strona-rodzic z osadzenia w tym samym
 * `select`; z niej widok liczy adres dnia (`postHref`). Brak pola albo `null`
 * (odczyt zapasowy, rodzic zagnieżdżony albo niewidoczny) = `/post/<slug>`.
 */
export interface CalendarPostRow {
  slug: string;
  published_at: string;
  parent_page?: PostParentPage | null;
}

export const calendarBlockQueryOptions = (input: CalendarInput) =>
  queryOptions({
    queryKey: ["public", "blocks", "calendar", input] as const,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    // Osadzenie strony-rodzica jak w listach bloków (`readBlockPosts`): dzień
    // linkuje adresem kanonicznym zamiast `/post/<slug>` (301 i dwa odczyty
    // bazy na kliknięcie, a `AppLink` płaci je już przy najechaniu). Błąd
    // odczytu z osadzeniem powtarza ten sam odczyt bez niego; błąd TEGO
    // odczytu rzuca jak dotąd. `parent_page` zostaje w wierszu, bo zapytanie
    // rozgrzewa SSR - serwer i przeglądarka liczą adres z tego samego wiersza.
    //
    // CACHE NIESIE NAJWYŻEJ JEDEN WIERSZ NA DZIEŃ. Siatka linkuje dzień
    // pierwszym wpisem doby i nie czyta nic więcej, a wszystko, co zwraca ten
    // `queryFn`, jedzie w stanie odwodnionym w HTML. Miesiąc 120 wpisów to
    // było 120 wierszy z `parent_page` (ok. 16 KB surowego JSON-u przy slugach
    // ok. 35 znaków), przy suficie 500 - ok. 67 KB; po przycięciu zostaje do
    // 31 wierszy (ok. 4 KB).
    // Przycina `calendarFirstPostPerDay`, ta sama reguła, którą widok wybiera
    // wpis dnia, więc siatka i adresy są te same co z pełnej listy.
    queryFn: async (): Promise<CalendarPostRow[]> => {
      const { start, end } = siteMonthWindow(input);
      const { data, error } = await readPostsWithParentPage(
        (columns: string) =>
          supabase
            .from("posts")
            .select(columns)
            .eq("status", "published")
            .is("deleted_at", null)
            .gte("published_at", start)
            .lt("published_at", end)
            .order("published_at", { ascending: true })
            .limit(500),
        "slug, published_at",
      );
      if (error) throw error;
      const published = ((data ?? []) as unknown as CalendarPostRow[]).filter(
        (r) => !!r.published_at,
      );
      return [...calendarFirstPostPerDay(published, input).values()];
    },
  });

/** Resolve the month a `calendar` block targets ("YYYY-MM" or current). */
export function calendarTarget(month: string): CalendarInput {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  // Miesiąc spoza 1-12 to też niepoprawne ustawienie - inaczej okno zapytania
  // i siatka przewijałyby się na inny rok, a dni nie trafiałyby w żaden klucz.
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    return { year: Number(m[1]), month: Number(m[2]) };
  }
  // Bieżący miesiąc W STREFIE SERWISU: SSR i klient muszą trafić w ten sam
  // klucz zapytania także w godzinach, gdy w UTC trwa jeszcze poprzedni miesiąc.
  const today = eventDayKey(new Date().toISOString(), SITE_TIME_ZONE);
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

// ---------------------------------------------------------------------------
// live-blog (post-scoped realtime entries)
// ---------------------------------------------------------------------------
// The live-blog block keeps an open realtime channel (postgres_changes) that
// setQueryData-merges pushes into THIS cache entry, so the SSR-warmed key and
// the client key must resolve 1:1 - both go through this single queryOptions.

export interface LiveBlogEntryRow {
  id: string;
  post_id: string;
  block_id: string;
  lang: Lang;
  title: string | null;
  body_html: string;
  pinned: boolean;
  occurred_at: string;
}

export interface LiveBlogEntriesInput {
  postId: string;
  blockId: string;
  lang: Lang;
  reverseChronological: boolean;
}

const LIVE_BLOG_SELECT = "id, post_id, block_id, lang, title, body_html, pinned, occurred_at";

export const liveBlogEntriesBlockQueryOptions = (input: LiveBlogEntriesInput) =>
  queryOptions({
    queryKey: ["public", "blocks", "liveblog", input] as const,
    // Live coverage moves fast - keep the block's original 30s freshness window
    // rather than the 2 min contract the static block widgets use.
    staleTime: 30_000,
    gcTime: GC_TIME,
    queryFn: async (): Promise<LiveBlogEntryRow[]> => {
      const { data, error } = await supabase
        .from("live_blog_entries")
        .select(LIVE_BLOG_SELECT)
        .eq("post_id", input.postId)
        .eq("block_id", input.blockId)
        .eq("lang", input.lang)
        .order("occurred_at", { ascending: !input.reverseChronological })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as LiveBlogEntryRow[];
    },
  });

// ---------------------------------------------------------------------------
// SSR prefetch - the piece that makes the blocks engine crawler-complete.
// ---------------------------------------------------------------------------

export interface BlocksPrefetchCtx {
  /** Current post id (posts only) - drives neighbor/related/more-posts. */
  postId?: string | null;
  publishedAt?: string | null;
  authorId?: string | null;
  categorySlugs?: readonly string[];
  tagSlugs?: readonly string[];
}

function num(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function str(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

/** Union of every block data query - keeps prefetch/type-widening in one place. */
export type BlockDataQuery =
  | ReturnType<typeof latestPostsBlockQueryOptions>
  | ReturnType<typeof blockCategoriesQueryOptions>
  | ReturnType<typeof categoryPostCountsQueryOptions>
  | ReturnType<typeof blockArchivesQueryOptions>
  | ReturnType<typeof blockTagsQueryOptions>
  | ReturnType<typeof blockNavigationQueryOptions>
  | ReturnType<typeof menuWithItemsQueryOptions>
  | ReturnType<typeof newsletterInlineSettingsQueryOptions>
  | ReturnType<typeof authorProfileByIdQueryOptions>
  | ReturnType<typeof postNeighborQueryOptions>
  | ReturnType<typeof queryLoopBlockQueryOptions>
  | ReturnType<typeof relatedPostsBlockQueryOptions>
  | ReturnType<typeof authorPostsCountQueryOptions>
  | ReturnType<typeof morePostsBlockQueryOptions>
  | ReturnType<typeof calendarBlockQueryOptions>
  | ReturnType<typeof liveBlogEntriesBlockQueryOptions>
  | ReturnType<typeof pollBlockQueryOptions>;

/**
 * Warm one block query. Same widening trade as the builder's
 * prefetchBuilderSectionQuery: the union has no single generic instantiation
 * for prefetchQuery, and only the runtime-intact queryKey/queryFn/staleTime
 * drive a prefetch, so the base FetchQueryOptions shape is sound here.
 */
function prefetchBlockDataQuery(queryClient: QueryClient, options: BlockDataQuery): Promise<void> {
  return queryClient.prefetchQuery(options as FetchQueryOptions);
}

/**
 * Map a blocks document to the query list its data-driven views will run,
 * mirroring the props BlocksRenderer derives from block.data 1:1 (same
 * inputs -> same queryKey -> the SSR cache is hit on render).
 */
export function blockQueryOptionsList(
  doc: BlocksDoc,
  lang: Lang,
  ctx: BlocksPrefetchCtx = {},
): BlockDataQuery[] {
  const list: BlockDataQuery[] = [];
  // Z dziećmi kontenerów i bez ukrytych - dokładnie te bloki, które strona rysuje.
  for (const block of blocksInOrder(visibleBlocks(doc.blocks))) {
    switch (block.type) {
      case "latest-posts":
        list.push(
          latestPostsBlockQueryOptions({
            count: Math.max(1, Math.min(50, num(block.data.count, 5))),
            category: str(block.data.category, ""),
          }),
        );
        break;
      case "categories-list":
        list.push(blockCategoriesQueryOptions(lang));
        if (block.data.showCount === true) list.push(categoryPostCountsQueryOptions());
        break;
      case "archives":
        list.push(blockArchivesQueryOptions(lang));
        break;
      case "tag-cloud":
        list.push(blockTagsQueryOptions(num(block.data.count, 30)));
        break;
      case "navigation": {
        const menuKey = navigationMenuKey(str(block.data.menuKey, ""));
        list.push(menuKey ? menuWithItemsQueryOptions(menuKey) : blockNavigationQueryOptions());
        break;
      }
      case "newsletter":
        list.push(newsletterInlineSettingsQueryOptions());
        break;
      case "calendar":
        list.push(calendarBlockQueryOptions(calendarTarget(str(block.data.month, ""))));
        break;
      case "poll": {
        const pollId = str(block.data.pollId, "");
        if (pollId) list.push(pollBlockQueryOptions(pollId));
        break;
      }
      case "post-navigation-link": {
        if (ctx.postId && ctx.publishedAt) {
          const direction = str(block.data.direction, "next") === "prev" ? "prev" : "next";
          list.push(
            postNeighborQueryOptions({
              currentId: ctx.postId,
              publishedAt: ctx.publishedAt,
              direction,
            }),
          );
        }
        break;
      }
      case "query-loop": {
        const orderBy = str(block.data.orderBy, "date") === "title" ? "title" : "date";
        list.push(
          queryLoopBlockQueryOptions({
            categorySlug: str(block.data.categorySlug, ""),
            limit: num(block.data.limit, 6),
            orderBy,
            lang,
          }),
        );
        break;
      }
      case "related-posts": {
        const s = str(block.data.strategy, "category");
        const strategy: RelatedPostsInput["strategy"] =
          s === "tag" ? "tag" : s === "author" ? "author" : s === "latest" ? "latest" : "category";
        list.push(
          relatedPostsBlockQueryOptions({
            currentId: ctx.postId ?? null,
            strategy,
            categorySlugs: ctx.categorySlugs ?? [],
            tagSlugs: ctx.tagSlugs ?? [],
            authorId: ctx.authorId ?? null,
            limit: num(block.data.limit, 3),
          }),
        );
        break;
      }
      case "author-bio": {
        if (block.data.authorSource === "inline") break;
        const chosen = str(block.data.authorId, "");
        const authorId = chosen || ctx.authorId;
        if (chosen) list.push(authorProfileByIdQueryOptions(chosen));
        if (authorId && block.data.showPostsCount !== false) {
          list.push(authorPostsCountQueryOptions(authorId));
        }
        break;
      }
      case "liveblog":
        // Post-scoped: only warm when we render inside a post (mirrors the
        // renderer, which returns null for a liveblog block without a postId).
        if (ctx.postId) {
          list.push(
            liveBlogEntriesBlockQueryOptions({
              postId: ctx.postId,
              blockId: block.id,
              lang,
              reverseChronological: block.data.reverseChronological !== false,
            }),
          );
        }
        break;
      case "more-posts": {
        const s = str(block.data.strategy, "latest");
        const strategy: MorePostsInput["strategy"] =
          s === "trending" ? "trending" : s === "category" ? "category" : "latest";
        list.push(
          morePostsBlockQueryOptions({
            strategy,
            limit: num(block.data.limit, 4),
            categorySlug: strategy === "category" ? (ctx.categorySlugs?.[0] ?? null) : null,
          }),
        );
        break;
      }
      default:
        break;
    }
  }
  return list;
}

/**
 * Warm every data query a blocks document renders. Prefetch errors resolve
 * (never reject) so a single failing block cannot fail the SSR loader; the
 * affected view just falls back to its client fetch.
 */
/**
 * Wynik rozgrzewki zapytań silnika bloków.
 *
 * PO CO SYGNAŁ (defekt P1 z recenzji PR #357). `Promise.allSettled` niżej
 * POCHŁANIA awarie pojedynczych bloków z premedytacją - jeden zepsuty blok nie
 * ma prawa wywrócić całej rozgrzewki - a `prefetchQuery` i tak nigdy nie
 * odrzuca. Ta funkcja rozstrzygała się więc ZAWSZE sukcesem, także wtedy, gdy
 * nie dowiozła ani jednego wiersza. Wołający, który czytał degradację
 * z odrzucenia, nie widział NICZEGO - i render bez treści bloków szedł
 * z nagłówkiem wspólnego cache'u.
 *
 * `degraded` mówi to, co trzeba wiedzieć przy decyzji o `Cache-Control`:
 * czy KAŻDE zapytanie z listy wylądowało świeżym sukcesem. Predykat jest ten
 * sam co w korzeniu (`hasSsrQueryData`), więc zasiew fallbackowy
 * (`dataUpdatedAt === 0`) liczy się jako degradacja.
 */
export interface BlocksPrefetchResult {
  readonly degraded: boolean;
}

export async function prefetchBlockQueries(
  queryClient: QueryClient,
  doc: BlocksDoc,
  lang: Lang,
  ctx: BlocksPrefetchCtx = {},
): Promise<BlocksPrefetchResult> {
  const options = blockQueryOptionsList(doc, lang, ctx);
  if (options.length === 0) return { degraded: false };
  await Promise.allSettled(options.map((opts) => prefetchBlockDataQuery(queryClient, opts)));
  return {
    degraded: options.some((opts) => !hasSsrQueryData(queryClient, opts.queryKey)),
  };
}
