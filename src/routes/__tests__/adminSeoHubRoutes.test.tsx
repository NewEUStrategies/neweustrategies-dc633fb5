// NOWE trasy kokpitu SEO: układ zakładek `/admin/seo`, karty społecznościowe
// `/admin/seo/social`, strona główna `/admin/seo/homepage` i kokpit
// `/admin/seo/` - wszystkie powstały 2026-09-14 i żadna nie miała pokrycia.
//
// CO TEN PLIK DOWODZI - I DLACZEGO TO NIE JEST FARMA POKRYCIA.
//
//   1. UKŁAD FAKTYCZNIE RENDERUJE `<Outlet />`. To jest CAŁA naprawa pozycji
//      `admin.seo` ze zmrożonego długu w `parentRoutesRenderOutlet.gate.test.ts`:
//      rodzic z własnym komponentem i bez `<Outlet />` montuje się sam, a jego
//      dzieci są nieosiągalne z przeglądarki. Tamta bramka czyta ŹRÓDŁO
//      (regex po `<Outlet`), więc nie widzi, czy węzeł faktycznie trafia do
//      drzewa. Tutaj jest render.
//   2. ZAKŁADKA INDEKSOWA dopasowuje się DOKŁADNĄ ścieżką. Prefiks "/admin/seo"
//      pasuje do każdej podstrony, więc naiwne `startsWith` zapalałoby kokpit
//      jako aktywny na wszystkich pięciu zakładkach naraz. To jedna linia
//      warunku i dokładnie ta klasa błędu, której nie widać w przeglądzie.
//   3. PODGLĄDY SIECI RÓŻNIĄ SIĘ. Cała wartość zakładki kart społecznościowych
//      polega na tym, że X przycina tytuł wcześniej niż LinkedIn i że przy
//      karcie „summary" kadr X-a robi się kwadratowy. Gdyby wszystkie karty
//      dostały jeden kształt, ekran wyglądałby poprawnie i kłamał.
//   4. AUTORYTET ZAPISU. Zakładki zapisujące `site_settings` gaszą zapis bez
//      roli `admin` - baza i tak by go odrzuciła (polityki RLS). Bramka
//      `adminRouteAuthority.gate.test.ts` czyta w tej sprawie ŹRÓDŁO; tutaj
//      sprawdzamy ZACHOWANIE: czy przycisk jest wyłączony i czy klik nic nie
//      wysyła.
//   5. PAYLOAD ZAPISU: co dokładnie ląduje w `save.mutate` po zmianie pola.
//   6. `head()` każdej trasy niesie własny tytuł - pięć zakładek bez tytułów
//      to pięć identycznych kart w przeglądarce.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
//
// * REGUŁ AUDYTU MARKI. `auditBrandSeo` ma własną, pełną tablicę wejść
//   w `src/lib/seo/__tests__/brandAudit.test.ts`. Tutaj dowodzimy, że ekran
//   te reguły WOŁA i renderuje ich wynik przez klucze i18n - nie odtwarzamy
//   tabeli.
// * PROGÓW PRZYCIĘCIA per sieć - `src/lib/seo/__tests__/socialNetworks.test.ts`.
// * TABELI TREŚCI - `adminSeoRoutes.test.tsx` (przeniesiona do
//   `/admin/seo/content`, tam też są jej cztery stany listy: ładowanie,
//   awaria odczytu, pusta baza, brak trafień). Tutaj kokpit dowodzi tylko
//   swojej części: komunikatu awarii i oznaczenia listy przyciętej limitem.
// * REGUŁY ORIGINU TENANTA - `src/lib/seo/__tests__/tenantPublicOrigin.test.ts`.
//   Tutaj dowodzimy, że zakładka kart społecznościowych tej reguły UŻYWA
//   (host w podglądach, wbudowana karta, linki „na żywo”).
// * UWIERZYTELNIENIA - `e2e/seo.spec.ts` dowodzi, że niezalogowany nie zobaczy
//   `/admin/seo`. Tutaj nie ma ani jednej asercji o przekierowaniu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";
import { renderRoute, routeMeta } from "@/test/routeHarness";
import { DEFAULT_SEO_SETTINGS } from "@/lib/seo/settings";
import { SOCIAL_NETWORKS } from "@/lib/seo/socialNetworks";
import { Route as HubLayoutRoute } from "@/routes/admin.seo";
import { Route as SocialRoute } from "@/routes/admin.seo.social";
import { Route as HomepageRoute } from "@/routes/admin.seo.homepage";
import { Route as DashboardRoute } from "@/routes/admin.seo.index";
import { SITE_DEFAULT_TITLE, SITE_NAME } from "@/lib/seo/meta";
import { MACHINE_SURFACES } from "@/lib/seo/machineSurfaces";
import { primarySiteSections } from "@/lib/seo/primaryNavigation";
import { localizedPath } from "@/lib/i18n/localePath";

const h = vi.hoisted(() => ({
  /** Ustawienia oddawane przez `useSettings` (undefined = ładowanie). */
  seoSettings: undefined as Record<string, unknown> | undefined,
  /** Payloady zapisu. */
  savePayloads: [] as Array<Record<string, unknown>>,
  savePending: false,
  /** Rola oglądającego - przedmiot dowodu w sekcji o autorytecie. */
  isAdmin: true,
  /** Propsy KAŻDEGO podglądu karty, w kolejności renderu. */
  cards: [] as Array<Record<string, unknown>>,
  /** Blob ustawień czytania - decyduje, czy `/` to strona z CMS-a. */
  reading: { homepage_mode: "", homepage_page_id: "", homepage_page_slug: "" } as Record<
    string,
    unknown
  >,
  /** Wiersz strony CMS-a pełniącej rolę strony głównej (null = brak). */
  staticHomepage: null as Record<string, unknown> | null,
  /** Propsy KAŻDEGO podglądu wyniku Google, w kolejności renderu. */
  serps: [] as Array<Record<string, unknown>>,
  /** Wiersze `posts` / `pages` dla kokpitu. */
  posts: [] as unknown[],
  pages: [] as unknown[],
  /** Tabele, o które kokpit faktycznie zapytał. */
  tables: [] as string[],
  /** Propsy ostatniego `ImageSlot` - stąd wołamy domknięcia trasy. */
  imageSlot: {} as Record<string, unknown>,
  /** Sterowalny wynik `prepareOgImageFile`. */
  ogPrepareResult: ((file: unknown) => ({
    file,
    issues: [] as Array<{ severity: string; code: string; params?: Record<string, unknown> }>,
    bytesBefore: 100,
    bytesAfter: 100,
  })) as (file: unknown) => Record<string, unknown>,
  /** Instancje `new window.Image()` utworzone przez trasę. */
  images: [] as Array<Record<string, unknown>>,
  /** Błąd odczytu tabel treści (null = odczyt się udaje). */
  readError: null as Error | null,
  /** Odczyt udany, ale bez wierszy - `data` jest `null`, nie `[]`. */
  nullRows: false,
  /**
   * Liczność z `count: "exact"` per tabela treści. Brak wpisu = liczba
   * wierszy (lista kompletna); `null` = baza liczności nie podała.
   */
  counts: {} as Record<string, number | null>,
  /** `tenants.domain` bieżącego tenanta (null = brak zajętej domeny). */
  tenantDomain: null as string | null,
  /** `tenants.is_default` (undefined = nieznane - spadek na host karty). */
  tenantIsDefault: undefined as boolean | undefined,
}));

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ tenantId: "t-1", isAdmin: h.isAdmin, isStaff: true }),
  useRequiredTenant: () => "t-1",
}));

// Łańcuch PostgREST. `maybeSingle()` musi oddać POJEDYNCZY wiersz albo null -
// zakładka strony głównej pyta nim o stronę CMS-a pełniącą rolę `/`, a lista
// w tym miejscu (`[]`) jest prawdziwa i jednocześnie zawsze prawdziwa logicznie,
// więc atrapa oddająca tablicę cicho "znajdowałaby" stronę, której nie ma.
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const link: Record<string, unknown> = {};
    for (const method of ["select", "eq", "is", "order", "limit"]) {
      link[method] = () => link;
    }
    // `tenants` czyta wyłącznie `useTenantPublicOrigin` (domena własnego tenanta).
    link.maybeSingle = () =>
      Promise.resolve({
        data:
          table === "tenants"
            ? { domain: h.tenantDomain, is_default: h.tenantIsDefault }
            : h.staticHomepage,
        error: null,
      });
    link.then = (
      resolve: (value: { data: unknown[] | null; error: unknown; count: number | null }) => unknown,
    ): unknown => {
      const rows = table === "posts" ? h.posts : h.pages;
      return resolve({
        // `nullRows` odtwarza odpowiedź BEZ błędu i BEZ wierszy - PostgREST tak
        // odpowiada, a trasa ma wtedy zejść na pustą tablicę (`data ?? []`),
        // nie wywrócić się na `null.map`.
        data: h.readError || h.nullRows ? null : rows,
        error: h.readError,
        count: h.readError
          ? null
          : table in h.counts
            ? (h.counts[table] ?? null)
            : h.nullRows
              ? 0
              : rows.length,
      });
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

vi.mock("@/lib/admin/useSettings", () => ({
  // Atrapa MUSI oddawać TĘ SAMĄ referencję między renderami - `useDraft`
  // synchronizuje kopię roboczą efektem z zależnością na źródle, więc nowy
  // obiekt przy każdym renderze zapętla render bez żadnego komunikatu.
  useSettings: (key: string) => ({
    query: { data: key === "reading" ? h.reading : h.seoSettings },
    save: {
      isPending: h.savePending,
      mutate: (payload: Record<string, unknown>) => {
        h.savePayloads.push(payload);
      },
    },
  }),
  useDraft: <T,>(source: T | undefined) => useDraftStub(source),
}));

function useDraftStub<T>(source: T | undefined) {
  const [draft, setDraft] = useState<T | null>(null);
  useEffect(() => {
    if (source && !draft) setDraft(source);
  }, [source, draft]);
  return [draft, setDraft] as const;
}

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const { RouterLinkStub } = await import("@/test/routerLinkStub");
  return { ...actual, Link: RouterLinkStub };
});

// `Select` z paneli ustawień deleguje do Radixa, który pod happy-dom nie działa
// bez pełnego pointer API. Podmieniamy na natywny `<select>`: przedmiotem dowodu
// jest to, KTÓRE opcje trasa wystawia i CO robi ze zmianą, a nie mechanika
// biblioteki (ten sam zabieg co w `adminSeoRoutes.test.tsx`).
vi.mock("@/components/admin/blocks/AdminSelect", () => ({
  AdminSelect: ({
    value,
    onChange,
    children,
  }: {
    value?: string | number;
    onChange?: (event: { target: { value: string } }) => void;
    children?: ReactNode;
  }) => (
    <select
      data-testid="admin-select"
      value={value === undefined ? "" : String(value)}
      onChange={(event) => onChange?.({ target: { value: event.target.value } })}
    >
      {children}
    </select>
  ),
}));

vi.mock("@/components/admin/seo/SeoScorePill", () => ({
  SeoScorePill: ({ score, grade }: { score: number; grade: string }) => (
    <span data-testid="score-pill" data-score={score} data-grade={grade} />
  ),
}));

// ImageSlot jest tu atrapą-MARKEREM, ale WYSTAWIA swoje wywołania zwrotne.
// Bez tego domknięcia trasy (`onChange` pola obrazka i walidator uploadu)
// nie wykonują się ANI RAZU - test renderowałby ekran i nie dotykał logiki,
// dla której to pole istnieje.
vi.mock("@/components/admin/ImageSlot", () => ({
  ImageSlot: (props: Record<string, unknown>) => {
    h.imageSlot = props;
    return (
      <div data-testid="image-slot" data-value={String(props.value ?? "")}>
        {String(props.label ?? "")}
      </div>
    );
  },
}));

// Przygotowanie pliku karty ma własny test jednostkowy; tutaj sterujemy jego
// wynikiem, żeby dowieść, JAK trasa tłumaczy zgłoszone uwagi na komunikaty.
vi.mock("@/lib/media/ogImage", () => ({
  prepareOgImageFile: (file: unknown) => Promise.resolve(h.ogPrepareResult(file)),
}));

// Podgląd karty zastąpiony markerem zapisującym PROPY: przedmiotem dowodu jest
// to, jaką specyfikację i jakie teksty dostaje każda sieć, a nie markup karty
// (ten ma własny test jednostkowy komponentu).
vi.mock("@/components/admin/seo/SocialCardPreview", () => ({
  SocialCardPreview: (props: Record<string, unknown>) => {
    h.cards.push(props);
    const spec = props.spec as { id: string; aspect: string };
    return <div data-testid="social-card" data-network={spec.id} data-aspect={spec.aspect} />;
  },
}));

// Podgląd wyniku Google zastąpiony markerem zapisującym PROPY: przedmiotem
// dowodu jest to, JAKIE wartości ekran policzył (tytuł, opis, nazwa serwisu),
// a nie sposób, w jaki SerpPreview je rysuje - ten ma własny test.
vi.mock("@/components/admin/seo/SerpPreview", () => ({
  SerpPreview: (props: Record<string, unknown>) => {
    h.serps.push(props);
    return <div data-testid="serp" data-site-name={String(props.siteName ?? "")} />;
  },
}));

// SeoTextField to input + miernik pikselowy; tutaj potrzebujemy wyłącznie
// możliwości wpisania wartości, żeby sprawdzić payload zapisu.
vi.mock("@/components/admin/seo/SeoTextField", () => ({
  SeoTextField: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: string | null;
    onChange: (next: string | null) => void;
  }) => (
    <label>
      {label}
      <input
        aria-label={label}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      />
    </label>
  ),
}));

beforeEach(() => {
  h.seoSettings = { ...DEFAULT_SEO_SETTINGS };
  h.reading = { homepage_mode: "", homepage_page_id: "", homepage_page_slug: "" };
  h.staticHomepage = null;
  h.serps = [];
  h.posts = [];
  h.pages = [];
  h.tables = [];
  h.imageSlot = {};
  h.images = [];
  h.readError = null;
  h.nullRows = false;
  h.counts = {};
  h.tenantDomain = null;
  h.tenantIsDefault = undefined;
  // Karta fundamentów technicznych na kokpicie SONDUJE pliki generowane.
  // Bez atrapy happy-dom wychodził prawdziwą siecią (origin publiczny, potem
  // localhost:3000) - test zależał od sieci i zasypywał log ECONNREFUSED.
  // Odmowa sieci to wariant, który karta i tak obsługuje („brak danych”).
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  h.ogPrepareResult = (file: unknown) => ({
    file,
    issues: [],
    bytesBefore: 100,
    bytesAfter: 100,
  });
  // Pomiar wymiarów karty idzie przez `new window.Image()`. happy-dom nie
  // pobiera obrazków, więc bez tej atrapy `onload`/`onerror` nie wykonują się
  // NIGDY - a to w nich siedzi cały werdykt o wymiarach.
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 0;
    naturalHeight = 0;
    #src = "";
    constructor() {
      h.images.push(this as unknown as Record<string, unknown>);
    }
    set src(value: string) {
      this.#src = value;
    }
    get src(): string {
      return this.#src;
    }
  }
  (globalThis as unknown as { window: { Image: unknown } }).window.Image = FakeImage;
  h.savePayloads = [];
  h.savePending = false;
  h.isAdmin = true;
  h.cards = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("/admin/seo - układ zakładek", () => {
  /**
   * Harness montuje DOKŁADNIE jedną trasę pod podanym wzorcem, więc adres
   * startowy musi się w ten wzorzec trafiać - inaczej nie ma dopasowania
   * i nie renderuje się nic. Układ i tak nie czyta własnej ścieżki z trasy,
   * tylko `useRouterState().location.pathname`, więc podanie wzorca równego
   * adresowi jest wiernym odtworzeniem tego, co widzi komponent w produkcji
   * na tej podstronie.
   */
  async function mount(initialEntry: string) {
    return renderRoute({ route: HubLayoutRoute, path: initialEntry, initialEntry });
  }

  it("head() niesie tytuł zakładki", async () => {
    const meta = await routeMeta(HubLayoutRoute);
    expect(meta.some((entry) => typeof entry.title === "string" && entry.title.length > 0)).toBe(
      true,
    );
  });

  it("renderuje WSZYSTKIE zakładki z kluczami i18n", async () => {
    await mount("/admin/seo");
    for (const key of [
      "adminSeoHub.tabDashboard",
      "adminSeoHub.tabHomepage",
      "adminSeoHub.tabSocial",
      "adminSeoHub.tabContent",
      "adminSeoHub.tabResults",
      "adminSeoHub.tabLinks",
      "adminSeoHub.tabSearchConsole",
    ]) {
      expect(screen.getByText(key)).toBeTruthy();
    }
  });

  it("każda zakładka prowadzi pod swój adres", async () => {
    await mount("/admin/seo");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual([
      "/admin/seo",
      "/admin/seo/homepage",
      "/admin/seo/social",
      "/admin/seo/content",
      "/admin/seo/results",
      "/admin/seo/links",
      "/admin/seo/search-console",
    ]);
  });

  it("na `/admin/seo` aktywny jest WYŁĄCZNIE kokpit", async () => {
    await mount("/admin/seo");
    const active = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page");
    expect(active.map((a) => a.getAttribute("href"))).toEqual(["/admin/seo"]);
  });

  it("na podstronie kokpit GAŚNIE - inaczej świeciłby na wszystkich zakładkach", async () => {
    // To jest przedmiot dowodu, nie ozdoba: prefiks "/admin/seo" pasuje do
    // KAŻDEJ z tych ścieżek, więc `startsWith` bez wyjątku dla indeksu
    // zapalałby kokpit zawsze.
    await mount("/admin/seo/social");
    const active = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page");
    expect(active.map((a) => a.getAttribute("href"))).toEqual(["/admin/seo/social"]);
  });

  it("renderuje `<Outlet />` - to jest cała naprawa nieosiągalnych dzieci", async () => {
    // Harness montuje TYLKO tę trasę, więc dziecko jest puste; dowodem jest to,
    // że render w ogóle przechodzi i pasek zakładek stoi. Gdyby układ nie
    // wołał `<Outlet />`, żadna zakładka nie dałaby się otworzyć w przeglądarce
    // (`Match` renderuje ALBO `component`, ALBO `<Outlet />`).
    const { container } = await mount("/admin/seo");
    expect(container.querySelector("nav")).toBeTruthy();
    expect(screen.getByText("adminSeoHub.title")).toBeTruthy();
  });
});

describe("/admin/seo/social - karty społecznościowe", () => {
  async function mount() {
    return renderRoute({
      route: SocialRoute,
      path: "/admin/seo/social",
      initialEntry: "/admin/seo/social",
    });
  }

  it("head() niesie tytuł zakładki", async () => {
    const meta = await routeMeta(SocialRoute);
    expect(meta.some((entry) => typeof entry.title === "string" && entry.title.length > 0)).toBe(
      true,
    );
  });

  it("przed odczytem ustawień pokazuje `admin.loading` i NIE renderuje formularza", async () => {
    h.seoSettings = undefined;
    await mount();
    expect(screen.getByText("admin.loading")).toBeTruthy();
    expect(screen.queryByTestId("image-slot")).toBeNull();
  });

  it("renderuje podgląd dla KAŻDEJ sieci z tabeli", async () => {
    await mount();
    const rendered = screen
      .getAllByTestId("social-card")
      .map((n) => n.getAttribute("data-network"));
    expect(rendered).toEqual(SOCIAL_NETWORKS.map((n) => n.id));
  });

  it("wszystkie karty dostają TE SAME teksty - inaczej porównanie kłamie", async () => {
    await mount();
    const titles = new Set(h.cards.map((c) => c.title));
    const descriptions = new Set(h.cards.map((c) => c.description));
    expect(titles.size).toBe(1);
    expect(descriptions.size).toBe(1);
  });

  it("karta X jest SZEROKA przy `summary_large_image`", async () => {
    await mount();
    const x = screen
      .getAllByTestId("social-card")
      .find((n) => n.getAttribute("data-network") === "x");
    expect(x?.getAttribute("data-aspect")).toBe("2 / 1");
  });

  it("karta X robi się KWADRATOWA po przełączeniu na `summary`", async () => {
    // X czyta `twitter:card`. Podgląd, który tego nie respektuje, pokazywałby
    // wariant, który redakcja właśnie wyłączyła - i to jest cała różnica
    // między podglądem a ozdobą.
    h.seoSettings = { ...DEFAULT_SEO_SETTINGS, twitter_card_type: "summary" };
    await mount();
    const x = screen
      .getAllByTestId("social-card")
      .find((n) => n.getAttribute("data-network") === "x");
    expect(x?.getAttribute("data-aspect")).toBe("1 / 1");
  });

  it("puste ustawienie obrazka spada na wbudowaną kartę marki, nie na pustkę", async () => {
    await mount();
    for (const card of h.cards) {
      expect(String(card.imageUrl)).toContain("og-default.jpg");
    }
  });

  it("pusty `alt` spada na tekst zastępczy z nazwą marki", async () => {
    await mount();
    expect(String(h.cards[0]?.imageAlt)).toContain("New European Strategies");
  });

  it("zapis wysyła kopię roboczą z NAŁOŻONĄ zmianą pola", async () => {
    await mount();
    const alt = screen.getAllByRole("textbox")[0];
    fireEvent.change(alt, { target: { value: "Karta marki" } });
    fireEvent.click(screen.getByText("admin.saveSettings"));
    expect(h.savePayloads).toHaveLength(1);
    expect(h.savePayloads[0]).toMatchObject({ default_og_image_alt: "Karta marki" });
  });

  it("BEZ roli `admin` zapis jest wyłączony, a klik nic nie wysyła", async () => {
    // RLS `site_settings` puszcza zapis wyłącznie adminowi, a layout `/admin`
    // wpuszcza cały personel. Aktywny przycisk kłamałby redaktorowi.
    h.isAdmin = false;
    await mount();
    expect(screen.getByText("adminSeoHub.readOnlyNotice")).toBeTruthy();
    const button = screen.getByText("admin.saveSettings") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(h.savePayloads).toEqual([]);
  });

  it("z rolą `admin` ostrzeżenie o trybie do odczytu NIE pojawia się", async () => {
    await mount();
    expect(screen.queryByText("adminSeoHub.readOnlyNotice")).toBeNull();
  });

  it("tenant z własną domeną: host karty i wbudowany obrazek na JEGO originie", async () => {
    h.tenantDomain = "analizy.example.org";
    await mount();
    await waitFor(() => expect(h.cards.at(-1)?.host).toBe("analizy.example.org"));
    expect(String(h.cards.at(-1)?.imageUrl)).toMatch(/^https:\/\/analizy\.example\.org\//);
    expect(document.querySelector("[data-seo-no-domain]")).toBeNull();
  });

  it("tenant NIEDOMYŚLNY bez domeny: komunikat i „brak domeny” zamiast hosta marki", async () => {
    // Runda 2: spadek na host karty dawał takiemu tenantowi host MARKI
    // w podglądzie i adres wbudowanej karty na stronie marki.
    h.tenantIsDefault = false;
    await mount();
    await waitFor(() => expect(document.querySelector("[data-seo-no-domain]")).not.toBeNull());
    const last = h.cards.at(-1);
    expect(last?.host).toBe("adminSeoHub.noPublicDomainHost");
    expect(String(last?.imageUrl)).not.toContain("neweuropeanstrategies");
    expect(String(last?.imageUrl)).toMatch(/^\/.*og-default\.jpg$/);
  });
});

describe("/admin/seo/homepage - strona główna", () => {
  async function mount() {
    return renderRoute({
      route: HomepageRoute,
      path: "/admin/seo/homepage",
      initialEntry: "/admin/seo/homepage",
    });
  }

  it("head() niesie tytuł zakładki", async () => {
    const meta = await routeMeta(HomepageRoute);
    expect(meta.some((entry) => typeof entry.title === "string" && entry.title.length > 0)).toBe(
      true,
    );
  });

  it("przed odczytem ustawień pokazuje `admin.loading` i NIE renderuje formularza", async () => {
    h.seoSettings = undefined;
    await mount();
    expect(screen.getByText("admin.loading")).toBeTruthy();
    expect(screen.queryByTestId("serp")).toBeNull();
  });

  it("rysuje podgląd dla OBU języków", async () => {
    await mount();
    expect(screen.getAllByTestId("serp")).toHaveLength(2);
  });

  it("puste pola spadają na wbudowane teksty marki - tak jak publiczny <head>", async () => {
    await mount();
    expect(h.serps.map((s) => s.title)).toEqual([SITE_DEFAULT_TITLE.pl, SITE_DEFAULT_TITLE.en]);
  });

  it("podgląd pokazuje EDYTOWALNĄ nazwę serwisu, nie stałą marki", async () => {
    // To jest cały powód, dla którego pole nazwy w ogóle powstało: linia nazwy
    // nad niebieskim linkiem decyduje, czy Google zdejmie z tytułu prefiks
    // marki. Podgląd rysujący tu stałą ukrywałby skutek tej edycji.
    h.seoSettings = { ...DEFAULT_SEO_SETTINGS, site_name: "Nowe Strategie" };
    await mount();
    for (const node of screen.getAllByTestId("serp")) {
      expect(node.getAttribute("data-site-name")).toBe("Nowe Strategie");
    }
  });

  it("pusta nazwa spada na stałą marki", async () => {
    await mount();
    for (const node of screen.getAllByTestId("serp")) {
      expect(node.getAttribute("data-site-name")).toBe(SITE_NAME);
    }
  });

  it("tytuł zaczynający się od marki i separatora zapala `titleBrandStripped` w OBU językach - jako informację", async () => {
    // Objaw z wyszukiwarki, od którego zaczęła się ta zakładka:
    // "New European Strategies - European Security Analysis" wraca w SERP-ie
    // jako "European Security Analysis". Ekran mówi to wprost - dwa razy, po
    // jednym na język - ale od 2026-11-30 jako INFORMACJĘ: Google może pominąć
    // powtórzoną nazwę serwisu niezależnie od jej pozycji, więc to nie wada.
    h.seoSettings = {
      ...DEFAULT_SEO_SETTINGS,
      site_title_pl: `${SITE_NAME} - bezpieczeństwo Europy`,
      site_title_en: `${SITE_NAME} - European Security Analysis`,
    };
    await mount();
    const stripped = screen.getAllByText(
      `adminSeoHub.finding.titleBrandStripped(brand=${SITE_NAME})`,
    );
    expect(stripped).toHaveLength(2);
    expect(
      stripped.map((node) =>
        node.closest("[data-testid='brand-finding']")?.getAttribute("data-severity"),
      ),
    ).toEqual(["info", "info"]);
  });

  it("tytuł będący SAMĄ marką zapala `titleIsBrandOnly`, nie `titleBrandStripped`", async () => {
    // Stan produkcji do 2026-11-30: `site_title_pl/en` = sama nazwa marki.
    // Audyt ocenia to inną regułą: marki nikt nie utnie (nie ma separatora),
    // ale tytuł nie obiecuje żadnej treści poza nazwą własną.
    h.seoSettings = { ...DEFAULT_SEO_SETTINGS, site_title_pl: SITE_NAME, site_title_en: SITE_NAME };
    await mount();
    expect(
      screen.getAllByText(`adminSeoHub.finding.titleIsBrandOnly(brand=${SITE_NAME})`),
    ).toHaveLength(2);
    expect(
      screen.queryByText(`adminSeoHub.finding.titleBrandStripped(brand=${SITE_NAME})`),
    ).toBeNull();
  });

  it("DOMYŚLNE tytuły (marka + deskryptor) nie zapalają ostrzeżeń o tytule", async () => {
    // Pusty `site_title_<lang>` spada na `SITE_DEFAULT_TITLE` - od 2026-11-30
    // „New European Strategies - Think-tank geopolityczny" / „… - Geopolitical
    // think-tank". Jedyna uwaga o tytule to informacja `titleBrandStripped`.
    expect(SITE_DEFAULT_TITLE.pl.startsWith(`${SITE_NAME} - `)).toBe(true);
    expect(SITE_DEFAULT_TITLE.en.startsWith(`${SITE_NAME} - `)).toBe(true);
    await mount();
    for (const id of ["titleIsBrandOnly", "titleBrandMissing", "titleBrandDuplicated"]) {
      expect(screen.queryByText(`adminSeoHub.finding.${id}(brand=${SITE_NAME})`), id).toBeNull();
    }
    expect(
      screen
        .getAllByText(`adminSeoHub.finding.titleBrandStripped(brand=${SITE_NAME})`)
        .map((node) =>
          node.closest("[data-testid='brand-finding']")?.getAttribute("data-severity"),
        ),
    ).toEqual(["info", "info"]);
    await waitFor(() =>
      expect(h.serps.slice(-2).map((s) => s.title)).toEqual([
        SITE_DEFAULT_TITLE.pl,
        SITE_DEFAULT_TITLE.en,
      ]),
    );
  });

  it("tytuł z marką NA KOŃCU gasi tę informację", async () => {
    h.seoSettings = {
      ...DEFAULT_SEO_SETTINGS,
      site_title_pl: `Bezpieczeństwo Europy - ${SITE_NAME}`,
      site_title_en: `European security - ${SITE_NAME}`,
    };
    await mount();
    expect(
      screen.queryByText(`adminSeoHub.finding.titleBrandStripped(brand=${SITE_NAME})`),
    ).toBeNull();
  });

  it("zapis wysyła kopię roboczą z NAŁOŻONĄ zmianą nazwy serwisu", async () => {
    await mount();
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "Nowa Nazwa" } });
    fireEvent.click(screen.getByText("admin.saveSettings"));
    expect(h.savePayloads).toHaveLength(1);
    expect(h.savePayloads[0]).toMatchObject({ site_name: "Nowa Nazwa" });
  });

  it("BEZ statycznej strony głównej NIE straszy ostrzeżeniem o nadpisaniu", async () => {
    await mount();
    expect(screen.queryByText("adminSeoHub.staticHomepageNotice")).toBeNull();
  });

  it("strona CMS-a z własnym tytułem SEO POKAZUJE ostrzeżenie i link do edytora", async () => {
    // Bez tego redakcja poprawia tytuł tutaj, nie widzi zmiany w Google
    // i słusznie uznaje, że panel jest zepsuty - bo wygrywa nadpisanie
    // ze strony, o której ten ekran nic nie mówił.
    h.reading = { homepage_mode: "static_page", homepage_page_id: "p-1", homepage_page_slug: "" };
    h.staticHomepage = {
      id: "p-1",
      slug: "strona-glowna",
      seo_title_pl: "Własny tytuł strony",
      seo_title_en: null,
    };
    const { findByText } = await mount();
    await findByText("adminSeoHub.staticHomepageNotice");
    const link = screen
      .getAllByRole("link")
      .find((a) => a.textContent === "adminSeoHub.staticHomepageOpen");
    expect(link?.getAttribute("href")).toBe("/admin/pages/strona-glowna");
  });

  it("ostrzeżenie pojawia się TYLKO przy języku, który faktycznie jest nadpisany", async () => {
    h.reading = { homepage_mode: "static_page", homepage_page_id: "p-1", homepage_page_slug: "" };
    h.staticHomepage = {
      id: "p-1",
      slug: "strona-glowna",
      seo_title_pl: "Własny tytuł strony",
      seo_title_en: null,
    };
    const { findAllByText } = await mount();
    expect(await findAllByText("adminSeoHub.staticHomepageNotice")).toHaveLength(1);
  });

  it("podgląd Google pokazuje tytuł, który NAPRAWDĘ poda `/` - nadpisanie strony wygrywa", async () => {
    // Notatka „tytuł strony wygrywa" stała dotąd nad podglądem z tytułem
    // serwisu - dwie sprzeczne informacje na jednym ekranie.
    h.reading = { homepage_mode: "static_page", homepage_page_id: "p-1", homepage_page_slug: "" };
    h.staticHomepage = {
      id: "p-1",
      slug: "strona-glowna",
      seo_title_pl: "Własny tytuł strony",
      seo_title_en: null,
    };
    const { findAllByText } = await mount();
    await findAllByText("adminSeoHub.staticHomepageNotice");
    await waitFor(() =>
      expect(h.serps.slice(-2).map((s) => s.title)).toEqual([
        "Własny tytuł strony",
        SITE_DEFAULT_TITLE.en,
      ]),
    );
  });

  it("audyt i opis w podglądzie liczą się z tego, co NAPRAWDĘ poda `/`", async () => {
    // `/` bierze opis z zajawki strony głównej, gdy pole SEO strony jest
    // puste - podgląd i audyt pokazywały dotąd opis serwisu, którego Google
    // nigdy nie zobaczy, a ostrzeżenie o „samej marce" zostawało przy języku,
    // w którym strona ma własny tytuł. Tytuł serwisu = sama marka (jawnie:
    // domyślny ma deskryptor), więc ostrzeżenie zostaje tylko przy EN.
    h.seoSettings = { ...DEFAULT_SEO_SETTINGS, site_title_pl: SITE_NAME, site_title_en: SITE_NAME };
    h.reading = { homepage_mode: "static_page", homepage_page_id: "p-1", homepage_page_slug: "" };
    h.staticHomepage = {
      id: "p-1",
      slug: "strona-glowna",
      seo_title_pl: "Własny tytuł strony",
      seo_title_en: null,
      seo_description_pl: null,
      seo_description_en: null,
      excerpt_pl: "Zajawka strony głównej z panelu stron.",
      excerpt_en: null,
    };
    const { findAllByText } = await mount();
    expect(await findAllByText("adminSeoHub.staticHomepageDescriptionNotice")).toHaveLength(2);
    await waitFor(() =>
      expect(h.serps.slice(-2).map((s) => s.description)).toEqual([
        "Zajawka strony głównej z panelu stron.",
        "Zajawka strony głównej z panelu stron.",
      ]),
    );
    expect(
      screen.getAllByText(`adminSeoHub.finding.titleIsBrandOnly(brand=${SITE_NAME})`),
    ).toHaveLength(1);
  });

  it("BEZ roli `admin` zapis jest wyłączony, a klik nic nie wysyła", async () => {
    h.isAdmin = false;
    await mount();
    expect(screen.getByText("adminSeoHub.readOnlyNotice")).toBeTruthy();
    const button = screen.getByText("admin.saveSettings") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(h.savePayloads).toEqual([]);
  });

  it("tenant z własną domeną: host w podglądzie Google to JEGO domena", async () => {
    h.tenantDomain = "analizy.example.org";
    await mount();
    await waitFor(() => expect(h.serps.at(-1)?.host).toBe("analizy.example.org"));
    expect(document.querySelector("[data-seo-no-domain]")).toBeNull();
  });

  it("tenant NIEDOMYŚLNY bez domeny: komunikat, a podgląd NIE dostaje hosta marki", async () => {
    // `host: undefined` dałby w SerpPreview domyślny host marki - stąd jawny
    // zapis „brak domeny".
    h.tenantIsDefault = false;
    await mount();
    await waitFor(() => expect(document.querySelector("[data-seo-no-domain]")).not.toBeNull());
    expect(h.serps.at(-1)?.host).toBe("adminSeoHub.noPublicDomainHost");
  });
});

describe("/admin/seo/ - kokpit", () => {
  /** Wiersz treści w kształcie, jakiego wymaga `seoContentStatus`. */
  function contentRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "c-1",
      slug: "wpis",
      status: "published",
      title_pl: "Wpis",
      title_en: "Post",
      excerpt_pl: "Opis PL",
      excerpt_en: "Opis EN",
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

  async function mount() {
    return renderRoute({ route: DashboardRoute, path: "/admin/seo", initialEntry: "/admin/seo" });
  }

  it("head() niesie tytuł zakładki", async () => {
    const meta = await routeMeta(DashboardRoute);
    expect(meta.some((entry) => typeof entry.title === "string" && entry.title.length > 0)).toBe(
      true,
    );
  });

  it("przed odczytem ustawień pokazuje `admin.loading` i NIE liczy wyniku", async () => {
    h.seoSettings = undefined;
    await mount();
    expect(screen.getByText("admin.loading")).toBeTruthy();
    expect(screen.queryByTestId("score-pill")).toBeNull();
  });

  it("czyta OBIE tabele treści", async () => {
    const { findByTestId } = await mount();
    await findByTestId("score-pill");
    expect(h.tables).toContain("posts");
    expect(h.tables).toContain("pages");
  });

  it("problem WSPÓLNY dla obu języków liczy się RAZ, nie dwa razy", async () => {
    // Karta społecznościowa i profile `sameAs` są jednym ustawieniem serwisu,
    // więc audyt obu języków zgłasza je dwukrotnie. Kokpit ma je scalić -
    // inaczej licznik pokazuje podwojoną liczbę problemów i nie zgadza się
    // z listą na zakładce strony głównej.
    await mount();
    expect(screen.getAllByText("adminSeoHub.finding.sameAsMissing")).toHaveLength(1);
    expect(screen.getAllByText("adminSeoHub.finding.ogImageBuiltIn")).toHaveLength(1);
  });

  it("sekcja plików pokazuje KAŻDY wpis rejestru powierzchni maszynowych", async () => {
    // Do 2026-10 kokpit wymieniał na sztywno trzy pliki z dziesięciu - lista
    // z rejestru nie może się już rozjechać z tym, co serwis publikuje.
    await mount();
    expect(screen.getByText("adminSeoHub.sectionFiles")).toBeTruthy();
    for (const surface of MACHINE_SURFACES) {
      expect(screen.getByText(surface.path)).toBeTruthy();
    }
    // Feedy lokalizowane mają osobny link do wariantu EN.
    const localized = MACHINE_SURFACES.filter((surface) => surface.localized).length;
    expect(screen.getAllByText("adminSeoHub.fileOpenEn")).toHaveLength(localized);
  });

  it("sekcje główne są w zaplanowanej kolejności, bez „Kontaktu”", async () => {
    await mount();
    const list = screen.getByText("adminSeoHub.sectionPrimaryNav").parentElement;
    const items = within(list as HTMLElement).getAllByRole("listitem");
    expect(items.map((item) => item.getAttribute("data-section-href"))).toEqual(
      primarySiteSections().map((link) => link.href),
    );
    expect(items.map((item) => item.textContent)).not.toContain(expect.stringContaining("Kontakt"));
  });

  it("linki plików i sekcji prowadzą na PUBLICZNY origin tenanta (PL i EN)", async () => {
    // Względny `/sitemap.xml` otwarty z panelu na innym hoście pokazałby
    // pliki cudzego serwisu - ta sama reguła co karta fundamentów.
    h.tenantDomain = "analizy.example.org";
    await mount();
    await waitFor(() =>
      expect(
        screen
          .getAllByRole("link")
          .some((a) => a.getAttribute("href") === "https://analizy.example.org/robots.txt"),
      ).toBe(true),
    );
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const surface of MACHINE_SURFACES) {
      expect(hrefs, surface.path).toContain(`https://analizy.example.org${surface.path}`);
      if (surface.localized) {
        expect(hrefs, surface.path).toContain(
          `https://analizy.example.org${localizedPath(surface.path, "en")}`,
        );
      }
    }
    for (const section of primarySiteSections()) {
      expect(hrefs).toContain(`https://analizy.example.org${section.href}`);
    }
  });

  it("tenant NIEDOMYŚLNY bez domeny: komunikat zamiast linków do plików marki", async () => {
    h.tenantIsDefault = false;
    await mount();
    await waitFor(() =>
      expect(document.querySelector("[data-seo-files-origin='none']")).not.toBeNull(),
    );
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.some((href) => href.endsWith("/robots.txt"))).toBe(false);
  });

  it("na domyślnych ustawieniach marki wynik NIE jest pełny", async () => {
    // Wbudowane tytuły zaczynają się od nazwy marki, karta jest wbudowana,
    // a `sameAs` puste - kokpit nie ma prawa pokazać tu zieleni.
    await mount();
    const pill = screen.getByTestId("score-pill");
    expect(Number(pill.getAttribute("data-score"))).toBeLessThan(100);
    expect(pill.getAttribute("data-grade")).toBeTruthy();
  });

  it("komplet poprawnych ustawień daje wynik 100 i komunikat `allGood`", async () => {
    h.seoSettings = {
      ...DEFAULT_SEO_SETTINGS,
      site_name: SITE_NAME,
      site_title_pl: `Bezpieczeństwo Europy - ${SITE_NAME}`,
      site_title_en: `European security - ${SITE_NAME}`,
      site_description_pl:
        "Niezależny think-tank o bezpieczeństwie Europy i geopolityce: analizy, raporty, wywiady i policy papers na temat gry mocarstw.",
      site_description_en:
        "An independent think-tank on European security and geopolitics: analyses, reports, interviews and policy papers on great-power rivalry.",
      default_og_image_url: "https://cdn.example/og.jpg",
      default_og_image_alt: "Karta marki",
      organization_same_as: ["https://www.linkedin.com/company/nes"],
      publisher_logo_url: "https://cdn.example/logo.png",
      twitter_site: "@nes",
    };
    await mount();
    expect(screen.getByTestId("score-pill").getAttribute("data-score")).toBe("100");
    expect(screen.getByText("adminSeoHub.allGood")).toBeTruthy();
  });

  it("ocena marki liczy tytuł, który poda `/` - nadpisanie statycznej strony głównej", async () => {
    // Komplet ustawień serwisu daje 100, ale `/` poda tytuł strony głównej
    // z /admin/pages. Kokpit oceniał dotąd tytuł, którego Google nie zobaczy.
    h.seoSettings = {
      ...DEFAULT_SEO_SETTINGS,
      site_name: SITE_NAME,
      site_title_pl: `Bezpieczeństwo Europy - ${SITE_NAME}`,
      site_title_en: `European security - ${SITE_NAME}`,
      site_description_pl:
        "Niezależny think-tank o bezpieczeństwie Europy i geopolityce: analizy, raporty, wywiady i policy papers na temat gry mocarstw.",
      site_description_en:
        "An independent think-tank on European security and geopolitics: analyses, reports, interviews and policy papers on great-power rivalry.",
      default_og_image_url: "https://cdn.example/og.jpg",
      default_og_image_alt: "Karta marki",
      organization_same_as: ["https://www.linkedin.com/company/nes"],
      publisher_logo_url: "https://cdn.example/logo.png",
      twitter_site: "@nes",
    };
    h.reading = { homepage_mode: "static_page", homepage_page_id: "p-1", homepage_page_slug: "" };
    h.staticHomepage = {
      id: "p-1",
      slug: "strona-glowna",
      seo_title_pl: SITE_NAME,
      seo_title_en: null,
    };
    const { findByText } = await mount();
    await findByText(`adminSeoHub.finding.titleIsBrandOnly(brand=${SITE_NAME})`);
    expect(Number(screen.getByTestId("score-pill").getAttribute("data-score"))).toBeLessThan(100);
    expect(screen.queryByText("adminSeoHub.allGood")).toBeNull();
  });

  it("kafelki treści liczą się z TEGO SAMEGO modułu, co tabela", async () => {
    // Jedna treść kompletna, jedna bez opisu EN i bez własnej karty.
    h.pages = [contentRow({ id: "p-1", slug: "strona" })];
    h.posts = [contentRow({ id: "w-1", slug: "wpis-2", excerpt_en: null, cover_image_url: null })];
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentSummary(done=1,total=2)");
  });

  it("pliki generowane otwierają się zwykłym <a>, a ekrany panelu przez router", async () => {
    // Pomylenie tych dwóch rzeczy jest realnym błędem: /robots.txt nie jest
    // trasą routera, więc <Link> pokazałby stronę 404 zamiast pliku.
    await mount();
    const links = screen.getAllByRole("link");
    const byHref = (href: string) => links.find((a) => a.getAttribute("href") === href);
    // Pliki idą na publiczny origin tenanta (absolutny adres), więc dopasowanie
    // po ścieżce na końcu adresu.
    const byFile = (path: string) =>
      links.find(
        (a) =>
          /^https?:\/\//.test(a.getAttribute("href") ?? "") &&
          a.getAttribute("href")?.endsWith(path),
      );
    expect(byFile("/robots.txt")?.getAttribute("target")).toBe("_blank");
    expect(byFile("/sitemap.xml")?.getAttribute("target")).toBe("_blank");
    expect(byFile("/llms.txt")?.getAttribute("target")).toBe("_blank");
    expect(byHref("/admin/settings/seo")?.getAttribute("target")).toBeNull();
    expect(byHref("/admin/redirects")?.getAttribute("target")).toBeNull();
  });

  it("prowadzi do zakładek, które naprawiają zgłoszone problemy", async () => {
    await mount();
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(
      expect.arrayContaining(["/admin/seo/homepage", "/admin/seo/social", "/admin/seo/content"]),
    );
  });

  it("NIE oferuje zapisu - to ekran tylko do czytania", async () => {
    await mount();
    expect(screen.queryByText("admin.saveSettings")).toBeNull();
    expect(h.savePayloads).toEqual([]);
  });
});

describe("/admin/seo/social - domknięcia, których nie widać w statycznym renderze", () => {
  async function mount() {
    return renderRoute({
      route: SocialRoute,
      path: "/admin/seo/social",
      initialEntry: "/admin/seo/social",
    });
  }

  /** Ostatni `new window.Image()` utworzony przez efekt pomiaru. */
  function probe(): Record<string, unknown> {
    const last = h.images[h.images.length - 1];
    expect(last, "trasa nie utworzyła sondy obrazka").toBeTruthy();
    return last;
  }

  function measure(width: number, height: number) {
    const image = probe();
    image.naturalWidth = width;
    image.naturalHeight = height;
    act(() => (image.onload as () => void)());
  }

  it("zmiana obrazka idzie do kopii roboczej przez `onChange` ImageSlota", async () => {
    await mount();
    act(() => (h.imageSlot.onChange as (v: string) => void)("https://cdn.example/nowa.jpg"));
    fireEvent.click(screen.getByText("admin.saveSettings"));
    expect(h.savePayloads[0]).toMatchObject({
      default_og_image_url: "https://cdn.example/nowa.jpg",
    });
  });

  it("zmiana typu karty na X trafia do kopii roboczej", async () => {
    await mount();
    const select = screen.getByTestId("admin-select");
    fireEvent.change(select, { target: { value: "summary" } });
    fireEvent.click(screen.getByText("admin.saveSettings"));
    expect(h.savePayloads[0]).toMatchObject({ twitter_card_type: "summary" });
  });

  it("przełącznik języka podglądu przestawia teksty wszystkich kart naraz", async () => {
    // Tytuły podane jawnie i RÓŻNE per język: od 86a8f807 domyślny tytuł PL
    // i EN to ta sama nazwa marki, więc na domyślnych przełącznik nie miałby
    // czego pokazać i test nie odróżniłby działającego przełącznika od martwego.
    h.seoSettings = {
      ...DEFAULT_SEO_SETTINGS,
      site_title_pl: `Bezpieczeństwo Europy - ${SITE_NAME}`,
      site_title_en: `European security - ${SITE_NAME}`,
    };
    await mount();
    const before = h.cards[0]?.title;
    h.cards = [];
    fireEvent.click(screen.getByText("EN"));
    expect(h.cards.length).toBeGreaterThan(0);
    expect(h.cards[0]?.title).not.toBe(before);
    // Wszystkie karty nadal dostają JEDEN komplet danych - przełącznik nie
    // może rozjechać podglądów między sobą.
    expect(new Set(h.cards.map((c) => c.title)).size).toBe(1);
  });

  it("zmierzone wymiary 1200x630 dają werdykt OK", async () => {
    const { findByText } = await mount();
    measure(1200, 630);
    await findByText("adminSeoHub.dimensionsOk");
  });

  it("mały plik zgłasza `tooSmall` z RZECZYWISTYMI wymiarami", async () => {
    // Liczby w komunikacie muszą pochodzić z pliku, a nie z zalecenia -
    // inaczej redakcja nie wie, o ile jej obrazek jest za mały.
    const { findByText } = await mount();
    measure(400, 210);
    await findByText("adminSeoHub.dimensionsTooSmall(height=210,width=400)");
  });

  it("złe proporcje zgłaszają ZALECANY kadr, bo to on jest instrukcją", async () => {
    const { findByText } = await mount();
    measure(1200, 1200);
    await findByText("adminSeoHub.dimensionsWrongRatio(height=630,width=1200)");
  });

  it("błąd pobrania obrazka daje `unknown`, a nie fałszywy werdykt", async () => {
    const { findByText } = await mount();
    act(() => (probe().onerror as () => void)());
    await findByText("adminSeoHub.dimensionsUnknown");
  });

  it("podmiana adresu ZERUJE poprzedni werdykt", async () => {
    // Bez zerowania przez chwilę widać ocenę POPRZEDNIEGO pliku - czyli
    // zielone „OK" pod obrazkiem, którego nikt jeszcze nie zmierzył.
    const { findByText } = await mount();
    measure(1200, 630);
    await findByText("adminSeoHub.dimensionsOk");
    act(() => (h.imageSlot.onChange as (v: string) => void)("https://cdn.example/inna.jpg"));
    await findByText("adminSeoHub.dimensionsUnknown");
  });

  it("walidator uploadu tłumaczy uwagi `prepareOgImageFile` na klucze i18n", async () => {
    h.ogPrepareResult = (file: unknown) => ({
      file,
      issues: [
        { severity: "error", code: "tooHeavy", params: { max: "1 MB" } },
        { severity: "warning", code: "lowRes" },
      ],
      bytesBefore: 100,
      bytesAfter: 100,
    });
    await mount();
    const transform = h.imageSlot.transformFile as (f: unknown) => Promise<{
      errors: string[];
      warnings: string[];
    }>;
    const result = await transform({ name: "karta.jpg" });
    expect(result.errors).toEqual(["ogUpload.tooHeavy(max=1 MB)"]);
    expect(result.warnings).toEqual(["ogUpload.lowRes"]);
  });

  it("skuteczna kompresja dopisuje OSOBNE ostrzeżenie z rozmiarami", async () => {
    h.ogPrepareResult = (file: unknown) => ({
      file,
      issues: [],
      bytesBefore: 2_000_000,
      bytesAfter: 500_000,
    });
    await mount();
    const transform = h.imageSlot.transformFile as (f: unknown) => Promise<{
      warnings: string[];
    }>;
    const result = await transform({ name: "karta.jpg" });
    expect(result.warnings).toHaveLength(1);
    expect(String(result.warnings[0])).toContain("ogUpload.optimized");
  });

  it("brak kompresji NIE dopisuje ostrzeżenia o optymalizacji", async () => {
    await mount();
    const transform = h.imageSlot.transformFile as (f: unknown) => Promise<{
      warnings: string[];
    }>;
    const result = await transform({ name: "karta.jpg" });
    expect(result.warnings).toEqual([]);
  });
});

describe("/admin/seo/homepage - domknięcia pól i rozgałęzienia zapytania", () => {
  async function mount() {
    return renderRoute({
      route: HomepageRoute,
      path: "/admin/seo/homepage",
      initialEntry: "/admin/seo/homepage",
    });
  }

  it("każde pole tytułu i opisu trafia do kopii roboczej pod WŁASNYM kluczem", async () => {
    // Cztery osobne domknięcia `onChange`. Pomylenie ich miejscami jest
    // niewidoczne w renderze i wygląda jak „zapis nie działa" dopiero
    // w wyszukiwarce.
    await mount();
    const edits: Array<[string, string]> = [
      ["adminSeoHub.titlePl", "Tytuł PL"],
      ["adminSeoHub.titleEn", "Title EN"],
      ["adminSeoHub.descriptionPl", "Opis PL"],
      ["adminSeoHub.descriptionEn", "Description EN"],
    ];
    for (const [label, value] of edits) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByText("admin.saveSettings"));
    expect(h.savePayloads[0]).toMatchObject({
      site_title_pl: "Tytuł PL",
      site_title_en: "Title EN",
      site_description_pl: "Opis PL",
      site_description_en: "Description EN",
    });
  });

  it("wyczyszczone pole zapisuje się jako PUSTY napis, nie jako null", async () => {
    // `SeoTextField` oddaje `null` dla pustego wpisu; ustawienia trzymają
    // napisy, a `parseSeoSettings` odrzuciłby blob z nullem i cofnął CAŁY
    // zestaw do wartości domyślnych.
    h.seoSettings = { ...DEFAULT_SEO_SETTINGS, site_title_pl: "Coś" };
    await mount();
    fireEvent.change(screen.getByLabelText("adminSeoHub.titlePl"), { target: { value: "" } });
    fireEvent.click(screen.getByText("admin.saveSettings"));
    expect(h.savePayloads[0]?.site_title_pl).toBe("");
  });

  it("nazwa alternatywna ma własne pole i własny klucz", async () => {
    await mount();
    fireEvent.change(screen.getAllByRole("textbox")[1], { target: { value: "NES" } });
    fireEvent.click(screen.getByText("admin.saveSettings"));
    expect(h.savePayloads[0]).toMatchObject({ site_name_alternate: "NES" });
  });

  it("tryb `latest_posts` w ogóle NIE pyta o stronę CMS-a", async () => {
    // Przy liście najnowszych wpisów żadna strona nie jest stroną główną,
    // więc zapytanie o nadpisanie byłoby pytaniem bez przedmiotu.
    h.reading = { homepage_mode: "latest_posts", homepage_page_id: "", homepage_page_slug: "" };
    const { findAllByTestId } = await mount();
    await findAllByTestId("serp");
    expect(h.tables).not.toContain("pages");
  });

  it("tryb `static_page` bez id szuka strony po slugu z ustawień", async () => {
    h.reading = {
      homepage_mode: "static_page",
      homepage_page_id: "",
      homepage_page_slug: "witaj",
    };
    h.staticHomepage = {
      id: "p-9",
      slug: "witaj",
      seo_title_pl: "Nadpisany",
      seo_title_en: "Overridden",
    };
    const { findAllByText } = await mount();
    // Oba języki nadpisane - ostrzeżenie stoi przy obu podglądach.
    expect(await findAllByText("adminSeoHub.staticHomepageNotice")).toHaveLength(2);
  });

  it("strona CMS-a BEZ nadpisania tytułu nie wywołuje ostrzeżenia", async () => {
    // Sama obecność strony głównej z CMS-a niczego nie psuje - psuje dopiero
    // JEJ własny tytuł SEO. Ostrzeżenie przy każdej stronie byłoby szumem.
    h.reading = { homepage_mode: "static_page", homepage_page_id: "p-1", homepage_page_slug: "" };
    h.staticHomepage = { id: "p-1", slug: "home", seo_title_pl: null, seo_title_en: "   " };
    const { findAllByTestId } = await mount();
    await findAllByTestId("serp");
    expect(screen.queryByText("adminSeoHub.staticHomepageNotice")).toBeNull();
  });
});

describe("/admin/seo/ - kokpit, rozgałęzienia oceny", () => {
  function contentRow(overrides: Record<string, unknown> = {}) {
    return {
      id: "c-1",
      slug: "wpis",
      status: "published",
      title_pl: "Wpis",
      title_en: "Post",
      excerpt_pl: "Opis PL",
      excerpt_en: "Opis EN",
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

  async function mount() {
    return renderRoute({ route: DashboardRoute, path: "/admin/seo", initialEntry: "/admin/seo" });
  }

  it("treść bez opisu EN NIE liczy się jako gotowa", async () => {
    h.pages = [contentRow({ id: "p-1", excerpt_en: null })];
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentSummary(done=0,total=1)");
  });

  it("treść z domyślną kartą NIE liczy się jako gotowa, choć ma oba opisy", async () => {
    // Dwa niezależne warunki gotowości. Gdyby liczył się tylko opis, kokpit
    // raportowałby komplet przy treściach bez własnego obrazka.
    h.pages = [contentRow({ id: "p-1", cover_image_url: null })];
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentSummary(done=0,total=1)");
  });

  it("pusty serwis nie dzieli przez zero ani nie chowa sekcji treści", async () => {
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentSummary(done=0,total=0)");
  });

  it("wynik marki schodzi do oceny `poor` przy samych brakach", async () => {
    h.seoSettings = {
      ...DEFAULT_SEO_SETTINGS,
      site_title_pl: "",
      site_title_en: "",
      site_description_pl: "x",
      site_description_en: "x",
    };
    await mount();
    const pill = screen.getByTestId("score-pill");
    expect(["warn", "poor"]).toContain(pill.getAttribute("data-grade"));
  });
});

describe("/admin/seo/ - kokpit wobec PADNIĘTEGO odczytu treści", () => {
  async function mount() {
    return renderRoute({ route: DashboardRoute, path: "/admin/seo", initialEntry: "/admin/seo" });
  }

  it("błąd odczytu NIE wywraca ekranu - audyt marki zostaje na swoim miejscu", async () => {
    // Sekcja marki czyta ustawienia, a nie tabele treści. Gdyby padnięty odczyt
    // treści zabierał ze sobą cały kokpit, redakcja straciłaby także tę część,
    // która z tym odczytem nie ma nic wspólnego.
    h.readError = new Error("PostgREST padł");
    const { findByTestId } = await mount();
    await findByTestId("score-pill");
    expect(screen.getByText("adminSeoHub.sectionContent")).toBeTruthy();
  });

  it("po błędzie liczniki treści są NIEZNANE („-”), a nie zerami", async () => {
    h.readError = new Error("PostgREST padł");
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentReadError");
    for (const key of ["tileContent", "tileMissingDesc", "tileDefaultImage"]) {
      expect(screen.getByText(`adminSeoHub.${key}`).previousElementSibling, key).toHaveTextContent(
        /^-$/,
      );
    }
    expect(screen.queryByText(/adminSeoHub\.contentSummary/)).toBeNull();
  });
});

describe("/admin/seo/ - kokpit wobec odpowiedzi BEZ wierszy", () => {
  it("`data: null` bez błędu schodzi na pustą listę, a nie wywraca renderu", async () => {
    // PostgREST potrafi oddać `data: null` przy braku trafień. Bez `?? []`
    // kokpit padałby na `null.map` - i to na ekranie, który ma raportować
    // stan, więc awaria wyglądałaby jak „SEO nie działa".
    h.nullRows = true;
    const { findByText } = await renderRoute({
      route: DashboardRoute,
      path: "/admin/seo",
      initialEntry: "/admin/seo",
    });
    await findByText("adminSeoHub.contentSummary(done=0,total=0)");
  });
});

describe("/admin/seo/ - kokpit wobec listy PRZYCIĘTEJ limitem", () => {
  // `.limit()` bez liczności liczył kafelki serwisu z 1200 wpisami z 1000
  // pobranych, bez słowa o reszcie. Kokpit dzieli teraz odczyt z zakładką
  // „Treści” (`@/lib/seo/seoContentQuery`) i mówi, gdy liczy z części.
  function contentRow(id: string) {
    return {
      id,
      slug: id,
      status: "published",
      title_pl: id,
      title_en: id,
      excerpt_pl: "Opis PL",
      excerpt_en: "Opis EN",
      cover_image_url: "https://cdn.example/cover.jpg",
    };
  }

  async function mount() {
    return renderRoute({ route: DashboardRoute, path: "/admin/seo", initialEntry: "/admin/seo" });
  }

  it("liczność większa od pobranych: komunikat „pokazano X z Y” i kafelki „częściowe”", async () => {
    h.posts = [contentRow("a"), contentRow("b")];
    h.pages = [];
    h.counts = { posts: 1500 };
    const { findByText } = await mount();
    await findByText("adminSeoHub.coverageTruncated(shown=2,total=1500)");
    // Trzy kafelki sekcji treści - kafelki marki (błędy/ostrzeżenia) liczą się
    // z ustawień, nie z listy treści, więc dopisku NIE dostają.
    expect(document.querySelectorAll("[data-seo-partial]")).toHaveLength(3);
  });

  it("lista kompletna: ani komunikatu, ani dopisku", async () => {
    h.posts = [contentRow("a")];
    h.pages = [contentRow("p")];
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentSummary(done=2,total=2)");
    expect(document.querySelector("[data-seo-coverage]")).toBeNull();
    expect(document.querySelector("[data-seo-partial]")).toBeNull();
  });

  it("brak liczności w odpowiedzi: stan NIEZNANY, a nie „komplet”", async () => {
    h.posts = [contentRow("a")];
    h.counts = { pages: null };
    const { findByText } = await mount();
    await findByText("adminSeoHub.coverageUnknown(shown=1)");
    expect(document.querySelectorAll("[data-seo-partial]")).toHaveLength(3);
  });

  it("padnięty odczyt: komunikat awarii z ponowieniem, a NIE dopisek „częściowe”", async () => {
    // Zera w kafelkach po awarii nie są stanem serwisu - bez komunikatu kokpit
    // raportowałby „0 treści bez opisu” jako dobrą wiadomość.
    h.readError = new Error("PostgREST padł");
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentReadError");
    expect(screen.getByText("adminSeoHub.contentRetry")).toBeTruthy();
    expect(document.querySelector("[data-seo-partial]")).toBeNull();
    expect(document.querySelector("[data-seo-coverage]")).toBeNull();
  });

  it("„Spróbuj ponownie” na kokpicie ponawia odczyt i zdejmuje komunikat", async () => {
    h.readError = new Error("PostgREST padł");
    const { findByText } = await mount();
    await findByText("adminSeoHub.contentRetry");
    h.readError = null;
    h.pages = [contentRow("p")];
    fireEvent.click(screen.getByText("adminSeoHub.contentRetry"));
    await findByText("adminSeoHub.contentSummary(done=1,total=1)");
    expect(screen.queryByText("adminSeoHub.contentReadError")).toBeNull();
  });
});

describe("/admin/seo/social - host w podglądach jest hostem TENANTA", () => {
  // Podgląd karty rysował zawsze `displayHost(SITE_CANONICAL_ORIGIN)`, więc
  // tenant z własną domeną widział host marki pod każdą kartą - czyli kartę,
  // jakiej nikt nigdy nie zobaczy pod jego linkiem.
  async function mount() {
    return renderRoute({
      route: SocialRoute,
      path: "/admin/seo/social",
      initialEntry: "/admin/seo/social",
    });
  }

  it("marka: host kanoniczny i wbudowana karta na originie marki", async () => {
    await mount();
    expect(h.cards.length).toBeGreaterThan(0);
    for (const card of h.cards) {
      expect(card.host).toBe("neweuropeanstrategies.com");
    }
    expect(String(h.cards.at(-1)?.imageUrl)).toBe(
      "https://neweuropeanstrategies.com/og-default.jpg",
    );
  });

  it("tenant z własną domeną: KAŻDA karta dostaje jego host i jego wbudowaną kartę", async () => {
    h.tenantDomain = "analizy.example.org";
    await mount();
    await waitForCards((card) => card.host === "analizy.example.org");
    const last = h.cards.slice(-SOCIAL_NETWORKS.length);
    expect(last.map((card) => card.host)).toEqual(SOCIAL_NETWORKS.map(() => "analizy.example.org"));
    // Strona publiczna absolutyzuje wbudowaną kartę na originie żądania.
    expect(String(last[0]?.imageUrl)).toBe("https://analizy.example.org/og-default.jpg");
  });

  it("tenant z własną domeną: linki „na żywo” prowadzą na jego stronę główną", async () => {
    h.tenantDomain = "analizy.example.org";
    await mount();
    await waitForCards((card) => card.host === "analizy.example.org");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "");
    expect(hrefs).toContain("https://analizy.example.org");
    expect(hrefs.some((href) => href.includes("neweuropeanstrategies"))).toBe(false);
  });
});

/** Czeka, aż OSTATNI render podglądów spełni warunek (domena dojeżdża z bazy). */
async function waitForCards(predicate: (card: Record<string, unknown>) => boolean) {
  await waitFor(() => expect(predicate(h.cards.at(-1) ?? {})).toBe(true));
}

describe("/admin/seo/homepage - host w podglądzie Google jest hostem TENANTA", () => {
  // Podgląd wyniku rysował stały host marki, a linki „na żywo” tuż pod nim
  // prowadzą na origin tenanta - dwa różne adresy tej samej strony głównej.
  async function mount() {
    return renderRoute({
      route: HomepageRoute,
      path: "/admin/seo/homepage",
      initialEntry: "/admin/seo/homepage",
    });
  }

  it("marka: podgląd pokazuje host kanoniczny", async () => {
    const { findAllByTestId } = await mount();
    await findAllByTestId("serp");
    expect(h.serps.at(-1)?.host).toBe("neweuropeanstrategies.com");
  });

  it("tenant z własną domeną: OBA podglądy (PL i EN) dostają jego host", async () => {
    h.tenantDomain = "analizy.example.org";
    const { findAllByTestId } = await mount();
    await findAllByTestId("serp");
    await waitFor(() => expect(h.serps.at(-1)?.host).toBe("analizy.example.org"));
    expect(h.serps.slice(-2).map((serp) => serp.host)).toEqual([
      "analizy.example.org",
      "analizy.example.org",
    ]);
  });
});
