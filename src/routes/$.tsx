// Universal public resolver. Handles:
//   /<page-slug>
//   /<parent>/<child>/...
//   /<page-path>/<post-slug>
// Static routes (/, /blog, /login, /post/$slug, /admin/*, /api/*) match first.
import { createFileRoute, notFound, redirect, useRouter } from "@tanstack/react-router";
import { isServer } from "@tanstack/router-core/isServer";
import { supabase } from "@/integrations/supabase/client";
import { useSuspenseQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
// Header/Footer are owned by SiteChrome (mounted in __root.tsx) so they
// persist across navigations - never re-import them here.
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { errorCopy } from "@/lib/errorCopy";
import { excerptToLead } from "@/lib/text/excerptToLead";
import { bodyStartText } from "@/lib/text/bodyStartText";
import { PublicNotFound } from "@/components/molecules/PublicNotFound";
import { type CurrentPostCtx } from "@/lib/content-model/postContext";
import { preferCanonicalBio } from "@/lib/profile/canonicalBio";
import { ContentRenderer } from "@/components/content/ContentRenderer";
import { prepareContentForRender } from "@/lib/content/prepareContent";
import type { BlocksDoc, LocalizedBlocks } from "@/lib/blocks/types";
import { parseBuilderDoc } from "@/lib/builder/parse";
import { builderDocHasTopHeading } from "@/lib/builder/headings";
import { BuilderPageShell } from "@/components/pages/BuilderPageShell";
import { FloatingShareBar } from "@/components/share/FloatingShareBar";
import { PostSidebarRenderer } from "@/components/post/PostSidebarRenderer";
import { AutoLoadNextPost } from "@/components/post/AutoLoadNextPost";
import { CustomMetaList } from "@/components/post/CustomMetaList";
import { PostOverlayMeta } from "@/components/post/PostOverlayMeta";
import { CategoryBadges } from "@/components/post/CategoryBadges";
import { SponsoredDisclosure } from "@/components/post/SponsoredDisclosure";
import { SponsoredBadge } from "@/components/post/SponsoredBadge";
import { PostOrganizationCard } from "@/components/post/PostOrganizationCard";
import { articleJsonLdType, resolveDisclosure } from "@/lib/content/sponsored";
import { PostCategoryArchive } from "@/components/post/PostCategoryArchive";
import { relatedPostsConfigQueryOptions } from "@/lib/queries/relatedPostsConfig";
import { archiveListingQueryOptions } from "@/lib/queries/archiveListing";
// Z LEKKIEGO modułu konfiguracji, nie z `lib/relatedPosts`: trasa potrzebuje
// tylko scalonej konfiguracji, a tamten moduł dociąga silnik scoringu do
// chunku wejściowego (patrz nagłówek `relatedPosts/config.ts`).
import { mergeRelatedConfig, type RelatedPostsOverride } from "@/lib/relatedPosts/config";
import { useRecordPostView } from "@/hooks/useRecordPostView";
import { useMetaViewContent } from "@/hooks/useMetaPixelSignals";
import { ContactForm } from "@/components/pages/ContactForm";
import { ArchiveListing } from "@/components/pages/ArchiveListing";
import { findPageTemplate } from "@/lib/pageTemplates";
import { PAGE_FULL_MAX_WIDTH, pageCappedMaxWidth } from "@/lib/layout/pageWidth";
import { useQuery } from "@tanstack/react-query";
import { listCustomMetaDefs } from "@/lib/customMeta";
import { FootnotesList, FootnoteTooltips } from "@/components/Footnotes";
import { buildBreadcrumbs, type BreadcrumbItem } from "@/lib/breadcrumbs";
import { excerptForReadingTime, resolveReadMinutes } from "@/lib/readingTime";
import { useReadingTimeSettings } from "@/hooks/useReadingTimeSettings";
import { useUnlockedContent } from "@/hooks/useUnlockedContent";
import { usePasswordUnlock } from "@/hooks/usePasswordUnlock";
import {
  isGatedMode,
  hasRenderableBody,
  shouldShowPaywall,
  pickBody,
  type BodyParts,
} from "@/lib/access/gating";
import {
  meterCounterVisible,
  meteringApplies,
  useMeteredAccess,
  useMeteringSettings,
} from "@/lib/access/metering";
import { MeterBanner } from "@/components/molecules/MeterBanner";
import { useGiftCodeFromUrl, useGiftRedemption } from "@/lib/gifting/hooks";
import { giftBannerVariant } from "@/lib/gifting/model";
import { GiftArticleButton } from "@/components/gifting/GiftArticleButton";
import { GiftBanner } from "@/components/gifting/GiftBanner";
import { GooglePreferredSourceBadge } from "@/components/seo/GooglePreferredSourceBadge";
import { useAuth } from "@/hooks/useAuth";
import { getRequestUrl, isSearchCrawlerRequest } from "@/lib/seo/request";
import { publicFacingOrigin } from "@/lib/http/host";
import {
  buildContentHead,
  buildArticleJsonLd,
  imagePreloadLinkHeaderValue,
  splitUrl,
  absoluteUrl,
  SITE_NAME,
  type ImagePreloadInput,
} from "@/lib/seo/meta";
import { builderContentHeroPreloads, lcpPreloadLinkHeaderValue } from "@/lib/builder/heroImage";
import { usePreloadLcpImages } from "@/lib/builder/aboveFold";
import { isSsrRequest } from "@/lib/ssr/isSsrRequest";
import { rememberHeroPreloads, useHeroPreloads } from "@/lib/builder/heroPreloadStore";
import { citationMetaTags } from "@/lib/seo/citations";
import type { CitationAuthor } from "@/lib/citations/format";
import { CitationBox } from "@/components/post/CitationBox";
import { PrintBriefHeader } from "@/components/post/PrintBriefHeader";
import { QuoteShareBar } from "@/components/post/QuoteShareBar";
import { PostChangelog } from "@/components/post/PostChangelog";
import { PostFeedback } from "@/components/post/PostFeedback";
import { PostSeriesNav } from "@/components/post/PostSeriesNav";
import { GlossaryHighlighter } from "@/components/post/GlossaryHighlighter";
import {
  applyTitleSuffix,
  resolveRobotsMeta,
  resolveSeoText,
  resolveSocialImage,
  seoCanonicalOverride,
  socialImageIsGeneratedCard,
  type SeoFieldsRow,
} from "@/lib/seo/fields";
import { breadcrumbListJsonLd, safeJsonLd } from "@/lib/seo/jsonld";
import { effectiveTitleSuffix, parseSeoSettings } from "@/lib/seo/settings";
import { isTestContentTrail } from "@/lib/seo/testContent";
import { isUtilityPageSlug } from "@/lib/seo/utilityPages";
import { siteSettingsQueryOptions } from "@/lib/useSiteSetting";
import { buildImageSrcSet } from "@/lib/cropSizes";
import { activeLang } from "@/lib/seo/head";
import { Paywall } from "@/components/Paywall";
import { PostLayoutRenderer } from "@/components/PostLayoutRenderer";
import { PostFooterBars } from "@/components/PostFooterBars";
import { CommentsSection } from "@/components/comments/CommentsSection";
import { PostClubDiscussionSlot } from "@/components/post/PostClubDiscussionSlot";
import { useClubsModule } from "@/lib/clubs/useClubsModule";
import { PostContentStyle } from "@/components/PostContentStyle";
import { QuickViewInfoBar } from "@/components/post/QuickViewInfoBar";
import { SidebarListenCard } from "@/components/audio/SidebarListenCard";
// The bottom newsletter is optional; keep its code outside the static page graph.
const NewsletterForm = lazy(() =>
  import("@/components/NewsletterForm").then((m) => ({ default: m.NewsletterForm })),
);
import { KeyTakeaways } from "@/components/molecules/KeyTakeaways";
import { resolveTakeaways } from "@/lib/keyTakeaways/resolve";
// PostListenBar zastąpiony przez SidebarListenCard + GlobalAudioBar.
// Rekomendacje stoją POD treścią i renderują się warunkowo, więc nie są
// potrzebne do pierwszego malowania. Statyczny import trzymał cały ich podgraf
// - komponent, warstwę zapytań i silnik scoringu - w CHUNKU WEJŚCIOWYM, a
// bramka `check:bundle` mierzy największy POJEDYNCZY plik i `index-*.js` stoi
// tuż pod progiem 280 KB.
//
// To działa TYLKO w parze z rozdziałem `relatedPosts/config.ts`: leniwy import
// wyprowadza `RelatedPosts` i warstwę zapytań, a rozdział sprawia, że
// `mergeRelatedConfig` (którego trasa potrzebuje statycznie) nie wciąga silnika
// z powrotem. Zmierzone osobno, każda z tych zmian daje ZERO - dopiero razem
// zdejmują algorytm z chunku wejściowego.
//
// OBA wejścia muszą być leniwe: `RelatedPostsAfterParagraph` importuje
// `RelatedPosts` statycznie, więc jeden statyczny import trzyma cały podgraf.
const RelatedPosts = lazy(() =>
  import("@/components/post/RelatedPosts").then((m) => ({ default: m.RelatedPosts })),
);
const RelatedPostsAfterParagraph = lazy(() =>
  import("@/components/post/RelatedPostsAfterParagraph").then((m) => ({
    default: m.RelatedPostsAfterParagraph,
  })),
);
import { InlineToc } from "@/components/post/InlineToc";
import { ContentSkeleton } from "@/components/content/ContentSkeleton";
import { mergeTocSettings, useTocDefaults, type TocOverride } from "@/lib/toc/settings";
import { useReadingAdBudget } from "@/lib/ads/readingMode";

import { usePostLayoutSettings } from "@/hooks/usePostLayoutSettings";
import {
  mergeOverrides,
  pickLayoutId,
  findLayout,
  coverImageSizes,
  rendersCover,
  defaultPostLayoutSettings,
  type PostFormat,
  type PostLayoutSettings,
} from "@/lib/postLayouts";
import {
  onResolvedPathHit,
  resolvedContentQueryOptions,
  type PostData,
  type PageData,
  type ResolvedContent,
} from "@/lib/queries/public";
import { adjacentPostsQueryOptions, type AdjacentPostRow } from "@/lib/queries/adjacentPosts";
import { AdZone } from "@/components/AdSlot";
import { MidPostAds } from "@/components/ads/MidPostAds";
import { FooterSlideup } from "@/components/ads/FooterSlideup";
import type { AdPageType } from "@/lib/ads/types";
// Rozgrzewka slotów reklamowych w SSR - JEDNO zapytanie o wszystkie pozycje
// tej trasy (uzasadnienie przy jej wywołaniu w fali wtórnej).
import { prefetchAdPlacementQueries, type AdWarmTarget } from "@/lib/ads/queries";
// Typ strony reklamowej liczony TAK SAMO jak w powłoce (`SiteChrome`) -
// inaczej rozgrzany klucz banera nagłówka minąłby się z tym, co czyta widok.
import { adPageTypeForLocation } from "@/lib/ads/pageType";
import { prefetchAboveFoldQueries } from "@/lib/builder/prefetch";
import { prefetchBlockQueries } from "@/lib/queries/blocks";
import { postLayoutSettingsQueryOptions } from "@/hooks/usePostLayoutSettings";
import { appendLinkHeader, setCacheControlHeader } from "@/lib/http/responseHeaders";
import { cacheControlHeader, contentCacheControl } from "@/lib/http/cachePolicy";
import { splatToSegments, metaDescription } from "@/lib/routing/publicSegments";
import { lookupMissingPath } from "@/lib/routing/missingPathLookups";
import { postCanonicalHref } from "@/lib/routing/postHref";
import { completeAfterResponse } from "@/lib/ssrCache";
import {
  homepageCandidate,
  planHomepageDuplicate,
  planPublicPath,
  readingSettingsFrom,
  resolveHomepageDuplicate,
  resolveMissingContent,
  type FeedRedirect,
  type HomepageRivalCheck,
  type TaxonomyRedirect,
} from "@/lib/routing/resolvePublicPath";
import type { HomepageCandidatePage } from "@/lib/seo/homepagePage";

import { withBudget } from "@/lib/asyncBudget";
import { holdCrawlerWithoutContent } from "@/lib/ssr/crawlerContentGate";
import { resilientCacheControl } from "@/lib/ssr/resilientLoad";
import { hasSsrQueryData } from "@/lib/ssr/homeSsrBudget";
import { routeSsrDeadline } from "@/lib/ssr/routeSsrDeadline";
import { widgetPreloadHeaders } from "@/lib/seo/widgetPreloads";
import { DegradedDataNotice } from "@/components/molecules/DegradedDataNotice";

/**
 * JEDEN ZEGAR NA CAŁE ŻĄDANIE SSR tej trasy (audyt CWV 2026-09-20, §8 wiersz
 * 2.2). Trzy fazy loadera są SZEREGOWE, więc dopóki każda miała własny budżet,
 * ich sufity SUMOWAŁY SIĘ przed pierwszym bajtem: 5 000 + 3 000 + 5 000
 * = 13 000 ms na chorej bazie. Wspólny termin absolutny sprawia, że faza druga
 * i trzecia dostają wyłącznie RESZTĘ tego jednego budżetu.
 */
const CONTENT_SSR_BUDGET_MS = 1_500;

/**
 * Ten sam zegar dla crawlera indeksującego wyszukiwarki - ta sama reguła i ta
 * sama wartość co `HOME_CRAWLER_CONTENT_BUDGET_MS` na stronie głównej. Crawler
 * nie mierzy TTFB, a treść, która nie zdążyła w terminie, kończy się dla niego
 * odpowiedzią 503 (`holdCrawlerWithoutContent` niżej). Przy 1 500 ms zwykłe
 * spowolnienie bazy byłoby więc w Search Console błędem serwera.
 */
const CONTENT_CRAWLER_SSR_BUDGET_MS = 4_000;

// Wall-clock cap on secondary prefetches (blocks data, related config). The
// primary content query is already awaited; these warmers are best-effort and
// must never hang the SSR response - views fall back to their client fetch.
//
// Obie stałe są SUFITAMI FAZY, a nie sumą: termin `CONTENT_SSR_BUDGET_MS`
// i tak przycina każdą z nich do reszty czasu. Zostają w tej wysokości, żeby
// bramka `check:ssr-budgets` (która sumuje sufity faz, bo tylko je widzi ze
// źródeł) raportowała liczbę BLISKĄ prawdzie - 4 500 ms zamiast 13 000.
const SECONDARY_PREFETCH_BUDGET_MS = 1_500;
const PRIMARY_CONTENT_BUDGET_MS = 1_500;
// Non-2xx / redirect responses must never be CDN-cached as the content itself.
const NO_STORE = /* @__PURE__ */ contentCacheControl({ preview: true });
/**
 * WYJĄTEK OD `NO_STORE`: 301 ze starego kanału WordPressa wynika z SAMEGO
 * adresu (zero zapytań, żadna publikacja go nie zmieni), a czytniki RSS
 * odpytują te adresy co kilkanaście minut - każde odpytanie płaciłoby pełny
 * render SSR loaderów korzenia. Ten sam horyzont co 301 z `/feed`
 * (`routes/feed.ts`: doba).
 */
const LEGACY_FEED_REDIRECT = /* @__PURE__ */ cacheControlHeader({
  cacheable: true,
  browserMaxAge: 86_400,
  sharedMaxAge: 86_400,
});

/**
 * WYNIK LOADERA TEJ TRASY JAKO JAWNA UNIA Z DYSKRYMINATOREM `kind` - i to jest
 * naprawa realnego defektu typów, a nie porządkowanie dla ozdoby.
 *
 * CO BYŁO ZŁE. Kształt wyniku istniał WYŁĄCZNIE jako inferencja z dwóch
 * `return`ów loadera, a `head()` czytał go przez `ResolveLoaderData<TLoaderFn>`
 * routera. Ta inferencja jest WERSJOZALEŻNA: `FileRoute.createRoute` wstawia
 * `TLoaderFn` do opcji `head`/`headers`/`scripts` BEZ `NoInfer` (inaczej niż
 * `RouteOptions` dla `createRoute`), więc `head` jest jednocześnie miejscem
 * WNIOSKOWANIA o `TLoaderFn` i jego KONSUMENTEM. Przy `@tanstack/react-router`
 * 1.170.38 `TLoaderFn` spada wtedy do swojej domyślnej wartości `undefined`,
 * `ResolveLoaderData<undefined>` daje `undefined`, a każdy odczyt pola w `head()`
 * kończy się `Property '...' does not exist on type 'never'` (zmierzone: 12
 * błędów `tsc` w tym pliku; wersja z locka CI, 1.170.18, wnioskowała inaczej
 * i była zielona).
 *
 * CO TO NAPRAWIA. Typ jest teraz NAZWANY i wypisany: loader deklaruje go
 * zwrotem (`Promise<ContentDocument>`), a `head()` deklaruje go przy odczycie
 * `ctx.loaderData`. Obie deklaracje są SPRAWDZANE przez kompilator (żadnego
 * `as`), więc rozjazd między tym, co loader oddaje, a tym, co `head()` czyta,
 * nadal oblewa `tsc` - tylko przestaje zależeć od tego, którą wersję routera
 * rozwiąże menedżer pakietów.
 */
interface DegradedDocument {
  kind: "degraded";
  degraded: true;
  seoSettings: null;
}

/**
 * Rozstrzygnięta treść (wpis albo strona) wzbogacona o to, czego potrzebuje
 * `head()`: ustawienia SEO serwisu. Deskryptora preloadu okładki tu NIE MA -
 * loader oddaje go wyłącznie nagłówkiem HTTP `Link` (do `<head>` preload
 * wstawia sam React 19), a w `$tsr` byłby martwym ładunkiem.
 * `degraded?: undefined` jest DRUGIM dyskryminatorem obok `kind` - dokładnie
 * tym samym, który TypeScript dopisywał tu sam przy inferencji z literału.
 */
type ResolvedDocument = ResolvedContent & {
  /**
   * Surowe `seo` z danych zapytania `site_settings_public` - TA SAMA referencja,
   * która jedzie w stanie zapytań, więc seroval emituje w `$tsr` odwołanie
   * zamiast drugiej kopii (P3.7b, T5). Parsuje `head()` (`parseSeoSettings`).
   */
  seoSettings: unknown;
  degraded?: undefined;
};

type ContentDocument = DegradedDocument | ResolvedDocument;

/**
 * LCP cover-image preload descriptor for a post, mirroring exactly what
 * `PostLayoutRenderer` paints - same responsive candidates (`buildImageSrcSet`)
 * and the same `sizes` (`coverImageSizes`) - so the preloaded candidate is the
 * one the browser renders, never a second download. Returns null when the
 * active layout shows no cover (`cover: "none"`, e.g. layout-9) or the post has
 * no cover image. Pages are excluded: their hero lives in the builder document.
 *
 * Feeds ONLY the HTTP `Link` header; `<head>` gets React 19's own preload of
 * the cover `<img fetchPriority="high">` (why: the `links` comment in `head()`).
 *
 * A `data:` cover (any letter case, as React checks it) returns null too: React
 * never preloads inline images, there is nothing to fetch, and the whole URI
 * would otherwise land in the `Link` response header.
 */
function buildCoverPreload(item: PostData, settings: PostLayoutSettings): ImagePreloadInput | null {
  const cover = item.cover_image_url;
  if (!cover || /^data:/i.test(cover)) return null;
  const format: PostFormat = item.layout_overrides?.format ?? item.post_format ?? "standard";
  const layoutId = pickLayoutId(settings, format, item.layout_overrides?.layout);
  const preset = findLayout(format, layoutId);
  if (!rendersCover(preset)) return null;
  return {
    href: cover,
    imageSrcSet: buildImageSrcSet(cover),
    imageSizes: coverImageSizes(preset),
  };
}

/**
 * Sloty reklamowe rozgrzewane w SSR dla treści danego rodzaju - JEDNA lista
 * dla obu miejsc, które ją liczą (start po trafieniu ścieżki i faza wtórna
 * loadera), bo rozjazd oznaczałby rozgrzany klucz, którego nikt nie czyta.
 * Uzasadnienie doboru pozycji: komentarz przy fazie wtórnej loadera.
 */
function adWarmTargetsFor(url: string, kind: "post" | "page", entityId: string): AdWarmTarget[] {
  const targets: AdWarmTarget[] = [{ position: "top_of_post", pageId: entityId }];
  // Baner nagłówka renderuje POWŁOKA, a ona liczy typ strony z ADRESU
  // (`SiteChrome` -> `adPageTypeForLocation`). Na ścieżkach, gdzie adres każe
  // jej co innego niż `kind` treści, rozgrzalibyśmy klucz, którego nikt nie
  // czyta - a wyrównanie tego drugim zapytaniem kosztowałoby siódme
  // podżądanie. Wtedy baner zostaje przy fetchu po hydratacji, jak dotąd.
  if (adPageTypeForLocation(splitUrl(url).path, kind) === kind) {
    targets.push({ position: "header_banner" });
  }
  return targets;
}

/**
 * Deskryptor decyzji -> `redirect()` routera.
 *
 * Jawny `if` na taksonomii, a nie `TAXONOMY_ROUTE[taxonomy]`: `redirect({ to })`
 * jest typowane literałem ścieżki z drzewa tras, więc odczyt z mapy zwęża się
 * do `string` i przewraca sprawdzanie parametrów trasy. Ta funkcja jest jedynym
 * miejscem, które tłumaczy deskryptor na wywołanie routera.
 */
function taxonomyRedirect(decision: TaxonomyRedirect): never {
  if (decision.taxonomy === "category") {
    throw redirect({
      to: "/category/$slug",
      params: { slug: decision.slug },
      replace: decision.replace,
      statusCode: decision.statusCode,
    });
  }
  throw redirect({
    to: "/tag/$slug",
    params: { slug: decision.slug },
    replace: decision.replace,
    statusCode: decision.statusCode,
  });
}

/**
 * Deskryptor kanału -> `redirect()` routera (jawne gałęzie z tego samego
 * powodu, co wyżej). `reloadDocument`, bo cel to trasa z SAMYM handlerem
 * serwerowym (XML): nawigacja SPA, gdyby ktoś trafił tu linkiem wewnętrznym,
 * wyrenderowałaby pustą trasę zamiast pobrać kanał. W SSR to po prostu 301
 * z nagłówkiem `Location`.
 */
function feedRedirect(decision: FeedRedirect): never {
  if (decision.scope === "category") {
    throw redirect({
      to: "/category/$slug/rss.xml",
      params: { slug: decision.slug },
      statusCode: decision.statusCode,
      reloadDocument: true,
    });
  }
  if (decision.scope === "tag") {
    throw redirect({
      to: "/tag/$slug/rss.xml",
      params: { slug: decision.slug },
      statusCode: decision.statusCode,
      reloadDocument: true,
    });
  }
  throw redirect({ to: "/rss.xml", statusCode: decision.statusCode, reloadDocument: true });
}

/**
 * Opublikowane strony, które według ustawień czytania mogłyby wyprzedzić
 * rozwiązaną stronę w wyborze strony głównej (`HomepageRivalCheck`). Te same
 * filtry co `homePageQueryOptions` (`status = published`, `deleted_at IS
 * NULL`; slugi - tylko najwyższy poziom), więc wynik jest tą samą listą, którą
 * widzi trasa `/`. `null` przy błędzie: brak pewności to brak przekierowania,
 * nigdy 301 „na wszelki wypadek" (strona zniknęłaby spod własnego adresu).
 *
 * Woła się WYŁĄCZNIE przy niespójnych ustawieniach (np. `homepage_page_id`
 * i slug wskazują różne strony) - spójna konfiguracja rozstrzyga się bez I/O.
 */
async function fetchHomepageRivals(
  check: HomepageRivalCheck,
): Promise<HomepageCandidatePage[] | null> {
  try {
    const [byId, bySlug] = await Promise.all([
      check.id
        ? supabase
            .from("pages")
            .select("id, slug, parent_id")
            .eq("id", check.id)
            .eq("status", "published")
            .is("deleted_at", null)
        : null,
      check.rootSlugs.length > 0
        ? supabase
            .from("pages")
            .select("id, slug, parent_id")
            .in("slug", [...check.rootSlugs])
            .is("parent_id", null)
            .eq("status", "published")
            .is("deleted_at", null)
        : null,
    ]);
    if (byId?.error || bySlug?.error) return null;
    return [...(byId?.data ?? []), ...(bySlug?.data ?? [])];
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/$")({
  // Chrome (Header/Footer) is centralized in SiteChrome at the root - never
  // opt out here, or navigations remount the whole header/menu.
  // ZWROT LOADERA DEKLAROWANY, NIE WNIOSKOWANY - patrz wykład przy
  // `ContentDocument`. Gałęzie rzucające (`notFound()`, `redirect()`) są typu
  // `never`, więc anotacja nie zabiera im niczego.
  loader: async ({ params, context }): Promise<ContentDocument> => {
    // Gramatyka adresów (404 / archiwum taksonomii / 301 kanoniczny / treść)
    // mieszka w `lib/routing/resolvePublicPath` jako czyste funkcje - tu zostaje
    // I/O, nagłówki cache i rzucanie. Tabela przypadków tej gramatyki:
    // `src/lib/routing/__tests__/resolvePublicPath.test.ts`.
    const splat = (params as { _splat?: string })._splat ?? "";
    const plan = planPublicPath(splat);
    if (plan.kind === "not-found") {
      if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
      throw notFound();
    }
    if (plan.kind === "feed-redirect") {
      if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(LEGACY_FEED_REDIRECT);
      throw feedRedirect(plan);
    }
    if (plan.kind === "taxonomy-redirect") {
      if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
      throw taxonomyRedirect(plan);
    }
    const segments = [...plan.segments];
    const contentOptions = resolvedContentQueryOptions(segments);
    // TERMIN ŻĄDANIA TWORZONY WYŁĄCZNIE NA SERWERZE. W przeglądarce jeden
    // `QueryClient` żyje całą sesję, więc termin z pierwszej nawigacji byłby
    // miniony dla wszystkich kolejnych i każdy loader oddawałby sterowanie
    // natychmiast (patrz nagłówek `lib/ssr/routeSsrDeadline.ts`). Poza tym
    // nawigacja SPA nie ma TTFB do obrony: czytelnik patrzy na
    // `pendingComponent` (ContentSkeleton), a loader ma po prostu POCZEKAĆ na
    // dane. Sztywne 5 s, które klient dostawał do 2026-09-20, nie służyło tam
    // niczemu - było tylko terminem, po którym trasa udawała 404.
    const crawler = isServer && isSearchCrawlerRequest();
    const deadlineAt = isServer
      ? routeSsrDeadline(
          context.queryClient,
          crawler ? CONTENT_CRAWLER_SSR_BUDGET_MS : CONTENT_SSR_BUDGET_MS,
        )
      : undefined;
    // PREFETCHE NIEZALEŻNE OD TREŚCI STARTUJĄ PRZED FAZĄ GŁÓWNĄ. Ustawienia
    // układu wpisu i konfiguracja powiązanych nie potrzebują rozstrzygniętego
    // adresu, więc szeregowanie ich ZA treścią dokładało ich round-trip do
    // łańcucha zamiast schować go w cieniu zapytania o treść. Bez `await`:
    // ich stan zbieramy dopiero w fazie wtórnej, tymi samymi obietnicami
    // (dzięki czemu tablica `Promise.allSettled` nadal ma 5 odnóg, a nie 7 -
    // sufit równoległych podżądań runtime Workers to 6).
    const layoutWarm = context.queryClient.prefetchQuery(postLayoutSettingsQueryOptions());
    const relatedConfigWarm = context.queryClient.prefetchQuery(relatedPostsConfigQueryOptions());
    // SLOTY REKLAMOWE RUSZAJĄ PO TRAFIENIU ŚCIEŻKI, NIE PO TREŚCI (roadmapa
    // ładowania 2026-11-14, B2). Ich zapytanie potrzebuje wyłącznie rodzaju
    // i id treści, a oba zna już `resolve_path` - falę wcześniej, niż kończy
    // się rezolucja. Dotąd round-trip reklam stał SZEREGOWO za ostatnią falą
    // treści i na typowym wpisie był jedyną pracą fazy wtórnej, czyli pełnym
    // round-tripem doliczonym do pierwszego bajtu. Tylko serwer: w przeglądarce
    // nie ma pierwszego bajtu do obrony. Adres bez treści (404, przekierowanie
    // sprzed rezolucji) słuchacza nie budzi; po terminie żądania też nie
    // startujemy niczego.
    // Faza wtórna niżej zbiera tę obietnicę i ma drogę zapasową (wynik
    // z cache'u izolatu nie woła słuchacza). Bramka ze stałą Vite PRZED
    // `isServer` (ten sam zapis co przy preloadach hero niżej): tylko ona
    // wycina tę gałąź z bundla przeglądarki.
    const earlyAds: { warm: Promise<void> | null } = { warm: null };
    let stopEarlyAds: (() => void) | undefined;
    if ((import.meta.env.SSR || import.meta.env.DEV) && isServer) {
      stopEarlyAds = onResolvedPathHit(context.queryClient, ({ kind, id }) => {
        if (deadlineAt !== undefined && Date.now() >= deadlineAt) return;
        const warm = prefetchAdPlacementQueries(
          context.queryClient,
          adWarmTargetsFor(getRequestUrl() || `/${splat}`, kind, id),
          kind,
        );
        earlyAds.warm = warm;
        // ZA ODPOWIEDZIĄ (przegląd B2, 2026-11-15). Trafienie ścieżki nie
        // przesądza, że loader tę obietnicę zbierze: duplikat strony głównej
        // kończy się 301, a błąd odnogi treści - dokumentem zdegradowanym.
        // Lot jest wtedy właścicielem single-flightu klucza reklam w izolacie;
        // bez `waitUntil` workerd mógłby go uciąć razem z odpowiedzią i zostawić
        // wpis „w locie", do którego dołączałyby kolejne żądania. Obietnica
        // nigdy nie odrzuca (`prefetchAdPlacementQueries`).
        completeAfterResponse(warm);
      });
    }
    const contentWarm = context.queryClient.ensureQueryData(contentOptions).catch(() => undefined);
    if (deadlineAt === undefined) await contentWarm;
    else
      await withBudget(
        contentWarm,
        crawler ? CONTENT_CRAWLER_SSR_BUDGET_MS : PRIMARY_CONTENT_BUDGET_MS,
        deadlineAt,
      );
    // Faza pierwotna skończona: słuchacz przestaje istnieć NA KAŻDEJ ścieżce
    // wyjścia. Treść oddana z pamięci izolatu jako nieświeża odświeża się
    // w tle fetcherem TEGO żądania - bez wyrejestrowania jej `resolve_path`
    // budziłby słuchacza po zakończeniu loadera (często po wysłaniu
    // odpowiedzi) i odtwarzał zapytania reklam na posprzątanym kliencie
    // z 30-minutowym zegarem gc, którego na Workers nic nie zdejmie
    // (`src/router.tsx`). Droga zapasowa fazy wtórnej obsługuje ten przypadek.
    stopEarlyAds?.();
    // DEGRADACJA TO NIE JEST 404 (audyt CWV F07 / W8). Do 2026-09-20 ta gałąź
    // czytała samo `getQueryData`, więc BRAK DANYCH z dowolnego powodu -
    // miniętego budżetu, anulowania przez watchdoga SSR, błędu PostgREST -
    // wchodził do gałęzi „treści nie ma" i kończył się `notFound()`. Chora
    // baza WYPISYWAŁA w ten sposób żywe wpisy z indeksu Google, a to jest
    // szkoda liczona w tygodniach, nie w jednym żądaniu.
    //
    // Rozstrzyga więc STAN ZAPYTANIA, nie obecność wartości: 404 należy się
    // WYŁĄCZNIE odczytowi CZYSTEMU (`success` + `null`), czyli tej samej
    // regule, co na trasach archiwów (`lib/ssr/notFoundIfClean.ts`).
    const contentState = context.queryClient.getQueryState(contentOptions.queryKey);
    if (contentState?.status !== "success") {
      // `removeQueries`, a nie zasiew: klient ma dociągnąć treść ŚWIEŻO po
      // hydratacji, a wpis w stanie `error`/`pending` nie ma prawa pojechać
      // w dehydratowanym ładunku (zamiatanie cache'u przed serializacją
      // zostawiłoby go jako wiszące zapytanie bez danych).
      context.queryClient.removeQueries({ queryKey: contentOptions.queryKey, exact: true });
      if (import.meta.env.SSR || import.meta.env.DEV)
        setCacheControlHeader(resilientCacheControl(true));
      // Crawler dostaje 503 zamiast 200 z `noindex` z `head()` niżej: pod
      // adresem żywego artykułu `noindex` jest poleceniem usunięcia z indeksu.
      if (import.meta.env.SSR || import.meta.env.DEV) holdCrawlerWithoutContent(true);
      return { kind: "degraded" as const, degraded: true, seoSettings: null };
    }
    const data = context.queryClient.getQueryData(contentOptions.queryKey) ?? null;
    if (!data) {
      context.queryClient.removeQueries({ queryKey: contentOptions.queryKey, exact: true });
      // ODCZYTY ZAPASOWE JEDNĄ FALĄ (`lib/routing/missingPathLookups.ts`):
      // goły slug może wskazywać archiwum kategorii albo tagu (`/category/<slug>`,
      // `/tag/<slug>`), a ostatni segment - stary adres wpisu (płaski
      // poWordPressowy albo z nieaktualnym rodzicem; slug wpisu jest globalnie
      // unikalny, 301 przekazuje moc linków na ścieżkę kanoniczną). Do
      // 2026-11-14 szły dwiema SZEREGOWYMI falami (taksonomia, potem wpis),
      // więc każde 404 płaciło trzy fale round-tripów przed pierwszym bajtem.
      // Pierwszeństwo taksonomii rozstrzyga `resolveMissingContent`, nie
      // kolejność zapytań.
      const decision = resolveMissingContent({ segments, ...(await lookupMissingPath(segments)) });
      if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
      if (decision.kind === "taxonomy-redirect") throw taxonomyRedirect(decision);
      if (decision.kind === "canonical-redirect") {
        throw redirect({
          to: "/$",
          params: { _splat: decision.splat },
          statusCode: decision.statusCode,
        });
      }
      throw notFound();
    }

    // Ustawienia serwisu: `head()` potrzebuje z nich sufiksu tytułu i logo
    // wydawcy (niżej), a kontrola strony głównej - ustawień czytania. JEDNA
    // obietnica na loader: korzeń grzeje to samo zapytanie, więc drugi odczyt
    // to trafienie w cache, a nie drugi round-trip.
    let settingsWarm: Promise<unknown> | undefined;
    const awaitSettings = async (): Promise<void> => {
      settingsWarm ??= context.queryClient
        .ensureQueryData(siteSettingsQueryOptions)
        .catch(() => undefined);
      if (deadlineAt === undefined) await settingsWarm;
      else await withBudget(settingsWarm, PRIMARY_CONTENT_BUDGET_MS, deadlineAt);
    };

    // STRONA GŁÓWNA POD WŁASNYM SLUGIEM (audyt 2026-10). Strona wskazana
    // w ustawieniach czytania (produkcja: `main`) jest renderowana pod `/`, ale
    // `resolve_path` znajduje ją też pod `/main` i `/en/main` - HTTP 200
    // z własnym kanonicznym adresem, czyli druga kopia strony głównej w indeksie.
    // 301 na `/` (rewrite `output` routera dokłada `/en`), z zachowaniem query
    // stringu (`search: true` - parametry kampanii nie mogą zginąć po drodze).
    //
    // 301, a nie sam `canonical` w `head()`: kanoniczny adres jest dla Google
    // tylko wskazówką, a czytelnik i linki dalej rozjeżdżałyby się na dwa
    // adresy. Przekierowanie dotyczy WYŁĄCZNIE tej jednej ścieżki: wpisy pod nią
    // (`/main/<wpis>`, `kind === "post"`) i strony potomne mają inne id i nie
    // wchodzą do tej gałęzi. Tryb `latest_posts` nie ma strony głównej, więc
    // `configuredHomepagePageId` oddaje `null` i nic się nie zmienia.
    //
    // Mapa ustawień musi być PRAWDZIWA (`hasSsrQueryData`): zasiew po awarii
    // jest pusty, a pusta mapa czytałaby się jak „ustawień nie zapisano"
    // i przekierowała stronę `home` w serwisie, który pokazuje pod `/` wpisy.
    // Brak pewności to zwykły render, nigdy 301. Bez `no-store` przeglądarka
    // zapamiętałaby 301 na stałe - a redakcja może jutro wskazać inną stronę.
    if (data.kind === "page") {
      await awaitSettings();
      if (hasSsrQueryData(context.queryClient, siteSettingsQueryOptions.queryKey)) {
        const reading = readingSettingsFrom(
          context.queryClient.getQueryData(siteSettingsQueryOptions.queryKey),
        );
        const current = homepageCandidate(segments, data.item);
        const homepagePlan = planHomepageDuplicate(reading, current);
        let homepageDecision = homepagePlan.kind === "homepage-redirect" ? homepagePlan : null;
        if (homepagePlan.kind === "check-rivals") {
          const rivals = await fetchHomepageRivals(homepagePlan);
          homepageDecision = rivals ? resolveHomepageDuplicate(reading, current, rivals) : null;
        }
        if (homepageDecision) {
          if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
          throw redirect({ to: "/", search: true, statusCode: homepageDecision.statusCode });
        }
      }
    }

    // ISR-like edge caching: the public SSR is the anonymous shell (gated bodies
    // are fetched client-side after hydration), so it is safe to share-cache and
    // serve stale-while-revalidate from the CDN. The language lives in the URL
    // path (PL at the bare path, EN under "/en"), so each language is its own
    // cache entry - no cookie-driven personalization, no language poisoning.
    //
    // NAGŁÓWEK NIE WYCHODZI TUTAJ, I TO JEST NAPRAWA, NIE STYL. Do 2026-09-12
    // ta linia ustawiała `contentCacheControl()` PRZED prefetchem wtórnym -
    // czyli przed jedyną pracą tego loadera, która może zdegradować po cichu.
    // Awaria GŁÓWNEJ treści była obsłużona poprawnie (NO_STORE na każdej
    // z czterech gałęzi wyżej); cicho degradował dopiero prefetch pod budżetem
    // 3 000 ms - a jego produkt to CAŁA treść stron sekcyjnych, bloków
    // i sekcji nad zgięciem. To się na tej trasie już raz zdarzyło: patrz
    // komentarz przy `archiveListingQueryOptions` niżej (HTML stron sekcyjnych
    // wchodził do NES Edge Cache na dobę). Naprawa dodała wtedy prefetch,
    // a NIE zabramkowała nagłówka. Decyzja wychodzi teraz DOPIERO po pracy,
    // przez `resilientCacheControl` - tę samą drogę, którą idzie szesnaście
    // pozostałych tras ustawiających `Cache-Control` (doktryna:
    // `src/lib/ssr/resilientLoad.ts:123-138`).
    const url = getRequestUrl() || `/${splat}`;
    const lang: "pl" | "en" = activeLang(url) === "en" ? "en" : "pl";
    const doc = parseBuilderDoc(data.item.builder_data);
    // HINTY MODUŁÓW WIDGETÓW TREŚCI (audyt CWV F21 / §8 wiersz 3.8). Dokładnie
    // ta sama droga, którą korzeń emituje hinty widgetów NAGŁÓWKA
    // (`__root.tsx`). Od P2.1 (boot po LCP) hinty nie wychodzą w odpowiedzi:
    // `lib/boot/bootSet.server.ts` przenosi je z akumulatora `Link` do zestawu
    // bootu (`#nes-boot-set`), więc chunki widgetów sekcji nad zgięciem
    // przychodzą w tym samym burście co wejście i chunk trasy (warunek CLS 0,
    // werdykt boot-js C3), a nie dopiero po wykonaniu chunku trasy.
    //
    // Duplikatów z nagłówkiem nie trzeba filtrować: `appendLinkHeader` trzyma
    // wartości w zbiorze per żądanie, a `widgetPreloadHeaders` produkuje dla
    // tego samego chunku identyczny napis.
    if ((import.meta.env.SSR || import.meta.env.DEV) && isServer && doc.sections.length > 0) {
      for (const hint of widgetPreloadHeaders(doc, 3)) appendLinkHeader(hint);
    }
    // Blocks engine: warm every data query its views will render (latest
    // posts, taxonomies, related, calendar, ...) so the SSR HTML carries the
    // real lists - without this a crawler sees only skeletons/empty markup.
    const localizedBlocks =
      (data.item as { blocks_data?: LocalizedBlocks | null }).blocks_data ?? null;
    const blocksDoc: BlocksDoc | null = localizedBlocks
      ? (localizedBlocks[lang] ?? localizedBlocks.pl ?? localizedBlocks.en ?? null)
      : null;
    // Secondary prefetches are best-effort and wall-clock-bounded. A slow
    // upstream (blocks_data / related config) must never abort the SSR stream
    // - views fall back to their own client fetch.
    //
    // WYNIK ODNÓG PRZEZ ZMIENNĄ, A NIE PRZEZ `settleWithinBudget`, i to jest
    // wymuszone przez bramkę, nie stylistyka. Termin wspólny musi przyciąć
    // sufit tej fazy do RESZTY czasu, a `settleWithinBudget` nie przyjmuje
    // terminu absolutnego; policzenie reszty w miejscu argumentu
    // (`remainingBudget(...)`) zamieniłoby budżet w WYRAŻENIE, którego
    // `check:ssr-budgets` nie umie rozwiązać - a budżet nierozwiązany oblewa
    // bramkę, bo liczyłaby go jako zero i przepuściła dowolną wartość.
    // `withBudget` bierze termin trzecim argumentem, więc sufit zostaje
    // STAŁĄ widoczną dla bramki, a `secondary.results === null` znaczy
    // dokładnie to, co znaczyło `BUDGET_LAPSED`: faza nie zdążyła się
    // rozstrzygnąć. Uchwyt jest OBIEKTEM, nie `let`-em: zapis w domknięciu nie
    // istnieje dla analizy przepływu TypeScriptu, więc zwykła zmienna zostałaby
    // zawężona do `null` w miejscu odczytu.
    // SLOTY REKLAMOWE TEJ TRASY, ROZGRZANE W SSR (audyt CWV 2026-09-20, F26 -
    // pozycja z §8.1 „rozgrzewka `ad_placements` w trasie catch-all").
    //
    // CO NAPRAWIA. `AdZone` bez danych zwraca `null`, a `AdContainer` rezerwuje
    // wtedy ZERO pikseli: baner nagłówka (90 px NAD treścią) i slot nad
    // artykułem dojeżdżały dopiero po hydratacji i spychały stronę w dół.
    // Korzeń grzeje `header_banner` WYŁĄCZNIE tam, gdzie typ strony rozstrzyga
    // sam adres; tu typ zna dopiero ten loader, więc korzeń zostawia to miejsce
    // tej trasie (komentarz przy `adPageTypeForLocation` w `__root.tsx`).
    //
    // DLACZEGO TYLKO TE DWIE POZYCJE. Tyle i dokładnie tyle renderuje SSR:
    // `useReadingAdBudget` startuje z budżetem PŁACĄCEGO (`tierQ.isPending`),
    // czyli jedna strefa - `top_of_post` (priorytet 0). `mid_post`, `sidebar`,
    // `bottom_of_post` i `footer_slideup` wchodzą dopiero po rozstrzygnięciu
    // planu w przeglądarce i stoją pod zgięciem - ich rozgrzewka byłaby
    // dehydratowanym ładunkiem za nic.
    //
    // JEDNA ODNOGA, JEDEN ROUND-TRIP. `prefetchAdPlacementQueries` pyta o obie
    // pozycje jednym `position=in.(...)` i rozdziela wynik na klucze widoków,
    // więc fala wtórna ma 6 odnóg przy sufcie 6 (`check:ssr-budgets`, twardy
    // limit 6 równoległych podżądań runtime Workers), a nie 7.
    const adPageType: AdPageType = data.kind;
    const adWarmTargets = adWarmTargetsFor(url, data.kind, data.item.id);
    const secondary: { results: PromiseSettledResult<unknown>[] | null } = { results: null };
    await withBudget(
      Promise.allSettled([
        // Także dla STRON, nie tylko wpisów: `ContentAreaStyle` renderuje
        // typografię prozy (`.post-content`, odstępy akapitów, style linków)
        // dla obu rodzajów treści, a od 2026-09-01 korzeń nie grzeje już tego
        // klucza w fali 1 (osobny round-trip na KAŻDEJ trasie publicznej -
        // patrz komentarz przy fali 1 w routes/__root.tsx). Tutaj płaci za to
        // tylko powierzchnia, która tę typografię realnie pokazuje.
        //
        // TA OBIETNICA JUŻ BIEGNIE od czasu przed fazą główną - tu zbieramy
        // wyłącznie jej stan. `ResolvedContent` ma dwa warianty (`post`,
        // `page`) i oba tę typografię pokazują, więc warunek, który stał tu
        // wcześniej, był zawsze prawdziwy.
        layoutWarm,
        doc.sections.length > 0
          ? // Public pages/posts are edge-cached. Block the SSR response only on the
            // above-the-fold sections; below-the-fold sections Suspense-stream as
            // their data settles (see BuilderRenderer `stream`). Net effect: a cold
            // (cache-miss) render's TTFB tracks the hero, not the whole document,
            // while the streamed body stays complete for the CDN and crawlers.
            prefetchAboveFoldQueries(context.queryClient, doc, lang)
          : Promise.resolve(),
        blocksDoc && blocksDoc.blocks.length > 0
          ? prefetchBlockQueries(context.queryClient, blocksDoc, lang, {
              postId: data.kind === "post" ? data.item.id : null,
              publishedAt: data.item.published_at,
              // Mirror the client's useCurrentPostCtx-derived key exactly, or the
              // SSR-warmed related/more/author-bio entries miss on hydration and
              // crawlers see the wrong (category-agnostic) lists.
              authorId:
                data.kind === "post"
                  ? ((data as { author?: { id: string } | null }).author?.id ?? null)
                  : null,
              categorySlugs:
                data.kind === "post"
                  ? ((data as { categories?: Array<{ slug: string }> }).categories ?? []).map(
                      (c) => c.slug,
                    )
                  : [],
              tagSlugs: data.kind === "post" ? (data.tags ?? []).map((t) => t.slug) : [],
            })
          : Promise.resolve(),
        // Druga obietnica ODPALONA PRZED FAZĄ GŁÓWNĄ (konfiguracja powiązanych
        // nie zależy od treści) - tu tylko czekamy na jej stan.
        relatedConfigWarm,
        // STRONY SEKCYJNE (`template_type === 'archive_listing'`): lista do 60
        // dzieci jest CAŁĄ treścią takiej strony, a jechała zwykłym `useQuery`
        // w `ArchiveListing`, który na serwerze nie startuje fetcha. SSR emitował
        // więc gałąź przejściową i ten HTML wchodził do NES Edge Cache na do
        // 24 h - a trasy sekcyjne są typowo najsilniejsze linkowo w całym
        // serwisie. Ta sama fabryka, ten sam klucz, co w komponencie.
        data.kind === "page" && data.item.template_type === "archive_listing"
          ? context.queryClient.prefetchQuery(archiveListingQueryOptions(data.item.id))
          : Promise.resolve(),
        // SZÓSTA ODNOGA - sloty reklamowe (uzasadnienie i lista pozycji wyżej).
        // NIE wchodzi do `directArmCold` ani do sygnału degradacji: reklama to
        // dekoracja, więc jej brak nie ma prawa zdjąć wspólnego cache'u CAŁEGO
        // dokumentu (ta sama doktryna, co przy `chromeQueryKeys` w korzeniu).
        //
        // Na serwerze zapytanie zwykle JUŻ BIEGNIE od trafienia ścieżki
        // (`earlyAds` wyżej) - tu czekamy na jego stan. Wywołanie po nim jest
        // drogą zapasową i kosztuje zero round-tripów, gdy tamto się udało:
        // rozgrzewka pyta wyłącznie o cele, których w cache'u nie ma świeżych.
        (earlyAds.warm ?? Promise.resolve()).then(() =>
          prefetchAdPlacementQueries(context.queryClient, adWarmTargets, adPageType),
        ),
      ]).then((results) => {
        secondary.results = results;
      }),
      SECONDARY_PREFETCH_BUDGET_MS,
      deadlineAt,
    );
    // CZTERY POWODY, DLA KTÓRYCH TEN RENDER JEST NIEPEŁNY - i tylko dwa
    // pierwsze widać po kształcie obietnicy.
    //
    // SPROSTOWANIE DO PIERWSZEJ WERSJI TEJ ZMIANY (recenzja PR #357, P1).
    // Czytanie degradacji z ODRZUCENIA odnogi łapało prawie nic: żadna z pięciu
    // odnóg nie odrzuca. `prefetchQuery` pochłania błąd z definicji,
    // `prefetchBlockQueries` pochłania go świadomie w `Promise.allSettled`,
    // a `prefetchAboveFoldQueries` ma WŁASNY budżet 2 500 ms i po jego
    // przekroczeniu rozstrzyga się NORMALNIE, zostawiając zapytania w locie.
    // Zewnętrzny budżet nie zdążył więc nigdy minąć w najczęstszym
    // realnym kształcie awarii - wewnętrzny mijał pierwszy, wynik wychodził
    // `fulfilled`, a render bez treści nad zgięciem szedł na brzeg z pełnym
    // oknem świeżości. Bramka była wtedy napisem, nie zabezpieczeniem.
    //
    // Dzisiaj pytamy o STAN ZAPYTAŃ, a nie o kształt obietnicy: dwa pomocniki
    // zwracają własny sygnał (liczony `hasSsrQueryData` po SWOICH kluczach),
    // a trzy odnogi wołające `prefetchQuery` wprost sprawdzamy tutaj - po tych
    // samych warunkach, pod którymi zostały odpalone.
    const armDegraded = (result: PromiseSettledResult<unknown>): boolean => {
      if (result.status === "rejected") return true;
      return (result.value as { degraded?: boolean } | undefined)?.degraded === true;
    };
    // Za bramką: wartość czyta wyłącznie nagłówek (roadmapa §9.5, J1).
    const directArmCold =
      (import.meta.env.SSR || import.meta.env.DEV) &&
      [
        postLayoutSettingsQueryOptions().queryKey,
        relatedPostsConfigQueryOptions().queryKey,
        data.kind === "page" && data.item.template_type === "archive_listing"
          ? archiveListingQueryOptions(data.item.id).queryKey
          : null,
      ].some((queryKey) => queryKey !== null && !hasSsrQueryData(context.queryClient, queryKey));
    const secondaryDegraded =
      (import.meta.env.SSR || import.meta.env.DEV) &&
      (secondary.results === null || secondary.results.some(armDegraded) || directArmCold);
    // Site-wide SEO settings for head() (title suffix, twitter:site, publisher
    // logo). The root loader warms the same bulk query, so this resolves from
    // cache; head() is synchronous and cannot fetch on its own. Strony czekały
    // na tę obietnicę już przy kontroli strony głównej - tu to no-op.
    await awaitSettings();
    const emptySettings: Record<string, unknown> = Object.freeze({});
    const settingsMap =
      context.queryClient.getQueryData<Record<string, unknown>>(
        siteSettingsQueryOptions.queryKey,
      ) ?? emptySettings;
    // Brak ustawień serwisu to też degradacja, a nie kosmetyka: `head()` traci
    // wtedy sufiks tytułu, `twitter:site` i logo wydawcy, a ten `<head>`
    // wszedłby do wspólnego cache'u na 15 minut świeżości plus dobę okna stale.
    // `hasSsrQueryData`, a nie `getQueryData`: zasiew fallbackowy ma
    // `dataUpdatedAt === 0` i jest degradacją, mimo że wartość „jest".
    // Korzeń stosuje ten sam predykat, ale TYLKO na ścieżce strony głównej
    // (`__root.tsx:357-367`) - na trasie łapiącej wszystko ta dziura została.
    // Za bramką: wartość czyta wyłącznie nagłówek (roadmapa §9.5, J1).
    const settingsDegraded =
      (import.meta.env.SSR || import.meta.env.DEV) &&
      !hasSsrQueryData(context.queryClient, siteSettingsQueryOptions.queryKey);
    if (!context.queryClient.getQueryData(siteSettingsQueryOptions.queryKey)) {
      // `updatedAt: 0` - ZASIEW MUSI RODZIĆ SIĘ PRZETERMINOWANY. Bez tego
      // argumentu `setQueryData` stempluje wpis `Date.now()`, a `staleTime`
      // tego zapytania liczy się w minutach: jedna czkawka bazy przypinałaby
      // PUSTE ustawienia w cache'u klienta na cały ten czas i przeglądarka
      // nigdy nie dociągnęłaby prawdziwych. Ta sama reguła stoi w korzeniu
      // (`__root.tsx`, komentarz przy zasiewie fali 1) i w `blog.index.tsx:64`;
      // tutaj jej brakowało.
      context.queryClient.setQueryData(siteSettingsQueryOptions.queryKey, settingsMap, {
        updatedAt: 0,
      });
    }
    // JEDYNE miejsce, w którym ta trasa ogłasza politykę cache'u czystego
    // renderu - po CAŁEJ pracy, która może zdegradować.
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(resilientCacheControl(secondaryDegraded || settingsDegraded));
    const seoSettings: unknown = settingsMap["seo"];
    // Wpisy: deskryptor okładki WYŁĄCZNIE dla nagłówka HTTP `Link` (niżej) -
    // do `<head>` preload wstawia sam React 19 (powód przy `links` w `head()`),
    // a w danych loadera byłby martwym ładunkiem `$tsr` (klient go nie czyta).
    // Ustawienia układu rozgrzane wyżej czytamy z cache'u (bez round-tripu);
    // odrzucony prefetch spada do domyślnych.
    // Strony: hero żyje w dokumencie buildera - po rozgrzaniu zapytań sekcji
    // nad zgięciem (wyżej) obraz kandydata LCP (`lcpCandidates`) wyznacza
    // builderContentHeroPreloads z tych samych modułów sizes/srcSet co renderery
    // widgetów; emituje go komponent trasy przez `preload()` (P1.4) - react-dom
    // dzieli klucz tego wywołania z automatycznym preloadem `<img>`, więc
    // w `<head>` zostaje jeden link. Tylko gdy
    // treść maluje silnik buildera (`resolveContentEngine`, jak `ContentRenderer`)
    // - strona html/bloków z pozostałym `builder_data` nie preloaduje obrazu,
    // którego nikt nie namaluje. Preloady stron liczy WYŁĄCZNIE serwer
    // (warunek serwera (`aboveFold.tsx`) wycina `heroImage.ts` i `lcpCandidate.ts` z bundla
    // klienta - PROVE P1.4, `check:bundle`); nawigacja SPA dostaje pustą listę,
    // bo render czysto kliencki nie ma też kandydata ani preloadu
    // (lib/builder/aboveFold.tsx). Obrazy kandydatów LCP strony (P1.4) idą do
    // magazynu żądania (`lib/builder/heroPreloadStore.ts`), nie do danych
    // loadera - klient ich nie czyta, a jechały w `$tsr` (P3.7b, T6).
    // Za bramką: wartość czyta wyłącznie nagłówek (roadmapa §9.5, J1).
    const coverPreload =
      (import.meta.env.SSR || import.meta.env.DEV) && data.kind === "post"
        ? buildCoverPreload(
            data.item,
            context.queryClient.getQueryData<PostLayoutSettings>(
              postLayoutSettingsQueryOptions().queryKey,
            ) ?? defaultPostLayoutSettings(),
          )
        : null;
    const heroPreloads =
      (import.meta.env.SSR || import.meta.env.DEV) &&
      (isServer ?? isSsrRequest()) &&
      data.kind === "page"
        ? builderContentHeroPreloads(
            { editor: data.item.editor, builderDoc: doc },
            context.queryClient,
            lang,
          )
        : [];
    // Preload także jako nagłówek HTTP `Link` (obok tego w `<head>` od Reacta) -
    // przeglądarka startuje fetch okładki/hero z nagłówków (przed parsowaniem
    // HTML), a NES Edge Cache odtwarza go na HIT/STALE (droga do 103 Early Hints
    // na Cloudflare).
    if ((import.meta.env.SSR || import.meta.env.DEV) && coverPreload)
      appendLinkHeader(imagePreloadLinkHeaderValue(coverPreload));
    if ((import.meta.env.SSR || import.meta.env.DEV) && (isServer ?? isSsrRequest())) {
      rememberHeroPreloads(context.queryClient, heroPreloads);
      for (const hero of heroPreloads) appendLinkHeader(lcpPreloadLinkHeaderValue(hero));
    }
    return { ...data, seoSettings };
  },
  head: (ctx) => {
    // ŁADUNEK CZYTANY PRZEZ DEKLARACJĘ, NIE PRZEZ INFERENCJĘ ROUTERA - jedyne
    // miejsce, w którym `head()` dotyka `ResolveLoaderData<TLoaderFn>`, i cały
    // powód, dla którego `ContentDocument` jest nazwany (wykład przy tym typie).
    // To PRZYPISANIE, a nie `as`: kompilator nadal sprawdza, czy zwrot loadera
    // pasuje do tego, co ten `head()` czyta - tylko przestaje to zależeć od
    // wersji routera rozwiązanej w `node_modules`.
    //
    // Parametry zostają nietknięte (`ctx.params`, nie anotacja całego `ctx`):
    // anotacja parametru wywołania zwrotnego jest dla routera KANDYDATEM
    // WNIOSKOWANIA w pozycji kontrawariantnej i zbiłaby `TParams` trasy do
    // `unknown` (zmierzone). Deklaracja zmiennej takiego kandydata nie tworzy.
    const loaderData: ContentDocument | undefined = ctx.loaderData;
    // Render ZDEGRADOWANY niesie komunikat „nie udało się załadować", a nie
    // treść. Crawler indeksujący dostaje go z HTTP 503 (loader:
    // `holdCrawlerWithoutContent`), więc `noindex` go nie dotyczy - Google nie
    // czyta treści odpowiedzi 5xx i zachowuje zaindeksowaną wersję. Znacznik
    // zostaje dla automatów spoza listy `searchCrawler.ts`, które tak jak
    // czytelnik dostają 200: nie mają utrwalić tego komunikatu pod adresem
    // prawdziwego artykułu. NIE wolno polegać na nim wobec Google: 200
    // z `noindex` USUWA żywy adres z indeksu.
    // Brak `loaderData` (404 / przekierowanie) zostaje bez zmian: tam robotę
    // robi status odpowiedzi.
    if (loaderData?.kind === "degraded") {
      return { meta: [{ name: "robots", content: "noindex, nofollow" }] };
    }
    const it = loaderData?.item;
    if (!it) return { meta: [] };
    const splat = (ctx.params as { _splat?: string })._splat ?? "";
    // Adresy w <head> (canonical, og:url, JSON-LD, citation_*) zawsze na
    // kanonicznej domenie marki - host podglądu/hostingu nigdy nie wycieka.
    const rawUrl = getRequestUrl() || `/${splat}`;
    const { origin: rawOrigin, path: rawPath } = splitUrl(rawUrl);
    const url = rawOrigin ? absoluteUrl(publicFacingOrigin(rawOrigin), rawPath) : rawUrl;
    const lang = activeLang(rawUrl);
    const isPost = loaderData.kind === "post";
    const seoSettings = parseSeoSettings(loaderData.seoSettings ?? null);
    const seoRow = it as SeoFieldsRow;

    // Derived values first, then the per-entity SEO overrides on top - the
    // exact chain the admin SERP preview simulates.
    // Ostatnia deska: slug - tak samo jak podgląd SERP i walidator panelu
    // (dawniej "Strona", po polsku także na stronach EN).
    const fallbackTitle =
      (lang === "en" ? it.title_en || it.title_pl : it.title_pl || it.title_en) || it.slug;
    const excerpt =
      "excerpt_pl" in it
        ? lang === "en"
          ? it.excerpt_en || it.excerpt_pl
          : it.excerpt_pl || it.excerpt_en
        : null;
    const tags = "tags" in loaderData ? (loaderData.tags ?? []).map((t) => t.name) : [];
    const { title, description, titleIsOverride } = resolveSeoText(
      seoRow,
      lang,
      fallbackTitle,
      metaDescription(excerpt, fallbackTitle),
    );
    const documentTitle = applyTitleSuffix(
      title,
      effectiveTitleSuffix(seoSettings),
      titleIsOverride,
    );
    const image = resolveSocialImage(seoRow, it.cover_image_url);
    const imageIsCard = socialImageIsGeneratedCard(seoRow, image);
    const head = buildContentHead({
      url,
      lang,
      type: isPost ? "article" : "website",
      title,
      documentTitle,
      description,
      image,
      publishedAt: it.published_at,
      modifiedAt: it.updated_at,
      tags,
      // Treść TESTOWA (slug strony albo sekcji `test-*`/`e2e-*`) nigdy nie jest
      // indeksowalna, nawet bez flagi `seo_noindex` (2026-10 audyt:
      // `/test-e2e-zakup` w indeksie) - `lib/seo/testContent.ts`.
      robots: isTestContentTrail(isPost ? "post" : "page", it.slug, loaderData.crumbs ?? [])
        ? "noindex, nofollow"
        : // Strona TECHNICZNA (konto, koszyk, personalizacja zainteresowań) -
          // `noindex, follow` bez względu na flagę w bazie: Google pokazywał
          // „Customize Interests" jako sitelink marki - `lib/seo/utilityPages.ts`.
          !isPost && isUtilityPageSlug(it.slug)
          ? "noindex, follow"
          : resolveRobotsMeta(seoRow),
      canonicalOverride: seoCanonicalOverride(seoRow),
      imageWidth: imageIsCard ? 1200 : undefined,
      imageHeight: imageIsCard ? 630 : undefined,
      imageAlt: image ? title : undefined,
      twitterSite: seoSettings.twitter_site || null,
    });
    const { origin } = splitUrl(url);
    // Emit the JSON-LD graph in <head> (not the body) so crawlers parse the
    // structured data early, before the full document streams. The article
    // node carries the AEO layer (section, keywords, abstract, speakable);
    // BreadcrumbList and the visible breadcrumb trail both derive from the
    // loader data, so crawlers and the first paint receive the same hierarchy.
    // Jeden seam dla wpisów i STRON (lib/keyTakeaways/resolve.ts) - to samo
    // rozstrzygnięcie zasila JSON-LD tutaj i sekcję w body niżej.
    const takeaways = resolveTakeaways(it, lang);
    // Ten sam seam co pasek ujawnienia w body: jedna funkcja domenowa rozstrzyga,
    // co jest ujawniane, więc <head> i widok nie mogą się rozjechać.
    // Zawężamy do wiersza WPISU, zamiast rzutować `PageData | PostData` na
    // wejście ujawnienia: strony nie mają tych kolumn, a TypeScript słusznie
    // odrzuca „typ słaby bez wspólnych właściwości". Ujawnienie dotyczy wpisów.
    const postDisclosure = isPost ? resolveDisclosure(it as PostData) : null;
    const parentCrumbs = [...(loaderData.crumbs ?? [])].sort((a, b) => a.depth - b.depth);
    const sectionCrumb = isPost
      ? parentCrumbs[parentCrumbs.length - 1]
      : parentCrumbs[parentCrumbs.length - 2];
    const jsonLd = buildArticleJsonLd({
      url,
      lang,
      isArticle: isPost,
      title,
      description,
      image,
      publishedAt: it.published_at,
      modifiedAt: it.updated_at,
      gated: isGatedMode(loaderData.access?.mode),
      section: sectionCrumb
        ? lang === "en"
          ? sectionCrumb.title_en || sectionCrumb.title_pl
          : sectionCrumb.title_pl || sectionCrumb.title_en
        : null,
      tags,
      takeaways,
      publisherLogoUrl:
        seoSettings.publisher_logo_url.trim() || (origin ? `${origin}/og-default.jpg` : null),
      speakable: isPost,
      // Drugi poziom oznaczenia (po widocznej etykiecie): dane strukturalne.
      // `resolveDisclosure` rozstrzyga to samo, co render paska, więc JSON-LD nie
      // może twierdzić czegoś innego niż to, co widzi czytelnik.
      sponsorName: postDisclosure?.advertiser ?? null,
      articleTypeOverride: postDisclosure ? articleJsonLdType(postDisclosure.kind) : null,
    });
    const breadcrumbLd = breadcrumbListJsonLd(
      buildBreadcrumbs(
        loaderData.crumbs ?? [],
        lang === "en" ? "en" : "pl",
        isPost ? title : undefined,
      ),
      origin,
      lang,
      // Ostatni okruszek (bieżąca strona/wpis) dostaje z tego adresu `item`.
      // `null`, gdy loader nie zwrócił hierarchii - Google wymaga co najmniej
      // dwóch pozycji, a sama „Strona główna" nie jest ścieżką okruszków.
      url,
    );
    // Tagi Highwire (citation_*) dla wpisów - Google Scholar/Zotero czytają je
    // z <head>. Lista autorów przychodzi z loadera (author_id + post_authors),
    // URL to kanoniczny adres z uwzględnieniem override'u SEO.
    const citationMeta =
      loaderData.kind === "post"
        ? citationMetaTags({
            title,
            authors: (loaderData.authors ?? []).map((a) => ({
              firstName: a.first_name,
              lastName: a.last_name,
              displayName: a.display_name,
            })),
            publishedAt: it.published_at,
            siteName: SITE_NAME,
            language: lang,
            url: seoCanonicalOverride(seoRow) || absoluteUrl(origin, splitUrl(url).path),
          })
        : [];
    return {
      ...head,
      meta: [...head.meta, ...citationMeta],
      // ŻADNEGO preloadu obrazu LCP z `head()`. Okładkę wpisu preloaduje sam
      // React 19: `<img fetchPriority="high">` z `PostLayoutRenderer` stoi
      // w powłoce SSR (nic nad nią nie zawiesza), więc Fizz wstawia
      // `<link rel="preload" as="image">` na początku `<head>` (klucz
      // `srcSet`+`sizes`). Link z `head()` szedł do `<head>` jako zwykły
      // hoistable, BEZ deduplikacji z tamtym - był identycznym duplikatem
      // (`documentPreloadDuplicates`; ten sam wzór co `blog.index.tsx`). Drogę
      // przez nagłówki odpowiedzi (103 Early Hints, NES Edge Cache) trzyma
      // nagłówek `Link` z loadera. Hero strony buildera idzie przez `preload()`
      // komponentu trasy (`usePreloadLcpImages`), deduplikowany z `<img>` po
      // tym samym kluczu.
      links: head.links,
      // safeJsonLd - editor-authored titles/excerpts must not be able to close
      // the <script> element and inject markup (stored XSS).
      scripts: [
        { type: "application/ld+json", children: safeJsonLd(jsonLd) },
        ...(breadcrumbLd
          ? [{ type: "application/ld+json", children: safeJsonLd(breadcrumbLd) }]
          : []),
      ],
    };
  },

  component: PublicPage,
  // Zimna nawigacja kliencka do wpisu/strony: artykułowy skeleton zamiast
  // pustego ekranu (spójnie z ArchiveSkeleton na trasach archiwów).
  pendingComponent: ContentSkeleton,
  notFoundComponent: PublicNotFound,
  errorComponent: PublicErrorComponent,
});

// Named (uppercase) component - hooks inside an inline lowercase
// `errorComponent` arrow violate rules-of-hooks (ESLint cannot treat it as a
// component, and neither can React DevTools).
// `error: unknown`, a nie `Error`, i to też jest odporność na wersję routera,
// nie ostrożność: `ErrorComponentProps` niesie dziś `error: unknown`
// (@tanstack/react-router 1.170.38), a rzucić w JavaScripcie można DOWOLNĄ
// wartością. Parametr szerszy niż deklarowany przez framework jest zgodny
// z KAŻDĄ wersją (kontrawariancja), a ten komponent i tak wyłącznie loguje
// wartość - surowy komunikat nigdy nie trafia do czytelnika.
function PublicErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  const copy = errorCopy();
  // Raw error.message is logged for diagnostics, never rendered to visitors.
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex-1 max-w-3xl mx-auto px-4 py-20 text-center">
      <h1 className="font-display text-2xl">{copy.errorTitle}</h1>
      <p className="text-sm text-muted-foreground mt-2">{copy.errorBody}</p>
      <button
        onClick={() => {
          router.invalidate();
          reset();
        }}
        className="mt-6 bg-brand text-brand-foreground px-4 py-2 rounded text-sm"
      >
        {copy.tryAgain}
      </button>
    </div>
  );
}

/**
 * JEDEN HAK I WCZESNY ZWROT, ZANIM ZACZNIE SIĘ CZYTANIE ŁADUNKU LOADERA.
 *
 * `Route.useLoaderData()` sięga po dopasowanie z kontekstu routera i wywraca
 * się (`router.stores` na `null`), kiedy komponent trasy jest montowany POZA
 * `RouterProvider`em. A tak właśnie jest montowany w dowodach KOMPOZYCJI tej
 * trasy (`__tests__/platformPublicRender.test.tsx`): `Route.options.component`
 * wprost nad samym `QueryClientProvider`em, żeby dowód o układzie strony nie
 * wymagał stawiania całego routera. `useRouter({ warn: false })` oddaje w tej
 * sytuacji wartość pustą zamiast rzucać, a brak routera znaczy dokładnie to,
 * co powinien: nie ma loadera, więc nie ma też renderu zdegradowanego.
 *
 * Odczyt ładunku mieszka przez to w OSOBNYM komponencie, a nie za `if`-em
 * w tym samym ciele - inaczej byłby hakiem warunkowym. Obecność routera nie
 * zmienia się w cyklu życia montażu, więc ta gałąź nie przemontowuje drzewa.
 */
function PublicPage() {
  const router = useRouter({ warn: false });
  if (!router) return <ResolvedPublicPage />;
  return <PublicPageFromLoader />;
}

function PublicPageFromLoader() {
  const { kind } = Route.useLoaderData();
  // Obraz kandydata LCP strony z buildera (P1.4): `preload()` w renderze
  // trasy = jedyny preload tego obrazu w preambule SSR (klucz wspólny
  // z automatycznym preloadem `<img>`). Wpisy i render zdegradowany: brak.
  // Loader liczy kandydata dla gościa i tylko na serwerze; hook działa tylko w SSR.
  // Lista z magazynu żądania, nie z danych loadera (P3.7b, T6).
  usePreloadLcpImages(useHeroPreloads());
  // BRAMKA DEGRADACJI STOI PRZED `useSuspenseQuery`, i to jest wymóg, nie
  // porządek: loader zdegradowany USUNĄŁ wpis treści z cache'u, więc
  // `useSuspenseQuery` zawiesiłby się tu na nowym pobraniu - na serwerze
  // bez końca, bo to ta sama baza, która właśnie nie odpowiedziała.
  if (kind === "degraded") return <DegradedPublicPage />;
  return <ResolvedPublicPage />;
}

/**
 * Render ZDEGRADOWANY: uczciwy komunikat zamiast miękkiego 404 na żywym
 * wpisie. Nagłówek ustawił już loader (`private, no-store`), więc ten HTML nie
 * zamarza na brzegu - wzór wspólny z `category.$slug.tsx`, `events.$slug.tsx`
 * i `podcast.$slug.tsx`.
 *
 * SAMOLECZENIE PO HYDRATACJI jest tu DODATKIEM ponad tamte trasy i ma powód:
 * tam degraduje się ozdoba albo lista, a tutaj znika CAŁA treść artykułu.
 * Loader kliencki biegnie bez budżetu (patrz `deadlineAt` wyżej), więc jedno
 * unieważnienie po zamontowaniu dociąga wpis, gdy baza wróciła, i czytelnik
 * nie musi klikać „spróbuj ponownie". JEDNORAZOWO: przy dalszej degradacji
 * ten sam komponent zostaje zamontowany, więc efekt się nie powtarza.
 */
function DegradedPublicPage() {
  const router = useRouter();
  useEffect(() => {
    void router.invalidate();
  }, [router]);
  return (
    <div className="container mx-auto max-w-3xl px-4 py-12">
      <DegradedDataNotice variant="page" />
    </div>
  );
}

function ResolvedPublicPage() {
  const params = Route.useParams() as { _splat?: string };
  const segments = splatToSegments(params._splat ?? "");
  const { data } = useSuspenseQuery(resolvedContentQueryOptions(segments));
  // The early return lives in this thin wrapper so ResolvedPage's hooks run
  // unconditionally (rules-of-hooks: a guard ABOVE hooks in the same component
  // changes the hook order between renders and crashes on the busiest route).
  if (!data) return <PublicNotFound />;
  return <ResolvedPage data={data} />;
}

function ResolvedPage({ data }: { data: ResolvedContent }) {
  const { i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language === "en" ? "en" : "pl";
  const it = data.item;
  const title = lang === "en" ? it.title_en || it.title_pl : it.title_pl || it.title_en;
  const isPost = data.kind === "post";
  const post = isPost ? (it as PostData) : null;
  // Surowa zajawka: lead nagłówka (`excerptToLead` w PostLayoutRenderer) musi
  // widzieć znacznik skrócenia WordPressa (`[&hellip;]`), który `cleanExcerpt`
  // zdejmuje.
  const rawExcerpt = post ? ((lang === "en" ? post.excerpt_en : post.excerpt_pl) ?? null) : null;
  const postTags = isPost
    ? (data as { tags?: Array<{ slug: string; name: string }> }).tags
    : undefined;
  const postCategories = useMemo(
    () =>
      isPost
        ? ((data as { categories?: Array<{ slug: string; name_pl: string; name_en: string }> })
            .categories ?? [])
        : [],
    [data, isPost],
  );
  // Kontekst targetingu reklam: slugi kategorii/tagów bieżącego posta.
  const adContent = isPost
    ? {
        categorySlugs: postCategories.map((c) => c.slug),
        tagSlugs: (postTags ?? []).map((tg) => tg.slug),
      }
    : undefined;
  const postAuthor = isPost
    ? ((
        data as {
          author?: {
            id: string;
            slug: string | null;
            display_name: string | null;
            first_name: string | null;
            last_name: string | null;
            avatar_url: string | null;
            bio_pl: string | null;
            bio_en: string | null;
            author_profile?: {
              avatar_url: string | null;
              job_title: string | null;
              company: string | null;
              bio_pl: string | null;
              bio_en: string | null;
              website_url: string | null;
              x_url: string | null;
              linkedin_url: string | null;
              facebook_url: string | null;
              instagram_url: string | null;
              spotify_url: string | null;
              custom_socials: Array<{ label: string; url: string; iconUrl?: string }>;
            } | null;
          } | null;
        }
      ).author ?? null)
    : null;
  // Autorzy do cytowań (główny + współautorzy, kolejność z loadera) i
  // kanoniczny URL analizy. getRequestUrl() jest izomorficzne (SSR: nagłówki
  // forwarded, klient: window.location), a splitUrl odcina query - obie strony
  // hydratacji liczą identyczny łańcuch.
  const citationAuthors: CitationAuthor[] = useMemo(
    () =>
      data.kind === "post"
        ? data.authors.map((a) => ({
            firstName: a.first_name,
            lastName: a.last_name,
            displayName: a.display_name,
          }))
        : [],
    [data],
  );
  const citationUrl = useMemo(() => {
    const override = seoCanonicalOverride(it as SeoFieldsRow);
    if (override) return override;
    // Adres pokazywany czytelnikowi (cytowanie) zawsze na domenie kanonicznej,
    // nigdy na hoście podglądu/hostingu.
    const { origin, path } = splitUrl(getRequestUrl());
    return absoluteUrl(publicFacingOrigin(origin), path);
  }, [it]);

  // Access rule (mode/teaser/plans/price) is non-sensitive and arrives from the
  // resolver, so the paywall teaser renders correctly even in anonymous SSR.
  const accessRule = data.access;
  const { data: globalLayoutSettings } = usePostLayoutSettings();
  const tocDefaults = useTocDefaults();
  // Tryb czytania (P0): między-strefowy budżet reklam strony artykułu oraz
  // gwarancja JEDNEGO spisu treści - gdy TOC jest w treści (showInBody),
  // panel czytania w sidebarze nie renderuje swojej kopii.
  const allowAd = useReadingAdBudget();
  const bodyTocActive = (() => {
    if (!post) return false;
    const mergedToc = mergeTocSettings(
      tocDefaults,
      (post.toc_override ?? null) as TocOverride | null,
    );
    return mergedToc.enabled && mergedToc.showInBody;
  })();
  useRecordPostView(isPost ? it.id : null, postAuthor?.id ?? null);
  // Meta: odsłona artykułu (po zgodzie marketingowej, bez tytułu i treści).
  useMetaViewContent(isPost ? it.id : null, "article");

  // Body columns arrive gated from the server: an unentitled / anonymous (SSR)
  // caller gets an all-null body, so premium content is never shipped. For an
  // entitled user who hard-loaded the page (anon SSR), re-request the body
  // client-side; `pickBody` then prefers the unlocked copy.
  const ssrBody: BodyParts = {
    content_pl: it.content_pl,
    content_en: it.content_en,
    builder_data: it.builder_data,
    blocks_data: (it as { blocks_data?: LocalizedBlocks | null }).blocks_data ?? null,
  };
  const needsUnlock = isGatedMode(accessRule?.mode) && !hasRenderableBody(ssrBody);
  const nonPasswordGate = needsUnlock && accessRule?.mode !== "password";
  const unlocked = useUnlockedContent(isPost ? "post" : "page", it.id, nonPasswordGate);
  // Password-gated entities take a separate unlock path (see Paywall below).
  const pwdUnlock = usePasswordUnlock(
    isPost ? "post" : "page",
    it.id,
    needsUnlock && accessRule?.mode === "password",
  );
  // Metering paywalla: nieuprawniony czytelnik może odblokować zabramkowany
  // byt "na licznik" (N darmowych/mies. - consume_metered_view). Uprawnionych
  // RPC i tak wypuszcza bez konsumpcji, więc równoległość z useUnlockedContent
  // jest bezpieczna. Anonim bez własnego limitu (rejestracyjna ściana) nie
  // wywołuje RPC - wariant "register" wynika z samych ustawień.
  const { session: authSession } = useAuth();
  const clubsModule = useClubsModule();
  const { data: meterSettingsData } = useMeteringSettings();
  const meterSettings = meterSettingsData ?? null;
  const meterEligible =
    nonPasswordGate &&
    meteringApplies(meterSettings, accessRule?.mode, accessRule?.metering_policy);
  const meterAttempt =
    meterEligible && (!!authSession || (meterSettings?.anon_monthly_limit ?? 0) > 0);
  const metered = useMeteredAccess(isPost ? "post" : "page", it.id, meterAttempt);
  // Gift Articles: wazny kod z URL (?gift=...) odblokowuje WPIS kazdemu
  // odbiorcy - takze anonimowemu - przez SECURITY DEFINER redeem_gift_link.
  // Realizacja startuje po hydracji (zwykly useQuery), wiec crawlery nie
  // zawyzaja licznika odslon linku.
  const giftCode = useGiftCodeFromUrl();
  const gifted = useGiftRedemption(
    isPost ? it.id : null,
    giftCode,
    isPost && nonPasswordGate && !!giftCode,
  );
  // Body sprzed prezentu decyduje o banerze: baner podarunkowy pokazujemy
  // tylko wtedy, gdy to WLASNIE kod (a nie wlasne uprawnienie czytelnika)
  // otworzyl tresc.
  const bodyBeforeGift = pickBody(
    pickBody(pickBody(ssrBody, unlocked), pwdUnlock.body),
    metered.body,
  );
  const body = pickBody(bodyBeforeGift, gifted.body);

  // Keep renderer memoization effective when membership, metadata or theme
  // queries update without changing the document. Content unlocks replace
  // these inputs and therefore still invalidate the preparation immediately.
  const rawDoc = useMemo(() => parseBuilderDoc(body.builder_data), [body.builder_data]);
  const rawHtml =
    lang === "en" ? body.content_en || body.content_pl : body.content_pl || body.content_en;

  // Block editor (Gutenberg/Foxiz-style) - wpisy w nowym formacie
  const blocksData = (body.blocks_data as LocalizedBlocks | null) ?? null;
  const blocksDoc: BlocksDoc | null = blocksData
    ? (blocksData[lang] ?? blocksData.pl ?? blocksData.en ?? null)
    : null;

  // Jedno wejście: builder + html rozwijane pod wspólnym licznikiem, manualny
  // <!--TOC--> generowany po drodze. Ta sama funkcja zasila /preview i homepage,
  // więc redaktor widzi to samo w każdym miejscu.
  const prepared = useMemo(
    () =>
      prepareContentForRender({
        editor: it.editor,
        builderDoc: rawDoc,
        blocksDoc,
        rawHtml: rawHtml ?? "",
        lang,
      }),
    [it.editor, rawDoc, blocksDoc, rawHtml, lang],
  );
  const doc = prepared.builderDoc;
  const processedHtml = prepared.html;
  const notes = prepared.footnotes;
  // Początek tekstu treści - lead, który go powtarza (automatyczna zajawka
  // WordPressa), nie jest renderowany w nagłówku. Tylko z treści dostarczonej
  // w SSR (`!needsUnlock` => `body` to `ssrBody`): odblokowanie po hydratacji
  // nie może zdjąć leadu i przesunąć nagłówka.
  const bodyStart = useMemo(
    () =>
      isPost && !needsUnlock
        ? bodyStartText({ editor: it.editor, builderDoc: rawDoc, blocksDoc, html: rawHtml, lang })
        : "",
    [isPost, needsUnlock, it.editor, rawDoc, blocksDoc, rawHtml, lang],
  );
  const articleRef = useRef<HTMLDivElement>(null);

  // Custom meta definitions (publicly readable, cached).
  const { data: customMetaDefs = [] } = useQuery({
    queryKey: ["customMetaDefs", "public"] as const,
    queryFn: () => listCustomMetaDefs(),
    staleTime: 5 * 60_000,
  });

  // Related posts global config (singleton). Per-post override merges on top.
  const { data: relatedGlobalCfg } = useQuery(relatedPostsConfigQueryOptions());
  const relatedOverride = (post?.related_override ?? null) as RelatedPostsOverride | null;
  const relatedCfg = mergeRelatedConfig(relatedGlobalCfg, relatedOverride);

  // Czas czytania - JEDNO źródło dla meta przy tytule, quick-view, widżetu
  // odsłuchu, JSON-LD i bloku reading-time. Parametry z /admin/reading-time
  // (site_settings.reading_time), treść AKTYWNEGO języka (PL i EN liczą się
  // niezależnie), a ręczne posts.read_minutes działa jako override redakcji.
  const readingTimeSettings = useReadingTimeSettings();
  const readMinutes = useMemo(
    () =>
      isPost
        ? resolveReadMinutes({
            manual: post?.read_minutes ?? null,
            sources: {
              html: processedHtml,
              docs: [doc, blocksDoc],
              extraText: excerptForReadingTime(post?.excerpt_pl, post?.excerpt_en, lang),
            },
            lang,
            settings: readingTimeSettings,
          })
        : null,

    [
      isPost,
      post?.read_minutes,
      post?.excerpt_pl,
      post?.excerpt_en,
      processedHtml,
      doc,
      blocksDoc,
      lang,
      readingTimeSettings,
    ],
  );

  // Pełna ścieżka strony-rodzica BIEŻĄCEGO wpisu (np. `analizy/energetyka`) -
  // z okruszków, które loader już niesie (`page_breadcrumbs` strony-rodzica),
  // bez żadnego odczytu. Z niej powstają adresy kanoniczne liczone na stronie
  // wpisu: własny (`currentPostCtx.href`) i sąsiadów stojących pod TĄ SAMĄ
  // stroną. `null` (strona albo brak okruszka rodzica) = linki jak dotąd.
  const postParentPath =
    (isPost && data.crumbs.find((c) => c.id === data.parentPageId)?.full_path) || null;

  // Prev/next footer navigation (show_prev_next). Client-side only and gated:
  // the query fires exclusively when the toggle is effectively on (global
  // setting or per-post override) for a published post, so it costs nothing
  // otherwise.
  const prevNextEnabled = Boolean(
    isPost &&
    post &&
    globalLayoutSettings &&
    mergeOverrides(globalLayoutSettings, post.layout_overrides ?? null).show_prev_next,
  );
  const { data: adjacentPosts } = useQuery(
    adjacentPostsQueryOptions(
      prevNextEnabled ? (post?.id ?? null) : null,
      prevNextEnabled ? (post?.published_at ?? null) : null,
    ),
  );
  const toNeighbor = (row: AdjacentPostRow | null | undefined) =>
    row
      ? {
          slug: row.slug,
          title: lang === "en" ? row.title_en || row.title_pl : row.title_pl || row.title_en,
          // Sąsiad pod tą samą stroną-rodzicem ma tę samą ścieżkę co bieżący
          // wpis: adres kanoniczny bez odczytu, także dla rodzica
          // zagnieżdżonego. Stopka ładuje oba odnośniki z wyprzedzeniem
          // (`preload="viewport"`), więc `/post/<slug>` płaciło tu 301 i dwa
          // odczyty bazy na KAŻDE wyświetlenie wpisu. Inny rodzic: jego slug
          // z osadzenia w odczycie sąsiada, gdy to strona najwyższego poziomu
          // (`postCanonicalHref` - ta sama reguła co listy). Rodzic
          // zagnieżdżony albo brak ścieżki: "post" - trasa /post/$slug
          // policzy ścieżkę w bazie.
          parent_path:
            postParentPath && row.parent_page_id === data.parentPageId
              ? postParentPath
              : (postCanonicalHref(row) && row.parent_page?.slug) || "post",
        }
      : null;
  const prevPost = toNeighbor(adjacentPosts?.prev);
  const nextPost = toNeighbor(adjacentPosts?.next);

  // Breadcrumbs are derived from loader data and must occupy their final
  // space in SSR. An effect inserted them after hydration (43 px in the CMS
  // visit trace) and also invalidated pending form Suspense boundaries.
  const crumbs = useMemo<BreadcrumbItem[]>(
    () => buildBreadcrumbs(data.crumbs, lang, isPost ? title : undefined),
    [data.crumbs, lang, title, isPost],
  );

  // JSON-LD is emitted in <head> via the route head() above, not in the body.

  // Outer article/page width honours /admin/content-area → wide_align_max_width
  // (fallback 1400 px). Bez tego, mimo ustawień w kokpicie, treść zawsze
  // "wpadałaby" w wąski kontener i po bokach zostawałaby pusta przestrzeń.
  const outerMaxWidthPx =
    globalLayoutSettings?.wide_align_max_width && globalLayoutSettings.wide_align_max_width > 0
      ? globalLayoutSettings.wide_align_max_width
      : 1400;
  const outerMaxStyle = { maxWidth: `${outerMaxWidthPx}px` } as const;
  const showPaywall = shouldShowPaywall(accessRule?.mode, body);

  const takeaways: readonly string[] = resolveTakeaways(it, lang);

  // Metadata and membership queries settle while widget chunks hydrate.
  // Reuse the context unless its content changes, so those unrelated updates
  // cannot invalidate a pending SSR form or dynamic-tag boundary.
  const currentPostCtx = useMemo<CurrentPostCtx>(
    () => ({
      kind: isPost ? "post" : "page",
      id: it.id,
      slug: it.slug ?? undefined,
      href: postParentPath && it.slug ? `/${postParentPath}/${it.slug}` : undefined,
      title_pl: it.title_pl ?? undefined,
      title_en: it.title_en ?? undefined,
      excerpt_pl: post?.excerpt_pl ?? undefined,
      excerpt_en: post?.excerpt_en ?? undefined,
      coverUrl: it.cover_image_url ?? undefined,
      publishedAt: it.published_at ?? undefined,
      readingTimeMin: readMinutes ?? undefined,
      author: postAuthor
        ? {
            id: postAuthor.id,
            name:
              postAuthor.display_name ||
              [postAuthor.first_name, postAuthor.last_name].filter(Boolean).join(" ") ||
              undefined,
            slug: postAuthor.slug ?? undefined,
            avatarUrl: postAuthor.author_profile?.avatar_url ?? postAuthor.avatar_url ?? undefined,
            jobTitle: postAuthor.author_profile?.job_title ?? undefined,
            company: postAuthor.author_profile?.company ?? undefined,
            bio_pl:
              preferCanonicalBio(postAuthor.bio_pl, postAuthor.author_profile?.bio_pl) ?? undefined,
            bio_en:
              preferCanonicalBio(postAuthor.bio_en, postAuthor.author_profile?.bio_en) ?? undefined,
            // contactEmail celowo pominięty: publiczna nakładka autora nie niesie
            // już PII kontaktowego (widok author_profiles_public bez contact_email);
            // wartość może nadal pochodzić z jawnego nadpisania w bloku admina.
            websiteUrl: postAuthor.author_profile?.website_url ?? undefined,
            xUrl: postAuthor.author_profile?.x_url ?? undefined,
            linkedinUrl: postAuthor.author_profile?.linkedin_url ?? undefined,
            facebookUrl: postAuthor.author_profile?.facebook_url ?? undefined,
            instagramUrl: postAuthor.author_profile?.instagram_url ?? undefined,
            spotifyUrl: postAuthor.author_profile?.spotify_url ?? undefined,
            customSocials: postAuthor.author_profile?.custom_socials ?? undefined,
          }
        : null,
      tags: postTags ?? [],
      categories: postCategories.map((c) => ({
        slug: c.slug,
        name: lang === "en" ? c.name_en || c.name_pl : c.name_pl || c.name_en,
      })),
      breadcrumbs: crumbs.map((b) => ({ label: b.label, href: b.href ?? undefined })),
    }),
    [
      isPost,
      it,
      post,
      readMinutes,
      postAuthor,
      postTags,
      postCategories,
      crumbs,
      lang,
      postParentPath,
    ],
  );

  // Baner odbiorcy - wylacznie gdy kod byl potrzebny (bez niego trafialby tu
  // paywall) i rozstrzygniety. Wariant bierzemy z POWODU zwroconego przez
  // serwer, zeby "budzet klikniec wyczerpany" i "link wygasl" nie zlewaly sie
  // w bezuzyteczne "link nieprawidlowy".
  const giftMattered = isPost && !!giftCode && shouldShowPaywall(accessRule?.mode, bodyBeforeGift);
  const bannerVariant = giftMattered && gifted.reason ? giftBannerVariant(gifted.reason) : null;

  // Układ bez okładki nad treścią (cover: "none" / wpis bez okładki): pierwszy
  // obraz artykułu bywa elementem LCP, więc silnik legacy-HTML nie może go
  // lazy-loadować (enhanceContentImages). Ta sama reguła co buildCoverPreload
  // w loaderze - preload i eager dotyczą dokładnie tego samego przypadku
  // (wyjątek: okładka `data:` jest malowana, ale nie ma czego preloadować).
  //
  // KANDYDAT LCP WPISU (P1.4: jeden `data-lcp-candidate` na stronę). Ta sama
  // flaga wybiera właściciela: okładka nad treścią (`coverLcpCandidate` ->
  // znacznik na jej `<img>`) ALBO dokument buildera w treści (`lcpOwner`),
  // nigdy oba. Warunek jest dosłownie `showCover` z `PostLayoutRenderer` (ten
  // sam preset z `findLayout`/`pickLayoutId` i ten sam adres okładki), więc
  // znacznik dostaje dokładnie malowany obraz. Kopia, nie wspólna funkcja
  // w `postLayouts.ts`: ten moduł jedzie w chunku bootu `app-initial` (loader
  // trasy), więc nowy eksport dokładał bajty do bootu KAŻDEJ strony (zmierzone
  // na buildzie), a warunek czytają wyłącznie komponenty wpisu. Zgodność kopii
  // pilnują testy `platformPublicRender`, `PostLayoutRenderer.test`
  // i `postCoverLcpOwnership.ssr`. Okładka `data:` też jest kandydatem: jest
  // malowana i bywa elementem LCP (wpis LCP niesie element, więc loader bootu
  // przyjmuje go regułą (i) bez preloadu), a dokument buildera nie jest wtedy
  // właścicielem. Zapas `false` (strona albo ustawienia układu jeszcze bez
  // danych - wtedy gałąź `PostLayoutRenderer` niżej się nie renderuje) zostawia
  // własność treści, jak dotąd.
  const coverAboveBody = (() => {
    if (!isPost || !post || !globalLayoutSettings) return false;
    const fmt: PostFormat = (post.layout_overrides?.format ??
      post.post_format ??
      "standard") as PostFormat;
    const preset = findLayout(
      fmt,
      pickLayoutId(globalLayoutSettings, fmt, post.layout_overrides?.layout),
    );
    return rendersCover(preset) && !!post.cover_image_url;
  })();

  const contentBlock = (
    // `data-reading` tylko dla wpisów: kolumna tekstu i typografia artykułu
    // (styles.css, „Kolumna tekstu wpisu”); strony renderują ten sam blok bez niej.
    <div ref={articleRef} className="article-body" data-reading={isPost ? "article" : undefined}>
      {bannerVariant && <GiftBanner variant={bannerVariant} />}
      {accessRule && showPaywall ? (
        <Paywall
          rule={accessRule}
          lang={lang}
          fallbackText={excerptToLead(rawExcerpt).text ?? null}
          onPasswordVerify={pwdUnlock.verify}
          passwordVerifying={pwdUnlock.loading}
          meterSettings={meterSettings}
          meterApplies={meterEligible}
          meterState={metered.meter}
        />
      ) : (
        <>
          {/* Licznik "zostało N" w warstwie treści - tylko gdy body przyszło
              "na licznik" (meterCounterVisible: granted + show_counter +
              realny limit; uprawnieni czytelnicy nigdy go nie widzą). */}
          {metered.meter && meterCounterVisible(metered.meter) && hasRenderableBody(body) && (
            <MeterBanner meter={metered.meter} />
          )}
          {isPost && <PostSeriesNav postId={it.id} lang={lang} />}
          {(() => {
            const hasBullets = takeaways.length > 0;
            const tocOverride = (post?.toc_override ?? null) as TocOverride | null;
            return (
              <>
                {/* Tylko realne punkty trafiają na stronę publiczną - placeholder
                    „uzupełnij punkty" był widoczny dla czytelników przy postach
                    bez takeaways. Puste = nie renderujemy sekcji. */}
                {hasBullets && (
                  <KeyTakeaways
                    items={takeaways}
                    variantOverride={it.takeaways_variant ?? undefined}
                  />
                )}
                {/* Widget odsłuchu został przeniesiony do sidebar (nad "Spis treści"). */}
                {isPost && (
                  <InlineToc
                    blocksDoc={blocksDoc}
                    defaults={tocDefaults}
                    override={tocOverride}
                    lang={lang}
                  />
                )}
              </>
            );
          })()}
          <ContentRenderer
            editor={it.editor}
            builderDoc={doc}
            blocksDoc={blocksDoc}
            html={processedHtml}
            lang={lang}
            postId={isPost ? it.id : undefined}
            currentPostCtx={currentPostCtx}
            stream
            eagerFirstImage={isPost && !coverAboveBody}
            // Okładka nad treścią jest wtedy JEDYNYM kandydatem LCP wpisu
            // (znacznik: `coverLcpCandidate` niżej; preload: React z jej
            // `<img fetchPriority="high">` + nagłówek `Link` z loadera), więc
            // dokument buildera w treści nie wyznacza drugiego (P1.4: jeden
            // `data-lcp-candidate` na stronę).
            lcpOwner={!coverAboveBody}
          />
          <FootnotesList notes={notes} lang={lang} />
        </>
      )}
    </div>
  );

  const adPageType: AdPageType = isPost ? "post" : "page";

  // Posts: render via PostLayoutRenderer with merged global+override settings.
  if (isPost && post && globalLayoutSettings) {
    const overrides = post.layout_overrides ?? null;
    const format: PostFormat = (overrides?.format ?? post.post_format ?? "standard") as PostFormat;
    const layoutId = pickLayoutId(globalLayoutSettings, format, overrides?.layout);
    const merged = mergeOverrides(globalLayoutSettings, overrides);
    // Layout redakcyjny (WSJ) przenosi akcje do nagłówka - wtedy nie
    // powielamy ich w pasku quick-view ani w rzędzie mobilnym.
    const editorialActions = findLayout(format, layoutId).headerActions === true;
    // "Udostepnij pelny artykul" - w wierszu quick-view nad trescia lub, gdy
    // pasek jest wylaczony, jako samodzielny wiersz akcji. Wpisy na haslo sa
    // wykluczone na stale (sekret autora nie chodzi linkiem). W nagłówku
    // redakcyjnym przycisk stoi obok badge'a Google niezaleznie od paywalla -
    // sam komponent rozstrzyga faze (logowanie / plany / link).
    // Poza wpisami na haslo przycisk pokazujemy zawsze - takze w layoutach
    // nieredakcyjnych i bez paywalla (mobile: obok badge'a Google).
    const shareableArticle = accessRule?.mode !== "password";
    // Czy rząd badge'ów ma się w ogóle pojawić, gdy wpis nie ma kategorii -
    // materiał komercyjny bez kategorii nadal potrzebuje oznaczenia.
    const sponsoredInMeta = post.is_sponsored === true || post.sponsored_affiliate === true;
    const giftButton = shareableArticle ? (
      <GiftArticleButton
        postId={it.id}
        title={title}
        url={citationUrl}
        lang={lang}
        gated={isGatedMode(accessRule?.mode)}
      />
    ) : null;
    // Obok akcji podarunkowej stoi badge „Preferowane zrodlo w Google".
    const articleActions = (
      <div className="no-print flex w-full flex-wrap items-stretch gap-2 sm:w-auto">
        {giftButton && (
          <span className="min-w-0 flex-1 basis-[140px] [&_button]:h-full [&_button]:w-full">
            {giftButton}
          </span>
        )}
        <GooglePreferredSourceBadge
          entityId={it.id}
          className="!w-auto shrink-0 grow-0 basis-auto [&>a]:h-full [&>a]:w-full [&>a]:justify-center"
        />
      </div>
    );
    // Odsłuch (karta mobilna, karta w sidebarze i globalny player - także
    // wgrana narracja `audio_url_*`) tylko dla treści, którą czytelnik już
    // widzi, i nigdy dla wpisu na hasło:
    //  * HASŁO - `/api/public/post-tts` nie dostaje dowodu odblokowania hasłem,
    //    więc zawsze oddaje 404 (także po odblokowaniu), a narracja przed
    //    odblokowaniem wydałaby treść spoza bramki hasła;
    //  * paywall widoczny (treść nieodblokowana) - TTS odmawia nieuprawnionym
    //    tym samym 404, a narracja wydałaby treść zza paywalla.
    // Wpis publiczny słucha jak dotąd, uprawniony czytelnik members/paid - po
    // odblokowaniu treści. `listen` niesie też dane wizytówki autora w
    // sidebarze, więc bez odsłuchu przekazujemy go z `playable: false` (karta
    // odsłuchu znika, wizytówka zostaje) i bez adresu narracji.
    const listenAvailable =
      format !== "audio" && format !== "video" && accessRule?.mode !== "password" && !showPaywall;
    const narrationUrl = (lang === "en" ? post.audio_url_en : post.audio_url_pl) ?? null;

    return (
      <div
        className="flex min-w-0 w-full max-w-full flex-col overflow-x-clip bg-background text-foreground"
        data-page-template="post"
      >
        <PostContentStyle />
        <div
          style={outerMaxStyle}
          className="article-page-shell min-w-0 flex-1 w-full max-w-full mx-auto px-4 lg:px-8 pt-4 pb-10"
        >
          <PrintBriefHeader lang={lang} url={citationUrl} />
          <Breadcrumbs items={crumbs} />
          {allowAd("top_of_post") && (
            <AdZone
              position="top_of_post"
              pageType={adPageType}
              pageId={it.id}
              className="mb-6"
              content={adContent}
            />
          )}
          <PostLayoutRenderer
            format={format}
            layoutId={layoutId}
            settings={merged}
            title={title}
            excerpt={rawExcerpt}
            bodyStartText={bodyStart}
            coverImageUrl={it.cover_image_url}
            coverViewTransitionId={it.id}
            // Para z `lcpOwner={!coverAboveBody}` treści wyżej: dokładnie jeden
            // właściciel znacznika `data-lcp-candidate` (komentarz `coverAboveBody`).
            coverLcpCandidate={coverAboveBody}
            entityId={it.id}
            entityType="post"
            sidebarOverride={overrides?.has_sidebar ?? null}
            meta={
              <PostOverlayMeta
                lang={lang}
                author={postAuthor}
                publishedAt={it.published_at}
                readMinutes={editorialActions ? null : readMinutes}
                hideReadTimeOnMobile
                customMeta={
                  <CustomMetaList defs={customMetaDefs} values={post.custom_meta} lang={lang} />
                }
              />
            }
            // Badge w rzędzie nad tytułem obok kategorii. Duplikacja z paskiem
            // nad treścią jest zamierzona: UOKiK zaleca oznaczenie widoczne
            // niezależnie od miejsca wejścia w materiał, a rząd badge'ów jest
            // jedynym elementem, który w layoucie z okładką-overlayem stoi
            // ponad zgięciem także na mobile.
            categoryBadges={
              postCategories.length > 0 || sponsoredInMeta ? (
                <>
                  <SponsoredBadge post={post} lang={lang} />
                  {postCategories.length > 0 && (
                    <CategoryBadges items={postCategories} lang={lang} />
                  )}
                </>
              ) : null
            }
            headerActions={editorialActions ? articleActions : undefined}
            content={
              <>
                {/* Desktop: pasek quick-view (czas czytania + aktualizacja).
                    Na mobile jego miejsce zajmuje widget odsluch/pobranie. */}
                {merged.quick_view_info ? (
                  <div className="hidden sm:block">
                    <QuickViewInfoBar
                      lang={lang}
                      readMinutes={readMinutes}
                      publishedAt={it.published_at}
                      updatedAt={it.updated_at}
                      primaryCategory={postCategories[0]}
                      trailing={editorialActions ? undefined : articleActions}
                    />
                  </div>
                ) : null}
                {/* Mobile: akcja "Udostepnij pelny artykul" + badge Google -
                    dwie rowne kolumny o tej samej szerokosci i wysokosci,
                    tak jak para przyciskow na desktopie. W layoucie
                    redakcyjnym akcje stoja juz w naglowku. */}
                {!editorialActions && (
                  <div className="no-print mb-3 grid grid-cols-2 items-stretch gap-2 sm:hidden">
                    {giftButton && (
                      <span className="min-w-0 [&_button]:h-full [&_button]:w-full">
                        {giftButton}
                      </span>
                    )}
                    <GooglePreferredSourceBadge
                      device="mobile"
                      entityId={it.id}
                      className="min-w-0 [&>a]:h-full [&>a]:w-full [&>a]:justify-center [&>a]:whitespace-normal"
                    />
                  </div>
                )}

                {/* Mobile: odsłuch artykułu (SidebarListenCard) na całą szerokość
                    bezpośrednio pod sekcją "Share article + Recommend us". Na
                    desktop karta mieszka w sidebarze, więc tutaj pokazujemy ją
                    tylko poniżej breakpointu `lg`. */}
                {listenAvailable && (
                  <div className="no-print mb-6 lg:hidden">
                    <SidebarListenCard
                      postId={post.id}
                      lang={lang}
                      title={title}
                      author={
                        postAuthor?.display_name ||
                        [postAuthor?.first_name, postAuthor?.last_name].filter(Boolean).join(" ") ||
                        null
                      }
                      authorHref={postAuthor?.slug ? `/author/${postAuthor.slug}` : null}
                      readMinutes={readMinutes}
                      audioUrl={narrationUrl}
                      variant="full-width"
                    />
                  </div>
                )}

                {!merged.quick_view_info && !editorialActions && (
                  <div className="no-print mb-4 hidden justify-end sm:flex">{articleActions}</div>
                )}
                {/* Ujawnienie komercyjne NAD treścią i POZA `.article-body`.
                    Dwa powody, oba niekosmetyczne:
                      * `.article-body` jest selektorem `speakable` oraz
                        paywallowego `hasPart` w JSON-LD (lib/seo/meta.ts) -
                        wciągnięcie tam etykiety kazałoby asystentom głosowym
                        czytać ją jako początek artykułu, a Google traktować jako
                        treść płatną;
                      * pasek nie przechodzi przez `allowAd()` - legalne
                        oznaczenie nie może zniknąć, bo wyczerpał się budżet
                        slotów reklamowych albo czytelnik włączył tryb czytania.
                    Renderuje się serwerowo, więc widzi je też crawler i czytelnik
                    bez JS (Rekomendacje UOKiK: widoczne bez rozwijania). */}
                <SponsoredDisclosure post={post} lang={lang} />
                {contentBlock}
                {relatedCfg.enabled && relatedCfg.position === "after_paragraph" && (
                  <Suspense fallback={null}>
                    <RelatedPostsAfterParagraph
                      containerRef={articleRef}
                      afterParagraph={relatedCfg.after_paragraph}
                      scanKey={`${it.id}-${lang}`}
                      postId={post.id}
                      lang={lang}
                      override={relatedOverride}
                    />
                  </Suspense>
                )}
                {allowAd("mid_post") && (
                  <MidPostAds
                    articleRef={articleRef}
                    pageType={adPageType}
                    pageId={it.id}
                    scanKey={`${it.id}-${lang}`}
                    content={adContent}
                  />
                )}
              </>
            }
            sidebar={
              <>
                {post ? (
                  <PostSidebarRenderer
                    postId={post.id}
                    postTitle={title}
                    lang={lang}
                    tags={postTags}
                    adContent={adContent}
                    relatedOverride={relatedOverride}
                    suppressToc={bodyTocActive}
                    suppressAds={!allowAd("sidebar")}
                    layoutId={
                      (post as unknown as { sidebar_layout_id?: string | null })
                        .sidebar_layout_id ?? null
                    }
                    listen={
                      format !== "audio" && format !== "video"
                        ? {
                            postId: post.id,
                            title,
                            author:
                              postAuthor?.display_name ||
                              [postAuthor?.first_name, postAuthor?.last_name]
                                .filter(Boolean)
                                .join(" ") ||
                              null,
                            authorId: postAuthor?.id ?? null,
                            authorHref: postAuthor?.slug ? `/author/${postAuthor.slug}` : null,
                            authorAvatarUrl:
                              postAuthor?.author_profile?.avatar_url ??
                              postAuthor?.avatar_url ??
                              null,
                            authorJobTitle: postAuthor?.author_profile?.job_title ?? null,
                            authorCompany: postAuthor?.author_profile?.company ?? null,
                            authorBio:
                              (lang === "en"
                                ? preferCanonicalBio(
                                    postAuthor?.bio_en ?? null,
                                    postAuthor?.author_profile?.bio_en ?? null,
                                  )
                                : preferCanonicalBio(
                                    postAuthor?.bio_pl ?? null,
                                    postAuthor?.author_profile?.bio_pl ?? null,
                                  )) ?? null,
                            // E-mail autora nie płynie już z publicznej nakładki
                            // (PII poza publicznym gruntem od 20260730120000).
                            authorEmail: null,
                            authorXUrl: postAuthor?.author_profile?.x_url ?? null,
                            authorLinkedinUrl: postAuthor?.author_profile?.linkedin_url ?? null,
                            authorFacebookUrl: postAuthor?.author_profile?.facebook_url ?? null,
                            authorInstagramUrl: postAuthor?.author_profile?.instagram_url ?? null,
                            authorWebsiteUrl: postAuthor?.author_profile?.website_url ?? null,
                            authorSpotifyUrl: postAuthor?.author_profile?.spotify_url ?? null,
                            authorCustomSocials: postAuthor?.author_profile?.custom_socials ?? null,
                            readMinutes,
                            audioUrl: listenAvailable ? narrationUrl : null,
                            playable: listenAvailable,
                          }
                        : null
                    }
                  />
                ) : (
                  <FloatingShareBar
                    title={title}
                    lang={lang}
                    variant="sidebar"
                    settings={bodyTocActive ? { showToc: false } : undefined}
                  />
                )}
              </>
            }
            footer={
              <>
                <PostFooterBars
                  settings={merged}
                  lang={lang}
                  tags={postTags}
                  prev={prevPost}
                  next={nextPost}
                  author={
                    postAuthor
                      ? {
                          display_name:
                            postAuthor.display_name ||
                            [postAuthor.first_name, postAuthor.last_name]
                              .filter(Boolean)
                              .join(" ") ||
                            null,
                          avatar_url:
                            postAuthor.author_profile?.avatar_url ?? postAuthor.avatar_url ?? null,
                          bio:
                            lang === "en"
                              ? preferCanonicalBio(
                                  postAuthor.bio_en,
                                  postAuthor.author_profile?.bio_en,
                                )
                              : preferCanonicalBio(
                                  postAuthor.bio_pl,
                                  postAuthor.author_profile?.bio_pl,
                                ),
                        }
                      : null
                  }
                />
                {/* Atrybucja organizacji pod materiałem, obok karty autora -
                    to informacja o pochodzeniu, nie oznaczenie prawne, więc jej
                    miejsce jest w stopce artykułu, a nie nad treścią (tam stoi
                    ujawnienie komercyjne, które ma inny status). */}
                <PostOrganizationCard post={post} className="mt-6" />
                <PostFeedback postId={post.id} lang={lang} />
                <PostChangelog postId={post.id} lang={lang} />
                {merged.show_citation && (
                  <CitationBox
                    title={title}
                    lang={lang}
                    publishedAt={post.published_at}
                    authors={citationAuthors}
                    url={citationUrl}
                  />
                )}
                {relatedCfg.enabled && relatedCfg.position === "end" && (
                  <div className="no-print">
                    <Suspense fallback={null}>
                      <RelatedPosts postId={post.id} lang={lang} override={relatedOverride} />
                    </Suspense>
                  </div>
                )}
                {postCategories[0] && (
                  <div className="no-print my-8">
                    <PostCategoryArchive
                      category={postCategories[0]}
                      currentPostId={post.id}
                      lang={lang}
                    />
                  </div>
                )}
                {allowAd("bottom_of_post") && (
                  <AdZone
                    position="bottom_of_post"
                    pageType={adPageType}
                    pageId={it.id}
                    className="my-6"
                    content={adContent}
                  />
                )}
                {merged.show_bottom_newsletter && (
                  <div className="no-print">
                    <Suspense fallback={null}>
                      <NewsletterForm lang={lang} source={`post:${post.slug}`} />
                    </Suspense>
                  </div>
                )}
                {/* Klucz zeruje „już w kadrze" przy przejściu na inny artykuł.
                    Kto nie może przeczytać tekstu, nie dostaje zaproszenia do
                    rozmowy o nim; sama lista wątków zależy od klubu. */}
                {clubsModule.enabled && (
                  <PostClubDiscussionSlot
                    key={post.id}
                    postId={post.id}
                    title={title}
                    lang={lang}
                    canStart={!showPaywall && accessRule?.mode !== "password"}
                  />
                )}
                <div className="no-print">
                  <CommentsSection postId={post.id} lang={lang} />
                </div>
              </>
            }
          />
          <FootnoteTooltips notes={notes} containerRef={articleRef} />
          <GlossaryHighlighter containerRef={articleRef} lang={lang} scanKey={`${it.id}-${lang}`} />
          {merged.show_quote_share && (
            <QuoteShareBar containerRef={articleRef} url={citationUrl} lang={lang} />
          )}
          {merged.auto_load_next_post && (
            <AutoLoadNextPost
              currentPostId={post.id}
              parentPageId={data.parentPageId}
              currentPublishedAt={post.published_at}
              lang={lang}
            />
          )}
        </div>

        {allowAd("footer_slideup") && <FooterSlideup pageType={adPageType} pageId={it.id} />}
      </div>
    );
  }

  // Pages authored in the CMS builder are self-contained (hero, sections,
  // own headings, own container widths). Render them bare and full width so
  // the published page matches the builder canvas 1:1 - no auto-injected
  // max-w wrapper, breadcrumbs or ads above the document.
  //
  // H1: nie zgadujemy. `builderDocHasTopHeading` czyta dokument, więc strona
  // z własnym nagłówkiem poziomu 1 nie dostaje drugiego (defekt SEO), a strona
  // bez nagłówka nie zostaje bez żadnego (defekt a11y) - patrz BuilderPageShell.
  const page = it as PageData;
  if (it.editor === "builder") {
    return (
      <BuilderPageShell
        title={title}
        hasOwnTopHeading={builderDocHasTopHeading(doc)}
        headerOverride={page.header_override ?? null}
        footer={<FooterSlideup pageType={adPageType} pageId={it.id} />}
      >
        {contentBlock}
      </BuilderPageShell>
    );
  }

  // Pages: pick template (default/full_width/landing/archive_listing/contact).
  const tpl = findPageTemplate(page.template_type ?? "default");
  const pageFullWidth = tpl.fullWidth;
  const parentPath = data.crumbs
    .slice(0, -1)
    .map((c) => c.slug)
    .concat(page.slug)
    .join("/");

  const pageBody = (
    <>
      {tpl.id !== "landing" && <Breadcrumbs items={crumbs} />}
      <AdZone
        position="top_of_post"
        pageType={adPageType}
        pageId={it.id}
        className="mb-6"
        content={adContent}
      />
      {/* Tytuł strony z globalnych tokenów H1 (Admin -> Opcje motywu ->
          Rozmiary czcionek) - zamiast twardych text-4xl/text-5xl. */}
      <h1 className="page-title-typography font-display mb-4">{title}</h1>
      {contentBlock}
      {tpl.id === "archive_listing" && (
        <ArchiveListing parentPageId={it.id} lang={lang} parentPath={parentPath} />
      )}
      {tpl.id === "contact" && <ContactForm lang={lang} />}
      <AdZone
        position="bottom_of_post"
        pageType={adPageType}
        pageId={it.id}
        className="my-6"
        content={adContent}
      />
      <FootnoteTooltips notes={notes} containerRef={articleRef} />
    </>
  );

  // Rama strony (Opcje motywu -> Układ strony, `@/lib/layout/pageWidth`): na
  // desktopie żaden szablon strony nie jest szerszy niż `--nes-page-max-width`.
  // Szablon standardowy zachowuje własną szerokość (Obszar treści), szablony
  // „pełna szerokość” i landing wypełniają całą ramę. Wpisy mają osobną ramę
  // (`outerMaxStyle` wyżej) i ten limit ich nie dotyczy.
  const pageFrameStyle = {
    maxWidth: pageFullWidth ? PAGE_FULL_MAX_WIDTH : pageCappedMaxWidth(outerMaxWidthPx),
  } as const;

  if (tpl.bare) {
    return (
      <div className="flex flex-col bg-background text-foreground" data-page-template={tpl.id}>
        <div style={pageFrameStyle} className="flex-1 w-full mx-auto">
          {pageBody}
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col bg-background text-foreground"
      data-page-template={tpl.id}
      data-page-header-override={page.header_override ?? "default"}
    >
      <div style={pageFrameStyle} className="flex-1 w-full mx-auto px-4 lg:px-8 pt-4 pb-10">
        {pageBody}
      </div>
      <FooterSlideup pageType={adPageType} pageId={it.id} />
    </div>
  );
}

// PublicNotFound is shared with the taxonomy/author archives (see
// @/components/molecules/PublicNotFound) so 404 copy never diverges.
