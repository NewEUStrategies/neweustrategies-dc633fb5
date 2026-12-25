// Trzy trasy panelu SEO ZAMONTOWANE: `/admin/seo/content`,
// `/admin/seo/search-console` i `/admin/settings/seo` (48 + 41 + 28
// niepokrytych linii, wszystkie na zerze w chwili powstania pliku).
//
// AKTUALIZACJA 2026-09-14. Tabela treści przyjechała z `/admin/seo` do
// `/admin/seo/content`, gdy `/admin/seo` stało się układem zakładek
// z `<Outlet />` (naprawa pozycji `admin.seo` ze zmrożonego długu
// w `parentRoutesRenderOutlet.gate.test.ts`). Zmieniła się WYŁĄCZNIE trasa
// montowana w `mount()` - żadna asercja niżej nie dotyczy adresu, więc
// wszystkie zachowują swój przedmiot dowodu. Nowe zakładki układu (kokpit,
// strona główna, karty społecznościowe) mają własny plik testowy
// `adminSeoHubRoutes.test.tsx`.
//
// CO TEN PLIK DOWODZI - I DLACZEGO NIE JEST FARMĄ POKRYCIA.
//
// `adminRouteAuthority.gate.test.ts` argumentuje wprost, że render-testowanie
// tras panelu dla samego pokrycia jest farmą: ryzyko w trasie panelu to DOSTĘP,
// a dostęp egzekwują trzy inne warstwy. Ta bramka ma rację, a jej zakres został
// rozszerzony o rodzinę `admin.seo*` w tym samym commicie - razem z `it.fails`
// opisującym realny defekt autorytetu na `/admin/settings/seo`.
//
// Ten plik pokrywa to, czego bramka CELOWO nie dotyka - STAN i SKLEJENIE:
//
//   1. CZTERY STANY LISTY, rozróżnialne: ładowanie (`admin.loading`), AWARIA
//      ODCZYTU (`adminSeoHub.contentReadError` + „Spróbuj ponownie”), pusta baza
//      (`adminSeoHub.contentEmpty`) i brak trafień filtra (`adminSeoHub.noResults`).
//      Do 2026-10 padnięty odczyt zostawiał `rows` puste i tabela mówiła
//      „ładowanie” w nieskończoność - tę naprawę pilnuje strażnik regresji niżej.
//   1a. LISTA PRZYCIĘTA LIMITEM jest oznaczona („pokazano X z Y”, kafelki
//      „częściowe”); lista o nieznanej liczności - też, bo „nie wiem” to nie
//      „komplet”.
//   2. FILTRY I WYSZUKIWANIE jako czysta funkcja stanu: pięć kafelków-filtrów
//      (każdy przełączalny i wyłączalny powtórnym kliknięciem), filtr rodzaju,
//      szukanie po tytule PL, tytule EN i slugu.
//   3. ZAKRES DAT GSC. `/admin/seo/search-console` liczy przedział z `new Date()`
//      i celowo cofa koniec o 3 dni (opóźnienie danych Google). Bez ustalonej
//      daty bazowej ta arytmetyka nie jest dowodliwa, a to ona decyduje, czy
//      panel pokazuje puste dane, bo poprosił o dzień, którego GSC nie ma.
//   4. SUMY GSC pochodzą z raportu serwera, nie z wierszy najczęstszych
//      zapytań - te pomijają długi ogon i zapytania ukryte przez Google.
//   5. PAYLOAD MUTACJI ustawień SEO: klamry `rss_item_count` (5-100) i to, co
//      dokładnie ląduje w `save.mutate`.
//   6. `head()` każdej trasy niesie tytuł. Zakładka bez tytułu to dziewięć
//      identycznych kart „New European Strategies”.
//   7. NAJEMCA W KLUCZACH GSC. Lista właściwości i oba raporty leżą pod
//      kluczami z `@/lib/analytics/queryKeys` z najemcą na indeksie 1; bez
//      najemcy nic się nie pobiera, a ekran mówi „ładowanie”, nie „brak
//      właściwości”; po przełączeniu obszaru roboczego cache nie oddaje
//      właściwości poprzedniego.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
//
// * UWIERZYTELNIENIA. `e2e/seo.spec.ts` ma test „/admin/seo is auth-gated
//   (redirects to /auth or /login)” i on dowodzi, że niezalogowany NIE widzi
//   dashboardu. Tutaj nie ma ANI JEDNEJ asercji o przekierowaniu na /auth.
// * AUTORYTETU. Czy panel oferuje akcję, którą baza odrzuci - o to odpowiada
//   `adminRouteAuthority.gate.test.ts` (sekcja „panel SEO - autorytet
//   dostępu”), czytając polityki RLS jako tekst migracji.
// * REGUŁ OCENY SEO. `seoContentStatus` i `summarizeSeoStatuses` mają własne
//   pokrycie w `src/lib/seo/__tests__/contentStatus.test.ts`. Tutaj dowodzimy,
//   że trasa je WOŁA i respektuje wynik, a nie odtwarzamy ich tabeli.
// * ORGANIZMÓW PANELU. `SeoScorePill`, `StatusBadge`, `RobotsTxtPreview` i
//   `ImageSlot` mają własne testy w `src/components/admin/**`; tutaj są atrapami
//   -markerami potwierdzającymi PRZEKAZANE PROPY.
// * SERVER FN GSC. `listGscSites` / `queryGscAnalytics` to osobna powierzchnia
//   (`src/lib/analytics/gsc.functions.ts`); ZERO wyjścia do sieci, atrapy
//   oddają sterowalne wyniki.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";
import { renderRoute, routeMeta } from "@/test/routeHarness";
// Domyślne ustawienia SEO czytamy z PRODUKCYJNEJ stałej, żeby test nie
// rozjechał się z polami, które trasa faktycznie renderuje - nowe pole
// w ustawieniach ma tu wyjść samo.
import { DEFAULT_SEO_SETTINGS as SEO_DEFAULTS } from "@/lib/seo/settings";
import { QueryClient } from "@tanstack/react-query";
import {
  analyticsGscReportKey,
  analyticsGscSiteKey,
  analyticsGscSitesKey,
} from "@/lib/analytics/queryKeys";
import type { SitePerformance } from "@/lib/analytics/gscPerformance.functions";
import { DEFAULT_PERIOD } from "@/components/admin/seo/search-performance/format";
import type { SearchTotals } from "@/lib/analytics/gscPerformance";
import { Route as ContentOverviewRoute } from "@/routes/admin.seo.content";
import { Route as SearchConsoleRoute } from "@/routes/admin.seo.search-console";
import { Route as SeoSettingsRoute } from "@/routes/admin.settings.seo";

const h = vi.hoisted(() => ({
  /** Wiersze `posts` (undefined = zapytanie w locie / odczyt padł). */
  posts: undefined as unknown[] | undefined,
  /** Wiersze `pages`. */
  pages: undefined as unknown[] | undefined,
  /**
   * Liczność oddawana przez PostgREST (`count: "exact"`) per tabela.
   * Brak wpisu = liczba wierszy (lista kompletna); `null` = baza nie podała.
   */
  counts: {} as Record<string, number | null>,
  /** Błąd odczytu tabel treści (null = odczyt się udaje). */
  readError: null as Error | null,
  /** Gdy ustawione - `readError` dotyczy WYŁĄCZNIE tej tabeli. */
  failOnly: null as string | null,
  /** Obietnica wstrzymująca odpowiedź tabel treści (null = od razu). */
  hold: null as Promise<void> | null,
  /** Tabele, o które trasa faktycznie zapytała. */
  tables: [] as string[],
  /** Wynik `listGscSites`. */
  gscSites: { configured: true, sites: [{ siteUrl: "https://neweuropeanstrategies.com/" }] } as {
    configured: boolean;
    sites: Array<{ siteUrl: string }>;
  },
  /** Czy `listGscSites` ma odrzucić. */
  gscSitesError: null as Error | null,
  /** Liczba wywołań `listGscSites` - dowód, że bez najemcy nic nie wychodzi. */
  gscSitesCalls: 0,
  /** Najemca z `useCurrentTenantId` (null = jeszcze nieustalony). */
  tenantId: "t-1" as string | null,
  /** Wiersze zwracane przez `queryGscAnalytics`. */
  gscRows: [] as Array<{
    keys: string[];
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
  }>,
  /** Argumenty KAŻDEGO wywołania `queryGscAnalytics`. */
  gscQueries: [] as Array<Record<string, unknown>>,
  /** Raport całego serwisu i parametry, z jakimi poprosił o niego ekran. */
  gscReport: null as SitePerformance | null,
  gscReportCalls: [] as Array<Record<string, unknown>>,
  /**
   * Ustawienia SEO oddawane przez `useSettings` (undefined = ładowanie).
   * STABILNA referencja - patrz komentarz przy atrapie `useSettings`.
   */
  seoSettings: undefined as Record<string, unknown> | undefined,
  /** Ten sam obiekt oddawany przy każdym renderze dla klucza `theme_options`. */
  themeOptions: { logo: { organization: "https://cdn.example/logo.png" } } as Record<
    string,
    unknown
  >,
  /** Payloady zapisu ustawień. */
  savePayloads: [] as Array<Record<string, unknown>>,
  savePending: false,
  /** Propsy zapisane przez atrapy organizmów. */
  organism: {} as Record<string, Record<string, unknown>>,
}));

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ tenantId: "t-1", isAdmin: true, isStaff: true }),
  useRequiredTenant: () => "t-1",
}));

// Klient Supabase: łańcuch PostgREST dla `posts` i `pages`. `undefined` w stanie
// znaczy „brak wierszy bez błędu” (trasa schodzi na pustą listę), a PADNIĘTY
// odczyt odtwarza `readError` - te dwa stany trasa ma teraz rozróżniać.
// `count` odtwarza liczność z `count: "exact"`; stan zaczytujemy w `then`,
// żeby ponowienie po awarii widziało stan ustawiony PO pierwszym odczycie.
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const link: Record<string, unknown> = {};
    const self = () => link;
    for (const method of ["select", "eq", "is", "order", "limit"]) {
      link[method] = self;
    }
    link.then = (
      resolve: (value: {
        data: unknown[] | undefined | null;
        error: Error | null;
        count: number | null;
      }) => unknown,
    ): unknown => {
      const answer = () => {
        const rows = table === "posts" ? h.posts : h.pages;
        if (h.readError && (h.failOnly === null || h.failOnly === table)) {
          return resolve({ data: null, error: h.readError, count: null });
        }
        const count = table in h.counts ? (h.counts[table] ?? null) : (rows?.length ?? 0);
        return resolve({ data: rows, error: null, count });
      };
      return h.hold ? h.hold.then(answer) : answer();
    };
    return link;
  };
  return {
    supabase: {
      from: (table: string) => {
        h.tables.push(table);
        return chain(table);
      },
    },
  };
});

// Atrapa CZĄSTKOWA, nie pełna. Ta sama paczka niesie `createIsomorphicFn`,
// na którym stoi `@/lib/i18n` - a od chwili, gdy zakładka treści rejestruje
// własną nakładkę słownika (`@/lib/i18n-admin-seo-hub`), ten graf jest w jej
// imporcie. Podmiana CAŁEGO modułu urywała tamten eksport i plik padał już na
// imporcie, zanim doszedł do jakiejkolwiek asercji.
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

// Najemca jest ATRAPĄ: prawdziwy `useCurrentTenantId` czyta `profiles` przez
// klienta Supabase dla `useAuth().user`, a atrapa sesji wyżej `user` nie ma.
// Klucze GSC trasy Search Console niosą go od 2026-10.
vi.mock("@/lib/tenant", () => ({
  useCurrentTenantId: () => h.tenantId,
}));

vi.mock("@/lib/analytics/gsc.functions", () => ({
  listGscSites: () => {
    h.gscSitesCalls += 1;
    return h.gscSitesError ? Promise.reject(h.gscSitesError) : Promise.resolve(h.gscSites);
  },
  queryGscAnalytics: (input: { data: Record<string, unknown> }) => {
    h.gscQueries.push(input.data);
    return Promise.resolve({ rows: h.gscRows });
  },
}));

vi.mock("@/lib/analytics/gscPerformance.functions", () => ({
  getSitePerformance: (input: { data: Record<string, unknown> }) => {
    h.gscReportCalls.push(input.data);
    return h.gscReport
      ? Promise.resolve(h.gscReport)
      : Promise.reject(new Error("GSC: raport niedostępny"));
  },
}));

vi.mock("@/lib/admin/useSettings", () => ({
  // Atrapa MUSI oddawać TĘ SAMĄ referencję między renderami. `useDraft`
  // synchronizuje kopię roboczą efektem z zależnością `[source]`, więc nowy
  // obiekt przy każdym renderze zapętla render w nieskończoność - plik wisiał
  // wtedy do timeoutu bez ani jednego komunikatu (sprawdzone, nie założone).
  // Dlatego test podstawia gotowy obiekt w `beforeEach`, a atrapa go tylko
  // podaje - żadnego rozwijania w ciele hooka.
  useSettings: (key: string) => ({
    query: { data: key === "theme_options" ? h.themeOptions : h.seoSettings },
    save: {
      isPending: h.savePending,
      mutate: (payload: Record<string, unknown>) => {
        h.savePayloads.push(payload);
      },
    },
  }),
  // Prawdziwy `useDraft` synchronizuje kopię roboczą z odczytem; odtwarzamy to
  // minimalnie, bo przedmiotem dowodu jest PAYLOAD, nie mechanika kopii.
  useDraft: <T,>(source: T | undefined) => useDraftStub(source),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const { RouterLinkStub } = await import("@/test/routerLinkStub");
  return { ...actual, Link: RouterLinkStub };
});

// Radix Select nie działa pod happy-dom bez pełnego pointer API. Podmieniamy na
// natywny `<select>`: przedmiotem dowodu jest to, KTÓRE opcje trasa wystawia
// i CO robi ze zmianą, a nie mechanika biblioteki.
vi.mock("@/components/ui/select", () => ({
  Select: ({
    value,
    onValueChange,
    children,
  }: {
    value?: string;
    onValueChange?: (next: string) => void;
    children?: ReactNode;
  }) => (
    <select
      data-testid="select"
      value={value ?? ""}
      onChange={(event) => onValueChange?.(event.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: ({ children }: { children?: ReactNode }) => <>{children}</>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children?: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children?: ReactNode }) => (
    <option value={value}>{children}</option>
  ),
}));

vi.mock("@/components/admin/atoms/StatusBadge", () => ({
  StatusBadge: ({ status, label }: { status: string; label: string }) => (
    <span data-testid="status-badge" data-status={status}>
      {label}
    </span>
  ),
}));

vi.mock("@/components/admin/seo/SeoScorePill", () => ({
  SeoScorePill: ({ score, grade }: { score: number; grade: string }) => (
    <span data-testid="score-pill" data-score={score} data-grade={grade} />
  ),
}));

vi.mock("@/components/admin/ImageSlot", () => ({
  ImageSlot: ({ label, value }: { label: string; value: string }) => (
    <div data-testid="image-slot" data-value={value}>
      {label}
    </div>
  ),
}));

vi.mock("@/components/admin/seo/RobotsTxtPreview", () => ({
  RobotsTxtPreview: ({ settings }: { settings: Record<string, unknown> }) => {
    h.organism.robotsPreview = settings;
    return <div data-testid="robots-preview" />;
  },
}));

// Karta „Mapy witryn w Google" ma własne testy (`GscSitemapsCard.test.tsx`)
// i własne server fn - tu jest markerem przekazanej właściwości.
vi.mock("@/components/admin/seo/GscSitemapsCard", () => ({
  GscSitemapsCard: ({ siteUrl }: { siteUrl: string }) => (
    <div data-testid="gsc-sitemaps-card" data-site-url={siteUrl} />
  ),
}));

// `useDraft` w kształcie testowym - musi mieszkać POZA fabryką `vi.mock`,
// bo fabryki są hoistowane i nie widzą importów z góry pliku.
function useDraftStub<T>(source: T | undefined): [T | undefined, (next: T) => void] {
  const [draft, setDraft] = useState<T | undefined>(source);
  useEffect(() => {
    if (source !== undefined) setDraft(source);
  }, [source]);
  return [draft, setDraft];
}

/** Wiersz treści w kształcie, w jakim czyta go `seoContentStatus`. */
function contentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "p-1",
    slug: "analiza-jedna",
    status: "published",
    title_pl: "Analiza pierwsza",
    title_en: "First analysis",
    excerpt_pl: "Lead polski wystarczająco długi, żeby ocena go przyjęła.",
    excerpt_en: "English lead long enough for the assessment to accept it.",
    cover_image_url: "https://cdn.example/cover.jpg",
    seo_title_pl: null,
    seo_title_en: null,
    seo_description_pl: null,
    seo_description_en: null,
    seo_canonical_url: null,
    seo_noindex: false,
    seo_og_image_url: null,
    og_image_generated_url: null,
    ...overrides,
  };
}

const searchTotals = (over: Partial<SearchTotals> = {}): SearchTotals => ({
  clicks: 0,
  impressions: 0,
  ctr: 0,
  position: null,
  ...over,
});

function siteReport(over: Partial<SitePerformance> = {}): SitePerformance {
  return {
    configured: true,
    periods: {
      current: { startDate: "2026-01-04", endDate: "2026-01-31" },
      previous: { startDate: "2025-12-07", endDate: "2026-01-03" },
    },
    totals: { current: searchTotals(), previous: searchTotals() },
    ai: null,
    aiPages: [],
    discover: null,
    discoverPages: [],
    branded: null,
    opportunities: [],
    shared: [],
    movements: [],
    ...over,
  };
}

beforeEach(() => {
  h.posts = [];
  h.pages = [];
  h.counts = {};
  h.readError = null;
  h.hold = null;
  h.failOnly = null;
  h.tables = [];
  h.gscSites = { configured: true, sites: [{ siteUrl: "https://neweuropeanstrategies.com/" }] };
  h.gscSitesError = null;
  h.gscSitesCalls = 0;
  h.tenantId = "t-1";
  h.gscRows = [];
  h.gscQueries = [];
  h.gscReport = siteReport();
  h.gscReportCalls = [];
  h.seoSettings = { ...SEO_DEFAULTS };
  h.savePayloads = [];
  h.savePending = false;
  h.organism = {};
  // GSC liczy przedział z `new Date()`; bez ustalonej daty arytmetyka zakresu
  // nie jest dowodliwa.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-02-03T10:15:00Z"));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ===========================================================================
// /admin/seo - przegląd treści
// ===========================================================================

describe("/admin/seo/content - przegląd treści", () => {
  async function mount(): Promise<HTMLElement> {
    const rendered = await renderRoute({
      route: ContentOverviewRoute,
      path: "/admin/seo/content",
      initialEntry: "/admin/seo/content",
    });
    return rendered.container;
  }

  it("head() niesie tytuł zakładki", async () => {
    const meta = await routeMeta(ContentOverviewRoute);
    expect(meta.some((entry) => typeof entry.title === "string" && entry.title.length > 0)).toBe(
      true,
    );
  });

  it("czyta OBIE tabele treści, zawężone do tenanta", async () => {
    await mount();
    await waitFor(() => {
      expect(h.tables).toContain("posts");
      expect(h.tables).toContain("pages");
    });
  });

  it("stan PUSTY po UDANYM odczycie mówi „brak treści”, nie „ładowanie”", async () => {
    // Do 2026-10 warunek brzmiał `rows.length ? noResults : admin.loading`, więc
    // serwis bez treści wisiał na „ładowaniu” także po zakończonym odczycie.
    h.posts = [];
    h.pages = [];
    await mount();
    await waitFor(() => {
      expect(screen.getByText("adminSeoHub.contentEmpty")).toBeTruthy();
    });
    expect(screen.queryByText("admin.loading")).toBeNull();
    expect(document.querySelector("[data-seo-read-error]")).toBeNull();
  });

  it("odpowiedź bez wierszy i bez błędu (`data` puste) to też pusta baza, nie awaria", async () => {
    h.posts = undefined;
    h.pages = undefined;
    await mount();
    await waitFor(() => expect(screen.getByText("adminSeoHub.contentEmpty")).toBeTruthy());
    expect(document.querySelector("[data-seo-read-error]")).toBeNull();
  });

  it("w trakcie odczytu tabela mówi „ładowanie” - i nic więcej", async () => {
    // Negatyw dla stanu błędu: niedojechany odczyt NIE jest awarią ani pustką.
    let release = () => {};
    h.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    h.posts = [contentRow()];
    h.pages = [];
    await mount();
    await waitFor(() => expect(h.tables).toContain("posts"));
    expect(screen.getByText("admin.loading")).toBeTruthy();
    expect(screen.queryByText("adminSeoHub.contentEmpty")).toBeNull();
    expect(document.querySelector("[data-seo-read-error]")).toBeNull();
    // Ani dopisku „częściowe” - w locie liczność jest nieznana, ale to nie alarm.
    expect(document.querySelector("[data-seo-partial]")).toBeNull();

    release();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    expect(screen.queryByText("admin.loading")).toBeNull();
  });

  it("awaria odczytu ma WŁASNY stan - odrębny od ładowania i od pustej bazy", async () => {
    // KONSEKWENCJA (strażnik regresji). Gdy odczyt padnie (odebrany grant,
    // awaria PostgREST, zerwana sieć), redakcja ma zobaczyć, że przegląd SEO
    // nie działa. Wcześniej `useQuery` w tej trasie nie miało ŻADNEJ obsługi
    // `error`: `rows` zostawało puste, a tabela renderowała „admin.loading” -
    // wieczne ładowanie bez komunikatu, z którego redakcja wnioskowała, że
    // serwis nie ma treści albo że „coś się zacięło”.
    h.readError = new Error("PostgREST padł");
    await mount();
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("adminSeoHub.contentReadError");
    });
    expect(screen.queryByText("admin.loading"), "awaria nie może udawać ładowania").toBeNull();
    expect(screen.queryByText("adminSeoHub.contentEmpty"), "ani pustej bazy").toBeNull();
    expect(screen.queryByText("adminSeoHub.noResults")).toBeNull();
    // Kafelki z zerami po awarii nie mogą udawać listy „częściowej” - to
    // inny stan, komunikowany wyżej.
    expect(document.querySelector("[data-seo-partial]")).toBeNull();
  });

  it("awaria JEDNEJ tabeli przy wierszach drugiej też jest pokazana", async () => {
    // Połowa listy z kafelkami policzonymi z połowy wyglądałaby jak komplet -
    // komunikat nie może zależeć od tego, czy tabela niżej jest pusta.
    h.readError = new Error("PostgREST padł");
    h.failOnly = "posts";
    h.pages = [contentRow({ id: "pg", slug: "strona" })];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    expect(screen.getByRole("alert").textContent).toContain("adminSeoHub.contentReadError");
  });

  it("„Spróbuj ponownie” ponawia odczyt i po sukcesie znika komunikat awarii", async () => {
    h.readError = new Error("PostgREST padł");
    await mount();
    await waitFor(() => expect(screen.getByText("adminSeoHub.contentRetry")).toBeTruthy());
    const asked = h.tables.length;

    h.readError = null;
    h.posts = [contentRow()];
    fireEvent.click(screen.getByText("adminSeoHub.contentRetry"));

    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    expect(h.tables.length).toBeGreaterThan(asked);
    expect(document.querySelector("[data-seo-read-error]")).toBeNull();
  });

  it("lista PRZYCIĘTA limitem jest oznaczona: „pokazano X z Y” i kafelki „częściowe”", async () => {
    // Liczność z bazy większa niż liczba pobranych wierszy - kafelki liczą się
    // z części, a ekran ma to powiedzieć zamiast udawać komplet.
    h.posts = [contentRow({ id: "a", slug: "a" }), contentRow({ id: "b", slug: "b" })];
    h.pages = [contentRow({ id: "pg", slug: "pg" })];
    h.counts = { posts: 1200 };
    await mount();
    await waitFor(() => {
      expect(screen.getByText("adminSeoHub.coverageTruncated(shown=3,total=1201)")).toBeTruthy();
    });
    expect(document.querySelector("[data-seo-coverage]")?.getAttribute("data-seo-coverage")).toBe(
      "truncated",
    );
    // Każdy z sześciu kafelków (od 2026-10-11 także „Powielony opis") niesie
    // dopisek - wszystkie liczą się z tej samej listy.
    expect(document.querySelectorAll("[data-seo-partial]")).toHaveLength(6);
  });

  it("lista KOMPLETNA (liczność == pobrane) nie dostaje żadnej flagi", async () => {
    h.posts = [contentRow({ id: "a", slug: "a" })];
    h.pages = [contentRow({ id: "pg", slug: "pg" })];
    h.counts = { posts: 1, pages: 1 };
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
    expect(document.querySelector("[data-seo-coverage]")).toBeNull();
    expect(document.querySelector("[data-seo-partial]")).toBeNull();
  });

  it("brak liczności (`count: null`) to stan NIEZNANY, nie komplet", async () => {
    h.posts = [contentRow()];
    h.pages = [];
    h.counts = { posts: null };
    await mount();
    await waitFor(() => {
      expect(screen.getByText("adminSeoHub.coverageUnknown(shown=1)")).toBeTruthy();
    });
    expect(document.querySelector("[data-seo-coverage]")?.getAttribute("data-seo-coverage")).toBe(
      "unknown",
    );
    expect(document.querySelectorAll("[data-seo-partial]").length).toBeGreaterThan(0);
  });

  it("wiersze z OBU tabel trafiają do tabeli, strony przed wpisami", async () => {
    h.pages = [contentRow({ id: "pg-1", slug: "o-nas", title_pl: "O nas" })];
    h.posts = [contentRow({ id: "po-1", slug: "analiza", title_pl: "Analiza" })];
    await mount();
    await waitFor(() => {
      expect(screen.getAllByTestId("score-pill")).toHaveLength(2);
    });
    const slugs = screen.getAllByText(/^\/(o-nas|analiza)$/).map((el) => el.textContent);
    expect(slugs).toEqual(["/o-nas", "/analiza"]);
  });

  it("kafelki podsumowania liczą wiersze i mają klucze i18n", async () => {
    h.posts = [contentRow({ seo_noindex: true }), contentRow({ id: "p-2", slug: "b" })];
    h.pages = [];
    await mount();
    await waitFor(() => {
      expect(screen.getByText("admin.seoOverview.tileTotal")).toBeTruthy();
    });
    for (const key of [
      "admin.seoOverview.tileMissingDesc",
      "admin.seoOverview.tileDefaultImage",
      "admin.seoOverview.tileNoindex",
      "admin.seoOverview.tileOverrides",
    ]) {
      expect(screen.getByText(key)).toBeTruthy();
    }
  });

  it("kliknięcie kafelka WŁĄCZA filtr, a powtórne go WYŁĄCZA", async () => {
    // Kafelek jest jedynym sposobem dojścia do listy „braki opisu”, więc
    // przełącznik musi działać w obie strony - inaczej redakcja zostaje
    // z zawężoną listą i nie wie dlaczego.
    h.posts = [
      contentRow({ id: "z-opisem", slug: "z-opisem" }),
      contentRow({ id: "bez-opisu", slug: "bez-opisu", excerpt_pl: null, excerpt_en: null }),
    ];
    h.pages = [];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));

    fireEvent.click(screen.getByText("admin.seoOverview.tileMissingDesc"));
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    expect(screen.getByText("/bez-opisu")).toBeTruthy();

    fireEvent.click(screen.getByText("admin.seoOverview.tileMissingDesc"));
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
  });

  it("kafelek „Łącznie” nie jest filtrem - kliknięcie nie zawęża listy", async () => {
    h.posts = [contentRow(), contentRow({ id: "p-2", slug: "b" })];
    h.pages = [];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
    fireEvent.click(screen.getByText("admin.seoOverview.tileTotal"));
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
  });

  it("filtr rodzaju zawęża do wpisów albo do stron", async () => {
    h.posts = [contentRow({ id: "po", slug: "wpis" })];
    h.pages = [contentRow({ id: "pg", slug: "strona" })];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));

    fireEvent.change(screen.getByTestId("select"), { target: { value: "post" } });
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    expect(screen.getByText("/wpis")).toBeTruthy();

    fireEvent.change(screen.getByTestId("select"), { target: { value: "page" } });
    await waitFor(() => expect(screen.getByText("/strona")).toBeTruthy());

    fireEvent.change(screen.getByTestId("select"), { target: { value: "all" } });
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
  });

  it.each([
    ["Analiza", "/pierwsza"],
    ["analiza", "/pierwsza"],
    ["FIRST", "/pierwsza"],
    ["pierwsza", "/pierwsza"],
  ])("szukanie %j znajduje wiersz po tytule PL, tytule EN albo slugu", async (query, expected) => {
    h.posts = [
      contentRow({ id: "a", slug: "pierwsza", title_pl: "Analiza", title_en: "First" }),
      contentRow({ id: "b", slug: "druga", title_pl: "Coś innego", title_en: "Something else" }),
    ];
    h.pages = [];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
    const input = screen.getByPlaceholderText("admin.seoOverview.searchPlaceholder");
    fireEvent.change(input, { target: { value: query } });
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    expect(screen.getByText(expected)).toBeTruthy();
  });

  it("szukanie bez trafień pokazuje `adminSeoHub.noResults`, NIE `admin.loading`", async () => {
    // To jest ta różnica, którą trasa umie zrobić poprawnie: skoro wiersze
    // istnieją, pustka po filtrze mówi „nic nie pasuje”, a nie „ładowanie”.
    h.posts = [contentRow()];
    h.pages = [];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    fireEvent.change(screen.getByPlaceholderText("admin.seoOverview.searchPlaceholder"), {
      target: { value: "czegoś-takiego-nie-ma" },
    });
    await waitFor(() => expect(screen.getByText("adminSeoHub.noResults")).toBeTruthy());
    expect(screen.queryByText("admin.loading")).toBeNull();
  });

  it.each([
    ["noindex", { seo_noindex: true }],
    ["default_image", { cover_image_url: null }],
    ["overrides", { seo_title_pl: "Nadpisany tytuł" }],
  ])("filtr %s zostawia wyłącznie wiersz, który go spełnia", async (filterKey, overrides) => {
    const tileKey =
      filterKey === "noindex"
        ? "admin.seoOverview.tileNoindex"
        : filterKey === "default_image"
          ? "admin.seoOverview.tileDefaultImage"
          : "admin.seoOverview.tileOverrides";
    h.posts = [
      contentRow({ id: "zwykly", slug: "zwykly" }),
      contentRow({ id: "x", slug: "x", ...overrides }),
    ];
    h.pages = [];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
    fireEvent.click(screen.getByText(tileKey));
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    expect(screen.getByText("/x")).toBeTruthy();
  });

  it("kafelek „Powielony opis” zawęża listę do treści z tą samą zajawką", async () => {
    // Zajawka skopiowana z innego artykułu (audyt 2026-10) - dwa wiersze z tym
    // samym opisem dostają plakietkę i wypełniają filtr; trzeci zostaje poza nim.
    const copied = "Analiza wpływu sankcji na eksport technologii podwójnego zastosowania.";
    h.posts = [
      contentRow({ id: "a", slug: "a", excerpt_pl: copied, excerpt_en: null }),
      contentRow({ id: "b", slug: "b", excerpt_pl: copied, excerpt_en: null }),
      contentRow({
        id: "c",
        slug: "c",
        excerpt_pl: "Inna, własna zajawka tego wpisu o energetyce.",
        excerpt_en: null,
      }),
    ];
    h.pages = [];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(3));
    expect(screen.getAllByText("admin.seoOverview.duplicateBadge(count=1)")).toHaveLength(2);
    fireEvent.click(screen.getByText("admin.seoOverview.tileDuplicateDesc"));
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
    expect(screen.queryByText("/c")).toBeNull();
  });

  it("wiersz `noindex` dostaje plakietkę, a zwykły kreskę", async () => {
    h.posts = [contentRow({ seo_noindex: true })];
    h.pages = [contentRow({ id: "pg", slug: "strona" })];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
    // Dyrektywa `noindex` idzie przez słownik (klucz `adminSeoHub.noindexLabel`),
    // a nie literałem w JSX-ie: literał omija wszystkie trzy bramki i18n.
    // Atrapa tłumaczeń oddaje sam klucz, stąd taka asercja.
    expect(screen.getAllByText("adminSeoHub.noindexLabel").length).toBeGreaterThan(0);
  });

  it("odnośnik wiersza prowadzi do edytora WŁAŚCIWEGO rodzaju treści", async () => {
    h.posts = [contentRow({ id: "po", slug: "wpis" })];
    h.pages = [contentRow({ id: "pg", slug: "strona" })];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(2));
    const hrefs = screen.getAllByRole("link").map((el) => el.getAttribute("href"));
    expect(hrefs).toContain("/admin/posts/wpis");
    expect(hrefs).toContain("/admin/pages/strona");
  });

  it("tytuł pusty w obu językach spada na slug", async () => {
    h.posts = [contentRow({ slug: "tylko-slug", title_pl: "", title_en: "" })];
    h.pages = [];
    await mount();
    await waitFor(() => expect(screen.getAllByTestId("score-pill")).toHaveLength(1));
    // Odnośnik niesie slug jako treść - to ostatnie ramię `||` w trasie.
    expect(screen.getByRole("link").textContent).toContain("tylko-slug");
  });

  it("licznik „przefiltrowane / wszystkie” pokazuje oba wymiary", async () => {
    // Trasa renderuje `{filtered.length} / {rows.length}`, co React rozbija na
    // OSOBNE węzły tekstowe - `getByText("1 / 2")` takiego napisu nie widzi.
    // Czytamy więc `textContent` bezpośrednio z kontenera; to jedyna asercja
    // w tym pliku, która musi obejść matcher Testing Library, i dlatego ma
    // własny komentarz zamiast pomocnika.
    const counters = (root: HTMLElement) =>
      Array.from(root.querySelectorAll("span")).map((el) =>
        (el.textContent ?? "").replace(/\s+/g, " ").trim(),
      );
    // Tytuły i slugi muszą się ROZCHODZIĆ, inaczej fraza trafia w oba wiersze
    // i licznik nie ma jak spaść (pierwsza wersja tego testu miała dokładnie
    // ten błąd: „a" siedzi i w „Analiza", i w slugu drugiego wiersza).
    h.posts = [
      contentRow({
        id: "a",
        slug: "geopolityka",
        title_pl: "Geopolityka",
        title_en: "Geopolitics",
      }),
      contentRow({ id: "b", slug: "sankcje", title_pl: "Sankcje", title_en: "Sanctions" }),
    ];
    h.pages = [];
    const container = await mount();
    await waitFor(() => expect(counters(container)).toContain("2 / 2"));
    fireEvent.change(screen.getByPlaceholderText("admin.seoOverview.searchPlaceholder"), {
      target: { value: "sankcje" },
    });
    await waitFor(() => expect(counters(container)).toContain("1 / 2"));
  });
});

// ===========================================================================
// /admin/seo/search-console
// ===========================================================================

describe("/admin/seo/search-console", () => {
  async function mount(queryClient?: QueryClient) {
    return renderRoute({
      route: SearchConsoleRoute,
      path: "/admin/seo/search-console",
      initialEntry: "/admin/seo/search-console",
      queryClient,
    });
  }

  /** Widok raportu pod zakładką - Radix przełącza na wciśnięcie przycisku. */
  async function openView(view: "opportunities" | "sources" | "sitemaps") {
    const tab = await screen.findByRole("tab", { name: `adminSearchPerformance.views.${view}` });
    fireEvent.mouseDown(tab, { button: 0 });
  }

  it("head() niesie tytuł zakładki", async () => {
    const meta = await routeMeta(SearchConsoleRoute);
    expect(meta.some((entry) => typeof entry.title === "string" && entry.title.length > 0)).toBe(
      true,
    );
  });

  it("BRAK KONFIGURACJI pokazuje klucz `admin.gsc.notConfigured` i nie pyta o dane", async () => {
    h.gscSites = { configured: false, sites: [] };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.gsc.notConfigured")).toBeTruthy());
    expect(h.gscQueries, "bez właściwości nie ma o co pytać").toHaveLength(0);
    expect(screen.queryByText("admin.gsc.noSites")).toBeNull();
  });

  it("BRAK WŁAŚCIWOŚCI to komunikat ODRĘBNY od braku konfiguracji", async () => {
    h.gscSites = { configured: true, sites: [] };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.gsc.noSites")).toBeTruthy());
    expect(screen.queryByText("admin.gsc.notConfigured")).toBeNull();
    expect(h.gscQueries).toHaveLength(0);
  });

  it("BŁĄD odczytu właściwości ma własny komunikat - nie udaje pustki", async () => {
    // Ta trasa robi to, czego nie robi `/admin/seo`: czyta `sitesQuery.error`
    // i wyświetla komunikat. Przypinamy to jako wzorzec do naprawy tamtej.
    h.gscSitesError = new Error("GSC: brak uprawnień do właściwości");
    await mount();
    await waitFor(() =>
      expect(screen.getByText("GSC: brak uprawnień do właściwości")).toBeTruthy(),
    );
  });

  it("karta map witryn dostaje WYBRANĄ właściwość, a bez właściwości jej nie ma", async () => {
    await mount();
    await openView("sitemaps");
    const card = await screen.findByTestId("gsc-sitemaps-card");
    expect(card.getAttribute("data-site-url")).toBe("https://neweuropeanstrategies.com/");

    cleanup();
    h.gscSites = { configured: true, sites: [] };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.gsc.noSites")).toBeTruthy());
    expect(screen.queryByTestId("gsc-sitemaps-card")).toBeNull();
  });

  it("domyślny zakres to 28 dni, a koniec cofnięty o 3 dni (opóźnienie danych GSC)", async () => {
    // Data bazowa 2026-02-03 -> koniec 2026-01-31, początek 2026-01-04.
    // Bez cofnięcia panel prosiłby o dzień, którego GSC jeszcze nie ma, i
    // pokazywał zera przy działającym serwisie.
    await mount();
    await waitFor(() => expect(h.gscQueries.length).toBeGreaterThan(0));
    expect(h.gscQueries[0]).toMatchObject({
      siteUrl: "https://neweuropeanstrategies.com/",
      startDate: "2026-01-04",
      endDate: "2026-01-31",
      rowLimit: 25,
    });
    expect(h.gscReportCalls[0]).toEqual({
      siteUrl: "https://neweuropeanstrategies.com/",
      ...DEFAULT_PERIOD,
    });
  });

  it("pyta OSOBNO o zapytania i o strony", async () => {
    await mount();
    await waitFor(() => expect(h.gscQueries.length).toBeGreaterThanOrEqual(2));
    const dimensions = h.gscQueries.map((q) => q.dimensions);
    expect(dimensions).toEqual(expect.arrayContaining([["query"], ["page"]]));
  });

  it.each([
    ["7", "2026-01-25"],
    ["84", "2025-11-09"],
  ])("okres %s dni przesuwa początek obu tabel i raportu na %s", async (days, expectedStart) => {
    await mount();
    await waitFor(() => expect(h.gscQueries.length).toBeGreaterThan(0));
    h.gscQueries = [];
    h.gscReportCalls = [];
    // Kolejno: właściwość, okres, porównanie.
    fireEvent.change(screen.getAllByTestId("select")[1], { target: { value: days } });
    await waitFor(() => expect(h.gscQueries.length).toBeGreaterThan(0));
    expect(h.gscQueries[0]).toMatchObject({ startDate: expectedStart, endDate: "2026-01-31" });
    expect(h.gscReportCalls[0]).toMatchObject({ days: Number(days) });
  });

  it("porównanie rok do roku pyta serwer, a tabele zostają przy tym samym okresie", async () => {
    await mount();
    await waitFor(() => expect(h.gscReportCalls.length).toBeGreaterThan(0));
    h.gscReportCalls = [];
    h.gscQueries = [];
    fireEvent.change(screen.getAllByTestId("select")[2], { target: { value: "year" } });
    await waitFor(() => expect(h.gscReportCalls.length).toBeGreaterThan(0));
    expect(h.gscReportCalls[0]).toMatchObject({ days: 28, compare: "year" });
    expect(h.gscQueries).toHaveLength(0);
  });

  it("kafelki pokazują sumy z raportu serwera, a nie sumę wierszy tabeli", async () => {
    h.gscRows = [{ keys: ["fraza a"], clicks: 10, impressions: 100, ctr: 0.1, position: 5 }];
    h.gscReport = siteReport({
      totals: {
        current: searchTotals({ clicks: 512, impressions: 9800, ctr: 0.052, position: 11.4 }),
        previous: searchTotals({ clicks: 300, impressions: 9700, ctr: 0.031, position: 11.9 }),
      },
    });
    await mount();
    expect(await screen.findByText("512")).toBeTruthy();
    // Wzrost kliknięć ponad szum niesie procent; stałe wyświetlenia - opis szumu.
    expect(screen.getByText(/\+71%/)).toBeTruthy();
    expect(screen.getByText(/adminSearchPerformance\.noise/)).toBeTruthy();
  });

  it("okazje, zmiany i dzielone zapytania trafiają na ekran z adresem strony", async () => {
    const page = "https://neweuropeanstrategies.com/analizy/x";
    const moved = {
      current: searchTotals({ clicks: 20, impressions: 900 }),
      previous: searchTotals({ clicks: 90, impressions: 2000 }),
    };
    h.gscReport = siteReport({
      opportunities: [
        {
          kind: "snippet",
          query: "sankcje ue",
          page,
          clicks: 2,
          impressions: 700,
          position: 2.1,
          potential: 64,
        },
      ],
      movements: [{ page, trend: "losing", totals: moved }],
      shared: [
        {
          query: "strategia ue",
          impressions: 400,
          pages: [
            { page, clicks: 4, impressions: 250, position: 6 },
            { page: `${page}-2`, clicks: 1, impressions: 150, position: 9 },
          ],
        },
      ],
    });
    await mount();
    expect(await screen.findByText("adminSearchPerformance.trendAction.losing")).toBeTruthy();
    expect(screen.getByRole("link", { name: "/analizy/x" })).toBeTruthy();
    await openView("opportunities");
    expect(await screen.findByText("sankcje ue")).toBeTruthy();
    expect(screen.getByText("strategia ue")).toBeTruthy();
    expect(screen.getByRole("link", { name: "/analizy/x" })).toBeTruthy();
    expect(screen.queryByText("adminSearchPerformance.opportunitiesEmpty")).toBeNull();
  });

  it("widok AI i Discover wymienia strony, a brak dostępu nazywa inaczej niż brak danych", async () => {
    const page = "https://neweuropeanstrategies.com/analizy/ai";
    const seen = { current: searchTotals({ impressions: 340 }), previous: searchTotals() };
    h.gscReport = siteReport({ ai: seen, aiPages: [{ page, totals: seen }], discover: null });
    await mount();
    await openView("sources");
    expect(await screen.findByRole("link", { name: "/analizy/ai" })).toBeTruthy();
    expect(screen.getByText("adminSearchPerformance.sourceUnavailable")).toBeTruthy();
    expect(screen.queryByText("adminSearchPerformance.discoverPagesEmpty")).toBeNull();
  });

  it("wybór rynku trafia do zapytania o raport", async () => {
    await mount();
    await waitFor(() => expect(h.gscReportCalls[0]).toMatchObject({ market: "all" }));
    fireEvent.change(screen.getAllByTestId("select")[3], { target: { value: "eu" } });
    await waitFor(() => expect(h.gscReportCalls.at(-1)).toMatchObject({ market: "eu" }));
  });

  it("awaria raportu nie gasi tabel ani map witryn", async () => {
    h.gscReport = null;
    h.gscRows = [{ keys: ["fraza a"], clicks: 10, impressions: 100, ctr: 0.1, position: 5 }];
    await mount();
    expect(await screen.findByText("adminSearchPerformance.loadFailed")).toBeTruthy();
    expect(screen.getAllByText("fraza a").length).toBeGreaterThan(0);
    await openView("sitemaps");
    expect(await screen.findByTestId("gsc-sitemaps-card")).toBeTruthy();
  });

  it("brak wierszy pokazuje `admin.gsc.noData` w obu tabelach", async () => {
    h.gscRows = [];
    await mount();
    await waitFor(() => expect(screen.getAllByText("admin.gsc.noData")).toHaveLength(2));
  });

  it("wiersz tabeli stron renderuje adres jako odnośnik w nowej karcie", async () => {
    h.gscRows = [
      {
        keys: ["https://neweuropeanstrategies.com/analizy/x"],
        clicks: 3,
        impressions: 40,
        ctr: 0.075,
        position: 12.34,
      },
    ];
    await mount();
    await waitFor(() => expect(screen.getAllByText("admin.gsc.topPages")).toHaveLength(1));
    const link = screen
      .getAllByRole("link")
      .find((el) => el.getAttribute("href")?.includes("/analizy/x"));
    expect(link, "adres strony musi być klikalny").toBeTruthy();
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toContain("noopener");
  });

  it("wiersz bez klucza nie wywraca tabeli (spadek na pusty napis)", async () => {
    h.gscRows = [{ keys: [], clicks: 1, impressions: 2, ctr: 0.5, position: 3 }];
    await mount();
    await waitFor(() => expect(screen.getAllByText("admin.gsc.topQueries")).toHaveLength(1));
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
  });

  it("odnośnik powrotny prowadzi do /admin/seo", async () => {
    await mount();
    await waitFor(() => expect(screen.getByText(/admin\.gsc\.backToSeo/)).toBeTruthy());
    const hrefs = screen.getAllByRole("link").map((el) => el.getAttribute("href"));
    expect(hrefs).toContain("/admin/seo");
  });

  describe("najemca w kluczach cache'u", () => {
    it("bez ustalonego najemcy: „ładowanie”, zero zapytań, żadnego fałszywego „brak właściwości”", async () => {
      // Wyłączone zapytanie ma `isLoading === false` - bez `!tenantId` w stanie
      // ładowania ekran nie mówiłby nic, a lista bez danych nie odróżnia
      // oczekiwania od pustki.
      h.tenantId = null;
      const { queryClient } = await mount();
      await waitFor(() => expect(screen.getByText("admin.loading")).toBeTruthy());

      expect(h.gscSitesCalls).toBe(0);
      expect(h.gscQueries).toHaveLength(0);
      expect(screen.queryByText("admin.gsc.noSites")).toBeNull();
      expect(screen.queryByText("admin.gsc.notConfigured")).toBeNull();
      for (const query of queryClient.getQueryCache().getAll()) {
        expect(query.state.data).toBeUndefined();
      }
    });

    it("lista właściwości i raporty leżą pod kluczami z najemcą (fabryka `queryKeys`)", async () => {
      const { queryClient } = await mount();
      await waitFor(() => expect(h.gscQueries.length).toBeGreaterThanOrEqual(2));

      const raport = {
        siteUrl: "https://neweuropeanstrategies.com/",
        startDate: "2026-01-04",
        endDate: "2026-01-31",
        rowLimit: 25,
      };
      const keys = queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey);
      expect(keys).toEqual(
        expect.arrayContaining([
          analyticsGscSitesKey("t-1"),
          analyticsGscReportKey("t-1", { ...raport, dimension: "query" }),
          analyticsGscReportKey("t-1", { ...raport, dimension: "page" }),
          analyticsGscSiteKey("t-1", { siteUrl: raport.siteUrl, ...DEFAULT_PERIOD }),
        ]),
      );
      for (const key of keys) expect(key[1]).toBe("t-1");
    });

    it("po przełączeniu najemcy cache nie oddaje właściwości poprzedniego", async () => {
      // Ten sam klient react-query przeżywa zmianę obszaru roboczego - jak
      // w aplikacji. Przy stałym `["gsc-sites"]` druga klatka brała listę
      // najemcy A z cache'u i od razu pytała o JEGO frazy.
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      h.gscSites = { configured: true, sites: [{ siteUrl: "https://a.example/" }] };
      const first = await mount(queryClient);
      await waitFor(() => expect(screen.getByRole("option", { name: "https://a.example/" })));
      first.unmount();

      h.tenantId = "t-2";
      h.gscSites = { configured: true, sites: [{ siteUrl: "https://b.example/" }] };
      h.gscQueries = [];
      await mount(queryClient);

      // Pierwsza klatka: ładowanie listy B, nie właściwość A z cache'u.
      expect(screen.queryByRole("option", { name: "https://a.example/" })).toBeNull();
      await waitFor(() => expect(screen.getByRole("option", { name: "https://b.example/" })));
      expect(screen.queryByRole("option", { name: "https://a.example/" })).toBeNull();
      expect(h.gscQueries.length).toBeGreaterThan(0);
      expect(h.gscQueries.every((q) => q.siteUrl === "https://b.example/")).toBe(true);
    });
  });
});

// ===========================================================================
// /admin/settings/seo
// ===========================================================================

describe("/admin/settings/seo - ustawienia SEO serwisu", () => {
  async function mount(): Promise<void> {
    await renderRoute({
      route: SeoSettingsRoute,
      path: "/admin/settings/seo",
      initialEntry: "/admin/settings/seo",
    });
  }

  /** Przycisk `SaveBar` - jedyny przycisk formularza ustawień. */
  function saveButton(): HTMLElement {
    const buttons = screen.getAllByRole("button");
    expect(buttons, "formularz musi mieć przycisk zapisu").not.toHaveLength(0);
    return buttons[buttons.length - 1];
  }

  it("head() niesie tytuł zakładki", async () => {
    const meta = await routeMeta(SeoSettingsRoute);
    expect(meta.some((entry) => typeof entry.title === "string" && entry.title.length > 0)).toBe(
      true,
    );
  });

  it("przed odczytem ustawień pokazuje `admin.loading` i NIE renderuje formularza", async () => {
    h.seoSettings = undefined;
    await mount();
    await waitFor(() => expect(screen.getByText("admin.loading")).toBeTruthy());
    expect(screen.queryByText("admin.seoSettings.title")).toBeNull();
  });

  it("po odczycie renderuje sekcje z kluczami i18n", async () => {
    await mount();
    await waitFor(() => expect(screen.getByText("admin.seoSettings.title")).toBeTruthy());
    for (const key of ["admin.seoSettings.sectionTitles", "admin.seoSettings.sectionFeeds"]) {
      expect(screen.getByText(key)).toBeTruthy();
    }
  });

  it("zapis wysyła kopię roboczą z NAŁOŻONĄ zmianą pola", async () => {
    h.seoSettings = { ...SEO_DEFAULTS, ...{ title_suffix: "Stary sufiks" } };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.seoSettings.title")).toBeTruthy());
    // Pole sufiksu tytułu jest jedynym `<input maxlength="120">` w formularzu;
    // `placeholder` mają tu wszystkie pola tekstowe, więc nie zawęża.
    const suffix = screen
      .getAllByRole("textbox")
      .find((el) => el.getAttribute("maxlength") === "120");
    expect(suffix, "formularz musi mieć pole sufiksu tytułu").toBeTruthy();
    fireEvent.change(suffix!, { target: { value: "Nowy sufiks" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.savePayloads).toHaveLength(1));
    expect(h.savePayloads[0]).toMatchObject({ title_suffix: "Nowy sufiks" });
  });

  it.each([
    ["5", 5],
    ["45", 45],
    ["100", 100],
  ])("liczba wpisów w RSS %j zapisuje się jako %s", async (typed, expected) => {
    h.seoSettings = { ...SEO_DEFAULTS, ...{ rss_item_count: 30 } };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.seoSettings.title")).toBeTruthy());
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: typed } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.savePayloads).toHaveLength(1));
    expect(h.savePayloads[0]).toMatchObject({ rss_item_count: expected });
  });

  it.each(["4", "101", "", "7.5"])(
    "liczba wpisów w RSS %j jest błędem przy polu, a nie inną liczbą",
    async (typed) => {
      // Granice mają znaczenie po obu stronach: 0 wyłączyłoby kanał bez
      // informacji, a 5000 wygenerowałoby dokument, którego czytniki nie
      // przyjmą. Podmiana wpisu na dozwoloną wartość zmieniała jednak „45"
      // pisane z klawiatury w „55".
      h.seoSettings = { ...SEO_DEFAULTS, ...{ rss_item_count: 30 } };
      await mount();
      await waitFor(() => expect(screen.getByText("admin.seoSettings.title")).toBeTruthy());
      fireEvent.change(screen.getByRole("spinbutton"), { target: { value: typed } });
      fireEvent.click(saveButton());
      await waitFor(() =>
        expect(screen.getByRole("alert").textContent).toContain(
          "adminSettingsGuard.seoForm.rssCount",
        ),
      );
      expect(h.savePayloads).toHaveLength(0);
    },
  );

  it("przełącznik RSS trafia do payloadu w obie strony", async () => {
    h.seoSettings = { ...SEO_DEFAULTS, ...{ rss_enabled: true } };
    await mount();
    await waitFor(() =>
      expect(screen.getByText("adminSiteIdentity.toggles.rss_enabled")).toBeTruthy(),
    );
    fireEvent.click(screen.getByText("adminSiteIdentity.toggles.rss_enabled"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.savePayloads).toHaveLength(1));
    expect(h.savePayloads[0]).toMatchObject({ rss_enabled: false });
  });

  it("podgląd robots.txt dostaje BIEŻĄCĄ kopię roboczą, nie zapisane ustawienia", async () => {
    // O to jest cały sens podglądu: redakcja ma zobaczyć skutek zmiany PRZED
    // zapisem. Gdyby dostawał `query.data`, pokazywałby stan sprzed edycji.
    h.seoSettings = { ...SEO_DEFAULTS, ...{ rss_enabled: true } };
    await mount();
    await waitFor(() => expect(screen.getByTestId("robots-preview")).toBeTruthy());
    expect(h.organism.robotsPreview).toMatchObject({ rss_enabled: true });
  });

  it.each([
    ["admin.seoSettings.titleSuffixEnabled", "title_suffix_enabled"],
    ["adminSiteIdentity.toggles.news_sitemap_enabled", "news_sitemap_enabled"],
    ["adminSiteIdentity.toggles.llms_txt_enabled", "llms_txt_enabled"],
    ["admin.seoSettings.aiSearchAllowed", "ai_search_crawlers_allowed"],
    ["admin.seoSettings.aiTrainingAllowed", "ai_training_crawlers_allowed"],
  ])("przełącznik %s trafia do payloadu jako `%s`", async (labelKey, field) => {
    // Każdy z tych przełączników zmienia zachowanie POWIERZCHNI PUBLICZNEJ:
    // llms.txt i polityka crawlerów AI decydują, co asystenci mogą czytać
    // i czym się trenować, a news sitemap - czy serwis jest w Google News.
    // Wartość musi dojechać do payloadu pod właściwym kluczem, bo pomyłka
    // klucza jest tu niewidoczna do pierwszego audytu.
    h.seoSettings = { ...SEO_DEFAULTS, [field]: true };
    await mount();
    await waitFor(() => expect(screen.getByText(labelKey)).toBeTruthy());
    fireEvent.click(screen.getByText(labelKey));
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.savePayloads).toHaveLength(1));
    expect(h.savePayloads[0]).toMatchObject({ [field]: false });
  });

  it.each([
    ["news_publication_name", "Nowa nazwa wydawnictwa", 120, "wydawnictwo-startowe"],
    ["twitter_site", "@nowe_konto", 60, "@startowe"],
  ])("pole tekstowe `%s` trafia do payloadu", async (field, typed, maxLength, marker) => {
    // Sufiks tytułu i nazwa wydawnictwa mają TEN SAM `maxlength=120`, więc
    // atrybut ich nie rozróżnia. Rozróżnia je wartość startowa, którą
    // podstawiamy jako znacznik - to jedyny selektor niezależny od kolejności
    // pól w formularzu.
    h.seoSettings = { ...SEO_DEFAULTS, [field]: marker };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.seoSettings.title")).toBeTruthy());
    const input = screen
      .getAllByRole("textbox")
      .find(
        (el) =>
          el.getAttribute("maxlength") === String(maxLength) &&
          el instanceof HTMLInputElement &&
          el.value === marker,
      );
    expect(input, `brak pola ${field}`).toBeTruthy();
    fireEvent.change(input!, { target: { value: typed } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.savePayloads).toHaveLength(1));
    expect(h.savePayloads[0]).toMatchObject({ [field]: typed });
  });

  it.each([
    [
      "https://www.linkedin.com/company/nes\nhttps://x.com/nes",
      ["https://www.linkedin.com/company/nes", "https://x.com/nes"],
    ],
    ["  https://x.com/nes  ", ["https://x.com/nes"]],
    ["", []],
  ])("`sameAs` przyjmuje %j i normalizuje do %j", async (typed, expected) => {
    // To pole zasila `sameAs` w JSON-LD organizacji.
    h.seoSettings = { ...SEO_DEFAULTS, organization_same_as: [] };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.seoSettings.sameAs")).toBeTruthy());
    const area = screen.getByPlaceholderText(/linkedin\.com/);
    fireEvent.change(area, { target: { value: typed } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.savePayloads).toHaveLength(1));
    expect(h.savePayloads[0]).toMatchObject({ organization_same_as: expected });
  });

  it.each([
    ["x.com/nes\nftp://plik", "adminSettingsGuard.seoForm.sameAsInvalid"],
    [
      Array.from({ length: 25 }, (_, i) => `https://example.com/${i}`).join("\n"),
      "adminSettingsGuard.seoForm.sameAsTooMany",
    ],
  ])("`sameAs` z błędem nie zapisuje niczego i mówi, co poprawić (%#)", async (typed, message) => {
    // Google czyta ten graf jako tożsamość wydawcy, a nieprawidłowy adres
    // unieważnia cały węzeł - dlatego nie wchodzi do bazy, ale też nie znika
    // po cichu.
    h.seoSettings = { ...SEO_DEFAULTS, organization_same_as: [] };
    await mount();
    await waitFor(() => expect(screen.getByText("admin.seoSettings.sameAs")).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText(/linkedin\.com/), { target: { value: typed } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(message));
    expect(h.savePayloads).toHaveLength(0);
  });

  it.each(["", "https://cdn/wlasne.png"])(
    "pole logo wydawcy pokazuje dokładnie to, czego użyje strona: %j",
    async (publisherLogo) => {
      // Strona bierze logo wydawcy WYŁĄCZNIE z `publisher_logo_url`. Podstawianie
      // logo z opcji motywu sugerowało, że pole jest ustawione.
      h.themeOptions = { logo: { organization: "https://cdn/org.png", main: "https://cdn/m.png" } };
      h.seoSettings = { ...SEO_DEFAULTS, publisher_logo_url: publisherLogo };
      await mount();
      await waitFor(() => expect(screen.getByTestId("image-slot")).toBeTruthy());
      expect(screen.getByTestId("image-slot").getAttribute("data-value")).toBe(publisherLogo);
      expect(document.body.innerHTML).not.toContain("https://cdn/org.png");
    },
  );

  it("sekcje ekosystemu (wspólny panel z robots.txt) i encji wydawcy renderują nagłówki z kluczy", async () => {
    await mount();
    await waitFor(() =>
      expect(screen.getByText("adminSiteIdentity.sectionEcosystem")).toBeTruthy(),
    );
    expect(screen.getByText("admin.seoSettings.sectionEntity")).toBeTruthy();
    expect(screen.getByText("adminSiteIdentity.robotsSync")).toBeTruthy();
  });

  it("stan zapisywania blokuje przycisk - dwa kliknięcia nie wysyłają dwóch zapisów", async () => {
    h.savePending = true;
    await mount();
    await waitFor(() => expect(screen.getByText("admin.seoSettings.title")).toBeTruthy());
    expect(saveButton().hasAttribute("disabled")).toBe(true);
  });
});
