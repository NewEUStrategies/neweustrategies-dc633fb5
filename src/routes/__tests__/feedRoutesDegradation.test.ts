// CO DOWODZI TEN PLIK
//
// Trasy feedów i sitemap zachowują się poprawnie, gdy WARSTWA DANYCH ZAWODZI -
// czyli w jedynym stanie, którego suita e2e nie umie wytworzyć, bo jedzie na
// zdrowym środowisku. Trzy rzeczy o wysokiej konsekwencji:
//
//   1. AWARIA CZYTNIKA nie może wyemitować UCIĘTEGO, NIEPOPRAWNEGO XML-a.
//      To jest tu jedyna rzecz naprawdę kosztowna: robot, który dostanie
//      dokument z niezamkniętym korzeniem, odrzuca CAŁY plik, a nie jeden
//      wpis - znika wtedy cała sitemapa / cały kanał, nie brakujący artykuł.
//      Kontrakt: albo poprawny dokument (choćby z pustym zbiorem), albo status
//      błędu. Nigdy trzecia opcja.
//   2. NAGŁÓWKI odpowiedzi ZDEGRADOWANEJ: `content-type` i `cache-control`.
//      Feed z pustym zbiorem nie może dostać długiego TTL, bo utrwala awarię
//      na brzegu CDN - crawler wraca po godzinach do zapamiętanej pustki.
//   3. KONTRAKT SHARDÓW `sitemaps.$section.ts`: sekcja nieznana, sekcja pusta
//      i shard POZA zakresem paginacji. Te same reguły, które e2e sprawdza na
//      żywym środowisku - tutaj padają szybciej i bez bazy.
//   4. (blok 5) JEDNA MACIERZ dla każdej powierzchni z rejestru
//      `MACHINE_SURFACES`: tenant / degradacja / fail-closed / awaria czytnika,
//      z testem antydryfu, który nie przepuści nowej powierzchni bez wiersza.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE
//
// Ten plik NIE goni procentu na trasach feedów i NIE powtarza ŻADNEGO z 15
// testów `e2e/seo.spec.ts`. Ścieżkę ZDROWĄ każdej z tych powierzchni dowodzi
// e2e bajtami z SSR i to tam należy jej szukać:
//
//   * kształt indeksu i obecność shardów  -> "sitemap.xml is a sitemapindex
//     pointing at shard files" oraz "every sitemap listed in the index resolves
//     to a urlset";
//   * 404 nieznanego shardu na żywym środowisku -> "an unknown sitemap shard is
//     a 404, not an empty urlset" (tu przypinamy tę samą regułę jednostkowo,
//     żeby padała szybciej, nie żeby ją powtórzyć na tym samym poziomie);
//   * alias indeksu -> "sitemap-index.xml redirects to the canonical index";
//   * `llms.txt` jako `text/plain` z sekcjami -> "llms.txt is text/plain and
//     lists sections";
//   * poprawnie sformowany kanał -> "rss.xml returns a well-formed feed";
//   * pochodzenie `robots.txt` Z TRASY, nie z pliku statycznego, i polityka
//     zależna od hosta -> trzy testy: "robots.txt comes from the ROUTE, not a
//     static file in public/", "robots.txt exposes crawl policy", "robots.txt
//     is served by the route, not by a static asset". `robots.txt` jest
//     tutaj testowany WYŁĄCZNIE w kontrakcie parytetu polityki AI z llms.txt
//     (blok „jedna polityka AI na jednym hoście" na końcu pliku) - dlatego
//     atrapa `tenant.server` musi eksportować KAŻDĄ nazwę, którą
//     `robotsRequest.server.ts` destrukturyzuje. Cała reszta jego logiki
//     mieszka w `robotsRequest.server.ts` i `lib/seo/robots.ts` (kontrakt:
//     `lib/server/__tests__/robotsRequest.test.ts`), a jego regresja
//     wdrożeniowa jest właśnie tym, co e2e pilnuje nagłówkiem `X-Robots-Tag`,
//     którego atrapa nie umie podrobić w sposób dowodzący czegokolwiek;
//   * feedy treści dla trackera i relacji -> "content feeds respond for the
//     tracker and live coverage";
//   * odnajdywalność kanału podcastu -> "podcast feed is auto-discoverable
//     from the podcast pages".
//
// Nie dubluje też testów jednostkowych czystych generatorów
// (`sitemapXml.test.ts`, `sitemapIndex.test.ts`, `rss.test.ts`,
// `newsSitemap.test.ts`, `llms.test.ts`) - one dowodzą, jak dokument jest
// SKŁADANY z poprawnego wejścia; ten plik dowodzi, co trasa robi, gdy wejścia
// NIE MA.
// Kontrola dodatnia llms.txt sprawdza również połączenie danych PL/EN z URL-ami
// trasy: pusty zbiór nie wykrywa błędnego przypisania języka lub kategorii.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeServerHandlers } from "@/test/routeHarness";
import { pgError } from "@/test/supabaseChain";
import { LLMS_TXT_USAGE_TERMS_LABEL } from "@/lib/seo/llms";

// ---------------------------------------------------------------------------
// Atrapy warstwy serwerowej. Stan przez `vi.hoisted()`, bo fabryki `vi.mock`
// są hoistowane nad importy i nie widzą zmiennych z góry pliku.
//
// `publishedContent.server.ts` i `sitemapEntries.server.ts` są tu WYŁĄCZNIE
// mockowane - to czytniki service-role należące do równoległego zadania
// modułu 20 i żaden test w tym pliku ich nie edytuje.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Kształty wierszy, jakie atrapa czytnika oddaje trasom modułu 07.
//
// Świadomie zawężone do PÓL, KTÓRE TRASA CZYTA - nie do pełnych interfejsów
// z `publishedContent.server.ts`. Test opisuje WEJŚCIE, którego dotyczy dowód;
// przepisanie tam całego wiersza bazy dołożyłoby dziesiątki pól, których żadna
// asercja w tym pliku nie dotyka, i przy każdej migracji trzeba by je ścigać.
// ---------------------------------------------------------------------------

/** Odcinek podcastu w kształcie, w jakim czyta go kanał RSS. */
interface PodcastRowStub {
  slug: string;
  title_pl: string;
  title_en: string;
  excerpt_pl: string | null;
  excerpt_en: string | null;
  audio_url: string;
  duration_seconds: number;
  season: number | null;
  episode_number: number | null;
  cover_image_url: string | null;
  published_at: string | null;
  show_id: string | null;
  explicit: boolean;
  episode_type: string;
}

type PodcastChannelMetaStub = {
  itunes_author: string | null;
  itunes_owner_name: string | null;
  itunes_owner_email: string | null;
  itunes_category: string | null;
  itunes_subcategory: string | null;
  itunes_explicit: boolean;
  itunes_type: string | null;
  itunes_image_url: string | null;
  itunes_copyright: string | null;
} | null;

type PodcastShowStub = {
  id: string;
  slug: string;
  title_pl: string;
  title_en: string;
  description_pl: string;
  description_en: string;
  cover_image_url: string | null;
  itunes_author: string | null;
  itunes_owner_name: string | null;
  itunes_owner_email: string | null;
  itunes_category: string | null;
  itunes_subcategory: string | null;
  itunes_explicit: boolean | null;
  itunes_type: string | null;
  itunes_complete: boolean;
} | null;

type WebStoryStub = {
  slug: string;
  title_pl: string;
  title_en: string;
  description_pl: string;
  description_en: string;
  cover_url: string | null;
  pages: unknown;
  published_at: string | null;
  updated_at: string | null;
} | null;

interface LiveEntryStub {
  id: string;
  postPath: string;
  postTitlePl: string;
  postTitleEn: string;
  title: string | null;
  bodyHtml: string;
  lang: string;
  occurredAt: string;
}

interface TrackerSourcesStub {
  items: Array<{
    id: string;
    slug: string;
    title_pl: string;
    title_en: string;
    summary_pl: string | null;
    summary_en: string | null;
    policy_area: string;
    stage: string;
    created_at: string;
    updated_at: string;
  }>;
  updates: Array<{
    id: string;
    item_id: string;
    note_pl: string;
    note_en: string;
    stage_from: string | null;
    stage_to: string | null;
    happened_on: string;
    created_at: string;
  }>;
}

type TaxonomyStub = {
  slug: string;
  name_pl: string;
  name_en: string;
  description_pl: string | null;
  description_en: string | null;
} | null;

/**
 * Kategoria w kształcie, w jakim czyta ją llms.txt (`fetchPublicCategories`):
 * od 2026-10 z rodzajem termu i licznikiem opublikowanych wpisów - przewodnik
 * wypisuje archiwum tylko z treścią, a organizację pod `/organization/<slug>`.
 */
interface CategoryRowStub {
  slug: string;
  kind: string;
  name_pl: string;
  name_en: string;
  description_pl: string | null;
  description_en: string | null;
  published_post_count: number;
}

interface FeedPostStub {
  slug: string;
  path: string;
  title_pl: string;
  title_en: string;
  excerpt_pl: string | null;
  excerpt_en: string | null;
  published_at: string | null;
  cover_image_url: string | null;
}

const state = vi.hoisted(() => ({
  /** Host zwracany przez `trustedPublicHost` (null = brak zaufanego hosta). */
  host: "neweuropeanstrategies.com" as string | null,
  /** Adres żądania - prefiks `/en/` przestawia kanał na angielski. */
  requestUrl: "https://neweuropeanstrategies.com/" as string,
  /** Nagłówki żądania - `x-forwarded-proto` decyduje o schemacie w adresach. */
  requestHeaders: { host: "neweuropeanstrategies.com" } as Record<string, string>,
  /** Tenant hosta (null = nieznany host). */
  tenantId: "t-1" as string | null,
  /** Czy degradacja jest bezpieczna (host podglądowy / pusty katalog domen). */
  degradeSafe: false,
  /** Ustawienia SEO oddawane przez czytnik (null = domyślne). */
  settings: null as unknown,
  /** Sposób, w jaki czytnik wpisów zawodzi - albo dane, gdy nie zawodzi. */
  postsFailure: null as "throw" | "pgError" | null,
  /**
   * Wpisy kanału sieciowego. DOMYŚLNIE PUSTE, bo cały ten plik dowodzi
   * zachowania trasy przy BRAKU danych; test, który potrzebuje kanału
   * PEŁNEGO (kontrola dodatnia nagłówka cache), ustawia to pole sam.
   */
  posts: [] as FeedPostStub[],
  /**
   * Awaria WYŁĄCZNIE odczytu wpisów news-sitemapy (limit 200 -
   * `loadNewsSitemapEntries`), przy zdrowym odczycie najnowszych wpisów
   * przewodnika. Jedyny sposób, by decyzja o news-sitemapie padła osobno.
   */
  newsReadFailure: null as "throw" | null,
  /** Sposób awarii czytnika kategorii (llms.txt). */
  categoriesFailure: null as "throw" | null,
  categories: [] as CategoryRowStub[],
  /** Sposób awarii kolektora sekcji sitemapy. */
  sectionsFailure: null as "throw" | "pgError" | null,
  /** Wpisy sekcji sitemapy zwracane, gdy kolektor nie zawodzi. */
  sectionEntries: [] as Array<{ loc: string; lastmod?: string }>,
  /**
   * Awaria REALNA odczytu sekcji, taka jak dociera do trasy shardu:
   * `collectSitemapSectionResult` łapie błąd/termin i oddaje `failed: true`.
   */
  sectionReadFailed: false,
  /**
   * Wszystkie sekcje indeksu sitemapy. DOMYŚLNIE PUSTA MAPA - jak przy
   * tenancie bez treści albo kolektorach, które złapały awarię i oddały `[]`.
   */
  allSections: new Map<string, Array<{ loc: string; lastmod?: string }>>(),
  /**
   * Sekcje, których odczyt RZUCIŁ w `collectAllSitemapSections` (i zdegradował
   * do `[]`) - jedyny sposób, w jaki indeks odróżnia awarię od pustki.
   */
  failedSections: [] as string[],
  /** Awaria odczytu ustawień SEO (null = czytnik odpowiada). */
  settingsFailure: null as "throw" | null,

  // -------------------------------------------------------------------------
  // MODUŁ 07 - sześć powierzchni crawlera treści specjalnych.
  //
  // UWAGA NA WIERNOŚĆ ATRAPY. Czytniki w `publishedContent.server.ts` są
  // owinięte w `resilient(...)`, który ŁAPIE wyjątek i oddaje wartość
  // zapasową (`[]` / `null`). W produkcji awaria bazy NIE dochodzi więc do
  // trasy jako odrzucenie - dochodzi jako PUSTKA. Dlatego stan poniżej ma
  // DWA różne pokrętła i oba są potrzebne:
  //   * pusta lista / null = awaria taka, jaka NAPRAWDĘ dociera do trasy;
  //   * `*Failure` = awaria hipotetyczna, „gdyby ktoś zdjął `resilient`" -
  //     tu przedmiotem dowodu jest tylko to, że trasa NIE emituje uciętego
  //     dokumentu, bo odrzucenie zamienia się w 500.
  // -------------------------------------------------------------------------

  /** Odcinki kanału sieciowego podcastu. */
  podcasts: [] as PodcastRowStub[],
  /** Metadane kanału Apple (null = same domyślne marki). */
  podcastChannelMeta: null as PodcastChannelMetaStub,
  /** Program znaleziony po slugu (null = nieznany program). */
  show: null as PodcastShowStub,
  /** Odcinki programu. */
  showEpisodes: [] as PodcastRowStub[],
  /** Web story znaleziona po slugu (null = brak). */
  webStory: null as WebStoryStub,
  /** Wpisy relacji na żywo. */
  liveEntries: [] as LiveEntryStub[],
  /** Źródła kanału trackera. */
  trackerSources: { items: [], updates: [] } as TrackerSourcesStub,
  /** Taksonomia kanału programu (null = nieznany program). */
  taxonomy: null as TaxonomyStub,
  /** Wpisy kanału taksonomii. */
  taxonomyPosts: [] as FeedPostStub[],
  /**
   * Rozmiar i MIME plików audio z biblioteki mediów. PUSTA MAPA = odcinek na
   * URL-u zewnętrznym (kanał emituje wtedy `length="0"` i MIME z rozszerzenia).
   */
  mediaMeta: new Map<string, { sizeBytes: number | null; mimeType: string | null }>(),
  /** Awaria hipotetyczna czytnika podcastów (patrz uwaga o `resilient`). */
  podcastsFailure: null as "throw" | "pgError" | null,
  /** Awaria hipotetyczna czytnika wpisów relacji. */
  liveFailure: null as "throw" | "pgError" | null,
  /** Awaria hipotetyczna czytnika źródeł trackera. */
  trackerFailure: null as "throw" | "pgError" | null,
  /** Awaria hipotetyczna czytnika web stories. */
  webStoryFailure: null as "throw" | "pgError" | null,
}));

/**
 * Rzuca w sposób, jaki wybrał test - albo oddaje wartość zapasową.
 *
 * `table` wchodzi do komunikatu PostgREST, bo asercja w
 * `expectRejectsWithInjectedFailure` jest na KONKRETNYM błędzie: test, który
 * przyjmuje „cokolwiek rzuciło", przechodziłby też wtedy, gdyby wywalił się
 * sam mock albo import trasy, czyli „dowodziłby" degradacji, której nie ma.
 */
function failOrEmpty<T>(mode: "throw" | "pgError" | null, empty: T, table = "posts"): T {
  if (mode === "throw") throw new Error("czytnik niedostępny");
  if (mode === "pgError") throw pgError(`permission denied for table ${table}`, "42501");
  return empty;
}

vi.mock("@tanstack/react-start/server", () => ({
  // Adres i nagłówki żądania są STEROWANE STANEM, bo język kanału bierze się
  // z prefiksu ścieżki (`stripLangPrefix`), a schemat z `x-forwarded-proto`.
  // Przy stałym adresie gałąź EN każdego kanału jest nieosiągalna - a kanał
  // EN to połowa kontraktu dwujęzycznego serwisu, nie wariant ozdobny.
  getRequest: () => new Request(state.requestUrl, { headers: state.requestHeaders }),
}));

vi.mock("@/lib/http/requestHost", () => ({
  trustedPublicHost: () => Promise.resolve(state.host),
}));

vi.mock("@/lib/server/tenant.server", () => ({
  resolveCrawlerTenantIdForHost: () => Promise.resolve(state.tenantId),
  crawlerDegradeIsSafe: () => Promise.resolve(state.degradeSafe),
  resolveTenantForHost: () => Promise.resolve(state.tenantId ? { id: state.tenantId } : null),
  // Czytane przez `robotsRequest.server.ts` (destrukturyzacja importu) - bez
  // tego eksportu klasyfikacja hosta w /robots.txt rzucała na atrapie
  // i plik cicho spadał na politykę DOMYŚLNĄ, więc test parytetu z llms.txt
  // porównywałby przewodnik z ustawieniami, których robots.txt nie widział.
  resolveDomainBinding: () =>
    Promise.resolve({
      tenant: state.tenantId ? { id: state.tenantId } : null,
      directoryPopulated: !state.degradeSafe,
    }),
}));

vi.mock("@/lib/server/publishedContent.server", () => ({
  fetchSeoSettingsValue: () =>
    state.settingsFailure
      ? Promise.reject(new Error("ustawienia niedostępne"))
      : Promise.resolve(state.settings),
  fetchPublishedPosts: (_tenantId: string, limit?: number) =>
    limit === 200 && state.newsReadFailure
      ? Promise.reject(new Error("odczyt wpisów news-sitemapy niedostępny"))
      : Promise.resolve(failOrEmpty(state.postsFailure, state.posts)),
  fetchPublicCategories: () =>
    Promise.resolve(failOrEmpty(state.categoriesFailure, state.categories)),
  fetchPublishedPostsByTaxonomy: () =>
    Promise.resolve(failOrEmpty(state.postsFailure, state.taxonomyPosts)),
  fetchTaxonomyForFeed: () => Promise.resolve(state.taxonomy),
  // --- moduł 07: czytniki treści specjalnych -------------------------------
  fetchPublishedPodcasts: () =>
    Promise.resolve(failOrEmpty(state.podcastsFailure, state.podcasts, "podcasts")),
  fetchPodcastChannelMeta: () =>
    Promise.resolve(
      failOrEmpty(state.podcastsFailure, state.podcastChannelMeta, "podcast_settings"),
    ),
  fetchPublishedShowBySlug: () =>
    Promise.resolve(failOrEmpty(state.podcastsFailure, state.show, "podcast_shows")),
  fetchPublishedPodcastsByShow: () =>
    Promise.resolve(failOrEmpty(state.podcastsFailure, state.showEpisodes, "podcasts")),
  fetchMediaMetaByUrls: () => Promise.resolve(failOrEmpty(state.podcastsFailure, state.mediaMeta)),
  fetchPublishedWebStoryBySlug: () =>
    Promise.resolve(failOrEmpty(state.webStoryFailure, state.webStory, "web_stories")),
  fetchLiveCoverageEntries: () =>
    Promise.resolve(failOrEmpty(state.liveFailure, state.liveEntries, "live_blog_entries")),
  fetchTrackerFeedSources: () =>
    Promise.resolve(failOrEmpty(state.trackerFailure, state.trackerSources, "tracker_items")),
}));

vi.mock("@/lib/server/sitemapEntries.server", () => ({
  collectAllSitemapSections: () =>
    Promise.resolve(
      failOrEmpty(state.sectionsFailure, {
        sections: state.allSections,
        failedSections: state.failedSections,
      }),
    ),
  collectSitemapSection: () =>
    Promise.resolve(failOrEmpty(state.sectionsFailure, state.sectionEntries)),
  collectSitemapSectionResult: () =>
    Promise.resolve(
      state.sectionReadFailed
        ? { entries: [], failed: true }
        : { entries: failOrEmpty(state.sectionsFailure, state.sectionEntries), failed: false },
    ),
  coreSitemapEntries: (origin: string) => [{ loc: `${origin}/` }],
  SITEMAP_SECTION_BUDGET_MS: 6_000,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ select: () => ({}) }) },
}));

// Indeks przekierowań nie jest przedmiotem dowodu w tym pliku (ma własny
// `redirectsServerRequest.test.ts`); degradujemy go do braku kanonizacji.
vi.mock("@/lib/seo/redirects.server", () => ({
  getRedirectIndexForTenant: () => Promise.resolve(null),
}));

// ---------------------------------------------------------------------------
// Fabryki atrap dla modułu 07.
//
// RODO: wszystkie nazwy audycji, programów i adresy e-mail są ZMYŚLONE, a
// domeny należą do zarezerwowanej przestrzeni `example.org` - żaden fixture
// w tym pliku nie może dać się użyć jako realny kontakt.
// ---------------------------------------------------------------------------

/** Odcinek podcastu z audio - domyślnie WAŻNA pozycja kanału. */
function podcastRow(overrides: Partial<PodcastRowStub> = {}): PodcastRowStub {
  return {
    slug: "rozmowy-o-europie-01",
    title_pl: "Rozmowy o Europie, odcinek pierwszy",
    title_en: "Talking Europe, episode one",
    excerpt_pl: "O czym rozmawiamy w tym sezonie.",
    excerpt_en: "What this season is about.",
    audio_url: "https://media.example.org/rozmowy-01.mp3",
    duration_seconds: 1800,
    season: 1,
    episode_number: 1,
    cover_image_url: "https://media.example.org/okladka.jpg",
    published_at: "2026-01-15T09:00:00Z",
    show_id: "show-1",
    explicit: false,
    episode_type: "full",
    ...overrides,
  };
}

function channelMeta(): PodcastChannelMetaStub {
  return {
    itunes_author: "Redakcja testowa",
    itunes_owner_name: "Redakcja testowa",
    itunes_owner_email: "redakcja@example.org",
    itunes_category: "News",
    itunes_subcategory: "Politics",
    itunes_explicit: false,
    itunes_type: "episodic",
    itunes_image_url: "https://media.example.org/kanal.jpg",
    itunes_copyright: "© 2026 Redakcja testowa",
  };
}

function podcastShow(): PodcastShowStub {
  return {
    id: "show-1",
    slug: "rozmowy-o-europie",
    title_pl: "Rozmowy o Europie",
    title_en: "Talking Europe",
    description_pl: "Cykl rozmów o polityce europejskiej.",
    description_en: "A series of conversations on European policy.",
    cover_image_url: "https://media.example.org/okladka-programu.jpg",
    itunes_author: null,
    itunes_owner_name: null,
    itunes_owner_email: null,
    itunes_category: null,
    itunes_subcategory: null,
    itunes_explicit: null,
    itunes_type: null,
    itunes_complete: false,
  };
}

/**
 * Web story z JEDNĄ stroną obrazkową i okładką - minimalne wejście, które
 * `canBuildAmpStory` uznaje za wystarczające do wyemitowania WAŻNEGO AMP.
 */
function webStory(): WebStoryStub {
  return {
    slug: "europa-w-piatke-obrazkow",
    title_pl: "Europa w pięciu obrazkach",
    title_en: "Europe in five pictures",
    description_pl: "Krótka opowieść wizualna.",
    description_en: "A short visual story.",
    cover_url: "https://media.example.org/story-cover.jpg",
    pages: [
      {
        id: "p_1",
        background: "image",
        media_url: "https://media.example.org/story-1.jpg",
        poster_url: "",
        color: "#141414",
        title_pl: "Pierwsza plansza",
        title_en: "First panel",
        caption_pl: "Podpis planszy.",
        caption_en: "Panel caption.",
        cta_label_pl: "",
        cta_label_en: "",
        cta_href: "",
        text_position: "bottom",
        text_align: "left",
        duration_seconds: 6,
      },
    ],
    published_at: "2026-01-20T10:00:00Z",
    updated_at: "2026-01-21T10:00:00Z",
  };
}

function liveEntry(overrides: Partial<LiveEntryStub> = {}): LiveEntryStub {
  return {
    id: "entry-1",
    postPath: "/relacje/szczyt-europejski",
    postTitlePl: "Szczyt europejski, relacja",
    postTitleEn: "European summit, live",
    title: null,
    bodyHtml: "<p>Pierwszy wpis relacji.</p>",
    lang: "pl",
    occurredAt: "2026-02-03T09:00:00Z",
    ...overrides,
  };
}

function trackerSources(): TrackerSourcesStub {
  return {
    items: [
      {
        id: "item-1",
        slug: "akt-o-uslugach-cyfrowych",
        title_pl: "Akt o usługach cyfrowych",
        title_en: "Digital Services Act",
        summary_pl: "Streszczenie dossier.",
        summary_en: "Dossier summary.",
        policy_area: "digital",
        stage: "trilogue",
        created_at: "2026-01-02T10:00:00Z",
        updated_at: "2026-02-01T10:00:00Z",
      },
    ],
    updates: [
      {
        id: "update-1",
        item_id: "item-1",
        note_pl: "Rada przyjęła stanowisko.",
        note_en: "The Council adopted its position.",
        stage_from: "committee",
        stage_to: "trilogue",
        happened_on: "2026-02-01",
        created_at: "2026-02-01T11:00:00Z",
      },
    ],
  };
}

function taxonomy(): TaxonomyStub {
  return {
    slug: "polityka-cyfrowa",
    name_pl: "Polityka cyfrowa",
    name_en: "Digital policy",
    description_pl: "Program badawczy.",
    description_en: "Research program.",
  };
}

function feedPost(overrides: Partial<FeedPostStub> = {}): FeedPostStub {
  return {
    slug: "pierwsza-analiza",
    path: "/analizy/pierwsza-analiza",
    title_pl: "Pierwsza analiza",
    title_en: "First analysis",
    excerpt_pl: "Streszczenie analizy.",
    excerpt_en: "Analysis summary.",
    published_at: "2026-01-10T08:00:00Z",
    cover_image_url: null,
    ...overrides,
  };
}

const HEALTHY = {
  host: "neweuropeanstrategies.com",
  requestUrl: "https://neweuropeanstrategies.com/",
  requestHeaders: { host: "neweuropeanstrategies.com" } as Record<string, string>,
  tenantId: "t-1" as string | null,
  degradeSafe: false,
  settings: null as unknown,
  postsFailure: null,
  posts: [] as FeedPostStub[],
  newsReadFailure: null,
  categoriesFailure: null,
  categories: [] as CategoryRowStub[],
  sectionsFailure: null,
  sectionEntries: [] as Array<{ loc: string; lastmod?: string }>,
  sectionReadFailed: false,
  allSections: new Map<string, Array<{ loc: string; lastmod?: string }>>(),
  failedSections: [] as string[],
  settingsFailure: null,
  // Moduł 07 startuje ZDROWO: kanały mają treść, programy się rozwiązują.
  // Test, który chce stanu awaryjnego, zeruje POJEDYNCZE pole - dzięki temu
  // z opisu testu widać, KTÓRA warstwa zawiodła.
  podcasts: [podcastRow()] as PodcastRowStub[],
  podcastChannelMeta: channelMeta(),
  show: podcastShow(),
  showEpisodes: [podcastRow({ show_id: "show-1" })] as PodcastRowStub[],
  webStory: webStory(),
  liveEntries: [liveEntry()] as LiveEntryStub[],
  trackerSources: trackerSources(),
  taxonomy: taxonomy(),
  taxonomyPosts: [feedPost()] as FeedPostStub[],
  mediaMeta: new Map<string, { sizeBytes: number | null; mimeType: string | null }>(),
  podcastsFailure: null,
  liveFailure: null,
  trackerFailure: null,
  webStoryFailure: null,
};

beforeEach(() => {
  Object.assign(state, HEALTHY);
  // Kod tras liczy rok w `copyright` i daty `lastmod`; bez ustalonego czasu
  // asercje na dokumencie byłyby zależne od dnia uruchomienia suity.
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-02-03T10:15:00Z"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Wspólny kontrakt „nigdy ucięty dokument"
// ---------------------------------------------------------------------------

/**
 * Czy dokument XML jest DOMKNIĘTY - ten sam warunek, który decyduje, czy parser
 * robota przyjmie plik, czy odrzuci go w całości.
 *
 * Świadomie NIE używamy tu prawdziwego parsera: happy-dom parsuje XML
 * pobłażliwie (naprawia drzewo i nie zgłasza błędu), więc test „przechodziłby"
 * także dla dokumentu, który Googlebot odrzuci. Sprawdzamy więc dokładnie to,
 * co odrzucenie powoduje: obecność deklaracji i domknięcie korzenia.
 */
function xmlIsWellFormed(body: string): boolean {
  if (!body.startsWith("<?xml")) return false;
  const root = /<([a-zA-Z][\w:.-]*)/.exec(body.replace(/<\?xml[^?]*\?>/, ""));
  if (!root) return false;
  return body.trimEnd().endsWith(`</${root[1]}>`);
}

/**
 * Odpowiedź jest albo poprawnym dokumentem, albo statusem błędu. Nic trzeciego.
 *
 * ODDAJE CIAŁO, bo `Response` w happy-dom nie daje się klonować po odczycie
 * („Request body is already used"), a wołający często potrzebuje DRUGIEJ
 * asercji na tym samym dokumencie - np. że pusty kanał nie ma `<item>`.
 */
async function assertNeverTruncated(response: Response, kind: "xml" | "text"): Promise<string> {
  const body = await response.text();
  if (response.status >= 400) {
    // Status błędu jest poprawną odpowiedzią na awarię - crawler ponowi.
    expect(body.length, "status błędu z pustym ciałem jest w porządku").toBeGreaterThanOrEqual(0);
    return body;
  }
  expect(response.status, "odpowiedź udana").toBe(200);
  if (kind === "xml") {
    expect(
      xmlIsWellFormed(body),
      `dokument NIE jest domknięty - parser robota odrzuci CAŁY plik:\n${body.slice(0, 400)}`,
    ).toBe(true);
  } else {
    expect(body.length, "dokument tekstowy nie może być pusty").toBeGreaterThan(0);
  }
  return body;
}

/**
 * Uruchamia handler i sprawdza kontrakt „nigdy ucięty dokument" dla ścieżki,
 * na której trasa NIE owija odczytu w `try`.
 *
 * Asercja jest na KONKRETNYM błędzie, który wstrzyknął test - nie na „cokolwiek
 * rzuciło". Bez tego zawężenia test przechodziłby także wtedy, gdyby wywalił się
 * sam mock albo import trasy, czyli „dowodziłby" degradacji, której nie ma.
 */
async function expectRejectsWithInjectedFailure(
  run: () => Promise<Response>,
  mode: "throw" | "pgError",
  table = "posts",
): Promise<void> {
  const error = await run().then(
    (res) => {
      throw new Error(
        `handler ODPOWIEDZIAŁ (${res.status}) zamiast odrzucić - sprawdź, czy atrapa faktycznie zawodzi`,
      );
    },
    (e: unknown) => e,
  );
  expect(error, "odrzucenie musi być błędem").toBeInstanceOf(Error);
  const message = error instanceof Error ? error.message : "";
  if (mode === "pgError") {
    expect(message, "błąd musi pochodzić z WSTRZYKNIĘTEJ awarii PostgREST").toContain(
      `permission denied for table ${table}`,
    );
    expect(error instanceof Error ? error.name : "").toBe("PostgrestError");
  } else {
    expect(message, "błąd musi pochodzić z WSTRZYKNIĘTEJ awarii czytnika").toBe(
      "czytnik niedostępny",
    );
  }
}

/**
 * Nagłówki, które odpowiedź PUSTA/zdegradowana musi dostać po naprawie z
 * `lib/seo/feedCache.ts` - wspólne dla kanałów, mapy strony i llms.txt, więc
 * zdefiniowane przed PIERWSZYM blokiem, który ich używa.
 */
const EMPTY_FEED_CACHE = "public, max-age=0, s-maxage=60, must-revalidate";
/** Nagłówek kanału PEŁNEGO - standardowy. */
const FULL_FEED_CACHE = "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400";
/** Nagłówek kanału PEŁNEGO relacji na żywo - świadomy wyjątek (minuty, nie godziny). */
const FULL_LIVE_CACHE = "public, max-age=60, s-maxage=120, stale-while-revalidate=600";

describe("sitemapIsWellFormed - kontrola samego narzędzia", () => {
  // Bez tego bloku asercja „dokument jest domknięty" mogłaby przechodzić dla
  // wszystkiego i nikt by tego nie zauważył.
  it.each([
    ['<?xml version="1.0"?><urlset><url><loc>/a</loc></url></urlset>', true],
    ['<?xml version="1.0"?><urlset><url><loc>/a</loc></url>', false],
    ["<urlset></urlset>", false],
    ['<?xml version="1.0"?>', false],
    ["", false],
  ])("rozpoznaje %j jako domknięty=%s", (body, expected) => {
    expect(xmlIsWellFormed(body)).toBe(expected);
  });
});

// ---------------------------------------------------------------------------
// 1. Awaria czytnika - dla każdej powierzchni osobno
// ---------------------------------------------------------------------------

describe("awaria warstwy danych - żadna trasa nie emituje uciętego dokumentu", () => {
  it.each(["throw", "pgError"] as const)(
    "/rss.xml przy awarii czytnika (%s) oddaje poprawny dokument albo status błędu",
    async (mode) => {
      state.postsFailure = mode;
      const { Route } = await import("../rss[.]xml");
      const handler = routeServerHandlers(Route).GET;
      expect(handler, "trasa musi mieć handler GET").toBeDefined();
      // Trasa nie owija odczytu w `try`, więc handler odrzuca - i to JEST
      // poprawne zachowanie: framework zamienia odrzucenie w 500, a 500 to
      // status błędu, nie dokument. Kontrakt „nigdy ucięty XML" jest spełniony
      // wtedy i tylko wtedy, gdy nie ma trzeciej możliwości.
      await expectRejectsWithInjectedFailure(() => handler!({}), mode);
    },
  );

  it.each(["throw", "pgError"] as const)(
    "/news-sitemap.xml przy awarii czytnika (%s) nie emituje uciętego XML-a",
    async (mode) => {
      state.postsFailure = mode;
      const { Route } = await import("../news-sitemap[.]xml");
      const handler = routeServerHandlers(Route).GET;
      await expectRejectsWithInjectedFailure(() => handler!({}), mode);
    },
  );

  it("/llms.txt przy awarii czytnika kategorii nie emituje obciętego przewodnika", async () => {
    state.categoriesFailure = "throw";
    const { Route } = await import("../llms[.]txt");
    const handler = routeServerHandlers(Route).GET;
    await expectRejectsWithInjectedFailure(() => handler!({}), "throw");
  });

  it.each(["throw", "pgError"] as const)(
    "/sitemap.xml przy awarii kolektora sekcji (%s) nie emituje uciętego indeksu",
    async (mode) => {
      state.sectionsFailure = mode;
      const { Route } = await import("../sitemap[.]xml");
      const handler = routeServerHandlers(Route).GET;
      await expectRejectsWithInjectedFailure(() => handler!({}), mode);
    },
  );

  it.each(["throw", "pgError"] as const)(
    "/sitemaps/posts.xml przy awarii kolektora (%s) nie emituje uciętego shardu",
    async (mode) => {
      state.sectionsFailure = mode;
      const { Route } = await import("../sitemaps.$section");
      const handler = routeServerHandlers(Route).GET;
      await expectRejectsWithInjectedFailure(
        () => handler!({ params: { section: "posts.xml" } }),
        mode,
      );
    },
  );

  it.each(["throw", "pgError"] as const)(
    "/sitemaps/core.xml NIE czyta bazy - awaria kolektora (%s) nie dotyka szkieletu - 2026-10-10",
    async (mode) => {
      // HISTORIA. Do 2026-10-10 stał tu test „core.xml przy awarii kolektora
      // nie emituje uciętego shardu" - trasa wołała kolektor także dla `core`,
      // czyli statycznej listy hubów, która bazy nie potrzebuje. Search Console
      // raportował dla `sitemaps/core.xml` „Ogólny błąd HTTP": plik, który
      // crawler musi dostać ZAWSZE, czekał na warstwę danych. Teraz `core`
      // powstaje bez kolektora i bez klienta Supabase.
      state.sectionsFailure = mode;
      const { Route } = await import("../sitemaps.$section");
      const res = await routeServerHandlers(Route).GET!({ params: { section: "core.xml" } });
      expect(res.status).toBe(200);
      await assertNeverTruncated(res, "xml");
    },
  );

  it("awaria odczytu sekcji (failed) -> 503 + Retry-After + no-store, NIE 404 - 2026-10-10", async () => {
    // KONSEKWENCJA, której ten test pilnuje. Kolektor zamieniał awarię w `[]`,
    // a trasa pustą listę w 404 „Unknown sitemap" - dla Search Console „pliku
    // nie ma", czyli błąd w raporcie i adresy bez źródła odkrycia z powodu
    // chwilowej czkawki bazy. 503 mówi crawlerowi „wróć za chwilę".
    state.sectionReadFailed = true;
    const { Route } = await import("../sitemaps.$section");
    const res = await routeServerHandlers(Route).GET!({ params: { section: "posts.xml" } });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("120");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("awaria indeksu przekierowań NIE wywraca sitemapy - degraduje do braku kanonizacji", async () => {
    // To jedyna warstwa, którą trasy sitemapy owijają w `try` (patrz
    // `loadRedirectIndex`), i właśnie dlatego jest osobnym przypadkiem:
    // sitemapa musi wyjść, tylko bez podmiany adresów na cele przekierowań.
    vi.doMock("@/lib/seo/redirects.server", () => ({
      getRedirectIndexForTenant: () => Promise.reject(new Error("indeks niedostępny")),
    }));
    vi.resetModules();
    const { Route } = await import("../sitemaps.$section");
    const handler = routeServerHandlers(Route).GET;
    const res = await handler!({ params: { section: "core.xml" } });
    // Degradacja tenanta nieobsłużonego: `core` ma statyczny szkielet, więc
    // dokument POWSTAJE i musi być domknięty.
    await assertNeverTruncated(res, "xml");
    vi.doUnmock("@/lib/seo/redirects.server");
    vi.resetModules();
  });
});

// ---------------------------------------------------------------------------
// 2. Nagłówki odpowiedzi zdegradowanej
// ---------------------------------------------------------------------------

describe("nagłówki odpowiedzi ZDEGRADOWANEJ (pusty zbiór)", () => {
  beforeEach(() => {
    // Host podglądowy z pustym katalogiem domen: tenanta nie ma, ale degradacja
    // jest bezpieczna, więc trasy oddają poprawny, PUSTY dokument. To ten stan,
    // w którym nagłówki decydują, czy awaria utrwali się na brzegu.
    state.tenantId = null;
    state.degradeSafe = true;
  });

  it("/rss.xml oddaje poprawny, pusty kanał z typem treści feedu", async () => {
    const { Route } = await import("../rss[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8");
    const body = await res.text();
    expect(xmlIsWellFormed(body), "pusty kanał musi być domkniętym dokumentem").toBe(true);
    expect(body).toContain("<rss");
    expect(body).not.toContain("<item>");
  });

  it("pusty kanał /rss.xml NIE dostaje długiego TTL - NAPRAWIONE 2026-09-02", async () => {
    // HISTORIA TEGO TESTU. Do 2026-09-02 stał tu `it.fails` z kontrolą
    // dodatnią asertującą literał `public, max-age=300, s-maxage=1800,
    // stale-while-revalidate=86400` - czyli DEFEKT był przypięty, nie
    // naprawiony. KONSEKWENCJA, którą tamten opis nazywał: odpowiedź
    // zdegradowana (pusta, bo katalog domen był nieosiągalny albo tenant się
    // nie rozwiązał) lądowała na brzegu z półgodzinnym `s-maxage` i dobowym
    // `stale-while-revalidate`. Crawler i czytelnik dostawali zapamiętaną
    // PUSTKĘ długo po tym, jak baza wróciła; awaria trwająca sekundy utrwalała
    // się na 24 godziny, a jedynym lekarstwem było ręczne czyszczenie cache.
    //
    // Naprawa mieszka w `lib/seo/feedCache.ts` (jeden kontrakt dla wszystkich
    // kanałów) i objęła TĄ SAMĄ zmianą kanał sieciowy, kanały podcastu,
    // tracker, relację na żywo i feedy taksonomii - dotąd literał był
    // przepisany w pięciu miejscach.
    const { Route } = await import("../rss[.]xml");
    const cc = (await routeServerHandlers(Route).GET!({})).headers.get("cache-control") ?? "";
    expect(cc, "pusty feed nie może dostać długiego TTL").not.toMatch(/s-maxage=1800/);
    expect(cc, "pusty feed nie może być podawany jako stale przez dobę").not.toMatch(
      /stale-while-revalidate/,
    );
    expect(cc, "pusty feed musi rewalidować u klienta").toContain("must-revalidate");
  });

  it("kontrola dodatnia: kanał Z TREŚCIĄ nadal dostaje długi TTL", async () => {
    // Bez tej kontroli naprawa wyżej „przechodziłaby" także wtedy, gdyby ktoś
    // skrócił TTL WSZYSTKIM kanałom - a to byłoby wymiana jednej regresji na
    // drugą: czytniki RSS odpytują agresywnie i bez `s-maxage` każde odpytanie
    // schodziłoby do bazy.
    state.tenantId = "t-1";
    state.degradeSafe = false;
    state.posts = [feedPost()];
    const { Route } = await import("../rss[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(
      await res.text(),
      "kanał MUSI mieć pozycję - inaczej test nie dowodzi niczego",
    ).toContain("<item>");
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400",
    );
  });

  it("/news-sitemap.xml bez żadnego artykułu to 404, NIE pusty <urlset> - NAPRAWIONE 2026-10-10", async () => {
    // HISTORIA. Stał tu test „oddaje poprawny, pusty dokument z typem XML".
    // Dokument był domknięty, ale NIE był poprawny: sitemap.xsd wymaga
    // w `urlset` co najmniej jednego `url`, a Search Console raportował go jako
    // „Brak tagu XML: url (tag nadrzędny: urlset, wiersz 3)". Bez artykułu
    // pliku nie ma - 404 z krótkim TTL, a indeks go wtedy nie ogłasza.
    const { Route } = await import("../news-sitemap[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("No news articles");
  });

  it("news-sitemap bez artykułów NIE dostaje TTL pełnej - NAPRAWIONE 2026-09-02", async () => {
    // HISTORIA. Stał tu `it.fails` z opisem konsekwencji: Google News czyta
    // ten plik po to, żeby zobaczyć wpisy z ostatnich 48 h, a pusty dokument
    // zapamiętany na `s-maxage=300` plus `stale-while-revalidate=600` wypada
    // z okna nowości - materiał opublikowany w czasie awarii nigdy do News nie
    // trafi, bo do wygaśnięcia cache przestanie być świeży.
    //
    // Przypięcie przestało być uzasadnione w chwili, gdy powstał
    // `lib/seo/feedCache.ts`: naprawa nie wymagała żadnej decyzji produktowej,
    // tylko podania liczby wpisów do gotowego kontraktu. Zostawienie `it.fails`
    // przy naprawie leżącej w jednej linii byłoby wymówką, nie odroczeniem.
    const { Route } = await import("../news-sitemap[.]xml");
    const cc = (await routeServerHandlers(Route).GET!({})).headers.get("cache-control") ?? "";
    expect(cc, "pusta news-sitemap nie może być podawana jako stale").not.toMatch(
      /stale-while-revalidate/,
    );
    expect(cc, "pusta news-sitemap musi rewalidować u klienta").toContain("must-revalidate");
  });

  it("kontrola dodatnia: news-sitemap Z WPISAMI zachowuje SWÓJ, krótszy TTL pełny", async () => {
    // Bez tej kontroli naprawa wyżej „przechodziłaby" także wtedy, gdyby ktoś
    // skrócił TTL wszystkim news-sitemapom - a TTL pełnej jest tu świadomym
    // wyjątkiem (minuty, nie pół godziny), bo świeżość jest całym jej sensem.
    state.tenantId = "t-1";
    state.degradeSafe = false;
    // Data publikacji MUSI wpaść w okno nowości Google News (48 h od
    // ustalonego zegara testu, 2026-02-03), inaczej wpis nie wejdzie do
    // dokumentu i „kontrola dodatnia" mierzyłaby pustkę.
    state.posts = [feedPost({ published_at: "2026-02-03T08:00:00Z" })];
    const { Route } = await import("../news-sitemap[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(await res.clone().text(), "dokument MUSI mieć wpis").toContain("<url>");
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
    );
  });

  it("news-sitemap w dzień bez publikacji niesie KOTWICĘ bez metadanych News - 200, TTL zdegradowany - 2026-10-10", async () => {
    // Ostatni artykuł sprzed trzech dni: okno 48 h jest puste. Dawniej plik
    // wychodził jako pusty <urlset> (błąd GSC „Brak tagu XML: url"); teraz
    // niesie najnowszy artykuł, a TTL jest krótki, bo to stan „czekam na
    // publikację" - nowy wpis ma się pojawić w minutę.
    state.tenantId = "t-1";
    state.degradeSafe = false;
    state.posts = [feedPost({ published_at: "2026-01-31T08:00:00Z" })];
    const { Route } = await import("../news-sitemap[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(200);
    const body = await assertNeverTruncated(res, "xml");
    expect(body).toContain("<url>");
    // Kotwica to zwykły adres - BEZ metadanych News (Google: po dwóch dniach
    // zdejmij `<news:news>` albo usuń adres; przegląd PR #491).
    expect(body).toContain("<lastmod>2026-01-31T08:00:00Z</lastmod>");
    expect(body).not.toContain("<news:news>");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("/sitemap.xml oddaje domknięty indeks, gdy nie ma żadnej sekcji do ogłoszenia", async () => {
    const { Route } = await import("../sitemap[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    const body = await res.text();
    expect(xmlIsWellFormed(body)).toBe(true);
    expect(body).toContain("<sitemapindex");
    expect(body).toContain("</sitemapindex>");
  });

  it("indeks i shardy ZAWSZE rewalidują u klienta - inaczej zmiana SEO nie propaguje", async () => {
    // `max-age=0` + `must-revalidate` e2e sprawdza wyłącznie dla indeksu na
    // zdrowym środowisku ("sitemap.xml is a sitemapindex...", asercja na
    // cache-control). Tutaj przypinamy ją dla stanu awaryjnego, którego e2e
    // nie umie wytworzyć.
    const { Route } = await import("../sitemap[.]xml");
    const cc = (await routeServerHandlers(Route).GET!({})).headers.get("cache-control") ?? "";
    expect(cc).toContain("max-age=0");
    expect(cc).toContain("must-revalidate");
  });

  it("indeks i shard `core` ZDEGRADOWANE nie dostają stale-while-revalidate - NAPRAWIONE 2026-10", async () => {
    // KONSEKWENCJA. Do 2026-10 odpowiedź zdegradowana (sam szkielet `core`,
    // bez tenanta) dostawała ten sam nagłówek co mapa pełna - z
    // `stale-while-revalidate=1800`. Brzeg podawał więc indeks BEZ shardów
    // treści jeszcze pół godziny po powrocie katalogu domen, a crawler przez
    // ten czas nie widział żadnego nowego adresu. Kontrakt jest teraz ten sam,
    // co dla pustego kanału (`lib/seo/feedCache.ts`).
    const index = await import("../sitemap[.]xml");
    const shardRoute = await import("../sitemaps.$section");
    const indexCc =
      (await routeServerHandlers(index.Route).GET!({})).headers.get("cache-control") ?? "";
    const coreRes = await routeServerHandlers(shardRoute.Route).GET!({
      params: { section: "core.xml" },
    });
    expect(coreRes.status, "szkielet `core` MUSI wyjść - inaczej test nie mierzy nagłówka").toBe(
      200,
    );
    for (const [label, cc] of [
      ["indeks", indexCc],
      ["shard core", coreRes.headers.get("cache-control") ?? ""],
    ] as const) {
      expect(cc, `${label}: TTL zdegradowany`).toBe(EMPTY_FEED_CACHE);
    }
  });

  it("/llms.txt degraduje do STATYCZNEGO przewodnika, nie do 404 - UJEDNOLICONE 2026-10", async () => {
    // HISTORIA. Do 2026-10 stał tu test przypinający 404 jako zamierzoną
    // różnicę: llms.txt był JEDYNĄ powierzchnią adresowaną samym hostem bez
    // członu `crawlerDegradeIsSafe`, z uzasadnieniem „pusty przewodnik jest
    // gorszy od nieobecnego". Przesłanka nie trzymała się kodu: przewodnik
    // zdegradowany NIE jest pusty - niesie tożsamość serwisu, opis domyślny,
    // listę zasobów maszynowych i blok warunków (w degradacji: BEZ zgody, z
    // odesłaniem do robots.txt - blok „degradacja tylko tam, gdzie przewodnik
    // jest jednoznaczny" niżej), a robots.txt wskazuje
    // właśnie `/llms.txt` jako warunki wykorzystania treści. 404 na hoście
    // podglądu i przy nieosiągalnym katalogu domen zamieniało więc „nie wiem"
    // w „nie ma warunków". Fail-closed dla realnej obcej domeny zostaje
    // nietknięty (blok „host nieznany" niżej).
    state.posts = [feedPost()];
    state.categories = [
      {
        slug: "analizy",
        kind: "category",
        name_pl: "Analizy",
        name_en: "Analyses",
        description_pl: null,
        description_en: null,
        published_post_count: 1,
      },
    ];
    const { Route } = await import("../llms[.]txt");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const body = await assertNeverTruncated(res, "text");
    expect(body.startsWith("# New European Strategies\n")).toBe(true);
    expect(body).toContain("## Zasoby maszynowe / Machine-readable resources");
    expect(body).toContain(LLMS_TXT_USAGE_TERMS_LABEL);
    // Bez tenanta news-sitemapa odpowiada 404 („No news articles") - przewodnik
    // jej nie ogłasza (ta sama decyzja co robots.txt i indeks sitemapy).
    expect(body).not.toContain("/news-sitemap.xml");
    // Bez tenanta trasa NIE woła czytników - atrapa MA dane, a przewodnik ich
    // nie pokazuje. Gdyby kiedyś zawołała, TU by to wyszło, zamiast wyjść jako
    // treść jednego obszaru roboczego na cudzej domenie.
    expect(body, "bez tenanta nie ma sekcji").not.toContain("## Sekcje");
    expect(body, "bez tenanta nie ma artykułów").not.toContain("Pierwsza analiza");
    expect(body).not.toContain("## Najnowsze artykuły");
  });

  it("zdegradowany /llms.txt dostaje TTL odpowiedzi zdegradowanej - bez stale-while-revalidate", async () => {
    const { Route } = await import("../llms[.]txt");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });
});

describe("host nieznany i brak zaufanego hosta - fail-closed", () => {
  it.each([
    ["../rss[.]xml", "/rss.xml"],
    ["../news-sitemap[.]xml", "/news-sitemap.xml"],
    ["../llms[.]txt", "/llms.txt"],
  ])("%s oddaje 404 dla hosta, którego nie objął żaden tenant", async (modulePath) => {
    state.tenantId = null;
    state.degradeSafe = false;
    const { Route } = (await import(modulePath)) as {
      Route: Parameters<typeof routeServerHandlers>[0];
    };
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(404);
  });

  it("/sitemap.xml oddaje 404 dla hosta bez tenanta (nie mapuje cudzych adresów)", async () => {
    state.tenantId = null;
    state.degradeSafe = false;
    const { Route } = await import("../sitemap[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Unknown host");
  });

  it("brak zaufanego hosta daje pusty origin, a trasa nadal nie emituje uciętego dokumentu", async () => {
    state.host = null;
    state.tenantId = null;
    state.degradeSafe = true;
    const { Route } = await import("../rss[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    await assertNeverTruncated(res, "xml");
  });
});

describe("feed wyłączony w ustawieniach redakcji", () => {
  it("/rss.xml z `rss_enabled: false` oddaje 404, nie pusty kanał", async () => {
    state.settings = { rss_enabled: false };
    const { Route } = await import("../rss[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Feed disabled");
  });

  it("/news-sitemap.xml z `news_sitemap_enabled: false` oddaje 404", async () => {
    state.settings = { news_sitemap_enabled: false };
    const { Route } = await import("../news-sitemap[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("News sitemap disabled");
  });

  it("/llms.txt z `llms_txt_enabled: false` oddaje 404", async () => {
    state.settings = { llms_txt_enabled: false };
    const { Route } = await import("../llms[.]txt");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("llms.txt disabled");
  });
});

it("/llms.txt wiąże treści PL/EN z właściwymi adresami i sekcjami tenanta", async () => {
  state.settings = { llms_txt_enabled: true };
  state.posts = [feedPost()];
  state.categories = [
    {
      slug: "analizy",
      kind: "category",
      name_pl: "Analizy",
      name_en: "Analyses",
      description_pl: "Komentarze ekspertów.",
      description_en: "Expert commentary.",
      published_post_count: 2,
    },
    {
      slug: "wywiady",
      kind: "category",
      name_pl: "Wywiady",
      name_en: "Interviews",
      description_pl: null,
      description_en: null,
      published_post_count: 1,
    },
    // Produkcja 2026-10: archiwum bez ani jednego wpisu (import WordPressa
    // bez `post_categories`) - ani sekcja główna, ani pozycja „Sekcji".
    {
      slug: "policy-papers",
      kind: "category",
      name_pl: "Policy Papers",
      name_en: "Policy Papers",
      description_pl: "Analizy strategiczne.",
      description_en: null,
      published_post_count: 0,
    },
    {
      slug: "nato",
      kind: "organization",
      name_pl: "NATO",
      name_en: "NATO",
      description_pl: null,
      description_en: null,
      published_post_count: 0,
    },
  ];
  const { Route } = await import("../llms[.]txt");
  const res = await routeServerHandlers(Route).GET!({});
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  // Kontrola dodatnia kontraktu cache: przewodnik PEŁNY (artykuły i sekcje)
  // zachowuje swój dotychczasowy TTL ze `stale-while-revalidate`.
  expect(res.headers.get("cache-control")).toBe(
    "public, max-age=0, s-maxage=60, stale-while-revalidate=1800, must-revalidate",
  );
  const body = await res.text();
  expect(body).toContain(
    "[Pierwsza analiza](https://neweuropeanstrategies.com/analizy/pierwsza-analiza)",
  );
  expect(body).toContain(
    "[First analysis](https://neweuropeanstrategies.com/en/analizy/pierwsza-analiza)",
  );
  expect(body).toContain("Streszczenie analizy.");
  expect(body).toContain("Analysis summary.");
  expect(body).toContain(
    "[Analizy / Analyses](https://neweuropeanstrategies.com/category/analizy)",
  );
  expect(body).toContain("Komentarze ekspertów.");
  // Sekcje główne (kolejność redakcji 2026-11-08): ta sama kolejność co JSON-LD
  // strony głównej, PRZED kategoriami, bez „Kontaktu".
  const key = body.indexOf("## Najważniejsze sekcje / Key sections");
  const categoriesAt = body.indexOf("## Sekcje / Sections");
  expect(key).toBeGreaterThan(-1);
  expect(key).toBeLessThan(categoriesAt);
  const order = [
    "- [Analizy / Analyses](https://neweuropeanstrategies.com/analizy)",
    "- [O nas / About us](https://neweuropeanstrategies.com/o-nas)",
    "- [Konferencje / Conferences](https://neweuropeanstrategies.com/konferencje)",
    "- [Spotkania Chatham House / Chatham House meetings](https://neweuropeanstrategies.com/spotkania-chatham-house)",
    "- [Wywiady / Interviews](https://neweuropeanstrategies.com/category/wywiady)",
  ].map((line) => body.indexOf(line, key));
  expect(order.every((at) => at > key && at < categoriesAt)).toBe(true);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(body.slice(key, categoriesAt)).not.toContain("/kontakt");
  // 2026-10 audyt: sekcja główna prowadząca na PUSTE archiwum wypada, a puste
  // archiwum nie trafia też do „Sekcji".
  expect(body).not.toContain("/category/policy-papers");
  // Jeden adres = jedna pozycja: „Wywiady" są sekcją główną, więc nie wracają
  // w liście kategorii.
  expect(body.match(/\(https:\/\/neweuropeanstrategies\.com\/category\/wywiady\)/g)).toHaveLength(
    1,
  );
  // Organizacja pod adresem kanonicznym, nie pod `/category/<slug>`.
  expect(body).toContain("## Organizacje / Organizations");
  expect(body).toContain("- [NATO](https://neweuropeanstrategies.com/organization/nato)");
  expect(body).not.toContain("/category/nato");
});

// Przegląd 2026-10: produkcyjne /podcasts renderuje „Brak opublikowanych
// odcinków.", a pierwsza wersja poprawki zdejmowała tylko puste archiwa
// `/category/`. Decyzja nie może zależeć od `rss_enabled` - sekcja główna to
// strona, nie kanał. Od 2026-11-08 Podcast nie jest sekcją główną w ogóle
// (`primaryNavigation.ts`), więc nie wraca do tego bloku także z odcinkiem;
// reguła pustego celu (`resolvePrimarySectionHref`) zostaje na wypadek jego
// powrotu i ma własne testy jednostkowe (`llms.test.ts`).
describe("/llms.txt - „Podcast” poza sekcjami głównymi", () => {
  const PODCASTS_LINE = "- [Podcast](https://neweuropeanstrategies.com/podcasts)";

  it.each([true, false])("bez odcinka sekcja wypada (rss_enabled=%s)", async (rssEnabled) => {
    state.settings = { llms_txt_enabled: true, rss_enabled: rssEnabled };
    state.posts = [feedPost()];
    state.podcasts = [];
    const { Route } = await import("../llms[.]txt");
    const body = await (await routeServerHandlers(Route).GET!({})).text();
    expect(body).toContain("## Najważniejsze sekcje / Key sections");
    expect(body).toContain("- [Analizy / Analyses](https://neweuropeanstrategies.com/analizy)");
    expect(body).not.toContain("(https://neweuropeanstrategies.com/podcasts)");
  });

  it.each([true, false])(
    "z odcinkiem też nie jest sekcją główną - decyzja redakcji 2026-11-08 (rss_enabled=%s)",
    async (rssEnabled) => {
      state.settings = { llms_txt_enabled: true, rss_enabled: rssEnabled };
      state.posts = [feedPost()];
      // Odcinek bez audio nie jest pozycją KANAŁU, ale stronę /podcasts zapełnia.
      state.podcasts = [podcastRow({ audio_url: "" })];
      const { Route } = await import("../llms[.]txt");
      const body = await (await routeServerHandlers(Route).GET!({})).text();
      expect(body).toContain("## Najważniejsze sekcje / Key sections");
      expect(body).not.toContain(PODCASTS_LINE);
      expect(body).not.toContain("/podcast/rss.xml");
    },
  );
});

it("/llms.txt na domenie INNEGO tenanta nie ogłasza sekcji głównych marki", async () => {
  state.settings = { llms_txt_enabled: true };
  state.posts = [feedPost()];
  state.host = "tenant2.example";
  const { Route } = await import("../llms[.]txt");
  const res = await routeServerHandlers(Route).GET!({});
  expect(res.status).toBe(200);
  expect(await res.text()).not.toContain("## Najważniejsze sekcje");
});

it("/llms.txt zdegradowany (bez tenanta) zostaje bez sekcji głównych", async () => {
  state.settings = { llms_txt_enabled: true };
  state.tenantId = null;
  state.degradeSafe = true;
  const { Route } = await import("../llms[.]txt");
  const res = await routeServerHandlers(Route).GET!({});
  expect(res.status).toBe(200);
  expect(await res.text()).not.toContain("## Najważniejsze sekcje");
});

// ---------------------------------------------------------------------------
// 3. Kontrakt shardów
// ---------------------------------------------------------------------------

describe("kontrakt sitemaps.$section - sekcja nieznana, pusta i poza paginacją", () => {
  async function shard(section: string): Promise<Response> {
    const { Route } = await import("../sitemaps.$section");
    return routeServerHandlers(Route).GET!({ params: { section } });
  }

  it.each([
    ["nie-ma-takiej-sekcji.xml", "sekcja poza dozwolonym zbiorem"],
    ["core", "brak rozszerzenia .xml"],
    ["core.txt", "złe rozszerzenie"],
    ["core-1.xml", "pierwszy shard NIE nosi sufiksu - `-1` byłby duplikatem adresu"],
    ["core-0.xml", "numeracja shardów startuje od 2"],
    ["core-abc.xml", "numer shardu nie jest liczbą"],
    ["core-2.5.xml", "numer shardu nie jest całkowity"],
    ["core-02.xml", "zero wiodące - ten sam shard pod drugim adresem"],
    ["posts-02.xml", "zero wiodące w sekcji treści"],
    ["posts-0002.xml", "kilka zer wiodących"],
    ["", "pusty segment"],
    [".xml", "sam sufiks bez sekcji"],
  ])("%s -> 404 (%s)", async (section) => {
    const res = await shard(section);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Unknown sitemap");
  });

  it("odrzuca nieznaną sekcję PRZED jakimkolwiek odczytem bazy", async () => {
    // Sens tej asercji: shard sitemapy jest publiczny i niezalogowany, więc
    // `parseSitemapShard` jest tu tanią bramką odcinającą skanowanie adresów.
    // Gdyby odczyt szedł przed walidacją, każde `/sitemaps/cokolwiek.xml`
    // kosztowałoby round-trip do service-role.
    state.sectionsFailure = "throw";
    const res = await shard("nie-ma-takiej-sekcji.xml");
    expect(res.status, "gdyby czytał bazę, dostalibyśmy odrzucenie, nie 404").toBe(404);
  });

  it("sekcja PUSTA to 404, nie pusty <urlset>", async () => {
    // Pusty plik w Search Console wygląda jak błąd publikacji i zostaje
    // w raporcie; 404 czyści wpis. Tę samą regułę e2e sprawdza na żywym
    // środowisku ("an unknown sitemap shard is a 404, not an empty urlset") -
    // tutaj pada bez bazy i bez SSR, czyli o rzędy wielkości szybciej.
    state.sectionEntries = [];
    const res = await shard("posts.xml");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Unknown sitemap");
  });

  it("shard POZA zakresem paginacji to 404, choć sekcja MA treść", async () => {
    // Rozróżnienie względem przypadku wyżej: tu sekcja NIE jest pusta - warstwa
    // danych oddaje adresy, więc `posts.xml` odpowiada 200. Pusty wychodzi
    // dopiero `shardSlice` dla shardu 3, bo tyle stron paginacji nie istnieje.
    // To adres, który ktoś trzyma po skasowaniu treści (albo bot zgadł numer);
    // 404 czyści wpis w Search Console, a pusty <urlset> zostawiłby go jako
    // „błąd publikacji".
    state.sectionEntries = [
      { loc: "https://neweuropeanstrategies.com/analizy/a" },
      { loc: "https://neweuropeanstrategies.com/analizy/b" },
    ];
    const pierwszy = await shard("posts.xml");
    expect(pierwszy.status, "shard pierwszy MA treść - inaczej test nie dowodzi paginacji").toBe(
      200,
    );
    expect(await pierwszy.text()).toContain("<urlset");

    const poza = await shard("posts-3.xml");
    expect(poza.status).toBe(404);
    expect(await poza.text()).toBe("Unknown sitemap");
  });

  it("nieznany HOST na znanym shardzie to 404 (fail-closed przed odczytem treści)", async () => {
    state.tenantId = null;
    state.degradeSafe = false;
    const res = await shard("core.xml");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Unknown host");
  });

  it("shard `core` na hoście podglądowym degraduje do statycznego szkieletu, nie do 404", async () => {
    // Indeks OGŁASZA `core.xml`, więc 404 na tej sekcji zrobiłby z indeksu
    // dokument kierujący crawlera w pustkę - dokładnie ten błąd, który e2e
    // pilnuje testem "every sitemap listed in the index resolves to a urlset".
    state.tenantId = null;
    state.degradeSafe = true;
    const res = await shard("core.xml");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(xmlIsWellFormed(body)).toBe(true);
    expect(body).toContain("<urlset");
  });

  it("sekcja INNA niż `core` na hoście podglądowym to 404 - nie ma szkieletu do pokazania", async () => {
    state.tenantId = null;
    state.degradeSafe = true;
    state.host = "localhost";
    const res = await shard("posts.xml");
    expect(res.status).toBe(404);
  });

  it("host MARKI przy nieosiągalnym katalogu domen: sekcja treści to 503, NIE 404 - 2026-12-24", async () => {
    // KONSEKWENCJA. Przy bazie bez rekordu DNS katalog tenantów jest pusty,
    // więc trasa nie dochodziła do gałęzi `read.failed` i odpowiadała 404 -
    // Search Console uznawał shard wpisów za usunięty.
    state.tenantId = null;
    state.degradeSafe = true;
    const res = await shard("posts.xml");
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("120");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await shard("core.xml")).status, "szkielet `core` wychodzi zawsze").toBe(200);
  });
});

describe("alias indeksu /sitemap-index.xml", () => {
  it("oddaje 301 na kanoniczny indeks i NIE serwuje drugiej kopii treści", async () => {
    // e2e sprawdza sam fakt przekierowania ("sitemap-index.xml redirects to the
    // canonical index"); tutaj przypinamy to, czego tam nie widać: że ciało
    // jest PUSTE (żadnej drugiej kopii mapy do podwójnego crawlowania) i że
    // alias ma własny, długi TTL - on się nie zmienia, w przeciwieństwie do mapy.
    const { Route } = await import("../sitemap-index[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("/sitemap.xml");
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(await res.text()).toBe("");
  });
});

// ---------------------------------------------------------------------------
// 4. MODUŁ 07 - sześć powierzchni crawlera treści specjalnych
//
// CZEGO TU BRAKOWAŁO. Kontrakt kanałów, narzędzie (`xmlIsWellFormed`) i cały
// harness stały w tym pliku od 2026-08, a SZEŚĆ powierzchni crawlera modułu
// „typy treści specjalne" nie było do nich zapisanych ANI JEDNĄ asercją:
//
//   /podcast/rss.xml            0/23 linii   kanał sieciowy podcastu
//   /podcasts/$show/rss.xml     0/27         kanał programu (Apple/Spotify)
//   /live/rss.xml               0/24         relacja na żywo
//   /tracker/rss.xml            0/2          tracker legislacyjny UE
//   /programs/$slug/rss.xml     0/2          kanał programu badawczego
//   /web-stories/$slug/amp      0/15         wariant AMP web story
//
// STAWKA. To powierzchnie, które CDN zapamiętuje na godziny, a katalogi
// (Apple Podcasts, Spotify, Google Discover) traktują ich odpowiedź jako
// stan faktyczny, nie jako pomiar. Trzy klasy awarii, każda cicha:
//   * dokument ucięty -> robot odrzuca CAŁY plik, więc znika cały kanał;
//   * pusty kanał z długim TTL -> katalog widzi „audycja bez odcinków"
//     i utrwala to na brzegu długo po powrocie bazy;
//   * kanał na nieprzypisanej domenie -> treść jednego obszaru roboczego
//     pod adresem drugiego, w cache, którego nie widzi nikt poza crawlerem.
//
// CZEGO NIE DUBLUJE. Ścieżkę zdrową kanałów trackera i relacji dowodzi
// `e2e/seo.spec.ts` („content feeds respond for the tracker and live
// coverage"), a odnajdywalność kanału podcastu - „podcast feed is
// auto-discoverable from the podcast pages". Czyste generatory mają własne
// testy jednostkowe (`podcastRss.test.ts`, `ampStory.test.ts`, `rss.test.ts`,
// `lib/tracker/__tests__/feed.test.ts`) - one dowodzą, jak dokument jest
// SKŁADANY z poprawnego wejścia; ten plik dowodzi, co trasa robi, gdy wejścia
// NIE MA albo gdy host jest obcy.
// ---------------------------------------------------------------------------

/**
 * Czy dokument HTML jest DOMKNIĘTY - odpowiednik `xmlIsWellFormed` dla
 * wariantu AMP, który NIE jest XML-em i nie ma deklaracji `<?xml`.
 *
 * Walidator AMP odrzuca dokument bez `<!doctype html>` i bez domkniętego
 * `</html>` w całości, a odrzucony dokument AMP znaczy „ta historia nie
 * kwalifikuje się do Web Stories" - czyli dokładnie ta sama konsekwencja,
 * co ucięty XML w kanale.
 */
function htmlIsWellFormed(body: string): boolean {
  if (!/^<!doctype html>/i.test(body.trimStart())) return false;
  return body.trimEnd().endsWith("</html>");
}

/** Handler GET powierzchni modułu 07 pod jej ścieżką modułową. */
async function surfaceGet(modulePath: string, params?: Record<string, string>): Promise<Response> {
  const { Route } = (await import(modulePath)) as {
    Route: Parameters<typeof routeServerHandlers>[0];
  };
  const handler = routeServerHandlers(Route).GET;
  expect(handler, `${modulePath} musi mieć handler GET`).toBeDefined();
  return handler!(params ? { params } : {});
}

/** Sześć powierzchni w jednym miejscu - żadna lista niżej nie może się rozjechać. */
const MODULE_07_SURFACES = [
  ["../podcast.rss[.]xml", "/podcast/rss.xml", undefined],
  ["../podcasts.$show.rss[.]xml", "/podcasts/$show/rss.xml", { show: "rozmowy-o-europie" }],
  ["../live_.rss[.]xml", "/live/rss.xml", undefined],
  ["../tracker.rss[.]xml", "/tracker/rss.xml", undefined],
  ["../programs.$slug.rss[.]xml", "/programs/$slug/rss.xml", { slug: "polityka-cyfrowa" }],
  ["../web-stories.$slug.amp", "/web-stories/$slug/amp", { slug: "europa-w-piatke-obrazkow" }],
] as const satisfies ReadonlyArray<readonly [string, string, Record<string, string> | undefined]>;

describe("htmlIsWellFormed - kontrola samego narzędzia", () => {
  // Bez tego bloku asercja „dokument AMP jest domknięty" mogłaby przechodzić
  // dla wszystkiego i nikt by tego nie zauważył - dokładnie ten sam powód,
  // dla którego `xmlIsWellFormed` ma swój blok kontrolny wyżej.
  it.each([
    ["<!doctype html><html><body>x</body></html>", true],
    ["<!DOCTYPE html><html></html>", true],
    ["  <!doctype html><html></html>  ", true],
    ["<!doctype html><html><body>ucięte", false],
    ["<html></html>", false],
    ["<!doctype html>", false],
    ["", false],
  ])("rozpoznaje %j jako domknięty=%s", (body, expected) => {
    expect(htmlIsWellFormed(body)).toBe(expected);
  });
});

// ---------------------------------------------------------------------------
// 4.1 Awaria warstwy danych
// ---------------------------------------------------------------------------

describe("moduł 07: awaria czytnika NIE emituje uciętego dokumentu", () => {
  // DWA POKRĘTŁA, DWIE RÓŻNE AWARIE - patrz uwaga o `resilient` przy stanie.
  //
  // (a) awaria REALNA: `resilient(...)` w `publishedContent.server.ts` łapie
  //     wyjątek i oddaje `[]` / `null`, więc do trasy dochodzi PUSTKA. To jest
  //     stan, który zdarza się na produkcji - i to on decyduje o nagłówkach.
  // (b) awaria HIPOTETYCZNA: „gdyby ktoś zdjął `resilient`". Tu przedmiotem
  //     dowodu jest wyłącznie to, że trasa nie ma TRZECIEJ możliwości między
  //     poprawnym dokumentem a statusem błędu.

  describe("(a) czytnik zdegradował do pustki - dokument MUSI być domknięty", () => {
    it("/podcast/rss.xml bez ani jednego odcinka oddaje domknięty, pusty kanał", async () => {
      state.podcasts = [];
      const body = await assertNeverTruncated(await surfaceGet("../podcast.rss[.]xml"), "xml");
      expect(body).toContain("<rss");
      expect(body, "kanał bez odcinków nie może udawać, że je ma").not.toContain("<item>");
    });

    it("/podcast/rss.xml pomija odcinki BEZ audio - odcinek bez pliku nie jest pozycją podcastu", async () => {
      // KONSEKWENCJA: `<item>` bez `<enclosure>` jest w kanale podcastowym
      // pozycją nieważną. Apple odrzuca cały kanał przy walidacji, a nie
      // pojedynczy wpis, więc jeden odcinek zapisany bez pliku wywalałby
      // z katalogu całą audycję.
      state.podcasts = [podcastRow({ audio_url: "" }), podcastRow({ slug: "z-audio" })];
      const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
      expect(body).toContain("z-audio");
      expect((body.match(/<item>/g) ?? []).length, "dokładnie jeden ważny odcinek").toBe(1);
    });

    it("/podcasts/$show/rss.xml dla programu BEZ odcinków oddaje domknięty, pusty kanał", async () => {
      state.showEpisodes = [];
      const body = await assertNeverTruncated(
        await surfaceGet("../podcasts.$show.rss[.]xml", { show: "rozmowy-o-europie" }),
        "xml",
      );
      expect(body).not.toContain("<item>");
    });

    it("/live/rss.xml bez wpisów relacji oddaje domknięty, pusty kanał", async () => {
      state.liveEntries = [];
      await assertNeverTruncated(await surfaceGet("../live_.rss[.]xml"), "xml");
    });

    it("/tracker/rss.xml bez dossier oddaje domknięty, pusty kanał", async () => {
      state.trackerSources = { items: [], updates: [] };
      await assertNeverTruncated(await surfaceGet("../tracker.rss[.]xml"), "xml");
    });

    it("/programs/$slug/rss.xml dla programu bez analiz oddaje domknięty, pusty kanał", async () => {
      state.taxonomyPosts = [];
      const body = await assertNeverTruncated(
        await surfaceGet("../programs.$slug.rss[.]xml", { slug: "polityka-cyfrowa" }),
        "xml",
      );
      expect(body, "program bez analiz nie może udawać, że je ma").not.toContain("<item>");
    });

    it("/web-stories/$slug/amp emituje DOMKNIĘTY dokument AMP, nie ucięty", async () => {
      const res = await surfaceGet("../web-stories.$slug.amp", {
        slug: "europa-w-piatke-obrazkow",
      });
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(
        htmlIsWellFormed(body),
        `dokument AMP NIE jest domknięty - walidator Google odrzuci CAŁĄ historię:\n${body.slice(0, 400)}`,
      ).toBe(true);
    });
  });

  describe("(b) czytnik RZUCA - trasa odrzuca, framework robi z tego 500", () => {
    it.each(["throw", "pgError"] as const)(
      "/podcast/rss.xml przy awarii czytnika odcinków (%s)",
      async (mode) => {
        state.podcastsFailure = mode;
        await expectRejectsWithInjectedFailure(
          () => surfaceGet("../podcast.rss[.]xml"),
          mode,
          "podcasts",
        );
      },
    );

    it.each(["throw", "pgError"] as const)(
      "/podcasts/$show/rss.xml przy awarii czytnika programu (%s)",
      async (mode) => {
        state.podcastsFailure = mode;
        await expectRejectsWithInjectedFailure(
          () => surfaceGet("../podcasts.$show.rss[.]xml", { show: "rozmowy-o-europie" }),
          mode,
          "podcast_shows",
        );
      },
    );

    it.each(["throw", "pgError"] as const)(
      "/live/rss.xml przy awarii czytnika wpisów relacji (%s)",
      async (mode) => {
        state.liveFailure = mode;
        await expectRejectsWithInjectedFailure(
          () => surfaceGet("../live_.rss[.]xml"),
          mode,
          "live_blog_entries",
        );
      },
    );

    it.each(["throw", "pgError"] as const)(
      "/tracker/rss.xml przy awarii czytnika źródeł (%s)",
      async (mode) => {
        state.trackerFailure = mode;
        await expectRejectsWithInjectedFailure(
          () => surfaceGet("../tracker.rss[.]xml"),
          mode,
          "tracker_items",
        );
      },
    );

    it.each(["throw", "pgError"] as const)(
      "/programs/$slug/rss.xml przy awarii czytnika wpisów (%s)",
      async (mode) => {
        state.postsFailure = mode;
        await expectRejectsWithInjectedFailure(
          () => surfaceGet("../programs.$slug.rss[.]xml", { slug: "polityka-cyfrowa" }),
          mode,
        );
      },
    );

    it.each(["throw", "pgError"] as const)(
      "/web-stories/$slug/amp przy awarii czytnika historii (%s)",
      async (mode) => {
        state.webStoryFailure = mode;
        await expectRejectsWithInjectedFailure(
          () => surfaceGet("../web-stories.$slug.amp", { slug: "europa-w-piatke-obrazkow" }),
          mode,
          "web_stories",
        );
      },
    );
  });
});

// ---------------------------------------------------------------------------
// 4.2 Nagłówki odpowiedzi ZDEGRADOWANEJ
// ---------------------------------------------------------------------------

describe("moduł 07: pusty kanał NIE dostaje długiego TTL", () => {
  // KONSEKWENCJA, dla której ten blok istnieje. Apple Podcasts i Spotify
  // traktują kanał, który oddał 200 z zerem pozycji, jako informację „ta
  // audycja nie ma odcinków" - nie jako awarię. Utrwalenie tego na brzegu
  // przez `s-maxage=1800` i podawanie jako stale przez `86400` to ryzyko
  // wypadnięcia audycji z katalogu po awarii trwającej sekundy. Naprawa
  // mieszka w `lib/seo/feedCache.ts` i jest jedna dla wszystkich kanałów.

  it("/podcast/rss.xml: kanał bez odcinków dostaje TTL odpowiedzi zdegradowanej", async () => {
    state.podcasts = [];
    const res = await surfaceGet("../podcast.rss[.]xml");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("/podcast/rss.xml: kontrola dodatnia - kanał Z ODCINKAMI dostaje długi TTL", async () => {
    // Bez tej kontroli test wyżej „przechodziłby" także wtedy, gdyby ktoś
    // skrócił TTL WSZYSTKIM kanałom - a to wymiana jednej regresji na drugą.
    const res = await surfaceGet("../podcast.rss[.]xml");
    expect(await res.clone().text()).toContain("<item>");
    expect(res.headers.get("cache-control")).toBe(FULL_FEED_CACHE);
  });

  it("/podcasts/$show/rss.xml: program bez odcinków dostaje TTL zdegradowany", async () => {
    state.showEpisodes = [];
    const res = await surfaceGet("../podcasts.$show.rss[.]xml", { show: "rozmowy-o-europie" });
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("/podcasts/$show/rss.xml: kontrola dodatnia - program Z ODCINKAMI ma długi TTL", async () => {
    const res = await surfaceGet("../podcasts.$show.rss[.]xml", { show: "rozmowy-o-europie" });
    expect(await res.clone().text()).toContain("<item>");
    expect(res.headers.get("cache-control")).toBe(FULL_FEED_CACHE);
  });

  it("/tracker/rss.xml: kanał bez dossier dostaje TTL zdegradowany", async () => {
    state.trackerSources = { items: [], updates: [] };
    const res = await surfaceGet("../tracker.rss[.]xml");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("/tracker/rss.xml: kontrola dodatnia - kanał Z DOSSIER ma długi TTL", async () => {
    const res = await surfaceGet("../tracker.rss[.]xml");
    expect(await res.clone().text()).toContain("<item>");
    expect(res.headers.get("cache-control")).toBe(FULL_FEED_CACHE);
  });

  it("/programs/$slug/rss.xml: program bez analiz dostaje TTL zdegradowany", async () => {
    state.taxonomyPosts = [];
    const res = await surfaceGet("../programs.$slug.rss[.]xml", { slug: "polityka-cyfrowa" });
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("/programs/$slug/rss.xml: kontrola dodatnia - program Z ANALIZAMI ma długi TTL", async () => {
    const res = await surfaceGet("../programs.$slug.rss[.]xml", { slug: "polityka-cyfrowa" });
    expect(await res.clone().text()).toContain("<item>");
    expect(res.headers.get("cache-control")).toBe(FULL_FEED_CACHE);
  });

  it("/live/rss.xml: relacja bez wpisów dostaje TTL zdegradowany", async () => {
    state.liveEntries = [];
    const res = await surfaceGet("../live_.rss[.]xml");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("/live/rss.xml: relacja Z WPISAMI zachowuje SWÓJ, krótszy TTL pełny", async () => {
    // Relacja starzeje się w minutach, nie w godzinach - to świadomy wyjątek
    // od `FEED_CACHE_CONTROL_FULL`, nie literówka (patrz `feedCache.ts`).
    const res = await surfaceGet("../live_.rss[.]xml");
    expect(await res.clone().text()).toContain("<item>");
    expect(res.headers.get("cache-control")).toBe(FULL_LIVE_CACHE);
  });

  it("/live/rss.xml: wpisy w OBCYM języku są filtrowane, a kanał wychodzi jako pusty", async () => {
    // Wpisy relacji są jednojęzyczne (kolumna `live_blog_entries.lang`).
    // Kanał PL, w którym wszystkie wpisy są EN, jest z perspektywy czytnika
    // kanałem pustym - i musi dostać TTL pustego, nie TTL pełnego.
    state.liveEntries = [liveEntry({ lang: "en" }), liveEntry({ id: "entry-2", lang: "en" })];
    const res = await surfaceGet("../live_.rss[.]xml");
    expect(await res.clone().text()).not.toContain("<item>");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("każdy kanał modułu 07 podaje typ treści feedu, nie text/plain", async () => {
    for (const [modulePath, label, params] of MODULE_07_SURFACES) {
      if (label === "/web-stories/$slug/amp") continue;
      const res = await surfaceGet(modulePath, params);
      expect(res.headers.get("content-type"), `${label} content-type`).toBe(
        "application/rss+xml; charset=utf-8",
      );
    }
  });

  it("/web-stories/$slug/amp podaje text/html - AMP nie jest kanałem", async () => {
    const res = await surfaceGet("../web-stories.$slug.amp", {
      slug: "europa-w-piatke-obrazkow",
    });
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
  });
});

// ---------------------------------------------------------------------------
// 4.3 Nieznany host - fail-closed
// ---------------------------------------------------------------------------

describe("moduł 07: nieznany host to fail-closed, nie cudze adresy", () => {
  beforeEach(() => {
    // Realna OBCA domena przy ZASIEDLONYM katalogu: nie ma tu żadnej
    // nieszkodliwej niejednoznaczności, więc każda powierzchnia musi odmówić.
    state.tenantId = null;
    state.degradeSafe = false;
  });

  it.each(MODULE_07_SURFACES)(
    "%s (%s) oddaje 404 dla hosta, którego nie objął żaden tenant",
    async (modulePath, label, params) => {
      const res = await surfaceGet(modulePath, params);
      expect(res.status, `${label} musi być fail-closed`).toBe(404);
      expect(await res.text()).toBe("Unknown host");
    },
  );

  it("brak zaufanego hosta NIE wypuszcza kanału z adresami cudzej domeny", async () => {
    // `trustedPublicHost` oddaje null, gdy nagłówek `Host` wskazuje domenę,
    // której nie ma w katalogu tenantów. Kanał zbudowany na takim hoście
    // reklamowałby cudzą domenę jako swoją.
    state.host = null;
    state.tenantId = null;
    state.degradeSafe = false;
    for (const [modulePath, label, params] of MODULE_07_SURFACES) {
      const res = await surfaceGet(modulePath, params);
      expect(res.status, `${label} bez zaufanego hosta`).toBe(404);
    }
  });

  it("kontrola dodatnia: ten sam zestaw powierzchni ODPOWIADA dla hosta z tenantem", async () => {
    // Bez tej kontroli blok wyżej „dowodziłby" fail-closed także wtedy, gdyby
    // wszystkie sześć tras były po prostu zepsute i zawsze zwracały 404.
    state.tenantId = "t-1";
    state.degradeSafe = false;
    for (const [modulePath, label, params] of MODULE_07_SURFACES) {
      const res = await surfaceGet(modulePath, params);
      expect(res.status, `${label} na hoście z tenantem`).toBe(200);
    }
  });
});

// ---------------------------------------------------------------------------
// 4.4 Kanał wyłączony w ustawieniach redakcji
// ---------------------------------------------------------------------------

describe("moduł 07: kanał wyłączony w ustawieniach to 404, nie pusty kanał", () => {
  // NAPRAWA 2026-09-02 (N2). Oba kanały podcastu były do dziś JEDYNYMI
  // kanałami RSS w repozytorium, których redakcja NIE mogła wyłączyć:
  // przełącznik „RSS" w ustawieniach SEO gasił `/rss.xml`, `/tracker/rss.xml`,
  // `/live/rss.xml` i feedy taksonomii, a kanały podcastu serwowały dalej.
  // Ten blok jest CZERWONY bez tej naprawy.
  beforeEach(() => {
    state.settings = { rss_enabled: false };
  });

  it.each([
    ["../podcast.rss[.]xml", "/podcast/rss.xml", undefined],
    ["../podcasts.$show.rss[.]xml", "/podcasts/$show/rss.xml", { show: "rozmowy-o-europie" }],
    ["../live_.rss[.]xml", "/live/rss.xml", undefined],
    ["../tracker.rss[.]xml", "/tracker/rss.xml", undefined],
    ["../programs.$slug.rss[.]xml", "/programs/$slug/rss.xml", { slug: "polityka-cyfrowa" }],
  ] as const)("%s (%s) z `rss_enabled: false` oddaje 404", async (modulePath, label, params) => {
    const res = await surfaceGet(modulePath, params);
    expect(res.status, `${label} przy wyłączonym RSS`).toBe(404);
    expect(await res.text()).toBe("Feed disabled");
  });

  it("kanał podcastu odmawia PRZED odczytem odcinków - wyłączony znaczy wyłączony", async () => {
    // Gdyby kolejność była odwrotna, wyłączenie RSS nadal kosztowałoby
    // round-trip do service-role na każde odpytanie czytnika.
    state.podcastsFailure = "throw";
    const res = await surfaceGet("../podcast.rss[.]xml");
    expect(res.status, "gdyby czytał bazę, dostalibyśmy odrzucenie, nie 404").toBe(404);
  });

  it("ODRZUCONE: /web-stories/$slug/amp NIE ma przełącznika i to nie jest defekt tej trasy", async () => {
    // `SeoSettingsSchema` nie ma pola `amp_enabled` - wariant AMP nie jest
    // kanałem subskrypcji, tylko DRUGIM RENDEREM strony, która i tak jest
    // publiczna, i jest podlinkowany wyłącznie z kanonicznej strony przez
    // `rel=amphtml`. Wyłącznik dla niego to nowe pole ustawień, czyli osobna
    // praca produktowa - a nie brak w tej trasie. Ten test przypina FAKT, że
    // AMP nie reaguje na `rss_enabled`, żeby nikt nie „naprawił" go przez
    // podpięcie pod przełącznik od czegoś innego.
    const res = await surfaceGet("../web-stories.$slug.amp", {
      slug: "europa-w-piatke-obrazkow",
    });
    expect(res.status, "AMP nie jest kanałem RSS i nie gaśnie z RSS").toBe(200);
  });
});

// ---------------------------------------------------------------------------
// 4.5 N2: DWA różne kontrakty braku tenanta na kanałach jednego modułu
// ---------------------------------------------------------------------------

describe("moduł 07 (N2): kontrakt braku tenanta - kanał hosta kontra kanał sluga", () => {
  // CO USTALIŁO TO ZADANIE. `/podcast/rss.xml` miał WYŁĄCZNIE człon
  // fail-closed, a `/live/rss.xml` dwuczłonowy predykat z `crawlerDegradeIsSafe`.
  // Różnica NIE była zamierzona i została ujednolicona - w stronę
  // dwuczłonowego, bo:
  //
  //   * człon fail-closed decyduje o szczelności tenanta i w obu wariantach
  //     jest IDENTYCZNY (realna obca domena przy zasiedlonym katalogu dostaje
  //     404 tak samo - dowodzi tego blok 4.3 wyżej);
  //   * `tenantId === null && crawlerDegradeIsSafe === true` zachodzi TYLKO
  //     wtedy, gdy katalog domen jest pusty albo nieosiągalny, a `defaultTenant`
  //     nie istnieje - czyli gdy nie ma czego wyciekać, bo nie ma czego czytać;
  //   * jednoczłonowy warunek nie zacieśniał więc niczego - zamieniał tylko
  //     „katalog nieosiągalny" na 404 na hostach podglądowych i w CI, czyli
  //     był regresją DOSTĘPNOŚCI bez zysku bezpieczeństwa.
  //
  // REGUŁA, którą to ustaliło i którą ten blok przypina: kanał adresowany
  // SAMYM HOSTEM ma stan zdegradowany, kanał adresowany SLUGIEM go nie ma -
  // bez tenanta nie ma czego znaleźć po slugu, więc każda droga kończy się 404
  // i dokładanie tam drugiego członu byłoby gałęzią, której nic nie odróżnia.
  beforeEach(() => {
    // Host podglądowy / nieosiągalny katalog domen: tenanta nie ma, ale
    // degradacja jest bezpieczna.
    state.tenantId = null;
    state.degradeSafe = true;
  });

  it.each([
    ["../podcast.rss[.]xml", "/podcast/rss.xml"],
    ["../live_.rss[.]xml", "/live/rss.xml"],
    ["../tracker.rss[.]xml", "/tracker/rss.xml"],
  ] as const)(
    "kanał adresowany HOSTEM (%s) degraduje do poprawnego, PUSTEGO kanału",
    async (modulePath, label) => {
      const res = await surfaceGet(modulePath);
      expect(res.status, `${label} na hoście podglądowym`).toBe(200);
      const body = await res.text();
      expect(xmlIsWellFormed(body), `${label} musi być domkniętym dokumentem`).toBe(true);
      expect(body).toContain("<rss");
      expect(body, "bez tenanta nie ma czego pokazać").not.toContain("<item>");
    },
  );

  it("degradacja NIE wypuszcza treści - kanał jest pusty, choć czytnik miał dane", async () => {
    // Najważniejsza asercja całego bloku: stan atrapy ma odcinki, dossier
    // i wpisy relacji, a mimo to kanał wychodzi PUSTY - bo trasa nie woła
    // czytnika bez tenanta. Gdyby kiedyś zawołała, TU by to wyszło, zamiast
    // wyjść jako treść jednego obszaru roboczego na cudzej domenie.
    expect(state.podcasts.length, "atrapa MUSI mieć dane, inaczej test jest pusty").toBeGreaterThan(
      0,
    );
    for (const [modulePath, label] of [
      ["../podcast.rss[.]xml", "/podcast/rss.xml"],
      ["../live_.rss[.]xml", "/live/rss.xml"],
      ["../tracker.rss[.]xml", "/tracker/rss.xml"],
    ] as const) {
      const body = await (await surfaceGet(modulePath)).text();
      expect(body, `${label} nie może wypuścić treści bez tenanta`).not.toContain("<item>");
    }
  });

  it.each([
    ["../podcasts.$show.rss[.]xml", "/podcasts/$show/rss.xml", { show: "rozmowy-o-europie" }],
    ["../programs.$slug.rss[.]xml", "/programs/$slug/rss.xml", { slug: "polityka-cyfrowa" }],
    ["../web-stories.$slug.amp", "/web-stories/$slug/amp", { slug: "europa-w-piatke-obrazkow" }],
  ] as const)(
    "powierzchnia adresowana SLUGIEM (%s) nie ma stanu zdegradowanego - 404",
    async (modulePath, label, params) => {
      const res = await surfaceGet(modulePath, params);
      expect(res.status, `${label} bez tenanta nie ma czego znaleźć po slugu`).toBe(404);
    },
  );

  it("pusty kanał zdegradowany dostaje KRÓTKI TTL - inaczej ujednolicenie byłoby wymianą awarii", async () => {
    // To jest drugie pół naprawy N2 i bez niego pierwsze pół byłoby szkodliwe:
    // dołożenie degradacji do kanału podcastu STWORZYŁO nową ścieżkę, na której
    // emitowany jest pusty kanał. Gdyby dostawał TTL kanału pełnego, katalog
    // Apple utrwalałby „audycja bez odcinków" na dobę.
    for (const [modulePath, label, expected] of [
      ["../podcast.rss[.]xml", "/podcast/rss.xml", EMPTY_FEED_CACHE],
      ["../live_.rss[.]xml", "/live/rss.xml", EMPTY_FEED_CACHE],
      ["../tracker.rss[.]xml", "/tracker/rss.xml", EMPTY_FEED_CACHE],
    ] as const) {
      const res = await surfaceGet(modulePath);
      expect(res.headers.get("cache-control"), `${label} TTL zdegradowany`).toBe(expected);
    }
  });
});

// ---------------------------------------------------------------------------
// 4.6 Program / historia nieznane po slugu
// ---------------------------------------------------------------------------

describe("moduł 07: nieznany slug to 404, nie pusty dokument", () => {
  it("/podcasts/$show/rss.xml dla nieistniejącego programu oddaje 404", async () => {
    // Pusty kanał pod adresem skasowanego programu zostaje w czytnikach
    // subskrybentów jako „audycja, która przestała nadawać"; 404 pozwala
    // czytnikowi wypisać kanał.
    state.show = null;
    const res = await surfaceGet("../podcasts.$show.rss[.]xml", { show: "nie-ma-takiego" });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Unknown program");
  });

  it("/programs/$slug/rss.xml dla nieistniejącego programu oddaje 404", async () => {
    state.taxonomy = null;
    const res = await surfaceGet("../programs.$slug.rss[.]xml", { slug: "nie-ma-takiego" });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found");
  });

  it("/web-stories/$slug/amp dla nieistniejącej historii oddaje 404", async () => {
    state.webStory = null;
    const res = await surfaceGet("../web-stories.$slug.amp", { slug: "nie-ma-takiej" });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found");
  });

  it("/web-stories/$slug/amp BEZ postera oddaje 404 - lepszy brak wariantu niż wariant nieważny", async () => {
    // `canBuildAmpStory` wymaga postera pionowego i co najmniej jednej strony.
    // Dokument AMP bez postera przechodzi przez nasz builder, ale walidator
    // Google go odrzuca - a odrzucony wariant to gorszy stan niż jego brak,
    // bo `rel=amphtml` na kanonicznej stronie obiecuje dokument, który jest.
    state.webStory = { ...webStory()!, cover_url: null, pages: [] };
    const res = await surfaceGet("../web-stories.$slug.amp", {
      slug: "europa-w-piatke-obrazkow",
    });
    expect(res.status).toBe(404);
  });

  it("kontrola dodatnia: historia Z okładką i stroną DAJE dokument AMP", async () => {
    const res = await surfaceGet("../web-stories.$slug.amp", {
      slug: "europa-w-piatke-obrazkow",
    });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("<amp-story");
    expect(body).toContain("Europa w pięciu obrazkach");
  });
});

// ---------------------------------------------------------------------------
// 4.7 Kanał dwujęzyczny i tożsamość odcinka
//
// CO TU JEST STAWKĄ. Serwis jest dwujęzyczny i kanały są ADRESOWANE JĘZYKIEM
// (`/podcast/rss.xml` kontra `/en/podcast/rss.xml`), więc gałąź EN każdej trasy
// jest połową kontraktu, nie wariantem ozdobnym. Dwie rzeczy mogą tu pójść źle
// cicho:
//   * kanał EN podaje polskie tytuły (albo odwrotnie) - czytelnik dostaje
//     kanał w języku, którego nie zamawiał, i nikt tego nie zgłosi;
//   * `<guid>` odcinka RÓŻNI SIĘ między kanałami językowymi - wtedy czytnik
//     i katalog widzą DWA odcinki tam, gdzie jest jeden, więc subskrybent
//     dostaje ten sam odcinek dwa razy. Trasa dokumentuje to wprost
//     („Tożsamość odcinka jest jedna dla obu kanałów językowych - adres
//     kanoniczny bez prefiksu"), ale nic tego nie pilnowało.
// ---------------------------------------------------------------------------

describe("moduł 07: kanał EN kontra kanał PL", () => {
  /** Przestawia żądanie na wariant angielski (prefiks ścieżki, jak w routerze). */
  function requestEn(path: string): void {
    state.requestUrl = `https://neweuropeanstrategies.com/en${path}`;
  }

  it("/podcast/rss.xml w wariancie EN podaje ANGIELSKIE tytuły i angielski język kanału", async () => {
    requestEn("/podcast/rss.xml");
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("Talking Europe, episode one");
    expect(body, "kanał EN nie może podawać polskiego tytułu").not.toContain(
      "Rozmowy o Europie, odcinek pierwszy",
    );
    expect(body).toContain("<language>en</language>");
  });

  it("kontrola dodatnia: wariant PL podaje POLSKIE tytuły", async () => {
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("Rozmowy o Europie, odcinek pierwszy");
    expect(body).toContain("<language>pl</language>");
  });

  it("guid odcinka jest TEN SAM w obu kanałach językowych - jeden odcinek, jedna tożsamość", async () => {
    const pl = await (await surfaceGet("../podcast.rss[.]xml")).text();
    requestEn("/podcast/rss.xml");
    const en = await (await surfaceGet("../podcast.rss[.]xml")).text();
    const guid = (body: string): string | undefined => /<guid[^>]*>([^<]+)<\/guid>/.exec(body)?.[1];
    expect(guid(pl), "kanał PL musi mieć guid, inaczej test nie dowodzi niczego").toBeDefined();
    expect(guid(en)).toBe(guid(pl));
    expect(guid(pl), "guid jest adresem KANONICZNYM, bez prefiksu języka").not.toContain("/en/");
  });

  it("link odcinka RÓŻNI się między językami, choć guid jest wspólny", async () => {
    // Rozróżnienie względem testu wyżej: tożsamość jest jedna, ale ADRES
    // prowadzi do wersji językowej - inaczej czytnik EN wysyłałby czytelnika
    // na polską stronę odcinka.
    requestEn("/podcast/rss.xml");
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("<link>https://neweuropeanstrategies.com/en/podcast/");
  });

  it("/podcasts/$show/rss.xml w wariancie EN podaje angielski tytuł programu", async () => {
    requestEn("/podcasts/rozmowy-o-europie/rss.xml");
    const body = await (
      await surfaceGet("../podcasts.$show.rss[.]xml", {
        show: "rozmowy-o-europie",
      })
    ).text();
    expect(body).toContain("Talking Europe");
    expect(body).toContain("<language>en</language>");
  });

  it("/live/rss.xml w wariancie EN przepuszcza wpisy EN, a odcina PL", async () => {
    // Wpisy relacji są JEDNOJĘZYCZNE (kolumna `live_blog_entries.lang`), więc
    // filtr języka jest tu treścią kanału, nie kosmetyką.
    state.liveEntries = [
      liveEntry({ id: "pl-1", lang: "pl", bodyHtml: "<p>Wpis polski.</p>" }),
      liveEntry({ id: "en-1", lang: "en", bodyHtml: "<p>English entry.</p>" }),
    ];
    requestEn("/live/rss.xml");
    const body = await (await surfaceGet("../live_.rss[.]xml")).text();
    expect(body).toContain("English entry.");
    expect(body, "kanał EN nie może wpuścić wpisu polskiego").not.toContain("Wpis polski.");
  });

  it("/tracker/rss.xml w wariancie EN podaje angielskie noty dossier", async () => {
    requestEn("/tracker/rss.xml");
    const body = await (await surfaceGet("../tracker.rss[.]xml")).text();
    expect(body).toContain("Digital Services Act");
    expect(body).toContain("<language>en</language>");
  });

  it("/programs/$slug/rss.xml w wariancie EN podaje angielską nazwę programu", async () => {
    requestEn("/programs/polityka-cyfrowa/rss.xml");
    const body = await (
      await surfaceGet("../programs.$slug.rss[.]xml", {
        slug: "polityka-cyfrowa",
      })
    ).text();
    expect(body).toContain("Digital policy");
  });

  it("kanoniczna domena publiczna pozostaje HTTPS także za wewnętrznym proxy HTTP", async () => {
    // Wewnętrzny protokół proxy nie zmienia kanonicznego publicznego adresu.
    state.requestHeaders = { host: "neweuropeanstrategies.com", "x-forwarded-proto": "http" };
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("<link>https://neweuropeanstrategies.com/podcast/");
  });
});

// ---------------------------------------------------------------------------
// 4.8 Kontrakt <enclosure> i pola iTunes odcinka
//
// KONSEKWENCJA. `<enclosure length type>` jest w kanale podcastowym POLEM
// WYMAGANYM: odtwarzacze używają `length` do pokazania paska postępu przed
// pobraniem całości, a Apple odrzuca kanał, w którym `type` nie zgadza się
// z plikiem. Rozmiar i MIME znamy tylko dla plików z biblioteki mediów, więc
// obie ścieżki - „mamy metadane" i „URL zewnętrzny" - muszą być pokryte.
// ---------------------------------------------------------------------------

describe("moduł 07: enclosure i pola iTunes odcinka", () => {
  it("odcinek z biblioteki mediów dostaje PRAWDZIWY rozmiar i MIME", async () => {
    state.mediaMeta = new Map([
      [
        "https://media.example.org/rozmowy-01.mp3",
        { sizeBytes: 24_117_248, mimeType: "audio/mpeg" },
      ],
    ]);
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain('length="24117248"');
    expect(body).toContain('type="audio/mpeg"');
  });

  it("odcinek na URL-u ZEWNĘTRZNYM dostaje length=0 i MIME z rozszerzenia", async () => {
    // Rozróżnienie: bez wpisu w bibliotece mediów nie znamy rozmiaru, a
    // zgadywanie go byłoby gorsze niż zero - odtwarzacz pokazałby fałszywy
    // pasek postępu. MIME da się wyprowadzić z rozszerzenia i to jest zrobione.
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain('length="0"');
    expect(body).toContain('type="audio/mpeg"');
  });

  it("odcinek OZNACZONY jako explicit wychodzi z itunes:explicit yes", async () => {
    state.podcasts = [podcastRow({ explicit: true })];
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("<itunes:explicit>yes</itunes:explicit>");
  });

  it("nieznany episode_type degraduje do `full`, a nie do pustego tagu", async () => {
    // `<itunes:episodeType>` przyjmuje dokładnie trzy wartości. Wartość
    // spoza tego zbioru (literówka w panelu, nowa kolumna) nie może wyjść
    // do kanału, bo Apple odrzuca kanał, nie pojedynczy wpis.
    state.podcasts = [podcastRow({ episode_type: "nieistniejacy-typ" })];
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("<itunes:episodeType>full</itunes:episodeType>");
    expect(body).not.toContain("nieistniejacy-typ");
  });

  it.each(["trailer", "bonus"] as const)(
    "episode_type `%s` przechodzi bez zmiany",
    async (kind) => {
      state.podcasts = [podcastRow({ episode_type: kind })];
      const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
      expect(body).toContain(`<itunes:episodeType>${kind}</itunes:episodeType>`);
    },
  );

  it("odcinek bez sezonu i bez numeru nie emituje pustych tagów iTunes", async () => {
    state.podcasts = [podcastRow({ season: null, episode_number: null })];
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).not.toContain("<itunes:season>");
    expect(body).not.toContain("<itunes:episode>");
  });

  it("odcinek bez opisu w języku kanału spada na opis z drugiego języka", async () => {
    // Kanał bez opisu odcinka jest gorszy niż kanał z opisem w drugim języku:
    // czytnik pokazuje pustą kartę odcinka, a katalog liczy to jako braki
    // metadanych.
    state.podcasts = [podcastRow({ excerpt_pl: null })];
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("What this season is about.");
  });

  it("odcinek bez ŻADNEGO tytułu spada na slug, a nie na pusty tytuł", async () => {
    state.podcasts = [podcastRow({ title_pl: "", title_en: "" })];
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("rozmowy-o-europie-01");
  });

  it("metadane kanału NIEUSTAWIONE spadają na domyślne marki, nie na pustkę", async () => {
    // Kanał bez `<itunes:image>`, kategorii i właściciela jest odrzucany
    // przez Apple - i to jest awaria cicha (patrz `lib/podcast/applePodcast.ts`).
    state.podcastChannelMeta = null;
    const body = await (await surfaceGet("../podcast.rss[.]xml")).text();
    expect(body).toContain("<itunes:image");
    expect(body).toContain("<itunes:category");
  });

  it("program NADPISUJE metadane kanału sieciowego, a brakujące dziedziczy", async () => {
    state.show = {
      ...podcastShow()!,
      itunes_author: "Autor programu",
      itunes_category: "Society & Culture",
    };
    const body = await (
      await surfaceGet("../podcasts.$show.rss[.]xml", {
        show: "rozmowy-o-europie",
      })
    ).text();
    expect(body, "nadpisanie programu wygrywa").toContain("Autor programu");
    expect(body, "pole nienadpisane dziedziczy z kanału").toContain("redakcja@example.org");
  });

  it("program ZAKOŃCZONY emituje itunes:complete - katalog przestaje czekać na odcinki", async () => {
    state.show = { ...podcastShow()!, itunes_complete: true };
    const body = await (
      await surfaceGet("../podcasts.$show.rss[.]xml", {
        show: "rozmowy-o-europie",
      })
    ).text();
    expect(body).toContain("<itunes:complete>yes</itunes:complete>");
  });

  it("program bez opisu spada na tytuł serwisu, nie na pusty <description>", async () => {
    state.show = { ...podcastShow()!, description_pl: "", description_en: "" };
    const body = await (
      await surfaceGet("../podcasts.$show.rss[.]xml", {
        show: "rozmowy-o-europie",
      })
    ).text();
    expect(/<description>\s*<\/description>/.test(body), "pusty opis kanału").toBe(false);
  });
});

describe("moduł 07: kanał programu - zapasy tytułu i opisu między językami", () => {
  // Program wypełniony tylko w jednym języku jest normalnym stanem redakcji
  // (tłumaczenie wchodzi później). Kanał w drugim języku nie może z tego
  // powodu wyjść bez tytułu - czytnik pokazałby wtedy kanał bez nazwy, a
  // katalog uznałby metadane za niekompletne.
  async function showFeed(params = { show: "rozmowy-o-europie" }): Promise<string> {
    return (await surfaceGet("../podcasts.$show.rss[.]xml", params)).text();
  }

  it("kanał PL programu bez tytułu PL spada na tytuł EN", async () => {
    state.show = { ...podcastShow()!, title_pl: "" };
    expect(await showFeed()).toContain("Talking Europe");
  });

  it("kanał EN programu bez tytułu EN spada na tytuł PL", async () => {
    state.requestUrl = "https://neweuropeanstrategies.com/en/podcasts/rozmowy-o-europie/rss.xml";
    state.show = { ...podcastShow()!, title_en: "" };
    expect(await showFeed()).toContain("Rozmowy o Europie");
  });

  it("program BEZ ŻADNEGO tytułu spada na slug, nie na pusty <title>", async () => {
    state.show = { ...podcastShow()!, title_pl: "", title_en: "" };
    const body = await showFeed();
    expect(body).toContain("rozmowy-o-europie");
    expect(/<title>\s*<\/title>/.test(body), "pusty tytuł kanału").toBe(false);
  });

  it("kanał EN programu bez opisu EN spada na opis PL", async () => {
    state.requestUrl = "https://neweuropeanstrategies.com/en/podcasts/rozmowy-o-europie/rss.xml";
    state.show = { ...podcastShow()!, description_en: "" };
    expect(await showFeed()).toContain("Cykl rozmów o polityce europejskiej.");
  });

  it("odcinek programu bez tytułu w języku kanału spada na drugi język", async () => {
    state.showEpisodes = [podcastRow({ title_pl: "", show_id: "show-1" })];
    expect(await showFeed()).toContain("Talking Europe, episode one");
  });

  it("odcinek programu bez ŻADNEGO opisu nie wywala kanału", async () => {
    state.showEpisodes = [podcastRow({ excerpt_pl: null, excerpt_en: null, show_id: "show-1" })];
    const body = await showFeed();
    expect(xmlIsWellFormed(body), "kanał musi zostać domknięty").toBe(true);
    expect(body).toContain("<item>");
  });
});

// ---------------------------------------------------------------------------
// 5. JEDEN KONTRAKT DLA KAŻDEJ POWIERZCHNI Z REJESTRU (`MACHINE_SURFACES`)
//
// PO CO TA MACIERZ. Bloki wyżej wyrosły POWIERZCHNIA PO POWIERZCHNI i właśnie
// dlatego przepuściły rozjazd: `/llms.txt` jako jedyna powierzchnia adresowana
// samym hostem nie miała członu `crawlerDegradeIsSafe` (404 na hoście podglądu
// i przy nieosiągalnym katalogu domen), a zdegradowany indeks sitemapy dostawał
// `stale-while-revalidate` mapy pełnej. Oba braki były widoczne dopiero przy
// czytaniu tras obok siebie. Ta macierz czyta je obok siebie z definicji:
// KAŻDA powierzchnia przechodzi TE SAME stany i dostaje TE SAME asercje.
//
// KONTRAKT TRÓJDROŻNY (+ awaria warstwy danych):
//   * tenant          -> 200, dokument domknięty, TTL pełny, gdy ma treść;
//   * tenant + pustka -> 200, dokument domknięty, TTL ZDEGRADOWANY (czytnik
//                        `resilient` oddał `[]` - jedyny ślad awarii w trasie);
//   * degradacja      -> 200, dokument domknięty, TTL ZDEGRADOWANY, ZERO treści
//                        tenanta (host podglądu / pusty-nieosiągalny katalog);
//   * fail-closed     -> 404 „Unknown host" (realna obca domena przy
//                        zasiedlonym katalogu);
//   * czytnik rzuca   -> odrzucenie (framework robi 500) - nigdy ucięty dokument.
//
// ANTYDRYF. Pierwszy test bloku dowodzi, że KAŻDY wpis rejestru jest albo
// w macierzy, albo na liście wyjątków z uzasadnieniem. Dopisanie nowej
// powierzchni do `MACHINE_SURFACES` bez dopisania jej tutaj nie przejdzie CI -
// to ten sam mechanizm, którym `machineSurfaces.contract.test.ts` pilnuje
// odkrywalności, tylko dla zachowania przy awarii.
// ---------------------------------------------------------------------------

interface HostSurfaceRow {
  /** Ścieżka z rejestru `MACHINE_SURFACES`. */
  path: string;
  /** Moduł trasy względem tego pliku. */
  modulePath: string;
  kind: "xml" | "text";
  /** Wypełnia czytniki tak, żeby dokument był PEŁNY (ma treść). */
  fill: () => void;
  /** Zeruje czytniki tak, jak robi to `resilient` przy awarii bazy. */
  empty: () => void;
  /** Wstrzykuje awarię HIPOTETYCZNĄ („gdyby ktoś zdjął `resilient`"). */
  fail: (mode: "throw" | "pgError") => void;
  /** Tabela w komunikacie wstrzykniętego błędu PostgREST. */
  table: string;
  /**
   * Fragment treści tenanta, który NIE może wyjść bez tenanta. `null` tam,
   * gdzie szczelność mieszka w kolektorze, nie w trasie (patrz test niżej).
   */
  leakMarker: string | null;
  /** TTL pełny tej powierzchni - wyjątki od `FULL_FEED_CACHE` są nazwane. */
  fullCache: string;
  /**
   * Powierzchnia, dla której PUSTY dokument byłby niepoprawny względem
   * schematu (news-sitemap: `urlset` wymaga co najmniej jednego `url`). Pustka
   * to wtedy 404 z TTL odpowiedzi zdegradowanej, nie 200 z pustym dokumentem.
   */
  emptyIsAbsent?: { body: string };
}

const LLMS_FULL_CACHE =
  "public, max-age=0, s-maxage=60, stale-while-revalidate=1800, must-revalidate";
const SITEMAP_FULL_CACHE =
  "public, max-age=0, s-maxage=60, stale-while-revalidate=1800, must-revalidate";

/** Kategoria z treścią - wspólna dla wierszy, które czytają sekcje. */
const CATEGORY_ROW: CategoryRowStub = {
  slug: "analizy",
  kind: "category",
  name_pl: "Analizy",
  name_en: "Analyses",
  description_pl: "Komentarze ekspertów.",
  description_en: "Expert commentary.",
  published_post_count: 2,
};

const HOST_SURFACE_MATRIX: readonly HostSurfaceRow[] = [
  {
    path: "/rss.xml",
    modulePath: "../rss[.]xml",
    kind: "xml",
    fill: () => {
      state.posts = [feedPost()];
    },
    empty: () => {
      state.posts = [];
    },
    fail: (mode) => {
      state.postsFailure = mode;
    },
    table: "posts",
    leakMarker: "Pierwsza analiza",
    fullCache: FULL_FEED_CACHE,
  },
  {
    path: "/news-sitemap.xml",
    modulePath: "../news-sitemap[.]xml",
    kind: "xml",
    // Wpis MUSI wpaść w 48-godzinne okno Google News od zegara testu.
    fill: () => {
      state.posts = [feedPost({ published_at: "2026-02-03T08:00:00Z" })];
    },
    empty: () => {
      state.posts = [];
    },
    fail: (mode) => {
      state.postsFailure = mode;
    },
    table: "posts",
    leakMarker: "Pierwsza analiza",
    fullCache: "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
    // 2026-10-10: pusty <urlset> to błąd GSC „Brak tagu XML: url".
    emptyIsAbsent: { body: "No news articles" },
  },
  {
    path: "/llms.txt",
    modulePath: "../llms[.]txt",
    kind: "text",
    fill: () => {
      state.posts = [feedPost()];
      state.categories = [CATEGORY_ROW];
    },
    empty: () => {
      state.posts = [];
      state.categories = [];
    },
    fail: (mode) => {
      state.postsFailure = mode;
    },
    table: "posts",
    leakMarker: "Pierwsza analiza",
    fullCache: LLMS_FULL_CACHE,
  },
  {
    path: "/sitemap.xml",
    modulePath: "../sitemap[.]xml",
    kind: "xml",
    fill: () => {
      state.allSections = new Map([
        ["core", [{ loc: "https://neweuropeanstrategies.com/" }]],
        ["posts", [{ loc: "https://neweuropeanstrategies.com/analizy/pierwsza-analiza" }]],
      ]);
    },
    empty: () => {
      state.allSections = new Map([["core", [{ loc: "https://neweuropeanstrategies.com/" }]]]);
    },
    fail: (mode) => {
      state.sectionsFailure = mode;
    },
    table: "posts",
    // Szczelność indeksu mieszka w `collectAllSitemapSections` (bez tenanta
    // oddaje sam szkielet) - atrapa tego nie odtwarza, więc dowodzimy
    // ARGUMENTU, z jakim trasa woła kolektor (osobny test niżej).
    leakMarker: null,
    fullCache: SITEMAP_FULL_CACHE,
  },
  {
    path: "/podcast/rss.xml",
    modulePath: "../podcast.rss[.]xml",
    kind: "xml",
    fill: () => {
      state.podcasts = [podcastRow()];
    },
    empty: () => {
      state.podcasts = [];
    },
    fail: (mode) => {
      state.podcastsFailure = mode;
    },
    table: "podcasts",
    leakMarker: "Rozmowy o Europie, odcinek pierwszy",
    fullCache: FULL_FEED_CACHE,
  },
  {
    path: "/tracker/rss.xml",
    modulePath: "../tracker.rss[.]xml",
    kind: "xml",
    fill: () => {
      state.trackerSources = trackerSources();
    },
    empty: () => {
      state.trackerSources = { items: [], updates: [] };
    },
    fail: (mode) => {
      state.trackerFailure = mode;
    },
    table: "tracker_items",
    leakMarker: "Akt o usługach cyfrowych",
    fullCache: FULL_FEED_CACHE,
  },
  {
    path: "/live/rss.xml",
    modulePath: "../live_.rss[.]xml",
    kind: "xml",
    fill: () => {
      state.liveEntries = [liveEntry()];
    },
    empty: () => {
      state.liveEntries = [];
    },
    fail: (mode) => {
      state.liveFailure = mode;
    },
    table: "live_blog_entries",
    leakMarker: "Pierwszy wpis relacji",
    fullCache: FULL_LIVE_CACHE,
  },
];

/**
 * Wpisy rejestru, które ŚWIADOMIE nie przechodzą przez macierz - każdy
 * z powodem. Lista jest zamknięta: test antydryfu wymaga, żeby suma macierzy
 * i wyjątków była DOKŁADNIE rejestrem.
 */
const HOST_SURFACE_EXEMPT: Readonly<Record<string, string>> = {
  "/sitemap-index.xml":
    "alias 301 na /sitemap.xml - nie czyta tenanta ani danych (blok „alias indeksu” wyżej)",
  "/sitemap": "strona HTML renderowana przez SSR komponentu, nie handler powierzchni crawlera",
  "/robots.txt":
    "własny kontrakt: fail-closed to `Disallow: /`, nie 404, a niepewność katalogu to " +
    "`volatile` bez cache - `lib/server/__tests__/robotsRequest.test.ts`; tutaj tylko " +
    "parytet polityki AI z llms.txt (blok „jedna polityka AI na jednym hoście”)",
};

/** Feedy per element (rejestr `PER_ITEM_FEED_ROUTE_FILES`) - kontrakt sluga. */
const SLUG_SURFACE_MATRIX = [
  ["category.$slug.rss[.]xml.ts", "../category.$slug.rss[.]xml", { slug: "polityka-cyfrowa" }],
  ["tag.$slug.rss[.]xml.ts", "../tag.$slug.rss[.]xml", { slug: "polityka-cyfrowa" }],
  ["programs.$slug.rss[.]xml.ts", "../programs.$slug.rss[.]xml", { slug: "polityka-cyfrowa" }],
  ["podcasts.$show.rss[.]xml.ts", "../podcasts.$show.rss[.]xml", { show: "rozmowy-o-europie" }],
] as const satisfies ReadonlyArray<readonly [string, string, Record<string, string>]>;

const SLUG_SURFACE_EXEMPT: Readonly<Record<string, string>> = {
  "sitemaps.$section.ts":
    "shard ma stan zdegradowany TYLKO dla sekcji `core` - własny blok kontraktu shardów wyżej",
  "feed.ts": "alias 301 na /rss.xml - nie czyta tenanta ani danych",
};

describe("macierz powierzchni maszynowych - antydryf rejestru", () => {
  it("KAŻDA powierzchnia z MACHINE_SURFACES jest w macierzy albo ma nazwany wyjątek", async () => {
    // Import PRAWDZIWEGO rejestru (nie atrapy) - to on jest źródłem prawdy.
    const { MACHINE_SURFACES } = await import("@/lib/seo/machineSurfaces");
    const covered = new Set([
      ...HOST_SURFACE_MATRIX.map((row) => row.path),
      ...Object.keys(HOST_SURFACE_EXEMPT),
    ]);
    const registered = MACHINE_SURFACES.map((surface) => surface.path);
    expect(
      registered.filter((path) => !covered.has(path)),
      "nowa powierzchnia w MACHINE_SURFACES musi trafić do HOST_SURFACE_MATRIX " +
        "(albo do HOST_SURFACE_EXEMPT z uzasadnieniem)",
    ).toEqual([]);
    expect(
      [...covered].filter((path) => !registered.includes(path)),
      "macierz nie może opisywać powierzchni, której nie ma w rejestrze",
    ).toEqual([]);
  });

  it("KAŻDY feed per element jest w macierzy sluga albo ma nazwany wyjątek", async () => {
    const { PER_ITEM_FEED_ROUTE_FILES } = await import("@/lib/seo/machineSurfaces");
    const covered = new Set([
      ...SLUG_SURFACE_MATRIX.map(([file]) => file),
      ...Object.keys(SLUG_SURFACE_EXEMPT),
    ]);
    expect(PER_ITEM_FEED_ROUTE_FILES.filter((file) => !covered.has(file))).toEqual([]);
    expect([...covered].filter((file) => !PER_ITEM_FEED_ROUTE_FILES.includes(file))).toEqual([]);
  });
});

describe.each(HOST_SURFACE_MATRIX)("macierz: $path (adresowana hostem)", (row) => {
  async function get(): Promise<Response> {
    return surfaceGet(row.modulePath);
  }

  it("tenant z treścią -> 200, dokument domknięty, TTL PEŁNY tej powierzchni", async () => {
    row.fill();
    const res = await get();
    expect(res.status).toBe(200);
    const cc = res.headers.get("cache-control");
    await assertNeverTruncated(res, row.kind);
    expect(cc, "dokument pełny zachowuje swój TTL").toBe(row.fullCache);
  });

  it("tenant, ale czytnik zdegradował do pustki -> 200, domknięty, TTL ZDEGRADOWANY", async () => {
    row.empty();
    const res = await get();
    const cc = res.headers.get("cache-control");
    if (row.emptyIsAbsent) {
      expect(res.status, "pusty dokument byłby niepoprawny - pliku nie ma").toBe(404);
      expect(await res.text()).toBe(row.emptyIsAbsent.body);
      expect(cc, "brak pliku nie może dostać TTL pełnego ani SWR").toBe(EMPTY_FEED_CACHE);
      return;
    }
    expect(res.status).toBe(200);
    await assertNeverTruncated(res, row.kind);
    expect(cc, "pustka nie może dostać TTL pełnego ani SWR").toBe(EMPTY_FEED_CACHE);
  });

  it("degradacja (brak tenanta, bezpieczna) -> 200, domknięty, TTL ZDEGRADOWANY, zero treści", async () => {
    row.fill();
    state.tenantId = null;
    state.degradeSafe = true;
    const res = await get();
    if (row.emptyIsAbsent) {
      // Bez tenanta nie ma artykułów, więc nie ma poprawnego dokumentu - ale
      // to wciąż degradacja (404 z krótkim TTL), nie fail-closed „Unknown host".
      expect(res.status).toBe(404);
      expect(await res.text(), "degradacja to NIE fail-closed").toBe(row.emptyIsAbsent.body);
      expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
      return;
    }
    expect(res.status, "degradacja to NIE fail-closed").toBe(200);
    const cc = res.headers.get("cache-control");
    const body = await assertNeverTruncated(res, row.kind);
    expect(cc, "dokument zdegradowany nie może dostać TTL pełnego ani SWR").toBe(EMPTY_FEED_CACHE);
    if (row.leakMarker) {
      expect(body, "bez tenanta trasa nie może wypuścić treści").not.toContain(row.leakMarker);
    }
  });

  it("fail-closed (obca domena, zasiedlony katalog) -> 404 Unknown host", async () => {
    row.fill();
    state.tenantId = null;
    state.degradeSafe = false;
    const res = await get();
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Unknown host");
  });

  it.each(["throw", "pgError"] as const)(
    "czytnik rzuca (%s) -> odrzucenie, nigdy ucięty dokument",
    async (mode) => {
      row.fill();
      row.fail(mode);
      await expectRejectsWithInjectedFailure(get, mode, row.table);
    },
  );
});

describe.each(SLUG_SURFACE_MATRIX)(
  "macierz: %s (adresowana slugiem)",
  (_file, modulePath, params) => {
    it("tenant -> 200 i domknięty kanał", async () => {
      const res = await surfaceGet(modulePath, params);
      expect(res.status).toBe(200);
      await assertNeverTruncated(res, "xml");
    });

    it("degradacja bez tenanta -> 404: bez tenanta nie ma czego znaleźć po slugu", async () => {
      state.tenantId = null;
      state.degradeSafe = true;
      const res = await surfaceGet(modulePath, params);
      expect(res.status).toBe(404);
    });

    it("fail-closed -> 404 Unknown host", async () => {
      state.tenantId = null;
      state.degradeSafe = false;
      const res = await surfaceGet(modulePath, params);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("Unknown host");
    });
  },
);

describe("indeks sitemapy - CZĘŚCIOWA awaria sekcji dostaje TTL zdegradowany", () => {
  // KONSEKWENCJA, której ten blok pilnuje. `collectAllSitemapSections` łapie
  // wyjątek sekcji i oddaje dla niej `[]`, żeby awaria jednej tabeli nie
  // zabrała adresów pozostałym. Do 2026-10 trasa nie odróżniała takiej pustki
  // od sekcji legalnie pustej: indeks bez CAŁEJ sekcji (np. wpisów) dostawał
  // TTL pełny ze `stale-while-revalidate=1800`, więc brzeg podawał go jeszcze
  // pół godziny po powrocie bazy, a crawler w tym czasie nie widział żadnego
  // shardu wpisów. Teraz kolektor oddaje listę `failedSections`, a trasa
  // podaje na jej podstawie krótki TTL - zdrowe sekcje zostają w indeksie.
  //
  // KOLEJNOŚĆ W PLIKU MA ZNACZENIE: blok „szczelność indeksu" niżej robi
  // `vi.doUnmock("@/lib/server/sitemapEntries.server")`, po którym trasa
  // importuje PRAWDZIWY kolektor - ten blok musi więc stać przed nim.
  const ORIGIN = "https://neweuropeanstrategies.com";
  const healthySections = () =>
    new Map([
      ["core", [{ loc: `${ORIGIN}/` }]],
      ["posts", [{ loc: `${ORIGIN}/analizy/pierwsza-analiza` }]],
      ["taxonomy", [{ loc: `${ORIGIN}/category/analizy` }]],
      ["podcasts", []],
    ]);

  async function index(): Promise<{ res: Response; body: string }> {
    const res = await surfaceGet("../sitemap[.]xml");
    const body = await assertNeverTruncated(res, "xml");
    return { res, body };
  }

  it("jedna sekcja rzuciła -> TTL zdegradowany, dokument domknięty, zdrowe sekcje ogłoszone", async () => {
    state.allSections = healthySections();
    state.failedSections = ["podcasts"];
    const { res, body } = await index();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
    expect(body).toContain(`<loc>${ORIGIN}/sitemaps/posts.xml</loc>`);
    expect(body).toContain(`<loc>${ORIGIN}/sitemaps/taxonomy.xml</loc>`);
    expect(body).toContain(`<loc>${ORIGIN}/sitemaps/core.xml</loc>`);
    expect(body, "sekcja po awarii nie ma shardu do ogłoszenia").not.toContain("podcasts");
  });

  it("kontrola dodatnia: te same sekcje BEZ awarii -> TTL pełny", async () => {
    // Sekcja legalnie pusta (`podcasts: []`) nie jest awarią - inaczej każdy
    // tenant bez podcastów dostawałby TTL zdegradowany i jedno zapytanie
    // o całą mapę na minutę.
    state.allSections = healthySections();
    state.failedSections = [];
    const { res } = await index();
    expect(res.headers.get("cache-control")).toBe(SITEMAP_FULL_CACHE);
  });

  it("awaria odczytu ustawień news-sitemap -> TTL zdegradowany, indeks bez wpisu news", async () => {
    state.allSections = healthySections();
    state.settingsFailure = "throw";
    const { res, body } = await index();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
    expect(body).not.toContain("news-sitemap.xml");
    expect(body).toContain(`<loc>${ORIGIN}/sitemaps/posts.xml</loc>`);
  });

  it("kontrola dodatnia: ustawienia doszły i jest artykuł -> wpis news-sitemap z lastmod, TTL pełny", async () => {
    state.allSections = healthySections();
    state.posts = [feedPost({ published_at: "2026-02-03T08:00:00Z" })];
    const { res, body } = await index();
    expect(body).toContain(
      `<loc>${ORIGIN}/news-sitemap.xml</loc>\n    <lastmod>2026-02-03T08:00:00Z</lastmod>`,
    );
    expect(res.headers.get("cache-control")).toBe(SITEMAP_FULL_CACHE);
  });

  it("news-sitemap bez żadnego artykułu NIE jest ogłaszana w indeksie - NAPRAWIONE 2026-10-10", async () => {
    // KONSEKWENCJA. Indeks ogłaszał plik na samą flagę `news_sitemap_enabled`,
    // a plik wychodził pustym <urlset> - Search Console pobierał go Z INDEKSU
    // i raportował „Brak tagu XML: url". Indeks liczy teraz ten sam plan co
    // trasa pliku i nie ogłasza pliku, którego nie ma.
    state.allSections = healthySections();
    state.posts = [];
    const { res, body } = await index();
    expect(body).not.toContain("news-sitemap.xml");
    expect(res.headers.get("cache-control")).toBe(SITEMAP_FULL_CACHE);
  });

  it("news-sitemap z samą kotwicą (okno 48 h puste) zostaje w indeksie", async () => {
    state.allSections = healthySections();
    state.posts = [feedPost({ published_at: "2026-01-20T08:00:00Z" })];
    const { body } = await index();
    expect(body).toContain(`<loc>${ORIGIN}/news-sitemap.xml</loc>`);
    expect(body).toContain("<lastmod>2026-01-20T08:00:00Z</lastmod>");
  });
});

describe("macierz: szczelność indeksu sitemapy w trybie degradacji", () => {
  it("bez tenanta trasa woła kolektor sekcji z tenantId=null - nie z tenantem domyślnym", async () => {
    // Uzupełnienie wiersza `/sitemap.xml` z `leakMarker: null`: szczelność
    // zapewnia `collectAllSitemapSections`, który bez tenanta oddaje sam
    // szkielet. Trasa musi więc przekazać mu `null` - i to jest dowodzone tu.
    const calls: Array<string | null> = [];
    vi.doMock("@/lib/server/sitemapEntries.server", () => ({
      collectAllSitemapSections: (_admin: unknown, tenantId: string | null) => {
        calls.push(tenantId);
        return Promise.resolve({ sections: new Map(), failedSections: [] });
      },
      collectSitemapSection: () => Promise.resolve([]),
      coreSitemapEntries: (origin: string) => [{ loc: `${origin}/` }],
      SITEMAP_SECTION_BUDGET_MS: 6_000,
    }));
    vi.resetModules();
    state.tenantId = null;
    state.degradeSafe = true;
    const { Route } = await import("../sitemap[.]xml");
    const res = await routeServerHandlers(Route).GET!({});
    expect(res.status).toBe(200);
    expect(calls).toEqual([null]);
    vi.doUnmock("@/lib/server/sitemapEntries.server");
    vi.resetModules();
  });
});

describe("nazwa serwisu z ustawień SEO na powierzchniach maszynowych", () => {
  // Release 11 uczynił nazwę serwisu redakcyjną (`site_name` z
  // /admin/seo/homepage) - zasila `og:site_name`, `WebSite.name` i blok
  // warunków robots.txt. Powierzchnie maszynowe, które i tak pobierają
  // ustawienia SEO, biorą ją z tego samego pola (bez dodatkowego odczytu);
  // stała marki zostaje wyłącznie zapasem.
  it("/llms.txt nazywa serwis polem `site_name` w nagłówku i w warunku cytowania", async () => {
    state.settings = { site_name: "Redakcja Testowa" };
    const body = await (await surfaceGet("../llms[.]txt")).text();
    expect(body.startsWith("# Redakcja Testowa\n")).toBe(true);
    expect(body).toContain('MUST name "Redakcja Testowa" as the source');
    expect(body).not.toContain("New European Strategies");
  });

  it("/llms.txt bez `site_name` (albo z samymi spacjami) spada na stałą marki", async () => {
    state.settings = { site_name: "   " };
    const body = await (await surfaceGet("../llms[.]txt")).text();
    expect(body.startsWith("# New European Strategies\n")).toBe(true);
  });

  it("/rss.xml podpisuje copyright polem `site_name`", async () => {
    state.settings = { site_name: "Redakcja Testowa" };
    const body = await (await surfaceGet("../rss[.]xml")).text();
    expect(body).toContain("<copyright>© 2026 Redakcja Testowa</copyright>");
  });

  it("/live/rss.xml nazywa kanał i copyright polem `site_name`", async () => {
    state.settings = { site_name: "Redakcja Testowa" };
    const body = await (await surfaceGet("../live_.rss[.]xml")).text();
    expect(body).toContain("<title>Relacje na żywo - Redakcja Testowa</title>");
    expect(body).toContain("<copyright>© 2026 Redakcja Testowa</copyright>");
  });

  it("kontrola negatywna: bez `site_name` kanały zostają przy stałej marki", async () => {
    const rss = await (await surfaceGet("../rss[.]xml")).text();
    const live = await (await surfaceGet("../live_.rss[.]xml")).text();
    expect(rss).toContain("<copyright>© 2026 New European Strategies</copyright>");
    expect(live).toContain("<title>Relacje na żywo - New European Strategies</title>");
  });
});

describe("llms.txt - przewodnik NIEPEŁNY dostaje TTL zdegradowany", () => {
  // Przewodnik bez artykułów ALBO bez sekcji to ślad częściowej awarii
  // (`resilient` w jednym z dwóch czytników oddał `[]`) - brzeg nie może go
  // podawać jako stale przez pół godziny.
  it("artykuły są, sekcji brak -> TTL zdegradowany", async () => {
    state.posts = [feedPost()];
    state.categories = [];
    const res = await surfaceGet("../llms[.]txt");
    expect(await res.clone().text()).toContain("Pierwsza analiza");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("sekcje są, artykułów brak -> TTL zdegradowany", async () => {
    state.posts = [];
    state.categories = [CATEGORY_ROW];
    const res = await surfaceGet("../llms[.]txt");
    expect(await res.clone().text()).toContain("## Sekcje / Sections");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });

  it("wpis BEZ tytułu w żadnym języku nie liczy się jako artykuł przewodnika", async () => {
    // Licznik bierze to, co przewodnik faktycznie WYEMITOWAŁ (filtr tytułu),
    // a nie surowy wynik czytnika - inaczej dokument bez artykułów dostałby
    // TTL pełny.
    state.posts = [feedPost({ title_pl: "", title_en: "" })];
    state.categories = [CATEGORY_ROW];
    const res = await surfaceGet("../llms[.]txt");
    expect(await res.clone().text()).not.toContain("## Najnowsze artykuły");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
  });
});

describe("llms.txt - degradacja tylko tam, gdzie przewodnik jest jednoznaczny", () => {
  // Zastrzeżenie przeglądu rundy 1. `crawlerDegradeIsSafe` przy pustym albo
  // nieosiągalnym katalogu domen (timeout bazy na zimnym izolacie) zwraca
  // true dla KAŻDEGO hosta. Przewodnik zdegradowany na domenie drugiego
  // tenanta nazywałby źródłem markę domyślną, choć robots.txt tego hosta
  // w tym samym stanie daje `Disallow: /` - dwie sprzeczne polityki. A bez
  // tenanta trasa nie zna ustawień redakcji, więc blok „DOZWOLONE / PERMITTED"
  // byłby zgodą, której redakcja mogła nie wydać (np. wyłączyła llms.txt).
  beforeEach(() => {
    state.tenantId = null;
    state.degradeSafe = true;
  });

  it("host spoza marki i podglądu przy nieosiągalnym katalogu -> 404, nie przewodnik marki", async () => {
    state.host = "tenant2.example";
    state.requestUrl = "https://tenant2.example/llms.txt";
    state.requestHeaders = { host: "tenant2.example" };
    const res = await surfaceGet("../llms[.]txt");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Unknown host");
  });

  it("brak zaufanego hosta przy nieosiągalnym katalogu -> 404", async () => {
    state.host = null;
    const res = await surfaceGet("../llms[.]txt");
    expect(res.status).toBe(404);
  });

  it("host podglądu/lokalny -> 200 na originie KANONICZNYM", async () => {
    state.host = "localhost";
    state.requestUrl = "http://localhost/llms.txt";
    state.requestHeaders = { host: "localhost" };
    const res = await surfaceGet("../llms[.]txt");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("https://neweuropeanstrategies.com/robots.txt");
    expect(body).not.toContain("localhost");
  });

  it("przewodnik zdegradowany NIE udziela zgody - nawet gdy redakcja wyłączyła llms.txt", async () => {
    // Atrapa ma `llms_txt_enabled: false`, ale bez tenanta trasa ustawień NIE
    // czyta (nie wie, czyje są) - dlatego zgoda nie może wyjść w żadnym
    // języku. Zostaje odesłanie do robots.txt jako wiążącej polityki.
    state.settings = { llms_txt_enabled: false, site_name: "Redakcja Innego Tenanta" };
    const res = await surfaceGet("../llms[.]txt");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain("DOZWOLONE");
    expect(body).not.toContain("PERMITTED");
    expect(body).not.toContain("Redakcja Innego Tenanta");
    expect(body).toContain(LLMS_TXT_USAGE_TERMS_LABEL);
    expect(body).toContain("Ten dokument nie udziela zgody na wykorzystanie treści");
    expect(body).toContain("This document grants no permission to reuse content");
    expect(body).toContain(
      "Wiążąca polityka maszynowa: https://neweuropeanstrategies.com/robots.txt",
    );
    expect(body.endsWith("\n"), "dokument tekstowy kończy się znakiem nowej linii").toBe(true);
  });

  it("kontrola dodatnia: przewodnik TENANTA zachowuje zgodę z warunkiem cytowania", async () => {
    state.tenantId = "t-1";
    state.degradeSafe = false;
    const body = await (await surfaceGet("../llms[.]txt")).text();
    expect(body).toContain("DOZWOLONE");
    expect(body).toContain("PERMITTED");
    expect(body).not.toContain("Ten dokument nie udziela zgody");
  });
});

describe("llms.txt i robots.txt - jedna polityka AI na jednym hoście", () => {
  // Defekt audytu wydania 11: blok warunków llms.txt deklarował zgodę
  // („DOZWOLONE / PERMITTED") BEZWARUNKOWO - trasa sprawdzała wyłącznie
  // `llms_txt_enabled`, a `LlmsTxtInput` nie miał żadnego pola polityki AI.
  // Przy wyłączonych crawlerach wyszukiwawczych AI llms.txt udzielał więc
  // zgody, której robots.txt TEGO SAMEGO hosta odmawiał (`ai-input=no`,
  // `Disallow: /` dla botów AI). Oba pliki idą tu przez PRAWDZIWE handlery tras
  // na jednym stanie ustawień - parytet jest dowodzony na bajtach odpowiedzi,
  // nie na builderach.
  async function bothSurfaces(): Promise<{ llms: Response; robots: string }> {
    const llms = await surfaceGet("../llms[.]txt");
    const robots = await (await surfaceGet("../robots[.]txt")).text();
    return { llms, robots };
  }

  /**
   * WSZYSTKIE linie Content-Signal pliku - grupa `*` i grupy per agent. Bot
   * stosuje wyłącznie grupę ze swoją nazwą, więc sprzeczny sygnał w grupie
   * GPTBota jest dla GPTBota JEDYNĄ polityką; pierwsza linia nie wystarcza.
   */
  function allSignals(robots: string): Array<{ aiInput: string; aiTrain: string }> {
    return Array.from(
      robots.matchAll(/^Content-Signal: search=yes, ai-input=(yes|no), ai-train=(yes|no)$/gm),
      (m) => ({ aiInput: m[1], aiTrain: m[2] }),
    );
  }

  /** Content-Signal grupy `*` - pierwsza dyrektywa w pliku (grupy AI są niżej). */
  function wildcardSignal(robots: string): { aiInput: string; aiTrain: string } {
    const match = robots.match(
      /^Content-Signal: search=yes, ai-input=(yes|no), ai-train=(yes|no)$/m,
    );
    expect(match, "robots.txt kanonicznego hosta niesie Content-Signal").not.toBeNull();
    return { aiInput: match![1], aiTrain: match![2] };
  }

  it("crawlery wyszukiwawcze AI wyłączone -> llms.txt NIE udziela zgody na cytowanie w odpowiedziach AI", async () => {
    state.settings = { ai_search_crawlers_allowed: false };
    const { llms, robots } = await bothSurfaces();
    expect(robots).toContain("ai-input=no");
    expect(llms.status).toBe(200);
    const body = await llms.text();
    expect(body).not.toContain("PERMITTED on one condition");
    expect(body).not.toContain("DOZWOLONE pod jednym warunkiem");
    expect(body).toContain("PROHIBITED");
    expect(body).toContain("ZABRONIONE");
    expect(body).toContain("Content-Signal: ai-input=no");
    // Zaproszenie do cytowania kanonicznych adresów przeczyłoby zakazowi.
    expect(body).not.toContain("Cite the canonical article URLs");
  });

  it("cytowanie wyłączone, trening dozwolony -> grupa crawlerów treningowych też mówi ai-input=no", async () => {
    // Defekt bliźniaczy: grupa GPTBota/CCBota miała stałe `ai-input=yes`, więc
    // przy zakazie cytowania robots.txt dawał botom treningowym zgodę, której
    // odmawiały grupa `*` i llms.txt.
    state.settings = { ai_search_crawlers_allowed: false, ai_training_crawlers_allowed: true };
    const { llms, robots } = await bothSurfaces();
    const gptBotGroup = robots.slice(robots.indexOf("User-agent: GPTBot"));
    expect(gptBotGroup).toContain("Content-Signal: search=yes, ai-input=no, ai-train=yes");
    expect(robots).not.toMatch(/ai-input=yes/);
    const body = await llms.text();
    expect(body).toContain("PROHIBITED");
    expect(body).toContain("Training models on this content is permitted");
  });

  it("crawlery treningowe wyłączone -> llms.txt wymaga licencji, jak robots.txt", async () => {
    state.settings = { ai_training_crawlers_allowed: false };
    const { llms, robots } = await bothSurfaces();
    expect(robots).toContain("ai-train=no");
    const body = await llms.text();
    expect(body).toContain("requires a written licence");
    expect(body).not.toContain("Training models on this content is permitted");
    // Cytowanie nadal dozwolone - wyłączony był tylko trening.
    expect(body).toContain("PERMITTED on one condition");
  });

  const MATRIX = [true, false].flatMap((search) =>
    [true, false].flatMap((train) =>
      ["", "Redakcja Testowa"].map((siteName) => ({ search, train, siteName })),
    ),
  );

  it.each(MATRIX)(
    "parytet: wyszukiwawcze=$search, treningowe=$train, site_name=„$siteName”",
    async ({ search, train, siteName }) => {
      state.settings = {
        site_name: siteName,
        ai_search_crawlers_allowed: search,
        ai_training_crawlers_allowed: train,
      };
      const { llms, robots } = await bothSurfaces();
      const body = await llms.text();
      const signal = wildcardSignal(robots);
      expect(signal).toEqual({ aiInput: search ? "yes" : "no", aiTrain: train ? "yes" : "no" });
      // Każda grupa per agent mówi to samo co grupa `*` - inaczej llms.txt
      // zgadzałby się z jedną grupą, a przeczył tej, którą bot faktycznie stosuje.
      const signals = allSignals(robots);
      expect(signals.length).toBeGreaterThanOrEqual(1 + Number(search) + Number(train));
      for (const line of signals) expect(line).toEqual(signal);

      // Jedna nazwa źródła: nagłówek llms.txt, warunek llms.txt i warunek robots.txt.
      const robotsName = robots.match(/must name "([^"]+)" as the source/)?.[1];
      const expectedName = siteName || "New European Strategies";
      expect(robotsName).toBe(expectedName);
      expect(body.startsWith(`# ${expectedName}\n`)).toBe(true);
      const quotedNames = new Set(Array.from(body.matchAll(/"([^"]+)"/g), (m) => m[1]));
      expect([...quotedNames]).toEqual([expectedName]);

      // Zgoda na cytowanie w llms.txt ⇔ `ai-input=yes` w robots.txt.
      expect(body.includes("PERMITTED on one condition")).toBe(signal.aiInput === "yes");
      expect(body.includes("PROHIBITED")).toBe(signal.aiInput === "no");
      // Zgoda na trening w llms.txt ⇔ `ai-train=yes` w robots.txt.
      expect(body.includes("Training models on this content is permitted")).toBe(
        signal.aiTrain === "yes",
      );
      expect(body.includes("requires a written licence")).toBe(signal.aiTrain === "no");
      // robots.txt sam ze sobą też musi się zgadzać: zdanie „AI assistants MAY
      // ... quote" przy `ai-input=no` było drugą, wewnętrzną sprzecznością.
      expect(robots.includes("AI assistants MAY crawl, index and quote")).toBe(
        signal.aiInput === "yes",
      );
    },
  );

  it("llms.txt wyłączony -> robots.txt nie wskazuje go jako pełnych warunków (404)", async () => {
    state.settings = { llms_txt_enabled: false };
    const { llms, robots } = await bothSurfaces();
    expect(llms.status).toBe(404);
    expect(robots).not.toContain("/llms.txt");
    // Warunek cytowania zostaje w robots.txt - odpada tylko martwy odnośnik.
    expect(robots).toContain('must name "New European Strategies" as the source');
  });

  it("kontrola dodatnia: domyślne ustawienia -> obie powierzchnie udzielają tej samej zgody", async () => {
    const { llms, robots } = await bothSurfaces();
    expect(wildcardSignal(robots)).toEqual({ aiInput: "yes", aiTrain: "yes" });
    expect(robots).toContain(
      "Full terms and a machine-readable index: https://neweuropeanstrategies.com/llms.txt",
    );
    const body = await llms.text();
    expect(body).toContain("PERMITTED on one condition");
    expect(body).toContain("Training models on this content is permitted");
    expect(body).toContain("Cite the canonical article URLs");
  });
});

// ---------------------------------------------------------------------------
// llms.txt ogłasza WYŁĄCZNIE zasoby, które w tej chwili odpowiadają treścią
// (2026-10 audyt powierzchni maszynowych na produkcji):
//   * news-sitemapa - ta sama decyzja co robots.txt i indeks sitemapy
//     (`newsSitemapAnnouncement`: przełącznik + `planNewsSitemap` != empty);
//     wcześniej robots.txt ogłaszał ją na samą flagę, a llms.txt zawsze,
//     choć tenant bez artykułu dostaje z pliku 404 „No news articles";
//   * kanały RSS - nie przy `rss_enabled: false` (każdy kanał to wtedy 404);
//   * kanały tematyczne (podcast, tracker, relacje) - nie wtedy, gdy są puste.
// ---------------------------------------------------------------------------
describe("llms.txt i robots.txt - jedna decyzja o news-sitemapie", () => {
  async function bothBodies(): Promise<{ llms: Response; robots: string }> {
    const llms = await surfaceGet("../llms[.]txt");
    const robots = await (await surfaceGet("../robots[.]txt")).text();
    return { llms, robots };
  }

  it("tenant bez żadnego artykułu: ani robots.txt, ani llms.txt nie ogłaszają pliku 404", async () => {
    state.posts = [];
    const news = await surfaceGet("../news-sitemap[.]xml");
    expect(news.status, "plik w tym stanie nie istnieje").toBe(404);
    const { llms, robots } = await bothBodies();
    expect(robots).not.toContain("news-sitemap.xml");
    expect(await llms.text()).not.toContain("news-sitemap.xml");
  });

  it("jest artykuł: obie powierzchnie ogłaszają plik, który odpowiada 200", async () => {
    state.posts = [feedPost({ published_at: "2026-02-03T08:00:00Z" })];
    expect((await surfaceGet("../news-sitemap[.]xml")).status).toBe(200);
    const { llms, robots } = await bothBodies();
    expect(robots).toContain("Sitemap: https://neweuropeanstrategies.com/news-sitemap.xml");
    expect(await llms.text()).toContain(
      "- [Google News sitemap](https://neweuropeanstrategies.com/news-sitemap.xml)",
    );
  });

  it("redakcja wyłączyła news-sitemapę: żadna z powierzchni jej nie ogłasza", async () => {
    state.settings = { news_sitemap_enabled: false };
    state.posts = [feedPost({ published_at: "2026-02-03T08:00:00Z" })];
    const { llms, robots } = await bothBodies();
    expect(robots).not.toContain("news-sitemap.xml");
    expect(await llms.text()).not.toContain("news-sitemap.xml");
  });

  it("awaria odczytu wpisów news-sitemapy: bez pozycji i z TTL zdegradowanym (nie utrwala braku)", async () => {
    state.posts = [feedPost()];
    state.categories = [CATEGORY_ROW];
    state.newsReadFailure = "throw";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const res = await surfaceGet("../llms[.]txt");
    const body = await res.text();
    expect(body).not.toContain("news-sitemap.xml");
    // Przewodnik ma artykuły i sekcje - TTL zdegradowany bierze się WYŁĄCZNIE
    // z niezapadłej decyzji o news-sitemapie.
    expect(body).toContain("Pierwsza analiza");
    expect(body).toContain("## Sekcje / Sections");
    expect(res.headers.get("cache-control")).toBe(EMPTY_FEED_CACHE);
    warn.mockRestore();
  });
});

describe("llms.txt - kanały RSS ogłaszane tylko wtedy, gdy odpowiadają treścią", () => {
  function resources(body: string): string {
    return body.slice(body.indexOf("## Zasoby maszynowe"));
  }

  it("`rss_enabled: false` -> żaden kanał RSS (każdy jest wtedy 404), mapy zostają", async () => {
    state.settings = { rss_enabled: false };
    state.posts = [feedPost()];
    expect((await surfaceGet("../rss[.]xml")).status).toBe(404);
    const block = resources(await (await surfaceGet("../llms[.]txt")).text());
    expect(block).not.toContain("rss.xml");
    expect(block).toContain("https://neweuropeanstrategies.com/sitemap.xml");
  });

  it("puste kanały tematyczne wypadają, kanał główny zostaje", async () => {
    state.posts = [feedPost()];
    state.podcasts = [];
    state.trackerSources = { items: [], updates: [] };
    state.liveEntries = [];
    const block = resources(await (await surfaceGet("../llms[.]txt")).text());
    expect(block).not.toContain("/podcast/rss.xml");
    expect(block).not.toContain("/tracker/rss.xml");
    expect(block).not.toContain("/live/rss.xml");
    expect(block).toContain("https://neweuropeanstrategies.com/rss.xml");
    expect(block).toContain("https://neweuropeanstrategies.com/en/rss.xml");
  });

  it("odcinek bez audio nie jest pozycją kanału podcastu", async () => {
    state.podcasts = [podcastRow({ audio_url: "" })];
    const block = resources(await (await surfaceGet("../llms[.]txt")).text());
    expect(block).not.toContain("/podcast/rss.xml");
  });

  it("relacja tylko po polsku: kanał PL zostaje, kanał EN (pusty) wypada", async () => {
    state.liveEntries = [liveEntry({ lang: "pl" })];
    const block = resources(await (await surfaceGet("../llms[.]txt")).text());
    expect(block).toContain("https://neweuropeanstrategies.com/live/rss.xml");
    expect(block).not.toContain("https://neweuropeanstrategies.com/en/live/rss.xml");
  });

  it("kontrola dodatnia: kanały z treścią są ogłaszane w obu językach", async () => {
    state.liveEntries = [liveEntry({ lang: "pl" }), liveEntry({ id: "entry-2", lang: "en" })];
    const block = resources(await (await surfaceGet("../llms[.]txt")).text());
    for (const path of ["/podcast/rss.xml", "/tracker/rss.xml", "/live/rss.xml"]) {
      expect(block).toContain(`https://neweuropeanstrategies.com${path}`);
      expect(block).toContain(`https://neweuropeanstrategies.com/en${path}`);
    }
  });
});

describe("llms.txt - zajawki z importu WordPressa jako tekst jawny", () => {
  it("bez encji i bez znacznika „[&hellip;]” - jak w opisach RSS", async () => {
    state.posts = [
      feedPost({
        excerpt_pl: "z książki &#8222;Geopolityka Rosji&#8221; o przyszłości Polski [&hellip;]",
      }),
    ];
    const body = await (await surfaceGet("../llms[.]txt")).text();
    expect(body).toContain(": z książki „Geopolityka Rosji” o przyszłości Polski (2026-01-10)");
    expect(body).not.toContain("&hellip;");
    expect(body).not.toContain("&#8222;");
  });
});
