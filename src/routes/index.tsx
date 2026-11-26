import { widgetPreloadHeaders } from "@/lib/seo/widgetPreloads";
import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { isServer } from "@tanstack/router-core/isServer";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Suspense, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { FooterSlideup } from "@/components/ads/FooterSlideup";
import { homeBuilderSource, homeContent } from "@/components/home/atoms/homeRenderMode";
import { HomeSrHeading } from "@/components/home/atoms/HomeSrHeading";
import { homeSrHeadingText } from "@/components/home/atoms/homeHeadingSource";
import { HomeBuilderContent } from "@/components/home/molecules/HomeBuilderContent";
import { HomeEmptyNotice } from "@/components/home/molecules/HomeEmptyNotice";
import { HomeErrorNotice } from "@/components/home/molecules/HomeErrorNotice";
import { HomeNotFoundNotice } from "@/components/home/molecules/HomeNotFoundNotice";
import { HomeLoadingNotice } from "@/components/home/molecules/HomeLoadingNotice";
import { LatestPostsHome } from "@/components/home/organisms/LatestPostsHome";
import { parseBuilderDoc } from "@/lib/builder/parse";
import { warmLatestPostsSuperset } from "@/lib/builder/latestPostsSuperset";
import { prepareContentForRender } from "@/lib/content/prepareContent";
import {
  ABOVE_FOLD_SECTION_COUNT,
  prefetchAboveFoldQueries,
  sectionQueryOptionsList,
} from "@/lib/builder/prefetch";
import {
  blogArchiveQueryOptions,
  homePageQueryOptions,
  homepageModeQueryOptions,
  resolvePostsPerPage,
  type BlogArchiveResult,
} from "@/lib/queries/public";
import { parsePageSearch } from "@/lib/routing/pageSearch";
import { getRequestUrl, isSearchCrawlerRequest } from "@/lib/seo/request";
import { activeLang } from "@/lib/seo/head";
import {
  buildContentHead,
  imagePreloadLinkHeaderValue,
  splitUrl,
  siteTitle,
  siteDescription,
  type ImagePreloadInput,
} from "@/lib/seo/meta";
import { builderHeroPreloads, lcpPreloadLinkHeaderValue } from "@/lib/builder/heroImage";
import { usePreloadLcpImages, type LcpImagePreload } from "@/lib/builder/aboveFold";
import { isSsrRequest } from "@/lib/ssr/isSsrRequest";
import { rememberHeroPreloads, useHeroPreloads } from "@/lib/builder/heroPreloadStore";
import { buildImageSrcSet } from "@/lib/cropSizes";
import { CARD_IMAGE_SIZES } from "@/lib/cardImageSizes";
import {
  organizationJsonLd,
  safeJsonLd,
  siteNavigationJsonLd,
  webSiteJsonLd,
} from "@/lib/seo/jsonld";
import { labelFor } from "@/lib/seo/footerNavigation";
import { primarySiteSections } from "@/lib/seo/primaryNavigation";
import {
  TRANSPARENCY_VISIBILITY_KEY,
  resolveTransparencyVisibilityValue,
} from "@/lib/transparency/visibilityModel";
import { organizationIdentityFor } from "@/lib/seo/organizationIdentity";
import { resolveRobotsMeta, resolveSocialImage, seoCanonicalOverride } from "@/lib/seo/fields";
import { resolveHomepageSeoText } from "@/lib/seo/homepageSeo";
import { parseSeoSettings } from "@/lib/seo/settings";
import { siteSettingsQueryOptions, type SettingsMap } from "@/lib/useSiteSetting";
import { currentLang } from "@/lib/i18n/localeRuntime";
import {
  appendLinkHeader,
  markCrawlerUnavailable,
  registerDocumentCompletenessCheck,
  setCacheControlHeader,
} from "@/lib/http/responseHeaders";
import { chromeDegradedCacheControl } from "@/lib/http/cachePolicy";
import {
  loadResilient,
  resilientCacheControl,
  trackSsrQueryCompleteness,
} from "@/lib/ssr/resilientLoad";
import {
  HOME_ABOVE_FOLD_BUDGET_MS,
  hasSsrQueryData,
  homeContentDeadline,
  homeSsrDeadline,
  remainingHomeBudget,
} from "@/lib/ssr/homeSsrBudget";

// Keep route boundary declarations above createFileRoute. The production route
// splitter evaluates route options separately and a later declaration can be in
// the temporal dead zone while the generated route module is initialized.
//
// Sama TREŚĆ obu powierzchni awaryjnych mieszka w molekułach
// (`components/home/molecules/*Notice`), które czytają dwujęzyczny słownik
// `lib/errorCopy.ts`. Tutaj zostaje wyłącznie to, co wymaga kontekstu trasy:
// zgłoszenie błędu do konsoli i unieważnienie danych routera przy ponowieniu.
//
// Typ propsów to `ErrorComponentProps` frameworka, nie własne `{ error: Error }`:
// od router-core 1.171.37 granica podaje `error: unknown` (rzucić można
// cokolwiek), a komponent i tak tylko loguje wartość. Węższa adnotacja nie
// jest niewinna - niezgodny `errorComponent` wywraca dopasowanie CAŁEGO obiektu
// opcji `createFileRoute`, więc TS nie wnioskuje już typów z `loaderDeps`
// i `loader` (`deps` spada do `{}`, `loaderData` w `head` do `never`).
function HomeErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  // Nazwa serwisu z TEGO SAMEGO źródła co `h1` i DOMYŚLNY `<title>` strony
  // głównej (`homeSrHeadingText`; własny tytuł SEO strony zmienia tylko
  // `<title>`, nie nazwę serwisu). Odczyt z cache, nie zapytanie: granica błędu nie
  // może zależeć od danych, które właśnie mogły zawieść - brak ustawień daje
  // stałą marki.
  const settings = useQueryClient().getQueryData<SettingsMap>(siteSettingsQueryOptions.queryKey);
  const lang = currentLang() === "en" ? "en" : "pl";
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <HomeErrorNotice
      brand={homeSrHeadingText(settings ?? {}, lang)}
      onRetry={() => {
        router.invalidate();
        reset();
      }}
    />
  );
}

function HomeNotFoundComponent() {
  return <HomeNotFoundNotice />;
}

export const Route = createFileRoute("/")({
  // Paginacja trybu "najnowsze wpisy" żyje w URL-u (?page=N) - każda strona
  // wyników ma własny, indeksowalny i cache'owalny adres (ten sam kontrakt co
  // /blog; wspólny parser trzyma oba URL-e w identycznej semantyce). W trybie
  // strony statycznej parametr jest ignorowany przez render, a canonical i tak
  // wskazuje czysty "/" (splitUrl odcina query), więc nie tworzy duplikatów.
  validateSearch: parsePageSearch,
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: async ({ context, deps }) => {
    // The homepage `/` is the single most important - and most requested -
    // route, so it MUST NOT be a single point of total failure (the same
    // reasoning the root loader spells out for its allSettled warm-up). A
    // transient backend blip on the critical fetch here (`homePageQueryOptions`
    // / `blogListQueryOptions` / `siteSettingsQueryOptions` all `throw` on a
    // PostgREST error) used to bubble out of SSR as an opaque h3 500. Worse,
    // the edge cache header was set at the TOP of this loader, BEFORE the
    // fetch - so a degraded render could be emitted with a long s-maxage /
    // stale-while-revalidate policy and re-served to everyone until
    // revalidation. Fetch defensively instead: settle what we can, seed safe
    // fallbacks for anything that fails, and gate the shared-cache header on
    // a clean render.
    const queryClient = context.queryClient;
    const deadlineAt = isServer ? homeSsrDeadline(queryClient) : undefined;
    // ŚCIEŻKA KRYTYCZNA TREŚCI z własnym terminem (P3.6b, R3a): trzy szeregowe
    // round-tripy strony i trybu nie mieszczą się z kolonii dalekiej od bazy
    // we wspólnych 600 ms, a ich fallback to dokument „typu A" (komunikat
    // zamiast treści, bez hero, `no-store`). Treść czeka do
    // `HOME_CONTENT_BUDGET_MS` na tym samym zegarze żądania; ustawienia, widgety
    // nad zgięciem i chrome zostają przy wspólnym terminie. W trybie „najnowsze
    // wpisy" treścią jest archiwum (niżej), więc ono też czeka do tego terminu.
    // Crawler indeksujący dostaje dłuższy termin treści: dokument bez treści
    // jest dla niego stroną główną (`HOME_CRAWLER_CONTENT_BUDGET_MS`).
    const crawler = isServer && isSearchCrawlerRequest();
    const contentDeadlineAt = isServer ? homeContentDeadline(queryClient, crawler) : undefined;
    const emptySettings: SettingsMap = Object.freeze({});
    // Root and home execute concurrently, but all serial phases within home
    // share ONE deadline. Settings start alongside the page/mode, never as a
    // new unbounded SEO request at the end of the loader.
    const homeModeLoad = loadResilient(queryClient, homepageModeQueryOptions(), "", {
      deadlineAt: contentDeadlineAt,
      label: "home.mode",
    });
    // Wspólny odczyt najnowszych wpisów (post-listy, hero-slider, okładki)
    // startuje zaraz po trybie strony głównej, RÓWNOLEGLE ze stroną i treścią
    // kanwy, a nie po nich - opis przy `warmLatestPostsSuperset`. W trybie
    // „najnowsze wpisy" (treścią jest archiwum) i przy zdegradowanym trybie
    // nie startuje. Na kliencie no-op. `loadResilient` nigdy nie odrzuca.
    if (isServer) {
      void homeModeLoad.then(({ data, degraded }) => {
        if (!degraded && data !== "latest_posts") warmLatestPostsSuperset();
      });
    }
    const [homePageRes, homeModeRes, settingsRes] = await Promise.all([
      loadResilient(queryClient, homePageQueryOptions(), null, {
        deadlineAt: contentDeadlineAt,
        label: "home.page",
      }),
      homeModeLoad,
      loadResilient(queryClient, siteSettingsQueryOptions, emptySettings, {
        deadlineAt,
        label: "home.settings",
      }),
    ]);
    const homePage = homePageRes.data;
    const homeMode = homeModeRes.data;
    const contentDegraded = homePageRes.degraded || homeModeRes.degraded;
    // Treść nie zdążyła nawet w terminie crawlera: zamiast 200 z komunikatem,
    // który wyszukiwarka zaindeksowałaby jako stronę główną, crawler dostaje
    // 503 + `Retry-After` (lib/http/crawlerUnavailable.ts). Czytelnik - 200.
    if (crawler && contentDegraded) markCrawlerUnavailable();
    let degraded = contentDegraded || settingsRes.degraded;

    // "Najnowsze wpisy" jako strona główna: SSR ładuje DOKŁADNIE żądaną stronę
    // wyników (?page=N) tym samym paginowanym zapytaniem co /blog - wpisy poza
    // pierwszą stroną mają z poziomu strony głównej realne, indeksowalne URL-e
    // (dawny płaski limit czynił je nieosiągalnymi). Rozmiar strony honoruje
    // posts_per_page z ustawień czytania; klucz zapytania musi być zgodny
    // z komponentem, także w ścieżce degradacji.
    // Preload obrazu LCP: deskryptor liczony w loaderze (head() jest
    // synchroniczny), osobno dla każdego trybu strony głównej. Wpisy mają ten
    // kontrakt od dawna ($.tsx); strona główna - najczęściej odwiedzana trasa
    // serwisu - emitowała dotąd zero hintów i przeglądarka odkrywała hero
    // dopiero po sparsowaniu body.
    //
    // DWA ŹRÓDŁA, DWIE DROGI (P1.4). `coverPreload` (tryb „najnowsze wpisy")
    // idzie WYŁĄCZNIE nagłówkiem HTTP `Link`: pierwsza karta siatki jest
    // `fetchPriority="high"` w powłoce, więc preload w `<head>` wstawia sam
    // React 19 (link z `head()` był jego duplikatem - jak w archiwach,
    // `blog.index.tsx`). `heroPreloads` (kanwa buildera)
    // to obrazy kandydatów LCP z `lcpCandidates`; komponent trasy przekazuje je
    // do `preload()` z react-dom, który dzieli klucz zasobu z automatycznym
    // preloadem `<img>` - w dokumencie zostaje DOKŁADNIE jeden preload na
    // kandydata (dawniej: link z `head()` + preload Reacta = duplikat).
    // `heroPreloads` liczy WYŁĄCZNIE serwer (warunek serwera (`aboveFold.tsx`) wycina
    // `heroImage.ts` i `lcpCandidate.ts` z bundla klienta - PROVE P1.4,
    // `check:bundle`; w `bun run dev` serwer rozpoznaje brak `document`);
    // nawigacja SPA dostaje pustą listę, bo render czysto kliencki nie ma też
    // kandydata ani preloadu (lib/builder/aboveFold.tsx).
    //
    // POZA ŁADUNKIEM ROUTERA (P3.7b, T6): lista nie wraca w danych loadera
    // (klient jej nie czyta, a jechała w `$tsr`), tylko trafia do magazynu
    // żądania (`lib/builder/heroPreloadStore.ts`), z którego czyta komponent.
    let coverPreload: ImagePreloadInput | null = null;
    let heroPreloads: LcpImagePreload[] = [];
    // Dane widgetów nad zgięciem nie zdążyły przed końcem loadera (P3.6b,
    // R2a). To NIE jest już degradacja: `ServerSectionGate` dostrumieniowuje
    // te sekcje z prawdziwym HTML-em, a o zapisie decyduje predykat
    // kompletności na końcu strumienia (niżej).
    let aboveFoldLate = false;

    if (!contentDegraded && homeMode === "latest_posts") {
      const pageSize = resolvePostsPerPage(settingsRes.data);
      const listOptions = blogArchiveQueryOptions({ page: deps.page, pageSize });
      // Archiwum jest w tym trybie TREŚCIĄ strony (P3.6b, R3a): termin treści,
      // nie wspólne 600 ms - inaczej lista spóźniona o kilkaset ms dawała pustą
      // siatkę i dokument `no-store`, choć stronę i tryb chroni już ten termin.
      const listRes = await loadResilient(
        queryClient,
        listOptions,
        { posts: [], total: 0, page: deps.page, pageSize } satisfies BlogArchiveResult,
        { deadlineAt: contentDeadlineAt, label: "home.archive" },
      );
      degraded ||= listRes.degraded;
      // W tym trybie archiwum JEST treścią strony - ta sama reguła 503.
      if (crawler && listRes.degraded) markCrawlerUnavailable();
      // Pierwsza karta siatki jest priority (PaginatedPostGrid) - preload jej
      // okładki z IDENTYCZNĄ parą srcSet/sizes co PostListCard.
      const list = queryClient.getQueryData<BlogArchiveResult>(listOptions.queryKey);
      const firstCover = list?.posts?.[0]?.cover_image_url;
      if (firstCover) {
        coverPreload = {
          href: firstCover,
          imageSrcSet: buildImageSrcSet(firstCover),
          imageSizes: CARD_IMAGE_SIZES,
        };
      }
    }
    // JEDNA ścieżka dla serwera i klienta - dokładnie ten sam kontrakt co
    // `$.tsx`: blokujemy odpowiedź WYŁĄCZNIE na sekcjach nad zgięciem
    // (`ABOVE_FOLD_SECTION_COUNT` = 3). SSR consumes the remaining shared
    // deadline, capped at HOME_ABOVE_FOLD_BUDGET_MS; SPA keeps its existing cap.
    //
    // CO BYŁO WCZEŚNIEJ: serwer wołał tu `prefetchCachedRouteQueries` dla
    // CAŁEGO dokumentu z budżetem 6 000 ms, więc pierwszy bajt najważniejszej
    // trasy serwisu wisiał na najwolniejszym zapytaniu SPOD ZGIĘCIA - na
    // każdym cache MISS. Dwa komentarze (ten oraz `sectionStreaming.tsx`)
    // obiecywały przy tym, że „cokolwiek poza budżetem nadal jedzie strumieniem
    // przez ServerSectionGate" - a `HomeBuilderContent` renderował
    // `<BuilderRenderer>` BEZ propa `stream`, którego domyślną wartością jest
    // `false`. Zapytanie widgetu, które nie zmieściło się w 6 s, lądowało
    // w HTML-u jako pusty widget: bez szkieletu i bez dociągnięcia.
    //
    // CO JEST TERAZ: sekcje poniżej zgięcia idą przez `ServerSectionGate`
    // (`HomeBuilderContent` przekazuje `stream`) - powłoka flushuje się
    // natychmiast, a ich HTML dostrumieniowuje się wraz z danymi, więc ciało
    // zapisane w NES Edge Cache i widziane przez crawlery zostaje kompletne
    // (dla `isbot` framework czeka na `stream.allReady`). Dane rozstrzygnięte
    // w fazie renderu jadą strumieniem zapytań integracji (`query.stream`), który
    // `router.options.hydrate` czyta na kliencie w tle, bez awaitowania. Samo
    // `withHydrateBudget` nie dowodzi więc, że cały `query.stream` dotarł przed
    // Reactem; zgodność sprawdzają testy artefaktu.
    // Prefetch jest wewnętrznie `allSettled` i nie potrafi rzucić.
    //
    // Na kliencie bramka jest tree-shaken (`import.meta.env.SSR`), więc widgety
    // niżej to zwykłe `useQuery` (szkielet, bez suspenda), a ich dane dogrzewa
    // `useSectionPreload` (IntersectionObserver z wyprzedzeniem 1200 px).
    //
    // W trybie "najnowsze wpisy" homePage jest null z konstrukcji
    // (homePageQueryOptions), więc prefetch widgetów buildera w ogóle nie
    // startuje - zero zmarnowanych round-tripów.
    if (!contentDegraded && homePage && homePage.editor === "builder") {
      const doc = parseBuilderDoc(homePage.builder_data);
      if (doc.sections.length > 0) {
        // Hinty modułów leniwych widgetów nad zgięciem. Od P2.1 nie wychodzą w odpowiedzi
        // (strona główna bootuje po LCP): `lib/boot/bootSet.server.ts` przenosi je
        // z akumulatora `Link` do zestawu bootu, więc chunki przychodzą w tym samym
        // burście co wejście (warunek CLS 0, werdykt boot-js C3).
        if (import.meta.env.SSR || import.meta.env.DEV) {
          for (const hint of widgetPreloadHeaders(doc, ABOVE_FOLD_SECTION_COUNT))
            appendLinkHeader(hint);
        }
        const lang = activeLang(getRequestUrl() || "/") === "en" ? "en" : "pl";
        if (deadlineAt === undefined) {
          await prefetchAboveFoldQueries(queryClient, doc, lang);
        } else {
          const budgetMs = remainingHomeBudget(deadlineAt, HOME_ABOVE_FOLD_BUDGET_MS);
          if (budgetMs > 0) await prefetchAboveFoldQueries(queryClient, doc, lang, { budgetMs });
          aboveFoldLate = doc.sections
            .slice(0, ABOVE_FOLD_SECTION_COUNT)
            .some((section) =>
              sectionQueryOptionsList(section, lang).some(
                (options) => !hasSsrQueryData(queryClient, options.queryKey),
              ),
            );
        }
        // Rozgrzane okno (3 sekcje) to DOKŁADNIE okno skanowane przez
        // `lcpCandidates` (lib/builder/lcpCandidate.ts, przez
        // `builderHeroPreloads`), więc obraz kandydata pozostaje w pełni
        // wyznaczalny: komponent trasy wyemituje go przez `preload()` z
        // react-dom, a loader jako nagłówek `Link`.
        if ((import.meta.env.SSR || import.meta.env.DEV) && (isServer ?? isSsrRequest()))
          heroPreloads = builderHeroPreloads(doc, queryClient, lang);
      }
    }
    // SEO settings (Organization sameAs / logo) for the homepage JSON-LD; the
    // bulk site_settings query is already warmed by the root loader. Purely
    // decorative structured data - never let it fail the whole homepage.
    //
    // TA SAMA REFERENCJA (P3.7b, T5): surowe `seo` z danych zapytania
    // `site_settings_public` (ten sam obiekt, który jedzie w stanie zapytań),
    // więc seroval emituje w `$tsr` odwołanie `$R[n]` zamiast drugiej kopii.
    // Parsowanie (`parseSeoSettings`) przeniesione do `head()` - wynik ten sam.
    const seoSettings: unknown = settingsRes.data["seo"];
    // Przełącznik sekcji przejrzystości - pola polityk w węźle organizacji
    // wyłącznie dla sekcji upublicznionych (ta sama referencja z mapy).
    const transparencyVisibility: unknown = settingsRes.data[TRANSPARENCY_VISIBILITY_KEY];

    // ISR-like edge caching, set LAST so a degraded render is never shared-
    // cached: the homepage SSR is the anonymous shell, so a clean render is safe
    // to share-cache and serve stale-while-revalidate from the CDN. The language
    // lives in the URL path (PL at "/", EN at "/en"), so each variant is its own
    // cache entry - no cookie-driven personalization, no poisoning. A degraded
    // render opts out entirely (private, no-store) so the blip is never served
    // to the next visitor - w tym ZAWSZE dokument „typu A" (zasiew strony albo
    // trybu), niezależnie od predykatu niżej.
    //
    // Spóźnione dane nad zgięciem (P3.6b) dają dokument KOMPLETNY, ale nie
    // kanoniczny: hero dostrumieniował się po flushu (szkielet sekcji w powłoce
    // i podmiana skryptem), a preload obrazu LCP i nagłówek `Link` liczone
    // w loaderze go nie znają. Ta sama klasa co chrome dostrumieniowany po
    // flushu, więc ta sama odpowiedź: krótka świeżość wspólna - pierwszy
    // czytelnik zasiewa L1/L2, a odświeżenie przy pierwszym STALE podmienia wpis
    // na render czysty.
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(
        degraded
          ? resilientCacheControl(true)
          : aboveFoldLate
            ? chromeDegradedCacheControl()
            : resilientCacheControl(false),
      );
    // WERDYKT ZAPISU NA KOŃCU STRUMIENIA (P3.6b, R2a-b): nagłówek wyżej mówi,
    // co wiadomo w chwili loadera, a predykat - czy na końcu strumienia każde
    // dane tego dokumentu przyszły prawdziwe (bez zasiewów awaryjnych, błędów
    // i sekcji, którym minął budżet bramki). Uzbrajany TUTAJ, na końcu
    // loadera: opis w `trackSsrQueryCompleteness` (lib/ssr/resilientLoad.ts).
    if (isServer) registerDocumentCompletenessCheck(trackSsrQueryCompleteness(queryClient));
    // Ten sam preload także jako nagłówek HTTP `Link`: przeglądarka startuje
    // pobieranie hero z nagłówków odpowiedzi (przed pierwszym bajtem HTML),
    // a NES Edge Cache utrwala go na HIT/STALE (droga do 103 Early Hints).
    if ((import.meta.env.SSR || import.meta.env.DEV) && coverPreload)
      appendLinkHeader(imagePreloadLinkHeaderValue(coverPreload));
    if ((import.meta.env.SSR || import.meta.env.DEV) && (isServer ?? isSsrRequest())) {
      rememberHeroPreloads(queryClient, heroPreloads);
      for (const hero of heroPreloads) appendLinkHeader(lcpPreloadLinkHeaderValue(hero));
    }
    // An unknown mode also means an unknown SEO document. Do not advertise
    // the static page's canonical/image while the UI intentionally shows a
    // recovery notice (the configured mode could actually be latest_posts).
    return {
      seoSettings,
      transparencyVisibility,
      homePage: contentDegraded ? null : homePage,
      page: deps.page,
      degraded,
    };
  },

  head: ({ loaderData }) => {
    const url = getRequestUrl() || "/";
    const lang = activeLang(url);
    // The homepage title/description default to the brand constants (kept in
    // sync with the root <head> fallback), but a static home page built in the
    // CMS builder is a first-class SEO citizen: its own SEO overrides, excerpt
    // (meta description), social image, canonical and noindex win when set.
    // No brand suffix here - the defaults already carry the brand, and an
    // explicit SEO title renders verbatim (Yoast semantics). W trybie
    // "najnowsze wpisy" homePage jest z konstrukcji null (patrz
    // homePageQueryOptions), więc metadane spadają na czyste defaulty marki -
    // SEO ukrytej strony statycznej nie przecieka do listy wpisów.
    const homePage = loaderData?.homePage ?? null;
    const page = loaderData?.page ?? 1;
    // Tytuł i opis: wspólna reguła z podglądami panelu (`homepageSeo.ts`) -
    // własny tytuł SEO strony dosłownie, bez niego tytuł serwisu; opis z pola
    // SEO, zajawki strony albo opisu serwisu.
    const seo = resolveHomepageSeoText(homePage, lang, {
      title: siteTitle(lang, url),
      description: siteDescription(lang, url),
    });
    const image = homePage ? resolveSocialImage(homePage, homePage.cover_image_url) : null;
    const builtHead = buildContentHead({
      url,
      lang,
      type: "website",
      // Tytuł SEO strony głównej z /admin/pages (`seo_title_<lang>`) WYGRYWA;
      // bez niego - tytuł serwisu (`siteTitle`: /admin/seo/homepage albo stała
      // marki). Do 2026-10-11 stało tu na sztywno `siteTitle(...)`, choć
      // nadpisanie było już wybrane: pole w panelu stron i notatka
      // w /admin/seo/homepage („tytuł strony wygrywa") obiecywały skutek,
      // którego `<title>` nie miał. Tytuł WYPROWADZONY strony (np. „Strona
      // główna") celowo NIE zastępuje marki (`resolveHomepageSeoText`).
      title: seo.title,
      description: seo.description,
      image,
      // Strony wyników >1 (tryb "najnowsze wpisy") są noindex,follow - crawler
      // podąża za linkami do wpisów, ale indeks buduje wyłącznie strona
      // pierwsza (ten sam model co /blog; canonical i tak wskazuje czysty "/").
      robots: page > 1 ? "noindex, follow" : homePage ? resolveRobotsMeta(homePage) : null,
      canonicalOverride: homePage ? seoCanonicalOverride(homePage) : null,
    });
    // Preload obrazu LCP NIE idzie przez `head()`: karta trybu „najnowsze wpisy"
    // dostaje go od Reacta 19 (obraz `fetchPriority="high"` w powłoce) i z nagłówka
    // `Link` loadera, hero kanwy buildera - z `preload()` komponentu trasy.
    const head = builtHead;
    const { origin } = splitUrl(url);
    if (!origin) return head;
    // Entity layer (GEO/AEO): Organization + WebSite with SearchAction. Per
    // Google's guidance these live on the homepage only - one strong entity
    // signal that knowledge graphs and AI assistants resolve the brand to.
    const seoSettings = parseSeoSettings(loaderData?.seoSettings ?? null);
    const organization = organizationJsonLd({
      origin,
      lang,
      sameAs: seoSettings.organization_same_as,
      logoUrl: seoSettings.publisher_logo_url.trim() || `${origin}/og-default.jpg`,
      // Fakty rejestrowe fundacji (adres, NIP, KRS/REGON, profile, zdanie
      // ujednoznaczniające) - wyłącznie na hoście kanonicznym marki. Bez nich
      // Google streszczał pod wynikiem marki strategię bezpieczeństwa UE
      // (SERP 2026-11-08) - `lib/seo/organizationIdentity.ts`.
      identity: organizationIdentityFor(origin),
      transparencyVisibility: resolveTransparencyVisibilityValue(
        loaderData?.transparencyVisibility,
      ),
    });
    // Nawigacja deklarowana na stronie głównej to WYBRANE sekcje główne
    // w zaplanowanej kolejności (Analizy, Wywiady, Wydarzenia, ...), a nie
    // cała mapa stopki z dokumentami prawnymi i „Kontaktem" - uzasadnienie
    // w `lib/seo/primaryNavigation.ts`.
    const primaryNavItems = primarySiteSections().map((l) => ({
      name: labelFor(l, lang),
      href: l.href,
    }));
    return {
      ...head,
      scripts: [
        { type: "application/ld+json", children: safeJsonLd(organization) },
        { type: "application/ld+json", children: safeJsonLd(webSiteJsonLd(origin, lang)) },
        {
          type: "application/ld+json",
          children: safeJsonLd(siteNavigationJsonLd(origin, primaryNavItems, lang, "primary")),
        },
      ],
    };
  },
  component: Index,
  errorComponent: HomeErrorComponent,
  notFoundComponent: HomeNotFoundComponent,
});

function Index() {
  const { i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language === "en" ? "en" : "pl";
  const pageQuery = useSuspenseQuery(homePageQueryOptions());
  const modeQuery = useSuspenseQuery(homepageModeQueryOptions());
  // Ustawienia serwisu są tu potrzebne WYŁĄCZNIE po TREŚĆ nagłówka `h1`
  // (`homeSrHeadingText` - redakcyjny tytuł serwisu z tego samego bloba, co
  // domyślny `<title>`). Loader rozgrzewa to zapytanie zawsze (także zasiewem
  // awaryjnym), więc `useSuspenseQuery` rozwiązuje się synchronicznie i nie
  // dokłada ani round-tripu, ani granicy zawieszenia.
  const settingsQuery = useSuspenseQuery(siteSettingsQueryOptions);
  // Obraz kandydata LCP kanwy (P1.4): `preload()` w renderze trasy trafia do
  // preambuły SSR jako jedyny `<link rel=preload as=image fetchpriority=high>`
  // dla tego obrazu (ten sam klucz co automatyczny preload `<img>`). Loader
  // liczy kandydata dla gościa i tylko na serwerze; hook działa tylko w SSR.
  // Lista z magazynu żądania, nie z danych loadera (P3.7b, T6).
  usePreloadLcpImages(useHeroPreloads());
  const homePage = pageQuery.data;
  const homeMode = modeQuery.data;
  // Query state, not a latched loader flag: a successful browser refetch must
  // replace the fallback without navigation. A real empty page is different.
  const contentUnavailable = pageQuery.dataUpdatedAt === 0 || modeQuery.dataUpdatedAt === 0;
  const { page = 1 } = Route.useSearch();

  const builderData = homeBuilderSource(homeMode, homePage);

  // Strona główna to zwykły dokument buildera, więc przypisy `[fn]…[/fn]`
  // przechodzą przez TEN SAM helper co wpis i podgląd roboczy. Bez tego
  // shortcode w widgecie tekstowym homepage trafiał do publicznego obiegu
  // dosłownie (ustalenie §2.3 audytu z 2026-07-25).
  //
  // Parsowanie i pre-pass siedzą w JEDNYM `useMemo` kluczowanym surowym
  // `builder_data`: `parseBuilderDoc` zwraca nowy obiekt przy każdym wywołaniu,
  // więc trzymanie go poza memo unieważniałoby je w każdym renderze - a to
  // najczęściej odwiedzana trasa serwisu.
  const prepared = useMemo(
    () =>
      builderData
        ? prepareContentForRender({
            editor: "builder",
            builderDoc: parseBuilderDoc(builderData),
            blocksDoc: null,
            rawHtml: "",
            lang,
          })
        : null,
    [builderData, lang],
  );
  const doc = prepared?.builderDoc ?? null;
  const footnotes = prepared?.footnotes ?? [];
  const content = homeContent(homeMode, doc);

  return (
    <div data-theme-typography className="min-h-screen flex flex-col bg-background text-foreground">
      <div className="flex-1 w-full">
        {/* JEDYNY `h1` strony głównej - PRZED treścią, bo kolejność dokumentu
            jest tym, co czyta czytnik ekranu i co porządkuje strukturę
            nagłówków dla crawlera. Renderuje się na KAŻDEJ z czterech
            powierzchni (kanwa, lista wpisów, pustka, zasiew awaryjny) i przy
            KAŻDYM stanie ustawień; ustępuje wyłącznie dokumentowi buildera,
            który sam niesie nagłówek poziomu 1 - szczegóły w `HomeSrHeading`. */}
        <HomeSrHeading
          title={homeSrHeadingText(settingsQuery.data, lang)}
          doc={doc}
          visible={contentUnavailable}
        />
        {contentUnavailable ? (
          <HomeLoadingNotice
            onRetry={() => {
              void pageQuery.refetch();
              void modeQuery.refetch();
            }}
          />
        ) : content.kind === "latest_posts" ? (
          <Suspense fallback={<HomeLoadingNotice />}>
            <LatestPostsHome lang={lang} page={page} />
          </Suspense>
        ) : content.kind === "builder" ? (
          <HomeBuilderContent doc={content.doc} footnotes={footnotes} lang={lang} />
        ) : (
          <HomeEmptyNotice lang={lang} />
        )}
      </div>
      <FooterSlideup pageType="home" />
    </div>
  );
}
