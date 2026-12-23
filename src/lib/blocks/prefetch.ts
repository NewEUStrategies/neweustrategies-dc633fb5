// Rozgrzewka danych bloków na serwerze: z dokumentu wynika lista zapytań, które
// zadadzą jego widoki - te same wejścia, ten sam klucz, więc robot i czytelnik
// dostają gotowy HTML. Same zapytania są w `lib/queries/blocks`.
import type { FetchQueryOptions, QueryClient } from "@tanstack/react-query";
import { newsletterInlineSettingsQueryOptions } from "@/hooks/useNewsletterSettings";
import { menuWithItemsQueryOptions } from "@/lib/menus/queries";
import {
  authorPostsCountQueryOptions,
  authorProfileByIdQueryOptions,
  blockArchivesQueryOptions,
  blockCategoriesQueryOptions,
  blockNavigationQueryOptions,
  blockTagsQueryOptions,
  calendarBlockQueryOptions,
  calendarTarget,
  categoryPostCountsQueryOptions,
  latestPostsBlockQueryOptions,
  liveBlogEntriesBlockQueryOptions,
  morePostsBlockQueryOptions,
  navigationMenuKey,
  pollBlockQueryOptions,
  postNeighborQueryOptions,
  queryLoopBlockQueryOptions,
  relatedPostsBlockQueryOptions,
  type MorePostsInput,
  type RelatedPostsInput,
} from "@/lib/queries/blocks";
import { hasSsrQueryData } from "@/lib/ssr/homeSsrBudget";
import { blocksInOrder, visibleBlocks } from "./nested";
import type { BlocksDoc } from "./types";

type Lang = "pl" | "en";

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

/**
 * Warm every data query a blocks document renders. Prefetch errors resolve
 * (never reject) so a single failing block cannot fail the SSR loader; the
 * affected view just falls back to its client fetch.
 */
export async function prefetchBlockQueries(
  queryClient: QueryClient,
  doc: BlocksDoc,
  lang: Lang,
  ctx: BlocksPrefetchCtx = {},
): Promise<BlocksPrefetchResult> {
  const options = blockQueryOptionsList(doc, lang, ctx);
  if (options.length === 0) return { degraded: false };
  await Promise.allSettled(options.map((opts) => prefetchBlockDataQuery(queryClient, opts)));
  // Nawigacja z kluczem, pod którym nie ma menu, pokazuje kategorie - a to widać dopiero po odpowiedzi.
  const missing = (opts: BlockDataQuery) =>
    opts.queryKey[0] === "menu-with-items" && queryClient.getQueryData(opts.queryKey) === null;
  if (options.some(missing)) {
    await prefetchBlockDataQuery(queryClient, blockNavigationQueryOptions());
  }
  return {
    degraded: options.some((opts) => !hasSsrQueryData(queryClient, opts.queryKey)),
  };
}
