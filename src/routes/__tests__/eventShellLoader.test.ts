// KONTRAKT LOADERA POWŁOKI WYDARZENIA (`/events/$slug`).
//
// CO NAPRAWIAMY I CZEGO TEN PLIK PILNUJE
//
// Do 2026-09-01 ta trasa NIE MIAŁA loadera. `useQuery` nie startuje na serwerze
// fetcha, więc SSR-owy HTML CAŁEGO modułu (powłoka + siedem podstron) nie
// zawierał ani wydarzenia, ani `<Outlet />`, ani węzła `schema.org/Event` -
// a `head()` był zahardkodowany, więc KAŻDE wydarzenie serwisu dzieliło jeden
// tytuł, jeden opis i jeden obraz społecznościowy. Ten HTML wchodził potem do
// NES Edge Cache na 24 h.
//
// NAJWAŻNIEJSZA ASERCJA JEST BEZPIECZEŃSTWOWA, nie wydajnościowa: `notFound()`
// wolno oprzeć WYŁĄCZNIE na `event_page_header`, bo to funkcja SECURITY DEFINER
// - oddaje wiersz każdemu, kto zna slug opublikowanego wydarzenia tego najemcy,
// a bramkę warstwy tylko etykietuje. Pusty wynik znaczy tam „wydarzenia nie ma".
// Oparcie 404 na `fetchPublicEventBySlug` (pod RLS) zamieniłoby KAŻDE
// wydarzenie `visibility='members'` w twarde 404 dla uprawnionego czytelnika,
// bo odczyt serwerowy jest zawsze anonimowy. Test poniżej ustawia dokładnie ten
// układ: nagłówek JEST, wiersz pod RLS jest `null` - i wymaga strony 200.
//
// Testujemy loader jako funkcję, bez montowania drzewa - ten sam kod, który
// wykona framework, tylko bez kosztu całego drzewa (ta sama doktryna co
// `archiveRoutes.test.ts`).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  /** Wynik RPC `event_page_header` - `null` = wydarzenia nie ma. */
  header: null as Record<string, unknown> | null,
  /** Wynik odczytu pod RLS - `null` = brak dostępu przy ISTNIEJĄCYM wydarzeniu. */
  event: null as Record<string, unknown> | null,
  /** Rzut z RPC nagłówka - ścieżka degradacji transportu. */
  headerThrows: false,
  eventThrows: false,
  /** Wiersz `public_entity_seo` albo błąd tego odczytu. */
  seo: null as EntitySeo | null,
  seoError: null as { code: string; message: string } | null,
  eventsEnabled: true,
  /** Opóźnienie odczytu `site_settings` w ms - POWOLNOŚĆ, nie awaria. */
  settingsDelayMs: 0,
  /** Nagłówek `Cache-Control`, jaki loader ustawił na odpowiedzi. */
  cacheControl: [] as string[],
  /** Wartości nagłówka HTTP `Link` - dowód, że preload LCP wyszedł na drut. */
  linkHeaders: [] as string[],
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    // Jedyne RPC wołane tu bez atrapy fabryki: pola SEO wydarzenia.
    rpc: async () => ({ data: h.seo && [h.seo], error: h.seoError }),
  },
}));

vi.mock("@/lib/community/publicQueries", () => ({
  publicEventBySlugQueryOptions: (slug: string) => ({
    queryKey: ["public-event", slug],
    queryFn: async () => {
      if (h.eventThrows) throw new Error("events padło");
      return h.event;
    },
  }),
  eventPageHeaderQueryOptions: (slug: string, viewer: string) => ({
    queryKey: ["event-page-header", slug, viewer],
    queryFn: async () => {
      if (h.headerThrows) throw new Error("event_page_header padło");
      return h.header;
    },
  }),
}));

vi.mock("@/lib/useSiteSetting", () => ({
  siteSettingsQueryOptions: {
    queryKey: ["site_settings_public", "all"],
    queryFn: () =>
      h.settingsDelayMs > 0
        ? new Promise((resolve) => setTimeout(() => resolve({}), h.settingsDelayMs))
        : Promise.resolve({}),
  },
  // Atrapa WIERNA w jedynym punkcie, który tu rozstrzyga: BRAK mapy ustawień
  // znaczy „wchodzą `COMMUNITY_MODULES_DEFAULTS` z kodu" (`events_enabled`
  // jest tam WŁĄCZONE), a nie „konfiguracja tenanta". Bez tego rozróżnienia
  // przekroczony budżet bramki modułu byłby w tym pliku niewidoczny.
  resolveSetting: (settings: unknown) =>
    settings === undefined ? { events_enabled: true } : { events_enabled: h.eventsEnabled },
}));

vi.mock("@/lib/http/responseHeaders", () => ({
  setCacheControlHeader: (value: string) => void h.cacheControl.push(value),
  appendLinkHeader: (value: string) => void h.linkHeaders.push(value),
  readRouteCacheDirective: () => null,
}));

vi.mock("@/lib/seo/request", () => ({ getRequestUrl: () => "https://nes.eu/events/szczyt" }));

import { QueryClient } from "@tanstack/react-query";
import type { EntitySeo } from "@/lib/seo/entitySeo";
import { Route as EventShellRoute } from "@/routes/events.$slug";

interface ShellLoaderData {
  readonly headEvent: {
    readonly slug: string;
    readonly titlePl: string;
    readonly titleEn: string;
    readonly descriptionPl: string | null;
    readonly descriptionEn: string | null;
    readonly cover: string | null;
    readonly publishedAt: string | null;
    readonly seo: EntitySeo | null;
  } | null;
  readonly degraded: boolean;
}

type LoaderCtx = {
  context: { queryClient: QueryClient };
  params: { slug: string };
  location: { pathname: string };
};
type Loader = (ctx: LoaderCtx) => Promise<ShellLoaderData>;

function runLoader(slug = "szczyt", pathname?: string): Promise<ShellLoaderData> {
  return runLoaderWithClient(slug, pathname).then(({ data }) => data);
}

/**
 * Ten sam przebieg, ale oddaje też KLIENT ZAPYTAŃ - bo część kontraktu tego
 * loadera nie jest widoczna w jego wartości zwrotnej, tylko w STEMPLU CZASU
 * wpisu cache'a (patrz przypadki o wpisie anonimowym niżej).
 */
async function runLoaderWithClient(
  slug = "szczyt",
  // Domyślnie PRZEGLĄD wydarzenia - to jedyna zakładka, która maluje okładkę,
  // więc tylko na niej loader dokłada preload LCP (nagłówek HTTP `Link`).
  pathname = `/events/${slug}`,
): Promise<{ data: ShellLoaderData; queryClient: QueryClient }> {
  const loader = (EventShellRoute as unknown as { options: { loader: Loader } }).options.loader;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const data = await loader({
    context: { queryClient },
    params: { slug },
    location: { pathname },
  });
  return { data, queryClient };
}

/** Stempel czasu wpisu `["public-event", slug]` - `null`, gdy wpisu nie ma. */
function eventEntryUpdatedAt(queryClient: QueryClient, slug = "szczyt"): number | null {
  const state = queryClient.getQueryState<unknown>(["public-event", slug]);
  return state ? state.dataUpdatedAt : null;
}

const HEADER_ROW = {
  id: "e1",
  slug: "szczyt",
  title_pl: "Szczyt strategiczny",
  title_en: "Strategic summit",
  description_pl: "Opis po polsku.",
  description_en: null,
  cover_url: "https://cdn.nes.eu/szczyt.jpg",
  published_at: "2026-08-01T10:00:00Z",
};

const SEO_ROW: EntitySeo = {
  seo_title_pl: "Szczyt energetyczny 2027",
  seo_title_en: null,
  seo_description_pl: null,
  seo_description_en: null,
  seo_noindex: true,
};

beforeEach(() => {
  h.header = null;
  h.event = null;
  h.headerThrows = false;
  h.eventThrows = false;
  h.seo = null;
  h.seoError = null;
  h.eventsEnabled = true;
  h.settingsDelayMs = 0;
  h.cacheControl = [];
  h.linkHeaders = [];
});

afterEach(() => {
  // Stub środowiska z `renderOnServer()` nie może przeciekać na kolejny test.
  vi.unstubAllGlobals();
});

/**
 * Przestaw JEDEN przebieg loadera na RENDER SERWEROWY.
 *
 * Budżet bramki modułu (`EVENT_SETTINGS_BUDGET_MS`, 300 ms) liczy się wyłącznie
 * na serwerze (recenzja PR #382, P1 - patrz docblock `withSsrBudget`
 * w `src/lib/asyncBudget.ts`). Suita biegnie w happy-dom, gdzie `document`
 * istnieje zawsze, więc DOMYŚLNIE jesteśmy w przeglądarce; predykat środowiska
 * liczy `typeof document` przy każdym wywołaniu, więc podmiana globalu wystarcza.
 */
function renderOnServer(): void {
  vi.stubGlobal("document", undefined);
}

describe("loader powłoki /events/$slug", () => {
  it("rzuca notFound(), gdy CZYSTY odczyt nagłówka definerowego jest pusty", async () => {
    await expect(runLoader()).rejects.toBeTruthy();
  });

  it("NIE rzuca 404, gdy nagłówek istnieje, a RLS ucięło wiersz - to bramka warstwy", async () => {
    // Ten przypadek jest sednem: wydarzenie `members` widziane anonimowo.
    // 404 tutaj wyrzuciłoby żywe wydarzenie z indeksu i odcięło uprawnionego
    // czytelnika po przeładowaniu strony.
    h.header = HEADER_ROW;
    h.event = null;
    const data = await runLoader();
    expect(data.degraded).toBe(false);
    expect(data.headEvent?.slug).toBe("szczyt");
  });

  // ── WPIS ANONIMOWY NIE MOŻE ZOSTAĆ WYDANY ZALOGOWANEMU JAKO ŚWIEŻY ────────
  //
  // Defekt zgłoszony w recenzji PR #314 (P1) i potwierdzony sondą na
  // query-core: klucz `["public-event", slug]` NIE niesie widza, a `staleTime`
  // to 60 s. Odczyt serwerowy jest anonimowy, więc dla wydarzenia za bramką
  // warstwy dehydratuje się `null` ze stemplem czasu serwera - i uprawniony
  // członek po odtworzeniu sesji czyta ten `null`, dostając zaproszenie do
  // planów PRZED `<Outlet />`, czyli tracąc wszystkie zakładki naraz. Nic tego
  // nie unieważnia: `reauthorizeContent` tego klucza nie obejmuje, a przy
  // przeładowaniu leci `INITIAL_SESSION`, dla którego jest ono pomijane.
  // ZMIERZONE: dokument w wieku 5 s i 59 s -> zero refetchów, dane zostają
  // `null` NA ZAWSZE.
  //
  // Te trzy przypadki pilnują naprawy po STEMPLU, a nie po wartości - bo
  // wartość (`null`) jest w obu wariantach identyczna i test na niej
  // przechodziłby przed naprawą i po niej.
  it("wpis anonimowy dla wydarzenia ZA BRAMKĄ rodzi się PRZETERMINOWANY", async () => {
    h.header = HEADER_ROW;
    h.event = null;
    const { queryClient } = await runLoaderWithClient();
    expect(
      eventEntryUpdatedAt(queryClient),
      "bez `updatedAt: 0` uprawniony członek czyta anonimowy null przez 60 s",
    ).toBe(0);
  });

  it("wydarzenie PUBLICZNE zachowuje normalny stempel - ścieżka szczęśliwa nic nie płaci", async () => {
    h.header = HEADER_ROW;
    h.event = { id: "e1", slug: "szczyt" };
    const { queryClient } = await runLoaderWithClient();
    const stamp = eventEntryUpdatedAt(queryClient);
    expect(stamp).not.toBeNull();
    expect(
      stamp,
      "przeterminowanie ścieżki szczęśliwej kosztowałoby refetch na każdym wejściu",
    ).toBeGreaterThan(0);
  });

  it("przy DEGRADACJI transportu wpis też jest przeterminowany - ale robi to `loadResilient`", async () => {
    // TEN PRZYPADEK NAPISAŁEM NAJPIERW ŹLE i zostawiam ślad, bo pomyłka jest
    // pouczająca. Zakładałem, że gałąź degradacji stempla nie rusza, więc
    // asercja brzmiała `not.toBe(0)`. Pomiar pokazał `0`: `loadResilient`
    // ZASIEWA swój fallback z `{ updatedAt: 0 }` (`lib/ssr/resilientLoad.ts`),
    // więc wpis rodzi się przeterminowany niezależnie od nowej gałęzi wyżej.
    //
    // Wniosek jest mocniejszy niż moja pierwotna teza: obie ścieżki „nie wiem"
    // - brak dostępu i awaria transportu - kończą się wpisem, który klient
    // dociągnie po hydratacji, tylko robią to DWA różne mechanizmy. Ten test
    // pilnuje, żeby wypadnięcie któregokolwiek z nich było widoczne.
    h.header = HEADER_ROW;
    h.eventThrows = true;
    const { data, queryClient } = await runLoaderWithClient();
    expect(data.degraded).toBe(true);
    expect(eventEntryUpdatedAt(queryClient)).toBe(0);
  });

  it("NIE rzuca 404 przy degradacji transportu - 404 z niewiedzy jest gorsze", async () => {
    h.headerThrows = true;
    const data = await runLoader();
    expect(data.degraded).toBe(true);
    expect(h.cacheControl.at(-1)).toBe("private, no-store");
  });

  it("czysty render deklaruje politykę treści, nie no-store", async () => {
    h.header = HEADER_ROW;
    h.event = { id: "e1", slug: "szczyt" };
    const data = await runLoader();
    expect(data.degraded).toBe(false);
    expect(h.cacheControl.at(-1)).toContain("s-maxage=900");
  });

  it("wyłączony moduł nie grzeje ani nagłówka, ani wydarzenia", async () => {
    h.eventsEnabled = false;
    h.headerThrows = true;
    h.eventThrows = true;
    const data = await runLoader();
    expect(data).toEqual({ headEvent: null, degraded: false });
    expect(h.cacheControl).toEqual([]);
    expect(h.linkHeaders).toEqual([]);
  });

  it("NAWIGACJA SPA: POWOLNE ustawienia NIE zamrażają domyślek bramki modułu", async () => {
    // SEDNO NAPRAWY (recenzja PR #382, P1 - patrz docblock `withSsrBudget`
    // w `src/lib/asyncBudget.ts`). Bramka modułu ma 300 ms, a po tym czasie
    // wchodzi `COMMUNITY_MODULES_DEFAULTS` z kodu, gdzie `events_enabled` jest
    // WŁĄCZONE. Wynik loadera jest niezmienny przez całe życie dopasowania, a
    // ta powłoka stoi pod SIEDMIOMA podstronami - przy nawigacji po stronie
    // klienta powolny, ale POPRAWNY odczyt `site_settings` przestawiałby więc
    // cały moduł na domyślkę zamiast na prawdę tenanta.
    //
    // Moduł jest tu WYŁĄCZONY W USTAWIENIACH, bo to jedyny układ, w którym
    // domyślka i konfiguracja dają RÓŻNY wynik - widać, którą z nich loader
    // naprawdę przeczytał. BEZ `renderOnServer()` z premedytacją: happy-dom
    // JEST przeglądarką.
    h.header = HEADER_ROW;
    h.event = { id: "e1", slug: "szczyt" };
    h.eventsEnabled = false;
    h.settingsDelayMs = 600;
    const spa = await runLoader();

    expect(spa.headEvent, "budżet zadziałał w przeglądarce - to jest naprawiany defekt").toBeNull();
    expect(h.cacheControl).toEqual([]);

    // KONTROLA POZYTYWNA: to samo opóźnienie NA SERWERZE przepuszcza domyślkę,
    // bo tam budżet MA obowiązywać - konfiguracja nie blokuje treści.
    renderOnServer();
    const ssr = await runLoader();

    expect(ssr.headEvent?.slug).toBe("szczyt");
  });

  it("projekcja nagłówka niesie oba języki, okładkę i datę publikacji", async () => {
    h.header = HEADER_ROW;
    h.event = { id: "e1", slug: "szczyt" };
    const { headEvent } = await runLoader();
    expect(headEvent).toEqual({
      slug: "szczyt",
      titlePl: "Szczyt strategiczny",
      titleEn: "Strategic summit",
      descriptionPl: "Opis po polsku.",
      descriptionEn: null,
      cover: "https://cdn.nes.eu/szczyt.jpg",
      publishedAt: "2026-08-01T10:00:00Z",
      seo: null,
    });
  });

  it("pola SEO jadą w projekcji nagłówka razem z wydarzeniem", async () => {
    h.header = HEADER_ROW;
    h.event = { id: "e1", slug: "szczyt" };
    h.seo = SEO_ROW;
    const { headEvent } = await runLoader();
    expect(headEvent?.seo).toEqual(SEO_ROW);
  });

  it("baza bez funkcji SEO: strona i jej cache jak dotychczas", async () => {
    h.header = HEADER_ROW;
    h.event = { id: "e1", slug: "szczyt" };
    h.seoError = { code: "PGRST202", message: "brak funkcji" };
    const data = await runLoader();
    expect(data.degraded).toBe(false);
    expect(data.headEvent?.seo).toBeNull();
    expect(h.cacheControl.at(-1)).toContain("s-maxage=900");
  });

  it("awaria odczytu SEO nie zabiera treści, tylko skraca życie dokumentu", async () => {
    h.header = HEADER_ROW;
    h.event = { id: "e1", slug: "szczyt" };
    h.seoError = { code: "57014", message: "timeout" };
    const data = await runLoader();
    expect(data.degraded).toBe(false);
    expect(data.headEvent?.slug).toBe("szczyt");
    expect(h.cacheControl.at(-1)).toContain("s-maxage=30");
  });
});

type HeadFn = (ctx: { params: { slug: string }; loaderData?: ShellLoaderData }) => {
  meta?: { title?: string; name?: string; property?: string; content?: string }[];
  links?: { rel?: string; as?: string; href?: string }[];
};

function head(loaderData?: ShellLoaderData) {
  const fn = (EventShellRoute as unknown as { options: { head: HeadFn } }).options.head;
  return fn({ params: { slug: "szczyt" }, loaderData });
}

function titleOf(out: ReturnType<HeadFn>): string {
  return out.meta?.find((m) => typeof m.title === "string")?.title ?? "";
}

function metaByProperty(out: ReturnType<HeadFn>, property: string): string {
  return out.meta?.find((m) => m.property === property)?.content ?? "";
}

describe("head() powłoki /events/$slug", () => {
  const headEvent = {
    slug: "szczyt",
    titlePl: "Szczyt strategiczny",
    titleEn: "Strategic summit",
    descriptionPl: "Opis po polsku.",
    descriptionEn: null,
    cover: "https://cdn.nes.eu/szczyt.jpg",
    publishedAt: "2026-08-01T10:00:00Z",
    seo: null,
  } as const;

  it("bierze tytuł, opis i obraz Z WYDARZENIA, nie ze stałej", async () => {
    const out = head({ headEvent, degraded: false });
    // Do 2026-09-01 tu stało "Wydarzenie - New European Strategies" dla KAŻDEGO
    // wydarzenia w serwisie - jeden tytuł, jeden opis, jeden obraz karty.
    expect(titleOf(out)).toContain("Szczyt strategiczny");
    expect(metaByProperty(out, "og:title")).toBe("Szczyt strategiczny");
    expect(metaByProperty(out, "og:description")).toBe("Opis po polsku.");
    expect(metaByProperty(out, "og:image")).toBe("https://cdn.nes.eu/szczyt.jpg");
  });

  it("zakaz indeksowania z pól SEO wychodzi z powłoki, więc obejmuje też zakładki", () => {
    const robots = (seo: EntitySeo | null) =>
      head({ headEvent: { ...headEvent, seo }, degraded: false }).meta?.find(
        (m) => m.name === "robots",
      )?.content;
    expect(robots(null)).toBeUndefined();
    expect(robots(SEO_ROW)).toBe("noindex, nofollow");
  });

  it("bez danych loadera wraca do dwujęzycznej wartości domyślnej, nie do pustki", async () => {
    const out = head({ headEvent: null, degraded: true });
    expect(titleOf(out)).toContain("Wydarzenie");
    expect(metaByProperty(out, "og:description")).not.toBe("");
  });

  it("head() nie dubluje preloadu okładki - wstawia go React 19 z obrazu w powłoce", async () => {
    // Preload LCP okładki idzie nagłówkiem `Link` (loader) i automatycznym
    // `<link rel="preload" as="image">` Reacta dla `<img fetchPriority="high">`
    // w `EventVideoHeader` (klucz: ten sam surowy `cover_url`). Link z `head()`
    // trafiał do `<head>` bez deduplikacji - drugi, identyczny preload.
    const out = head({ headEvent, degraded: false });
    expect(out.links?.filter((l) => l.rel === "preload" && l.as === "image")).toEqual([]);
    // Obraz społecznościowy zostaje - to metadane karty, nie preload.
    expect(metaByProperty(out, "og:image")).toBe("https://cdn.nes.eu/szczyt.jpg");
  });
});

// ── PRELOAD LCP OKŁADKI WYDARZENIA ───────────────────────────────────────────
//
// Baner wydarzenia jest największym obrazem nad zgięciem przeglądu, więc jego
// fetch ma ruszyć z nagłówków odpowiedzi, a nie dopiero z `<img>` w body.
// Każdy z trzech warunków odcina POBRANIE, którego nikt nie namaluje - preload
// obrazu, który nie wchodzi do układu, to czysty koszt pasma konkurujący
// z zasobami krytycznymi.
//
// Kontrakt sprawdzamy na nagłówku HTTP `Link` - to JEDYNA droga preloadu, którą
// pisze trasa. Deskryptor nie wraca w danych loadera (`head()` go nie czyta),
// a `<link>` w `<head>` wstawia React 19 z obrazu okładki - to pilnuje
// `src/components/events/public/__tests__/eventVideoHeaderPreload.test.tsx`.
describe("preload okładki przeglądu wydarzenia", () => {
  const PUBLIC_EVENT = {
    id: "e1",
    slug: "szczyt",
    cover_url: "https://cdn.nes.eu/szczyt.jpg",
    video_header_platform: null,
    video_header_id: null,
  };

  it("PRZEGLĄD bez nagłówka wideo: nagłówek HTTP `Link`, bez deskryptora w danych", async () => {
    h.header = HEADER_ROW;
    h.event = PUBLIC_EVENT;
    const data = await runLoader();
    // PARYTET: komponent maluje `<img src>` BEZ `srcSet`, więc nagłówek niesie
    // sam adres - inaczej przeglądarka pobrałaby dwa różne warianty.
    expect(h.linkHeaders).toHaveLength(1);
    expect(h.linkHeaders[0]).toContain("<https://cdn.nes.eu/szczyt.jpg>");
    expect(h.linkHeaders[0]).toContain('as="image"');
    expect(h.linkHeaders[0]).toContain("fetchpriority=high");
    expect(h.linkHeaders[0]).not.toContain("imagesrcset");
    // `head()` deskryptora nie czyta, więc nie jedzie on w dehydratowanych danych.
    expect(data).not.toHaveProperty("coverPreload");
  });

  it("ZAKŁADKA (np. /agenda) nie preloaduje - okładki tam nie ma", async () => {
    h.header = HEADER_ROW;
    h.event = PUBLIC_EVENT;
    await runLoader("szczyt", "/events/szczyt/agenda");
    expect(h.linkHeaders).toEqual([]);
  });

  it("prefiks języka NIE psuje rozpoznania przeglądu", async () => {
    h.header = HEADER_ROW;
    h.event = PUBLIC_EVENT;
    await runLoader("szczyt", "/en/events/szczyt");
    expect(h.linkHeaders).toHaveLength(1);
    expect(h.linkHeaders[0]).toContain("<https://cdn.nes.eu/szczyt.jpg>");
  });

  it("NAGŁÓWEK WIDEO zastępuje okładkę, więc preloadu nie ma", async () => {
    h.header = HEADER_ROW;
    h.event = { ...PUBLIC_EVENT, video_header_platform: "youtube", video_header_id: "abc123" };
    await runLoader();
    expect(h.linkHeaders).toEqual([]);
  });

  it("BŁĘDNY identyfikator wideo wraca do okładki - i do preloadu", async () => {
    // `videoEmbedUrl` odrzuca identyfikator spoza alfabetu, a komponent maluje
    // wtedy okładkę. Decyzja jest JEDNA i wspólna, więc preload jedzie za nią.
    h.header = HEADER_ROW;
    h.event = { ...PUBLIC_EVENT, video_header_platform: "youtube", video_header_id: "a b/c" };
    await runLoader();
    expect(h.linkHeaders).toHaveLength(1);
    expect(h.linkHeaders[0]).toContain("<https://cdn.nes.eu/szczyt.jpg>");
  });

  it("WYDARZENIE ZA BRAMKĄ WARSTWY: body rysuje zaproszenie, nie baner", async () => {
    h.header = HEADER_ROW;
    h.event = null;
    await runLoader();
    expect(h.linkHeaders).toEqual([]);
  });

  it("wydarzenie bez okładki nie generuje pustego preloadu", async () => {
    h.header = HEADER_ROW;
    h.event = { ...PUBLIC_EVENT, cover_url: "   " };
    await runLoader();
    expect(h.linkHeaders).toEqual([]);
  });
});
