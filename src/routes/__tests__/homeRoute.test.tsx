// Strona główna `/` ZAMONTOWANA: loader, `head()`, trzy warianty treści,
// warstwa awaryjna i 404.
//
// CO TEN PLIK DOWODZI (nazwane po SKUTKU dla czytelnika i dla danych, nie po
// nazwach funkcji):
//
//  1. CZYTELNIK DOSTAJE TREŚĆ, NIE SZKIELET. Loader dogrzewa cache pod
//     DOKŁADNIE tym kluczem, z którego czyta komponent - rozjazd choćby
//     o rozmiar strony oznacza drugi fetch przy hydracji najczęściej
//     odwiedzanej trasy serwisu.
//  2. PUSTKA I AWARIA TO DWIE RÓŻNE POWIERZCHNIE. Redakcja bez kanwy widzi
//     zdanie „zajrzyj wkrótce” ze statusem 200; blip backendu daje ZDEGRADOWANY
//     render (ta sama powłoka, dane dosypie klient) i - to jest sedno - trasa
//     wtedy REZYGNUJE z cache'u współdzielonego, żeby awaria nie została
//     podana następnemu odwiedzającemu. Trzecia, osobna powierzchnia to błąd
//     RENDERU (`errorComponent`), a czwarta - 404 (`notFoundComponent`).
//  3. ADRES STRONY WYNIKÓW JEST KONTRAKTEM SEO. `?page=2` jest indeksowalne,
//     ale `noindex, follow`; canonical zawsze wskazuje czyste `/`.
//  4. STRONA STATYCZNA Z CMS-U JEST PEŁNOPRAWNYM OBYWATELEM SEO: własny
//     tytuł/opis/canonical/robots bije defaulty marki, a w trybie „najnowsze
//     wpisy" SEO ukrytej strony NIE przecieka do listy.
//  5. ROZGRZEWKA WIDGETÓW JEST INNA NA SERWERZE I NA KLIENCIE. SSR czeka na
//     tylko trzy sekcje nad zgięciem, tak samo jak nawigacja klientowa -
//     pomyłka tutaj to albo migający ekran po hydracji, albo przejście
//     zatrzymane na najwolniejszym zapytaniu spod zgięcia.
//  6. PODPOWIEDŹ LCP JEST BAJTOWO ZGODNA z malowanym obrazem (ten sam srcSet
//     i sizes), inaczej przeglądarka pobiera plik dwa razy. Dla kanwy buildera
//     (P1.4) preload jest JEDEN i pochodzi z `preload()` react-dom w komponencie
//     trasy (klucz zasobu wspólny z `<img>` kandydata), a nie z `head()`; kanwa
//     jest rendererem-właścicielem kandydata (`lcpOwner`).
//
// CZEGO ŚWIADOMIE NIE DUBLUJE:
//  * CZYSTYCH DECYZJI ATOMÓW - `homeContent`/`homeBuilderSource`/
//    `homeTotalPages`/`homePageSearch` mają tabele przypadków w
//    `src/components/home/atoms/__tests__/homeAtoms.test.ts`, a `HomeSrHeading`
//    (tabela przesłanek zapasowego `h1` i źródło jego treści) w
//    `src/components/home/atoms/__tests__/HomeSrHeading.test.tsx`. Tutaj
//    sprawdzamy, że trasa je WOŁA i respektuje wynik.
//  * SIATKI ARCHIWUM I PAGINACJI LINKOWEJ - `PaginatedPostGrid` ma dowód na
//    trasach archiwum (`archiveRoutes.test.tsx`, `archiveRoutesRender.test.tsx`).
//  * BUDOWY NAGŁÓWKA - `buildContentHead`, `resolveSeoText`, `resolveRobotsMeta`,
//    `imagePreloadLink` i JSON-LD mają własne testy w `src/lib/seo/__tests__/`.
//    Tutaj asertujemy WYNIK dla tej trasy, nie reguły tych funkcji.
//  * ZAPYTAŃ PUBLICZNYCH (`homePageQueryOptions`, `blogArchiveQueryOptions`) -
//    to atrapy; ich kontrakt z bazą mają testy `lib/queries` i pgTAP.
//  * SŁOWNIKA AWARYJNEGO `lib/errorCopy.ts` - dwujęzyczny `Record<"pl"|"en">`
//    czytany przez `currentLang()` jest ŚWIADOMYM wyjątkiem od reguły „tekst
//    z klucza" (warstwa awaryjna renderuje się poza dostawcą i18next).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { BlogArchiveResult, BlogListItem, HomepageMode, PageData } from "@/lib/queries/public";
import { CARD_IMAGE_SIZES } from "@/lib/cardImageSizes";
import { QueryClient } from "@tanstack/react-query";
import {
  HOME_CONTENT_BUDGET_MS,
  HOME_CRAWLER_CONTENT_BUDGET_MS,
  HOME_SSR_BUDGET_MS,
  homeContentDeadline,
  homeSsrDeadline,
} from "@/lib/ssr/homeSsrBudget";
import { chromeDegradedCacheControl } from "@/lib/http/cachePolicy";
import { SITE_DEFAULT_TITLE } from "@/lib/seo/meta";
import { WIDGET_CHUNK_URLS } from "@/lib/seo/widgetPreloads";
import { axeViolations, summarize } from "@/test/axe";

const h = vi.hoisted(() => ({
  /** Język interfejsu widziany przez `useTranslation()`. */
  lang: "pl",
  /** Język renderu widziany przez `currentLang()` - czyta go warstwa awaryjna. */
  renderLang: "pl" as "pl" | "en",
  /** Adres żądania widziany przez `head()` (pusty = render bez originu). */
  requestUrl: "https://neweuropeanstrategies.com/",
  /** `true` = renderujemy jako SSR. */
  server: false,
  homePage: null as PageData | null,
  homePageFails: false,
  homePageHangs: false,
  /** Opóźnienie odpowiedzi strony głównej w ms (0 = od razu). */
  homePageDelayMs: 0,
  /** UA żądania SSR to crawler indeksujący (`isSearchCrawlerRequest`). */
  crawler: false,
  /** Ile razy loader oznaczył żądanie do 503 dla crawlera. */
  crawlerUnavailable: 0,
  homeMode: "" as HomepageMode,
  homeModeFails: false,
  settings: {} as Record<string, unknown>,
  settingsFails: false,
  archive: null as BlogArchiveResult | null,
  archiveFails: false,
  /** Opóźnienie odpowiedzi archiwum w ms (0 = od razu). */
  archiveDelayMs: 0,
  /** Która rozgrzewka widgetów pobiegła - to jest przedmiot dowodu, nie detal. */
  prefetch: [] as string[],
  /** Nagłówek `Cache-Control`, jaki trasa ustawiła na odpowiedzi SSR. */
  cacheControl: [] as string[],
  /** Wartości nagłówka HTTP `Link` dołożone przez trasę. */
  linkHeaders: [] as string[],
  /** Predykaty kompletności dokumentu zarejestrowane przez loader (P3.6b). */
  completenessChecks: [] as unknown[],
  /** Wymuszona awaria RENDERU kanwy - osobna powierzchnia od awarii DANYCH. */
  builderThrows: false,
  /** Sesja czytelnika (`null` = gość - wartość domyślna kontekstu `useAuth`). */
  session: null as { user: { id: string } } | null,
  /** Wywołania `builderHeroPreloads` - moduł tylko-serwerowy (P1.4, recenzja runda 3, m3). */
  heroPreloadCalls: 0,
  /** Wywołania rozgrzewki wspólnego odczytu najnowszych wpisów (2026-10-22). */
  supersetWarms: 0,
}));

// Rozgrzewka nadzbioru najnowszych wpisów: tylko serwer, tylko poza trybem
// „najnowsze wpisy" i przy niezdegradowanym trybie. Sama funkcja ma bramkę
// `import.meta.env.SSR` (pod vitestem fałsz), więc licznik mierzy WOŁANIE
// z loadera - to ono jest tu przedmiotem dowodu.
vi.mock("@/lib/builder/latestPostsSuperset", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/builder/latestPostsSuperset")>();
  return {
    ...actual,
    warmLatestPostsSuperset: () => {
      h.supersetWarms += 1;
    },
  };
});

// `heroImage.ts` jest TYLKO SERWEROWY: loader woła go pod warunek serwera (`aboveFold.tsx`),
// więc bundler wycina go z grafu przeglądarki. Licznik dowodzi, że nawigacja
// SPA (loader na kliencie) go nie wywołuje - sam brak preloadu i nagłówka
// `Link` by tego nie wykazał, bo hook i nagłówek są bramkowane osobno.
vi.mock("@/lib/builder/heroImage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/builder/heroImage")>();
  return {
    ...actual,
    builderHeroPreloads: (...args: Parameters<typeof actual.builderHeroPreloads>) => {
      h.heroPreloadCalls += 1;
      return actual.builderHeroPreloads(...args);
    },
  };
});

// Sesja czytelnika: domyślnie prawdziwy `useAuth` (gość). Blok kandydata LCP
// ustawia sesję, żeby dowieść, że preload liczony w loaderze DLA GOŚCIA nie
// trafia do dokumentu zalogowanego (recenzja P1.4, B1).
vi.mock("@/hooks/useAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useAuth")>();
  return {
    ...actual,
    useAuth: () => {
      const base = actual.useAuth();
      return h.session
        ? { ...base, session: h.session, user: h.session.user, loading: false }
        : base;
    },
  };
});

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.lang),
);

vi.mock("@tanstack/router-core/isServer", () => ({
  get isServer() {
    return h.server;
  },
}));

// Język WARSTWY AWARYJNEJ. `currentLang()` jest funkcją izomorficzną i w środowisku
// testowym rozwiązuje się do gałęzi serwerowej, która bez kontekstu żądania zawsze
// oddaje język domyślny - czyli bez tej podmiany dwujęzyczności `lib/errorCopy.ts`
// nie da się w ogóle wywołać (test „przechodziłby" na PL i nie dowodził niczego).
vi.mock("@/lib/i18n/localeRuntime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n/localeRuntime")>()),
  currentLang: () => h.renderLang,
}));

vi.mock("@/lib/seo/request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/seo/request")>()),
  getRequestUrl: () => h.requestUrl,
  isSearchCrawlerRequest: () => h.crawler,
}));

vi.mock("@/lib/http/responseHeaders", () => ({
  setCacheControlHeader: (value: string) => h.cacheControl.push(value),
  appendLinkHeader: (value: string) => h.linkHeaders.push(value),
  registerDocumentCompletenessCheck: (check: unknown) => h.completenessChecks.push(check),
  noteDocumentDegradation: () => {},
  markCrawlerUnavailable: () => void h.crawlerUnavailable++,
}));

vi.mock("@/lib/queries/public", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queries/public")>()),
  homePageQueryOptions: () => ({
    queryKey: ["public", "home-page"],
    queryFn: () =>
      h.homePageHangs
        ? new Promise<PageData | null>(() => {})
        : h.homePageFails
          ? Promise.reject(new Error("blip backendu: strona główna"))
          : h.homePageDelayMs > 0
            ? new Promise<PageData | null>((resolve) =>
                setTimeout(() => resolve(h.homePage), h.homePageDelayMs),
              )
            : Promise.resolve(h.homePage),
  }),
  homepageModeQueryOptions: () => ({
    queryKey: ["public", "home-mode"],
    queryFn: () =>
      h.homeModeFails
        ? Promise.reject(new Error("blip backendu: tryb strony głównej"))
        : Promise.resolve(h.homeMode),
  }),
  // Rozmiar strony NIE jest tu podmieniony - `resolvePostsPerPage` liczy się
  // z tej samej mapy ustawień w loaderze i w komponencie, więc klucz zapytania
  // musi wyjść IDENTYCZNY. Podmiana rozmiaru zamaskowałaby rozjazd kluczy.
  blogArchiveQueryOptions: (params: { page?: number; pageSize?: number }) => ({
    queryKey: ["public", "blog", "archive", { page: params.page, pageSize: params.pageSize }],
    queryFn: () =>
      h.archiveFails || h.archive === null
        ? Promise.reject(new Error("blip backendu: archiwum"))
        : h.archiveDelayMs > 0
          ? new Promise<BlogArchiveResult | null>((resolve) =>
              setTimeout(() => resolve(h.archive), h.archiveDelayMs),
            )
          : Promise.resolve(h.archive),
  }),
}));

vi.mock("@/lib/useSiteSetting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/useSiteSetting")>()),
  siteSettingsQueryOptions: {
    queryKey: ["site-settings"],
    queryFn: () =>
      h.settingsFails
        ? Promise.reject(new Error("ustawienia serwisu padły"))
        : Promise.resolve(h.settings),
  },
}));

vi.mock("@/lib/builder/prefetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/builder/prefetch")>()),
  prefetchCachedRouteQueries: async () => void h.prefetch.push("wszystkie-sekcje"),
  prefetchAboveFoldQueries: async () => void h.prefetch.push("nad-zgieciem"),
}));

vi.mock("@/components/builder/organisms/BuilderRenderer", () => ({
  BuilderRenderer: ({
    lang,
    stream,
    lcpOwner,
  }: {
    lang: string;
    stream?: boolean;
    lcpOwner?: boolean;
  }) => {
    if (h.builderThrows) throw new Error("kanwa nie umiała się wyrenderować");
    return (
      <div
        data-testid="kanwa"
        data-lang={lang}
        data-stream={stream ? "1" : "0"}
        data-lcp-owner={lcpOwner ? "1" : "0"}
      />
    );
  },
}));
vi.mock("@/components/ads/FooterSlideup", () => ({ FooterSlideup: () => null }));
vi.mock("@/components/ads/useInFeedAds", () => ({ useInFeedAds: () => () => null }));
vi.mock("@/components/AdSlot", () => ({ AdZone: () => null, AdSlotView: () => null }));
vi.mock("@/components/NewsletterForm", () => ({ NewsletterForm: () => null }));

const { renderRoute, routeHead, routeMeta, routeSearchValidator } =
  await import("@/test/routeHarness");
const { Route: HomeRoute } = await import("@/routes/index");
const { heroPreloadsFor } = await import("@/lib/builder/heroPreloadStore");
const { parseSeoSettings } = await import("@/lib/seo/settings");

/** Adres w kształcie storage Supabase - tylko dla takiego powstaje srcSet. */
const COVER = "https://przyklad.supabase.co/storage/v1/object/public/media/okladka.jpg";

function post(id: string, cover: string | null = null): BlogListItem {
  return {
    id,
    slug: id,
    title_pl: `Wpis ${id}`,
    title_en: `Post ${id}`,
    excerpt_pl: null,
    excerpt_en: null,
    cover_image_url: cover,
    published_at: "2026-08-01T10:00:00Z",
    parent_page_id: "page-1",
    href: `/post/${id}`,
    is_sponsored: false,
    sponsored_kind: null,
    sponsored_affiliate: null,
  };
}

/** Dokument kanwy z JEDNYM widgetem tekstowym (opcjonalnie z przypisem). */
function builderDoc(html = "Zdanie o Europie."): unknown {
  return {
    version: 1,
    sections: [
      {
        id: "s1",
        kind: "section",
        children: [
          {
            id: "c1",
            kind: "column",
            span: { desktop: 12 },
            children: [{ id: "w1", kind: "widget", type: "text", content: { html } }],
          },
        ],
      },
    ],
  };
}

function homePageData(overrides: Partial<PageData> = {}): PageData {
  return {
    id: "page-home",
    slug: "home",
    title_pl: "Strona główna",
    title_en: "Home",
    content_pl: null,
    content_en: null,
    excerpt_pl: null,
    excerpt_en: null,
    editor: "builder",
    builder_data: builderDoc(),
    cover_image_url: null,
    published_at: "2026-01-01T00:00:00Z",
    updated_at: null,
    seo_title_pl: null,
    seo_title_en: null,
    seo_description_pl: null,
    seo_description_en: null,
    seo_canonical_url: null,
    seo_noindex: false,
    seo_og_image_url: null,
    og_image_generated_url: null,
    takeaways_pl: [],
    takeaways_en: [],
    takeaways_variant: null,
    ...overrides,
  };
}

/** Tytuł dokumentu z `head()`. Strażnik, nie rzutowanie: czytamy tylko string. */
function metaTitle(meta: Record<string, unknown>[]): string | undefined {
  for (const entry of meta) if (typeof entry.title === "string") return entry.title;
  return undefined;
}

/** Wartość `content` wpisu `<meta name="...">`. */
function metaByName(meta: Record<string, unknown>[], name: string): string | undefined {
  for (const entry of meta) {
    if (entry.name === name && typeof entry.content === "string") return entry.content;
  }
  return undefined;
}

/** Wartość `content` wpisu `<meta property="...">` (Open Graph). */
function metaByProperty(meta: Record<string, unknown>[], property: string): string | undefined {
  for (const entry of meta) {
    if (entry.property === property && typeof entry.content === "string") return entry.content;
  }
  return undefined;
}

/** `href` wpisu `<link rel="...">`. */
function linkByRel(links: Record<string, unknown>[], rel: string): string | undefined {
  for (const entry of links) {
    if (entry.rel === rel && typeof entry.href === "string") return entry.href;
  }
  return undefined;
}

/** Deskryptor preloadu obrazu z `head()` (albo undefined, gdy go nie ma). */
function imagePreload(links: Record<string, unknown>[]): Record<string, unknown> | undefined {
  return links.find((l) => l.rel === "preload" && l.as === "image");
}

/**
 * `@type` węzła JSON-LD wypisanego przez trasę. STRAŻNIK, nie rzutowanie:
 * `children` skryptu jest `unknown`, więc najpierw sprawdzamy w runtime, że to
 * string, potem że sparsowany JSON jest obiektem - dopiero wtedy czytamy pole.
 */
function jsonLdType(script: Record<string, unknown>): string {
  const children = script.children;
  if (typeof children !== "string") return "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(children);
  } catch {
    return "";
  }
  if (parsed === null || typeof parsed !== "object" || !("@type" in parsed)) return "";
  const type = parsed["@type"];
  return typeof type === "string" ? type : "";
}

async function mountHome(entry = "/") {
  let view!: Awaited<ReturnType<typeof renderRoute>>;
  await act(async () => {
    view = await renderRoute({ route: HomeRoute, path: "/", initialEntry: entry });
  });
  return view;
}

beforeEach(() => {
  h.lang = "pl";
  h.requestUrl = "https://neweuropeanstrategies.com/";
  h.server = false;
  h.homePage = null;
  h.homePageFails = false;
  h.homePageHangs = false;
  h.homePageDelayMs = 0;
  h.crawler = false;
  h.crawlerUnavailable = 0;
  h.homeMode = "";
  h.homeModeFails = false;
  h.settings = { reading: { posts_per_page: 2 } };
  h.settingsFails = false;
  h.archive = null;
  h.archiveFails = false;
  h.archiveDelayMs = 0;
  h.prefetch = [];
  h.cacheControl = [];
  h.linkHeaders = [];
  h.completenessChecks = [];
  h.builderThrows = false;
  h.renderLang = "pl";
  h.session = null;
  h.supersetWarms = 0;
});

afterEach(() => {
  cleanup();
});

describe("/ - strona statyczna z kanwy CMS-u", () => {
  beforeEach(() => {
    h.homeMode = "static_page";
    h.homePage = homePageData();
  });

  it("kanwa BEZ własnego nagłówka dostaje DOKŁADNIE JEDEN `h1` z nazwą serwisu", async () => {
    // REGRESJA ODZIEDZICZONA Z `main`. Do 2026-09-14 `h1` renderowała trasa;
    // potem przeniósł się do chrome nagłówka (`HeaderSeoHeading`), które przy
    // braku `site_settings` w ogóle się nie renderowało - bramka
    // `e2e/ssr-completeness.spec.ts` liczyła wtedy ZERO nagłówków poziomu 1
    // na `/` i `/en`. Nagłówek wrócił do właściciela: strony głównej.
    const view = await mountHome();
    expect(screen.getByTestId("kanwa")).toBeTruthy();
    const h1s = view.container.querySelectorAll("h1");
    expect(h1s).toHaveLength(1);
    // `sr-only`, nie widoczny pasek: kanwa ma własny hero (wymóg redakcyjny
    // spisany przy przenosinach do powłoki), ale nagłówek MUSI zostać w drzewie
    // dostępności i w HTML-u serwera.
    expect(h1s[0].className).toBe("sr-only");
    expect(h1s[0].textContent).toContain("New European Strategies");
  });

  it("ZAŁADOWANE ustawienia z kanwą nagłówka nie wyciszają `h1` strony głównej", async () => {
    // ZDROWY BACKEND, czyli układ produkcyjny: ustawienia dojechały i mają
    // skonfigurowaną kanwę nagłówka witryny, a dokument strony głównej nie
    // niesie własnego `h1`. Trasa przez chwilę lustrzała tu warunki
    // `components/Header.tsx` (dawny `HeaderSeoHeading`) i wyciszała nagłówek -
    // efektem była produkcyjna strona główna BEZ `h1`, z nagłówkiem wyłącznie
    // na ścieżce zdegradowanej. Powłoka `h1` już nie wypisuje, więc jedynym
    // jego źródłem jest trasa.
    h.settings = {
      ...h.settings,
      header: { builder_data: { version: 1, sections: [{ id: "hs", kind: "section" }] } },
    };
    const view = await mountHome();
    expect(screen.getByTestId("kanwa")).toBeTruthy();
    const h1s = view.container.querySelectorAll("h1");
    expect(h1s).toHaveLength(1);
    expect(h1s[0].className).toBe("sr-only");
    expect(h1s[0].textContent).toContain("New European Strategies");
  });

  it("kanwa z WŁASNYM nagłówkiem poziomu 1 nie dostaje drugiego", async () => {
    // Renderer kanwy jest tu atrapą, więc `h1` z dokumentu do DOM-u nie trafia
    // - przedmiotem dowodu jest to, że trasa NIE dokłada swojego. Dwa `h1` to
    // ten sam defekt, który audyt 2026-08-06 (korekta 2) zgłosił dla stron
    // buildera, i to JEDYNY powód, dla którego trasa pomija nagłówek.
    h.homePage = homePageData({ builder_data: builderDoc("<h1>Europa i bezpieczeństwo</h1>") });
    const view = await mountHome();
    expect(screen.getByTestId("kanwa")).toBeTruthy();
    expect(view.container.querySelectorAll("h1")).toHaveLength(0);
  });

  it("przypis `[fn]` z widgetu tekstowego dostaje sekcję końcową, a nie dosłowny shortcode", async () => {
    // Bez tego przejścia shortcode trafiał do publicznego obiegu dosłownie
    // (ustalenie §2.3 audytu z 2026-07-25).
    h.homePage = homePageData({
      builder_data: builderDoc("Zdanie[fn]Źródło: raport 2026[/fn] dalej."),
    });
    const view = await mountHome();
    expect(view.container.querySelector("[data-footnotes-list]")).not.toBeNull();
    expect(view.container.textContent).toContain("Źródło: raport 2026");
    expect(view.container.textContent).not.toContain("[fn]");
  });

  it("dokument BEZ przypisów nie dokłada pustej sekcji końcowej", async () => {
    const view = await mountHome();
    expect(view.container.querySelector("[data-footnotes-list]")).toBeNull();
  });

  it("strona główna respektuje WŁASNY tytuł SEO, opis, canonical i robots strony", async () => {
    // Tytuł SEO ustawiony w /admin/pages trafia do <title>, og:title
    // i twitter:title dosłownie (bez sufiksu) - do 2026-10-11 był ignorowany.
    h.homePage = homePageData({
      seo_title_pl: "Własny tytuł redakcji",
      seo_description_pl: "Własny opis redakcji",
      seo_canonical_url: "https://neweuropeanstrategies.com/kanoniczny",
      seo_noindex: true,
    });
    const view = await mountHome();
    expect(metaTitle(view.meta())).toBe("Własny tytuł redakcji");
    expect(metaByProperty(view.meta(), "og:title")).toBe("Własny tytuł redakcji");
    expect(metaByName(view.meta(), "twitter:title")).toBe("Własny tytuł redakcji");
    expect(metaByName(view.meta(), "description")).toBe("Własny opis redakcji");
    expect(linkByRel(view.links(), "canonical")).toBe(
      "https://neweuropeanstrategies.com/kanoniczny",
    );
    expect(metaByName(view.meta(), "robots")).toBe("noindex, nofollow");
  });

  it("bez tytułu SEO zostaje tytuł SERWISU - tytuł treści strony nie przemianowuje marki", async () => {
    // `title_pl` strony („Strona główna") to nazwa wiersza w panelu, nie tytuł
    // serwisu: bez jawnego nadpisania <title> zostaje przy marce.
    h.homePage = homePageData({ title_pl: "Strona główna", seo_title_pl: "   " });
    const view = await mountHome();
    expect(metaTitle(view.meta())).toBe(SITE_DEFAULT_TITLE.pl);
    expect(metaByProperty(view.meta(), "og:title")).toBe(SITE_DEFAULT_TITLE.pl);
  });

  it("nadpisanie tytułu nie przechodzi między językami - EN bez własnego zostaje przy marce", async () => {
    h.homePage = homePageData({ seo_title_pl: "Tylko po polsku" });
    h.lang = "en";
    h.requestUrl = "https://neweuropeanstrategies.com/en";
    const view = await mountHome();
    expect(metaTitle(view.meta())).toBe(SITE_DEFAULT_TITLE.en);
  });

  it("bez własnych nadpisań opis bierze ZAJAWKĘ strony, nie zdanie marki", async () => {
    h.homePage = homePageData({ excerpt_pl: "Zajawka strony głównej z panelu." });
    const view = await mountHome();
    expect(metaByName(view.meta(), "description")).toBe("Zajawka strony głównej z panelu.");
    expect(metaByName(view.meta(), "robots")).toContain("index, follow");
  });

  it("wersja angielska bierze zajawkę EN i tytuł EN", async () => {
    h.requestUrl = "https://neweuropeanstrategies.com/en";
    h.lang = "en";
    h.homePage = homePageData({ excerpt_pl: "PL", excerpt_en: "Homepage excerpt EN." });
    const view = await mountHome();
    expect(metaByName(view.meta(), "description")).toBe("Homepage excerpt EN.");
    expect(metaByProperty(view.meta(), "og:locale")).toBe("en_US");
    expect(screen.getByTestId("kanwa")).toHaveAttribute("data-lang", "en");
  });

  it("angielska strona bez tłumaczenia zajawki zachowuje polski opis", async () => {
    h.requestUrl = "https://neweuropeanstrategies.com/en";
    h.lang = "en";
    h.homePage = homePageData({ excerpt_pl: "Zajawka czeka na tłumaczenie.", excerpt_en: "" });
    const view = await mountHome();
    expect(metaByName(view.meta(), "description")).toBe("Zajawka czeka na tłumaczenie.");
    expect(metaByProperty(view.meta(), "og:locale")).toBe("en_US");
  });

  it("okładka strony statycznej ląduje w og:image", async () => {
    h.homePage = homePageData({ cover_image_url: COVER });
    const view = await mountHome();
    expect(metaByProperty(view.meta(), "og:image")).toBe(COVER);
  });

  // REGRESJA 2026-09-01. Do tej daty SSR strony głównej rozgrzewał CAŁY dokument
  // buildera (`prefetchCachedRouteQueries`, budżet 6 000 ms), więc pierwszy bajt
  // najważniejszej trasy serwisu wisiał na najwolniejszym zapytaniu SPOD
  // ZGIĘCIA - i to na każdym cache MISS. Dwa komentarze obiecywały przy tym, że
  // resztę „dostrumieniowuje ServerSectionGate", a `HomeBuilderContent`
  // renderował `<BuilderRenderer>` BEZ propa `stream` (domyślnie `false`).
  // Ten test pilnuje OBU połów naprawy naraz - inaczej wróciłaby ta sama
  // rozbieżność między obietnicą a kodem.
  it("i SSR, i nawigacja klientowa czekają TYLKO na sekcje nad zgięciem", async () => {
    await mountHome();
    expect(h.prefetch).toEqual(["nad-zgieciem"]);

    cleanup();
    h.prefetch = [];
    h.server = true;
    await mountHome();
    expect(h.prefetch).toEqual(["nad-zgieciem"]);
    expect(h.prefetch).not.toContain("wszystkie-sekcje");
  });

  it("kanwa strony głównej strumieniuje sekcje spod zgięcia", async () => {
    await mountHome();
    // Bez `stream` sekcja spod zgięcia, która nie zmieści się w budżecie,
    // ląduje w HTML-u jako PUSTY widget: bez szkieletu i bez dociągnięcia.
    expect(screen.getByTestId("kanwa")).toHaveAttribute("data-stream", "1");
  });

  it("PUSTA kanwa daje zdanie „zajrzyj wkrótce”, a nie pustą powłokę buildera", async () => {
    h.homePage = homePageData({ builder_data: { version: 1, sections: [] } });
    await mountHome();
    expect(screen.queryByTestId("kanwa")).toBeNull();
    expect(screen.getByText("common.homeEmptyNotice(lng=pl)")).toBeTruthy();
  });

  it("stan pusty mówi w języku renderu, a nie zawsze po polsku", async () => {
    // Anglojęzyczny czytelnik na pustej stronie głównej nie może dostać
    // polskiego zdania - to najbardziej widoczne miejsce w serwisie.
    h.lang = "en";
    h.homePage = homePageData({ builder_data: { version: 1, sections: [] } });
    await mountHome();
    expect(screen.getByText("common.homeEmptyNotice(lng=en)")).toBeTruthy();
  });

  it("strona w innym edytorze niż builder też trafia na stan pusty (nie na wyjątek)", async () => {
    h.homePage = homePageData({ editor: "richtext", builder_data: builderDoc() });
    await mountHome();
    expect(screen.queryByTestId("kanwa")).toBeNull();
    expect(screen.getByText("common.homeEmptyNotice(lng=pl)")).toBeTruthy();
    // Kanwa nie wchodzi do renderu, więc rozgrzewka widgetów nie ma po co startować.
    expect(h.prefetch).toEqual([]);
  });

  it("czysty render jest CACHE'OWALNY na krawędzi", async () => {
    await mountHome();
    expect(h.cacheControl.at(-1)).toContain("s-maxage");
  });

  it("strona główna niesie warstwę encji: wydawca, serwis i sekcje główne", async () => {
    // Google zaleca trzymać te encje WYŁĄCZNIE na stronie głównej - jeden mocny
    // sygnał, po którym grafy wiedzy i asystenci AI rozpoznają markę.
    const view = await mountHome();
    const types = view.headScripts().map((s) => jsonLdType(s));
    expect(types).toEqual(["NewsMediaOrganization", "WebSite", "ItemList"]);
  });

  /** Graf wydawcy (`NewsMediaOrganization`) z JSON-LD strony głównej. */
  function orgGraph(view: { headScripts: () => Record<string, unknown>[] }) {
    return view
      .headScripts()
      .map((s) => JSON.parse(String(s.children)) as Record<string, unknown>)
      .find((g) => g["@type"] === "NewsMediaOrganization") as Record<string, unknown>;
  }

  it("encja wydawcy na hoście marki niesie fakty rejestrowe i profile (SERP 2026-11-08)", async () => {
    // Pod wynikiem marki „Przegląd od AI" streszczał strategię bezpieczeństwa
    // UE - encja miała tylko nazwę, opis i logo (`lib/seo/organizationIdentity.ts`).
    const org = orgGraph(await mountHome());
    expect(org.taxID).toBe("7011278375");
    expect(org.disambiguatingDescription).toEqual(expect.stringContaining("think tank"));
    expect(org.sameAs).toEqual(expect.arrayContaining(["https://x.com/NewEUStrategies"]));
  });

  it("encja wydawcy na hoście podglądu nie publikuje faktów fundacji", async () => {
    h.requestUrl = "https://id-preview--abc.lovable.app/";
    const org = orgGraph(await mountHome());
    expect(org.taxID).toBeUndefined();
    expect(org.address).toBeUndefined();
  });

  /** Graf nawigacji (`ItemList`) z JSON-LD strony głównej. */
  function navGraph(view: { headScripts: () => Record<string, unknown>[] }) {
    const graphs = view
      .headScripts()
      .map((s) => JSON.parse(String(s.children)) as Record<string, unknown>);
    return graphs.find((g) => g["@type"] === "ItemList") as {
      "@id": string;
      itemListElement: Array<{ name: string; url: string }>;
    };
  }

  it("nawigacja w JSON-LD to sekcje główne w zaplanowanej kolejności, nie mapa stopki", async () => {
    // Zgłoszenie 2026-10-09: 25 linków stopki z „Kontaktem" i dokumentami
    // prawnymi zastąpiła lista sekcji głównych (`lib/seo/primaryNavigation.ts`).
    const nav = navGraph(await mountHome());
    expect(nav["@id"]).toBe("https://neweuropeanstrategies.com/#primary-navigation");
    // Kolejność redakcji 2026-11-08: Analizy, O nas, Konferencje, Spotkania, Wywiady.
    expect(nav.itemListElement.map((i) => i.url)).toEqual([
      "https://neweuropeanstrategies.com/analizy",
      "https://neweuropeanstrategies.com/o-nas",
      "https://neweuropeanstrategies.com/konferencje",
      "https://neweuropeanstrategies.com/spotkania-chatham-house",
      "https://neweuropeanstrategies.com/category/wywiady",
    ]);
  });

  it("EN: te same sekcje pod /en i z etykietami EN", async () => {
    h.lang = "en";
    h.requestUrl = "https://neweuropeanstrategies.com/en";
    const nav = navGraph(await mountHome());
    expect(nav.itemListElement.map((i) => i.name)).toEqual([
      "Analyses",
      "About us",
      "Conferences",
      "Chatham House meetings",
      "Interviews",
    ]);
    expect(nav.itemListElement[2]?.url).toBe("https://neweuropeanstrategies.com/en/konferencje");
  });

  // DIETA ŁADUNKU ROUTERA (P3.7b, T5 + T6). Dane loadera jadą w `$tsr` każdego
  // dokumentu: `seoSettings` ma być TĄ SAMĄ referencją co `seo` w zapytaniu
  // ustawień (seroval emituje wtedy odwołanie zamiast kopii), a preloady
  // kandydatów LCP w ogóle tam nie jadą (magazyn żądania).
  it("T5: `seoSettings` loadera to ta sama referencja co `seo` w cache; JSON-LD bez zmian", async () => {
    const seo = {
      organization_same_as: ["https://x.example/nes", "https://y.example/nes"],
      publisher_logo_url: "https://cdn.example/logo.png",
    };
    h.settings = { ...h.settings, seo };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const loader = HomeRoute.options.loader as unknown as (args: {
      context: { queryClient: QueryClient };
      deps: { page: number };
    }) => Promise<Record<string, unknown>>;
    const data = await loader({ context: { queryClient }, deps: { page: 1 } });
    const cached = queryClient.getQueryData<Record<string, unknown>>(["site-settings"]);
    expect(data.seoSettings).toBe(cached?.seo);
    expect(data).not.toHaveProperty("heroPreloads");
    // `head()` parsuje surowe `seo` - JSON-LD bajtowo równy wersji sprzed zmiany
    // (loader oddawał już sparsowany obiekt).
    const raw = routeHead(HomeRoute, { loaderData: data });
    const parsed = routeHead(HomeRoute, {
      loaderData: { ...data, seoSettings: parseSeoSettings(seo) },
    });
    expect(raw.scripts).toEqual(parsed.scripts);
    expect(JSON.stringify(raw.scripts)).toContain("https://y.example/nes");
    expect(JSON.stringify(raw.scripts)).toContain("https://cdn.example/logo.png");
    // Brak ustawień (zasiew awaryjny): te same domyślne co dawniej.
    const none = routeHead(HomeRoute, { loaderData: { ...data, seoSettings: undefined } });
    const defaults = routeHead(HomeRoute, {
      loaderData: { ...data, seoSettings: parseSeoSettings(null) },
    });
    expect(none.scripts).toEqual(defaults.scripts);
  });

  it("BEZ originu w adresie żądania warstwa encji wypada CAŁA, nie po kawałku", async () => {
    // Render bez kontekstu żądania (prerender bez hosta): absolutne adresy encji
    // byłyby zmyślone, a zmyślony `@id` psuje graf wiedzy trwale.
    h.requestUrl = "";
    const view = await mountHome();
    expect(view.headScripts()).toEqual([]);
    // Sam nagłówek nadal ma tytuł - strona bez tytułu w zakładce to gorszy defekt.
    expect(metaTitle(view.meta())).toContain("New European Strategies");
    // Adres kanoniczny spada do postaci RELATYWNEJ - link pozostaje poprawny,
    // choć nie da się z niego zbudować absolutnego `@id` encji.
    expect(linkByRel(view.links(), "canonical")).toBe("/");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// KANDYDAT LCP KANWY (P1.4) - PRZEPISANY KONTRAKT PRELOADU, ŚWIADOMIE.
// Dawniej `head()` dokładał `<link rel=preload>` z `builderHeroPreload`
// (pierwszy preloadowalny widget w DOM - na `/` karta listy 25vw), a React
// drugi z `<img>` hero: dwa preloady, w tym jeden złego kandydata. Teraz obraz
// kandydata (`lcpCandidates`) idzie przez `preload()` z react-dom w komponencie
// trasy - jedyny preload tego obrazu - a nagłówek `Link` dalej z loadera.
// Preloady kandydatów liczy WYŁĄCZNIE serwer (`isServer`; runda 9 - kod
// `heroImage.ts`/`lcpCandidate.ts` poza bundlem klienta), więc blok działa na
// ścieżce serwerowej (`h.server`); nawigację SPA sprawdza osobny test.
// ─────────────────────────────────────────────────────────────────────────────
describe("/ - kandydat LCP kanwy: jedno źródło preloadu", () => {
  /** Unikalny plik na test: `preload()` react-dom deduplikuje klucz na całą stronę. */
  const hero = (name: string) =>
    `https://przyklad.supabase.co/storage/v1/object/public/media/${name}.jpg`;

  function heroDoc(src: string, extraSections: unknown[] = []): unknown {
    return {
      version: 1,
      sections: [
        ...extraSections,
        {
          id: "s-hero",
          kind: "section",
          children: [
            {
              id: "c-hero",
              kind: "column",
              span: { desktop: 12 },
              children: [
                { id: "w-hero", kind: "widget", type: "image", content: { src, alt_pl: "Hero" } },
              ],
            },
          ],
        },
      ],
    };
  }

  const preloadInHead = (file: string) =>
    document.head.querySelector<HTMLLinkElement>(
      `link[rel="preload"][as="image"][imagesrcset*="${file}"]`,
    );

  beforeEach(() => {
    h.homeMode = "static_page";
    h.server = true;
    h.heroPreloadCalls = 0;
  });

  it("kanwa jest rendererem-WŁAŚCICIELEM kandydata LCP strony", async () => {
    h.homePage = homePageData();
    await mountHome();
    expect(screen.getByTestId("kanwa")).toHaveAttribute("data-lcp-owner", "1");
  });

  it("obraz kandydata: brak linku w `head()`, jeden `preload()` react-dom i nagłówek `Link`", async () => {
    const src = hero("kandydat-1");
    h.homePage = homePageData({ builder_data: heroDoc(src) });
    const view = await mountHome();
    // `head()` nie dubluje preloadu - to robił dawny `imagePreloadLink`.
    expect(imagePreload(view.links())).toBeUndefined();
    // `preload()` z react-dom: na kliencie wstawia link do <head>, w SSR
    // trafia do preambuły pod kluczem `<img>` (dowód SSR:
    // builderRenderer.streaming.test.tsx, „jedno źródło preloadu").
    const link = preloadInHead("kandydat-1");
    expect(link).not.toBeNull();
    expect(link?.getAttribute("fetchpriority")).toBe("high");
    expect(link?.getAttribute("imagesrcset")).toContain("/storage/v1/render/image/public/");
    expect(link?.getAttribute("imagesizes")).toBeTruthy();
    expect(
      document.head.querySelectorAll('link[as="image"][imagesrcset*="kandydat-1"]'),
    ).toHaveLength(1);
    // Nagłówek `Link` (103 Early Hints na brzegu) karmiony TYM SAMYM kandydatem.
    const header = h.linkHeaders.find((value) => value.includes(src));
    // P3.7b, T6: deskryptor w magazynie żądania (czyta go komponent), NIE
    // w danych loadera - te jadą w `$tsr` każdego dokumentu.
    const stored = heroPreloadsFor(view.queryClient);
    expect(stored).toHaveLength(1);
    expect(stored?.[0]?.href).toBe(src);
    expect(link?.getAttribute("imagesrcset")).toBe(stored?.[0]?.imageSrcSet);
    // KRYTYKA P3.7b: predykat kompletności P3.6b czyta wyłącznie cache zapytań -
    // przeniesienie preloadów do magazynu żądania nie zmienia werdyktu zapisu:
    // strona główna z kandydatem LCP nadal trafia do cache dokumentu.
    const [check] = h.completenessChecks as Array<() => { complete: boolean; reasons: string[] }>;
    expect(check()).toEqual({ complete: true, reasons: [] });
    // Kontrola pozytywna licznika z testu nawigacji SPA niżej.
    expect(h.heroPreloadCalls).toBeGreaterThan(0);
    expect(header).toContain('rel="preload"');
    expect(header).toContain("fetchpriority=high");
    expect(header).toContain(`imagesizes="${link?.getAttribute("imagesizes")}"`);
  });

  it("ZALOGOWANY: preload loadera (dla gościa) nie trafia do <head>; nagłówek `Link` bez zmian", async () => {
    // Loader nie zna sesji - liczy kandydata dla gościa (SSR jest anonimowy).
    // Zalogowany może widzieć inną sekcję 0, więc hook trasy nie emituje
    // preloadu; priorytet niesie `<img>` kandydata policzonego z jego kontekstem.
    const src = hero("kandydat-zalogowany");
    h.homePage = homePageData({ builder_data: heroDoc(src) });
    h.session = { user: { id: "u-1" } };
    await mountHome();
    expect(preloadInHead("kandydat-zalogowany")).toBeNull();
    expect(h.linkHeaders.some((value) => value.includes(src))).toBe(true);
  });

  it("kandydat jednego urządzenia: nagłówek `Link` i preload niosą `media`", async () => {
    // Desktop: kolumna 8/12; telefon: kolumna 4/12 z order.mobile 1.
    const big = hero("media-duzy");
    const small = hero("media-maly");
    const col = (id: string, src: string, span: number, mobile: number) => ({
      id: `c-${id}`,
      kind: "column",
      span: { desktop: span },
      order: { mobile },
      children: [{ id: `w-${id}`, kind: "widget", type: "image", content: { src, alt_pl: id } }],
    });
    h.homePage = homePageData({
      builder_data: {
        version: 1,
        sections: [
          {
            id: "s-media",
            kind: "section",
            children: [col("maly", small, 4, 1), col("duzy", big, 8, 2)],
          },
        ],
      },
    });
    await mountHome();
    expect(h.linkHeaders.find((value) => value.includes(big))).toContain(
      'media="(min-width: 768px)"',
    );
    expect(h.linkHeaders.find((value) => value.includes(small))).toContain(
      'media="(max-width: 767px)"',
    );
    expect(preloadInHead("media-duzy")?.getAttribute("media")).toBe("(min-width: 768px)");
    expect(preloadInHead("media-maly")?.getAttribute("media")).toBe("(max-width: 767px)");
  });

  it("nawigacja SPA (loader na kliencie): ani preloadu, ani nagłówka `Link` - liczy tylko serwer", async () => {
    // Render czysto kliencki nie ma kandydata (lib/builder/aboveFold.tsx), więc
    // preload byłby priorytetem dla obrazu leniwego; kod preloadu i kandydata
    // nie trafia do bundla klienta (PROVE P1.4: +1,1 KB gzip chunku wejściowego).
    h.server = false;
    const src = hero("kandydat-spa");
    h.homePage = homePageData({ builder_data: heroDoc(src) });
    const view = await mountHome();
    expect(screen.getByTestId("kanwa")).toHaveAttribute("data-lcp-owner", "1");
    expect(imagePreload(view.links())).toBeUndefined();
    expect(preloadInHead("kandydat-spa")).toBeNull();
    expect(h.linkHeaders.some((value) => value.includes(src))).toBe(false);
    // Loader na kliencie nie liczy kandydata (moduł tylko-serwerowy, m3).
    expect(h.heroPreloadCalls).toBe(0);
  });

  it("kanwa BEZ obrazu w oknie: ani linku, ani nagłówka `Link`, ani preloadu", async () => {
    h.homePage = homePageData();
    const view = await mountHome();
    expect(imagePreload(view.links())).toBeUndefined();
    expect(h.linkHeaders.some((value) => value.includes('as="image"'))).toBe(false);
  });

  describe("hinty chunków leniwych widgetów nad zgięciem", () => {
    // Jedyne wywołanie `widgetPreloadHeaders` w trasie głównej stoi za statyczną
    // bramką serwera. Mapa chunków jest pusta poza buildem serwera (podmienia ją
    // wtyczka), więc test podstawia jeden wpis na czas przebiegu. Bez tych
    // hintów `lib/boot/bootSet.server.ts` nie ma czego przenieść do zestawu
    // bootu, a chunk widgetu przychodzi po wejściu (warunek CLS 0).
    const HINT = '</assets/widget-image-test.js>; rel="modulepreload"; crossorigin';
    const chunks = WIDGET_CHUNK_URLS as Record<string, readonly string[]>;
    const pustaSekcja = (id: string) => ({ id, kind: "section", children: [] });

    beforeEach(() => {
      chunks.image = ["/assets/widget-image-test.js"];
    });
    afterEach(() => {
      delete chunks.image;
    });

    it("widget w oknie nad zgięciem: hint `modulepreload` trafia do akumulatora `Link`", async () => {
      h.homePage = homePageData({ builder_data: heroDoc(hero("kandydat-hint")) });
      await mountHome();
      expect(h.linkHeaders).toContain(HINT);
    });

    it("ten sam widget POZA oknem (czwarta sekcja): hintu nie ma", async () => {
      h.homePage = homePageData({
        builder_data: heroDoc(hero("kandydat-poza-oknem"), [
          pustaSekcja("s-1"),
          pustaSekcja("s-2"),
          pustaSekcja("s-3"),
        ]),
      });
      await mountHome();
      expect(h.linkHeaders).not.toContain(HINT);
    });
  });

  it("obraz poza oknem trzech sekcji nie jest kandydatem i nie dostaje preloadu", async () => {
    const src = hero("poza-oknem");
    const text = (id: string) => ({
      id,
      kind: "section",
      children: [
        {
          id: `${id}-c`,
          kind: "column",
          span: { desktop: 12 },
          children: [{ id: `${id}-w`, kind: "widget", type: "text", content: { html: "Tekst" } }],
        },
      ],
    });
    h.homePage = homePageData({ builder_data: heroDoc(src, [text("t1"), text("t2"), text("t3")]) });
    await mountHome();
    expect(preloadInHead("poza-oknem")).toBeNull();
    expect(h.linkHeaders.some((value) => value.includes(src))).toBe(false);
  });
});

describe("/ - tryb „najnowsze wpisy”", () => {
  beforeEach(() => {
    h.homeMode = "latest_posts";
    h.archive = { posts: [post("p1"), post("p2")], total: 6, page: 1, pageSize: 2 };
  });

  it("loader dowozi DOKŁADNIE żądaną stronę wyników do siatki", async () => {
    await mountHome();
    expect(screen.getByRole("link", { name: /Wpis p1/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Wpis p2/ })).toBeTruthy();
  });

  // P3.6b, R3a (recenzja rundy 9, m2): w tym trybie archiwum JEST treścią
  // strony, więc czeka do terminu treści (`HOME_CONTENT_BUDGET_MS`), a nie do
  // wspólnych 600 ms - jak strona i tryb w trybie strony statycznej.
  describe("archiwum na terminie treści (SSR)", () => {
    const archiveKey = ["public", "blog", "archive", { page: 1, pageSize: 2 }];
    type Loader = (args: {
      context: { queryClient: QueryClient };
      deps: { page: number };
    }) => Promise<{ degraded: boolean }>;
    let qc: QueryClient;

    beforeEach(() => {
      vi.useFakeTimers();
      qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
      h.server = true;
      // Budżet loadera działa wyłącznie w SSR (`isSsrRequest()` = brak `document`).
      vi.stubGlobal("document", undefined);
    });

    afterEach(() => {
      qc.clear();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    it("lista po wspólnym terminie, ale w terminie treści, jest prawdziwa i współdzielona", async () => {
      h.archiveDelayMs = HOME_SSR_BUDGET_MS + 300;
      const loader = HomeRoute.options.loader as unknown as Loader;
      const result = loader({ context: { queryClient: qc }, deps: { page: 1 } });
      await vi.advanceTimersByTimeAsync(h.archiveDelayMs);
      expect(await result).toMatchObject({ degraded: false });
      expect(qc.getQueryState(archiveKey)?.dataUpdatedAt).toBeGreaterThan(0);
      expect(qc.getQueryData<BlogArchiveResult>(archiveKey)?.posts).toHaveLength(2);
      expect(h.cacheControl.at(-1)).toContain("s-maxage=900");
    });

    it("lista po terminie treści: zasiew pustej siatki DOKŁADNIE w terminie treści i `no-store`", async () => {
      h.archiveDelayMs = 5_000;
      homeSsrDeadline(qc);
      const deadline = homeContentDeadline(qc);
      const loader = HomeRoute.options.loader as unknown as Loader;
      const result = loader({ context: { queryClient: qc }, deps: { page: 1 } });
      let settled = false;
      void result.then(() => {
        settled = true;
      });
      // Wspólny termin mija, a loader NADAL czeka na archiwum.
      await vi.advanceTimersByTimeAsync(HOME_SSR_BUDGET_MS);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(HOME_CONTENT_BUDGET_MS - HOME_SSR_BUDGET_MS);
      expect(await result).toMatchObject({ degraded: true });
      expect(Date.now()).toBe(deadline);
      expect(qc.getQueryState(archiveKey)).toMatchObject({ status: "success", dataUpdatedAt: 0 });
      expect(h.cacheControl.at(-1)).toBe("private, no-store");
    });
  });

  it("SEO ukrytej strony statycznej NIE przecieka do listy wpisów", async () => {
    // W trybie listy `homePageQueryOptions` z konstrukcji zwraca null, więc
    // tytuł i robots muszą spaść na defaulty marki - nie na SEO kanwy.
    h.homePage = null;
    const view = await mountHome();
    expect(metaTitle(view.meta())).toContain("New European Strategies");
    // BRAK wpisu `robots` to nie przeoczenie: lista wpisów jest domyślnie
    // indeksowalna, a `noindex` ukrytej strony statycznej NIE MOŻE jej dotknąć.
    expect(metaByName(view.meta(), "robots")).toBeUndefined();
  });

  it("druga strona wyników jest `noindex, follow`, a canonical zostaje czysty", async () => {
    h.archive = { posts: [post("p3")], total: 6, page: 2, pageSize: 2 };
    const view = await mountHome("/?page=2");
    expect(view.search()).toMatchObject({ page: 2 });
    expect(metaByName(view.meta(), "robots")).toBe("noindex, follow");
    expect(linkByRel(view.links(), "canonical")).toBe("https://neweuropeanstrategies.com/");
  });

  it("trasa `/` używa WSPÓLNEGO parsera paginacji, więc śmieć nie mnoży kluczy cache", async () => {
    // Ten sam kontrakt adresu co `/blog`: `page=1` jest niejawne, a wejście
    // nienumeryczne znika, zamiast tworzyć osobny wariant cache i klucz zapytania.
    // Reguły parsera mają własną tabelę w `src/lib/routing/__tests__/`; tutaj
    // dowodzimy WYŁĄCZNIE tego, że trasa jest do niego podpięta.
    const validate = routeSearchValidator(HomeRoute);
    expect(validate({ page: "abc" })).toEqual({});
    expect(validate({ page: "1" })).toEqual({});
    expect(validate({ page: "3" })).toEqual({ page: 3 });

    // ...i że render śmieciowego adresu nadal dowozi PIERWSZĄ stronę wyników.
    await mountHome("/?page=abc");
    expect(screen.getByRole("link", { name: /Wpis p1/ })).toBeTruthy();
  });

  it("paginacja jest LINKOWA (crawler ją przejdzie), a `?page=1` nie wraca do adresu", async () => {
    // Przyciski z `onClick` są dla crawlera niewidzialne, więc strony wyników
    // muszą mieć prawdziwe `href`. Strona pierwsza celuje w czyste „/”.
    const view = await mountHome();
    const pagination = screen.getByRole("navigation", { name: "Paginacja" });
    expect(within(pagination).getByRole("link", { name: /archive\.pageLabel 2/ })).toHaveAttribute(
      "href",
      "/?page=2",
    );
    expect(within(pagination).getByRole("link", { name: /archive\.pageLabel 3/ })).toHaveAttribute(
      "href",
      "/?page=3",
    );
    // Strona bieżąca nie jest linkiem - nie ma dokąd prowadzić.
    expect(within(pagination).queryByRole("link", { name: /archive\.pageLabel 1/ })).toBeNull();
    expect(view.search()).toEqual({});
  });

  it("kliknięcie strony ZMIENIA ADRES, a nie tylko widok", async () => {
    const view = await mountHome();
    const pagination = screen.getByRole("navigation", { name: "Paginacja" });
    await act(async () => {
      fireEvent.click(within(pagination).getByRole("link", { name: /archive\.pageLabel 2/ }), {
        button: 0,
      });
    });
    expect(view.search()).toMatchObject({ page: 2 });
  });

  it("okładka pierwszej karty ląduje w preloadzie LCP - nagłówek HTTP + obraz high, bez duplikatu z head()", async () => {
    // `<head>` dostaje preload od Reacta 19 z `<img fetchPriority="high">` (te same srcSet/sizes);
    // link z `head()` był identycznym duplikatem (`documentPreloadDuplicates`).
    h.archive = { posts: [post("p1", COVER), post("p2")], total: 2, page: 1, pageSize: 2 };
    const view = await mountHome();
    expect(imagePreload(view.links())).toBeUndefined();
    expect(h.linkHeaders.at(-1)).toContain(COVER);
    expect(h.linkHeaders.at(-1)).toContain(`imagesizes="${CARD_IMAGE_SIZES}"`);
    const img = view.container.querySelector<HTMLImageElement>('img[fetchpriority="high"]');
    expect(img?.getAttribute("sizes")).toBe(CARD_IMAGE_SIZES);
  });

  it("wpis bez okładki nie dokłada pustego preloadu ani nagłówka Link", async () => {
    const view = await mountHome();
    expect(imagePreload(view.links())).toBeUndefined();
    expect(h.linkHeaders).toEqual([]);
  });

  it("PUSTE archiwum pokazuje komunikat listy, nie stan awarii", async () => {
    h.archive = { posts: [], total: 0, page: 1, pageSize: 2 };
    await mountHome();
    expect(screen.getByText("blog.empty")).toBeTruthy();
    // Pustka jest poprawną odpowiedzią bazy, więc render zostaje cache'owalny.
    expect(h.cacheControl.at(-1)).toContain("s-maxage");
  });
});

describe("/ - degradacja: awaria danych NIE jest tym samym co pustka", () => {
  it("does not prefetch or expose a static page's SEO when the mode is unknown", async () => {
    h.homePage = homePageData({ seo_canonical_url: "https://example.com/hidden-static-home" });
    h.homeModeFails = true;
    const view = await mountHome();
    expect(screen.getByRole("status")).toBeVisible();
    expect(h.prefetch).toEqual([]);
    expect(imagePreload(view.links())).toBeUndefined();
    expect(linkByRel(view.links(), "canonical")).not.toContain("hidden-static-home");
  });

  it("automatically replaces hydrated stale seeds when the backend is healthy again", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["public", "home-page"], null, { updatedAt: 0 });
    qc.setQueryData(["public", "home-mode"], "", { updatedAt: 0 });
    h.homeMode = "static_page";
    h.homePage = homePageData();
    await act(async () => {
      await renderRoute({ route: HomeRoute, path: "/", initialEntry: "/", queryClient: qc });
    });
    await waitFor(() => expect(screen.getByTestId("kanwa")).toBeVisible());
    expect(screen.queryByRole("status")).toBeNull();
    expect(qc.getQueryState(["public", "home-page"])?.dataUpdatedAt).toBeGreaterThan(0);
  });

  it("recovers builder content after retry without a full page reload", async () => {
    h.homePageFails = true;
    h.homeModeFails = true;
    const view = await mountHome();
    expect(screen.getByRole("status")).toBeVisible();
    h.homePageFails = false;
    h.homeModeFails = false;
    h.homeMode = "static_page";
    h.homePage = homePageData();
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await waitFor(() => expect(screen.getByTestId("kanwa")).toBeVisible());
    expect(screen.queryByRole("status")).toBeNull();
    expect(view.queryClient.getQueryState(["public", "home-page"])?.dataUpdatedAt).toBeGreaterThan(
      0,
    );
  });

  it("keeps page 2 and the configured page size when an archive refetch recovers", async () => {
    h.homeMode = "latest_posts";
    h.archiveFails = true;
    await mountHome("/?page=2");
    expect(screen.getByRole("status")).toBeVisible();
    h.archiveFails = false;
    h.archive = { posts: [post("recovered")], total: 4, page: 2, pageSize: 2 };
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /Wpis recovered/ })).toBeVisible());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a hanging SSR homepage stops at the CONTENT deadline and seeds recoverable data", async () => {
    vi.useFakeTimers();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    try {
      h.server = true;
      // Atrapa `isServer` wyżej nie wystarcza: `loadResilient` świadomie NIE
      // ufa stałej rozstrzyganej w czasie budowania (w wariancie `development`
      // i pod `NODE_ENV=test` jest ona `undefined`) i pyta o `document` przy
      // każdym wywołaniu - patrz `lib/ssr/isSsrRequest.ts`. Bez tego stubu
      // budżet byłby wyłączony, bo happy-dom daje `document` zawsze, a zwis
      // czekałby tu w nieskończoność - dokładnie tak, jak MA czekać przy
      // nawigacji SPA (recenzja PR #382, P1).
      vi.stubGlobal("document", undefined);
      h.homePageHangs = true;
      homeSsrDeadline(qc);
      // P3.6b, R3a: strona i tryb mają własny termin treści na TYM SAMYM
      // zegarze żądania (start + 1 200 ms), nie wspólne 600 ms.
      const deadline = homeContentDeadline(qc);
      // Root has already used 400 ms. The home loader may not start a fresh
      // timer when it joins the same request later.
      await vi.advanceTimersByTimeAsync(400);
      type Loader = (args: {
        context: { queryClient: QueryClient };
        deps: { page: number };
      }) => Promise<{
        degraded: boolean;
        homePage: PageData | null;
      }>;
      const loader = HomeRoute.options.loader as unknown as Loader;
      const result = loader({ context: { queryClient: qc }, deps: { page: 1 } });
      // Wspólny termin 600 ms mija, a loader NADAL czeka na treść.
      await vi.advanceTimersByTimeAsync(HOME_SSR_BUDGET_MS - 400);
      let settled = false;
      void result.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(HOME_CONTENT_BUDGET_MS - HOME_SSR_BUDGET_MS);
      expect(await result).toMatchObject({ degraded: true, homePage: null });
      expect(Date.now()).toBe(deadline);
      expect(qc.getQueryState(["public", "home-page"])).toMatchObject({
        status: "success",
        fetchStatus: "idle",
        dataUpdatedAt: 0,
      });
      expect(h.cacheControl.at(-1)).toBe("private, no-store");
    } finally {
      qc.clear();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  // P3.6b, R3a. Z kolonii dalekiej od bazy trzy szeregowe round-tripy treści
  // trwają 0,6-0,9 s; przy wspólnym terminie 600 ms kończyły się dokumentem
  // „typu A" (komunikat zamiast treści, `no-store`). Treść spóźniona względem
  // wspólnego terminu, ale w terminie treści, jest PRAWDZIWA.
  it("treść po wspólnym terminie, ale w terminie treści, nie jest „typem A”", async () => {
    vi.useFakeTimers();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    try {
      h.server = true;
      vi.stubGlobal("document", undefined);
      h.homeMode = "static_page";
      h.homePage = homePageData();
      h.homePageDelayMs = 900;
      type Loader = (args: {
        context: { queryClient: QueryClient };
        deps: { page: number };
      }) => Promise<{ degraded: boolean; homePage: PageData | null }>;
      const loader = HomeRoute.options.loader as unknown as Loader;
      const result = loader({ context: { queryClient: qc }, deps: { page: 1 } });
      await vi.advanceTimersByTimeAsync(900);
      expect(await result).toMatchObject({ degraded: false, homePage: { id: "page-home" } });
      expect(qc.getQueryState(["public", "home-page"])?.dataUpdatedAt).toBeGreaterThan(0);
      expect(h.cacheControl.at(-1)).toContain("s-maxage=900");
    } finally {
      qc.clear();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  /** Loader SSR z treścią spóźnioną o `delayMs` (albo zawieszoną) dla danego UA. */
  async function runServerLoader(opts: { crawler: boolean; delayMs?: number; hangs?: boolean }) {
    vi.useFakeTimers();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    try {
      h.server = true;
      h.crawler = opts.crawler;
      vi.stubGlobal("document", undefined);
      h.homeMode = "static_page";
      h.homePage = homePageData();
      h.homePageDelayMs = opts.delayMs ?? 0;
      h.homePageHangs = opts.hangs ?? false;
      type Loader = (args: {
        context: { queryClient: QueryClient };
        deps: { page: number };
      }) => Promise<{ degraded: boolean; homePage: PageData | null }>;
      const loader = HomeRoute.options.loader as unknown as Loader;
      const result = loader({ context: { queryClient: qc }, deps: { page: 1 } });
      await vi.advanceTimersByTimeAsync(HOME_CRAWLER_CONTENT_BUDGET_MS + 100);
      return await result;
    } finally {
      qc.clear();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  }

  // Zgłoszenie 2026-10-09: 4 z 10 żądań z UA Googlebota dostawało dokument
  // bez treści, bo crawler czekał na nią tyle samo co czytelnik (1,2 s).
  it("crawler indeksujący dostaje treść spóźnioną ponad termin czytelnika", async () => {
    const delayMs = (HOME_CONTENT_BUDGET_MS + HOME_CRAWLER_CONTENT_BUDGET_MS) / 2;
    expect(await runServerLoader({ crawler: true, delayMs })).toMatchObject({
      degraded: false,
      homePage: { id: "page-home" },
    });
    expect(h.crawlerUnavailable).toBe(0);
    expect(await runServerLoader({ crawler: false, delayMs })).toMatchObject({
      degraded: true,
      homePage: null,
    });
    // Czytelnik dostaje 200 z komunikatem - 503 jest wyłącznie dla crawlera.
    expect(h.crawlerUnavailable).toBe(0);
  });

  it("treść nie zdążyła nawet w terminie crawlera -> żądanie oznaczone do 503", async () => {
    expect(await runServerLoader({ crawler: true, hangs: true })).toMatchObject({
      degraded: true,
      homePage: null,
    });
    expect(h.crawlerUnavailable).toBe(1);
  });

  it("brak strony głównej (typ A) to ZAWSZE `no-store`, także po terminie treści", async () => {
    h.homePageFails = true;
    h.homeMode = "static_page";
    await mountHome();
    expect(h.cacheControl.at(-1)).toBe("private, no-store");
  });

  it("SSR rejestruje predykat kompletności na końcu loadera; nawigacja SPA - nie", async () => {
    h.homeMode = "static_page";
    h.homePage = homePageData();
    await mountHome();
    expect(h.completenessChecks).toHaveLength(0);

    cleanup();
    h.server = true;
    await mountHome();
    expect(h.completenessChecks).toHaveLength(1);
    expect(typeof h.completenessChecks[0]).toBe("function");
  });

  it("awaria archiwum daje pustą siatkę I ODCINA cache współdzielony", async () => {
    // To jest różnica wobec pustego archiwum: tam wynik jest prawdziwy i wolno
    // go podać następnemu odwiedzającemu, tutaj byłaby to utrwalona awaria.
    h.homeMode = "latest_posts";
    h.archiveFails = true;
    await mountHome();
    expect(screen.queryByRole("link", { name: /Wpis/ })).toBeNull();
    expect(h.cacheControl.at(-1)).toContain("no-store");
  });

  it("awaria strony głównej i trybu zasiewa BEZPIECZNE zapasy, zamiast wywracać trasę", async () => {
    h.homePageFails = true;
    h.homeModeFails = true;
    const view = await mountHome();
    // Zasiane wartości muszą być NATYCHMIAST przeterminowane - inaczej strona
    // nie wyleczy się sama po powrocie backendu.
    expect(view.queryClient.getQueryData(["public", "home-page"])).toBeNull();
    expect(view.queryClient.getQueryData(["public", "home-mode"])).toBe("");
    expect(screen.getByRole("status")).toHaveTextContent("Strona jest w przebudowie");
    expect(screen.queryByText(/zajrzyj wkrótce/i)).toBeNull();
    expect(h.cacheControl.at(-1)).toContain("no-store");
  });

  it.each([
    { lang: "pl" as const, url: "https://neweuropeanstrategies.com/" },
    { lang: "en" as const, url: "https://neweuropeanstrategies.com/en" },
  ])("render ZDEGRADOWANY ($lang) ma dokładnie jeden h1 z nazwą serwisu", async ({ lang, url }) => {
    // DOKŁADNIE stan bramki `e2e` (job `e2e` w `.github/workflows/e2e.yml`):
    // placeholderowe poświadczenia Supabase, więc KAŻDE zapytanie pada -
    // strona statyczna, tryb strony głównej i ustawienia serwisu naraz.
    // Bramka `ssr-completeness` wymaga wtedy jednego, niepustego `<h1>`
    // pasującego do /new european strategies/i - i dla `/`, i dla `/en`.
    h.lang = lang;
    h.requestUrl = url;
    h.homePageFails = true;
    h.homeModeFails = true;
    h.settingsFails = true;
    const view = await mountHome();
    expect(screen.getByRole("status")).toBeVisible();
    const h1s = view.container.querySelectorAll("h1");
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toContain("New European Strategies");
    // Bez treści nazwa serwisu jest WIDOCZNA - najwidoczniejszym tekstem
    // dokumentu nie może być komunikat o wczytywaniu (zgłoszenie 2026-10-09).
    expect(h1s[0].className).not.toContain("sr-only");
    // Zdegradowany render nadal NIE wchodzi do cache'u współdzielonego -
    // zapasowy nagłówek niczego w tej decyzji nie zmienia.
    expect(h.cacheControl.at(-1)).toContain("no-store");
  });

  it("przy treści dostępnej `h1` wraca do `sr-only` - kanwa ma własny hero", async () => {
    h.homeMode = "static_page";
    h.homePage = homePageData();
    const view = await mountHome();
    expect(view.container.querySelector("h1")?.className).toBe("sr-only");
  });

  it("awaria ustawień serwisu nie zabiera czytelnikowi treści ani powłoki", async () => {
    // `<Header/>` czyta DOKŁADNIE to zapytanie przez `useSuspenseQuery`, więc
    // bez zasianej pustej mapy cała strona poleciałaby na granicę błędu.
    h.homeMode = "static_page";
    h.homePage = homePageData();
    h.settingsFails = true;
    const view = await mountHome();
    expect(screen.getByTestId("kanwa")).toBeTruthy();
    expect(view.queryClient.getQueryData(["site-settings"])).toEqual({});
    expect(h.cacheControl.at(-1)).toContain("no-store");
  });
});

// WSPÓLNY ODCZYT NAJNOWSZYCH WPISÓW W PIERWSZEJ FALI (2026-10-22). Loader
// strony głównej startuje go zaraz po trybie strony, równolegle ze stroną
// i treścią kanwy - dzięki temu dane widgetów nad zgięciem (hero-slider,
// post-listy) mieszczą się w terminie loadera, a preload obrazu LCP trafia do
// `<head>`. W trybie „najnowsze wpisy" treścią jest archiwum - tam odczyt
// byłby zmarnowanym round-tripem w fali, w której lecą odczyty krytyczne.
describe("/ - rozgrzewka wspólnego odczytu najnowszych wpisów", () => {
  type Loader = (args: {
    context: { queryClient: QueryClient };
    deps: { page: number };
  }) => Promise<unknown>;
  const runLoader = () =>
    (HomeRoute.options.loader as unknown as Loader)({
      context: { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
      deps: { page: 1 },
    });

  it("SSR kanwy buildera: jedna rozgrzewka", async () => {
    h.server = true;
    h.homePage = homePageData();
    await runLoader();
    expect(h.supersetWarms).toBe(1);
  });

  it("SSR w trybie „najnowsze wpisy”: bez rozgrzewki", async () => {
    h.server = true;
    h.homeMode = "latest_posts";
    h.archive = { posts: [post("p1")], total: 1, page: 1, pageSize: 2 };
    await runLoader();
    expect(h.supersetWarms).toBe(0);
  });

  it("SSR przy zdegradowanym trybie strony: bez rozgrzewki", async () => {
    h.server = true;
    h.homeModeFails = true;
    h.homePage = homePageData();
    await runLoader();
    expect(h.supersetWarms).toBe(0);
  });

  it("nawigacja klientowa: bez rozgrzewki", async () => {
    h.homePage = homePageData();
    await runLoader();
    expect(h.supersetWarms).toBe(0);
  });
});

describe("/ - powierzchnie awaryjne trasy", () => {
  it("awaria RENDERU kanwy daje kartę błędu z drogą powrotną, nie białą stronę", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    h.homeMode = "static_page";
    h.homePage = homePageData();
    h.builderThrows = true;
    const view = await mountHome();
    // Jedyny `h1` to tytuł serwisu, a komunikat awarii jest alertem, nie
    // nagłówkiem - inaczej Google mógłby wziąć „Nie udało się załadować strony"
    // za tytuł wyniku na nazwę marki (zgłoszenie 2026-10-09).
    expect(screen.getAllByRole("heading", { level: 1 }).map((el) => el.textContent)).toEqual([
      SITE_DEFAULT_TITLE.pl,
    ]);
    expect(screen.getByRole("alert").textContent).toBe("Nie udało się załadować strony");
    // Celowo BEZ `noindex` na "/" (uzasadnienie w HomeErrorNotice.tsx), a tekst
    // awarii nie trafia do fragmentu wyniku.
    expect(document.head.querySelector("meta[data-nes-error-noindex]")).toBeNull();
    expect(view.container.querySelector("[data-nosnippet]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Spróbuj ponownie" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Strona główna" })).toHaveAttribute("href", "/");
    // Techniczny komunikat wyjątku NIE trafia na ekran czytelnika.
    expect(screen.queryByText(/kanwa nie umiała/i)).toBeNull();
    // ...ale trafia do konsoli po stronie granicy błędu.
    expect(spy.mock.calls.length).toBeGreaterThan(0);
    spy.mockRestore();
  });

  it("„Spróbuj ponownie” unieważnia dane trasy i odzyskuje treść", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    h.homeMode = "static_page";
    h.homePage = homePageData();
    h.builderThrows = true;
    await mountHome();
    h.builderThrows = false;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    });
    await waitFor(() => expect(screen.getByTestId("kanwa")).toBeTruthy());
    spy.mockRestore();
  });

  it("404 trasy `/` ma wyjście na stronę główną i NIE proponuje ponowienia", async () => {
    // Ponowienie żądania nie sprawi, że zasób zaistnieje - jedyne sensowne
    // wyjście to strona główna. To dlatego 404 jest osobną powierzchnią.
    const NotFound = HomeRoute.options.notFoundComponent;
    expect(NotFound).toBeTypeOf("function");
    const { container } = render(
      <>{NotFound?.({ data: undefined, isNotFound: true, routeId: "/" })}</>,
    );
    expect(screen.getByRole("heading", { name: "Nie znaleziono strony" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("a")).toHaveAttribute("href", "/");
  });

  it("warstwa awaryjna mówi po angielsku, gdy render biegnie po angielsku", async () => {
    // Ta warstwa renderuje się POZA dostawcą i18next, więc czyta `currentLang()`
    // ze słownika `lib/errorCopy.ts` - i to musi działać w obu językach.
    h.renderLang = "en";
    const NotFound = HomeRoute.options.notFoundComponent;
    render(<>{NotFound?.({ data: undefined, isNotFound: true, routeId: "/" })}</>);
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy();
  });
});

describe("/ - kontrakt nagłówka bez montowania trasy", () => {
  it("`head()` bez danych loadera nadal daje tytuł i opis marki", async () => {
    const meta = await routeMeta(HomeRoute);
    expect(metaTitle(meta)).toBe(SITE_DEFAULT_TITLE.pl);
    expect(metaByName(meta, "description")).toBeTypeOf("string");
    // Bez danych loadera nie ma czego zabraniać - trasa nie emituje `robots`.
    expect(metaByName(meta, "robots")).toBeUndefined();
  });
});

describe("/ - dostępność", () => {
  it("strona główna w trybie kanwy nie ma naruszeń dostępności", async () => {
    h.homeMode = "static_page";
    h.homePage = homePageData({ builder_data: builderDoc("Zdanie[fn]Źródło[/fn] dalej.") });
    const view = await mountHome();
    const violations = await axeViolations(view.container);
    expect(summarize(violations)).toBe("");
  });

  it("strona główna w trybie listy wpisów nie ma naruszeń dostępności", async () => {
    h.homeMode = "latest_posts";
    h.archive = { posts: [post("p1", COVER), post("p2")], total: 6, page: 1, pageSize: 2 };
    const view = await mountHome();
    const violations = await axeViolations(view.container);
    expect(summarize(violations)).toBe("");
  });
});

// P3.6b, R2a. Do fali 3 ten sam przypadek kończył się `no-store`: werdykt
// loadera (~600 ms) nie widział, że `ServerSectionGate` dostrumieniowuje sekcję
// z prawdziwym HTML-em, i odrzucał dokumenty kompletne (klasa B2 diagnozy).
// Teraz loader daje KRÓTKĄ politykę wspólną (dokument kompletny, ale bez
// preloadu hero i z sekcją podmienianą skryptem), a o zapisie decyduje
// predykat kompletności na końcu strumienia.
it("an above-fold data widget whose prefetch missed the deadline is shared only briefly", async () => {
  h.server = true;
  const doc = {
    version: 1,
    sections: [
      {
        id: "s",
        kind: "section",
        children: [
          {
            id: "c",
            kind: "column",
            span: { desktop: 12 },
            children: [{ id: "w", kind: "widget", type: "post-list", content: {} }],
          },
        ],
      },
    ],
  };
  h.homePage = homePageData({ builder_data: doc });
  const view = await mountHome();
  expect(h.prefetch).toEqual(["nad-zgieciem"]);
  expect(view.queryClient.getQueryState(["public", "home-page"])?.dataUpdatedAt).toBeGreaterThan(0);
  expect(h.cacheControl.at(-1)).toBe(chromeDegradedCacheControl());
  expect(h.cacheControl).not.toContain("private, no-store");
  expect(h.completenessChecks).toHaveLength(1);
});
