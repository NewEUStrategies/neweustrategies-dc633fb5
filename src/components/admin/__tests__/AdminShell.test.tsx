/**
 * `AdminShell` - RAMA panelu administracyjnego (sidebar + treść), czyli jedyny
 * komponent, który redakcja widzi na KAŻDYM ekranie /admin.
 *
 * CO TEN PLIK PRZYPINA (i dlaczego akurat to).
 *  1. TRZY NIEZALEŻNE DROGI DO TRYBU ZWINIĘTEGO. `compact` liczy się ze wzoru
 *     w automacie trasa edycji bez extrasów lub styl "style-4" zwija pasek, więc
 *     każdy człon jest osobnym przypadkiem - razem z przypadkiem, w którym
 *     panel z własną nawigacją (extras) ODBIERA zwinięcie trasie edycji. Bez
 *     tego ostatniego dowodu regresja „edytor wyglądu zwija sobie sidebar
 *     z podmenu" wraca niezauważona.
 *  2. PAMIĘĆ ZWINIĘTYCH GRUP. Bez zapisu otwarte są treści i grupa bieżącej trasy. Preferencja mieszka w localStorage pod
 *     `nes.admin.nav.collapsedGroups`; test sprawdza ZAPIS (klik), ODCZYT
 *     (stan startowy), odporność na uszkodzony wpis (JSON nie do sparsowania,
 *     wartość nie-tablicowa, tablica ze śmieciami) oraz regułę nadrzędną:
 *     grupa z AKTYWNĄ trasą jest rozwinięta wbrew zapisanej preferencji.
 *  3. WYSZUKIWARKA PANELU: filtrowanie mapy nawigacji, etykieta grupy przy
 *     wyniku (inny wiersz niż na liście grup - bez odznaki, z nazwą grupy),
 *     Enter -> nawigacja do pierwszego trafienia, Escape/krzyżyk -> czyszczenie,
 *     komunikat pustki z wpisaną frazą oraz skrót Ctrl/Cmd+K ustawiający fokus.
 *  4. ODZNAKA KOLEJKI KLUBÓW liczona z DWÓCH pól zapytania
 *     (`moderationPending` + `joinRequests`) i ucinana do "99+".
 *  5. STOPKA SIDEBARA: motyw (skutek: klasa `dark` na <html>, zapis w
 *     localStorage i PODMIANA LOGO na wariant ciemny), język (etykieta PL/EN
 *     i wywołanie `changeLanguage` na drugi język) oraz wylogowanie
 *     (`signOut` -> nawigacja na `/login`, dokładnie w tej kolejności).
 *  6. `SidebarBrand`: łańcuch fallbacku logo (ciemne -> jasne -> główne ->
 *     napis) osobno dla stanu zwiniętego (ikona) i rozwiniętego (podłużne).
 *  7. WIDOCZNOŚĆ POZYCJI WEDŁUG ROLI - redaktor nie dostaje grup „Analityka"
 *     i „System", a pozycje super-admina pojawiają się tylko dla super-admina.
 *
 * CO JEST ZAATRAPOWANE I DLACZEGO.
 *  * `react-i18next` - atrapa Z PRAWDZIWYM `t` (`@/test/i18nReal`), więc
 *    asercje mierzą SŁOWNIK, a nie kopię napisu wpisaną w teście: zniknięcie
 *    klucza gasi test. Fabryka `vi.mock` jest hoistowana i NIC nie importuje
 *    (import `@/test/i18nReal` -> `@/lib/i18n` -> `react-i18next` zakleszcza
 *    plik) - `realT` wjeżdża zwykłym importem i jest wstrzykiwany przez
 *    hoistowany uchwyt. `i18n.changeLanguage` to SPY, żeby przełącznik języka
 *    nie mutował globalnej instancji i18next współdzielonej przez plik.
 *  * `@tanstack/react-router` - prawdziwy moduł z podmienionym `Link`
 *    (`@/test/routerLinkStub`), `useNavigate` (rejestr nawigacji) oraz
 *    `useRouterState`, który SUBSKRYBUJE: dzięki temu test może zmienić trasę
 *    w trakcie życia komponentu i zmierzyć regułę „grupa z aktywną trasą jest
 *    rozwinięta", zamiast montować powłokę od zera.
 *  * `@/hooks/useAuth` - granica sesji (role + wylogowanie).
 *  * `@/integrations/supabase/client` - atrapa RZUCAJĄCA. Cache zapytań jest
 *    zasiany, więc żadne zapytanie nie ma prawa polecieć; gdyby poleciało,
 *    test ma paść z jasnym powodem, a nie wyjść do sieci.
 *
 * CO ZOSTAJE PRAWDZIWE: React, PRAWDZIWY `QueryClient` z zasianym cache
 * (`useSiteSetting` z deep-merge domyślnych ustawień i `useClubPendingCounts`),
 * `ThemeProvider` (localStorage + klasa na <html>), cała warstwa
 * `@/lib/admin/adminNav` (budowa grup, wyszukiwarka, rozstrzyganie aktywnej
 * pozycji), `AdminSidebarExtrasProvider` oraz Radix Tooltip.
 *
 * ŚWIADOMIE POZA ZAKRESEM: `SidebarRowButton` i `SidebarExternalNavLink` jako
 * atomy (mają własne pliki testowe), zawartość ekranów panelu (`children` to
 * znacznik) oraz tabelaryczny dowód `groupContainsPath` - ten mieszka
 * w `AdminShell.nav.test.tsx`, bo wymaga kontrolowanej mapy nawigacji.
 *
 * RODO: żadnych prawdziwych osób ani adresów - logo z `example.com`.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { act, useEffect, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import type { RouterLinkStubProps } from "@/test/routerLinkStub";

/** Stan atrap - hoistowany obiekt, jak w całym repo. */
const h = vi.hoisted(() => ({
  /** Prawdziwy `getFixedT(lang)`; wstrzykiwany niżej (fabryka nic nie importuje). */
  t: null as null | ((lang: "pl" | "en") => unknown),
  /** `undefined` odwzorowuje i18next przed inicjalizacją - panel ma spaść na "pl". */
  lang: "pl" as "pl" | "en" | undefined,
  pathname: "/admin",
  /** Wymuszenia renderu zarejestrowane przez atrapę `useRouterState`. */
  subscribers: new Set<() => void>(),
  navigations: [] as string[],
  languageChanges: [] as string[],
  isAdmin: true,
  isSuperAdmin: false,
  /** Dokładne role sesji - widoczność huba „Przychód i lejek" (I9a). */
  roles: [] as string[],
  /** `search` przekazany razem z nawigacją (skróty ⌘K do podstron). */
  navigationSearch: [] as unknown[],
  signOut: vi.fn(async () => {}),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: h.t?.(h.lang ?? "pl"),
    i18n: {
      get language() {
        return h.lang;
      },
      changeLanguage: (next: string) => {
        h.languageChanges.push(next);
      },
    },
  }),
  initReactI18next: { type: "3rdParty" as const, init: () => {} },
}));

/** Props `<Link>`, o które prosi panel - `activeOptions` jest propsem routera. */
type AdminLinkStubProps = RouterLinkStubProps & { activeOptions?: unknown };

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const react = await import("react");
  const { RouterLinkStub } = await import("@/test/routerLinkStub");

  // `activeOptions` nie może trafić na <a> (React ostrzega o nieznanym
  // atrybucie DOM), reszta propsów - łącznie z tymi od Radix Slot - musi.
  const Link = ({ activeOptions: _activeOptions, ...rest }: AdminLinkStubProps) =>
    react.createElement(RouterLinkStub, rest);

  return {
    ...actual,
    Link,
    useNavigate: () => (opts: { to: string; search?: unknown }) => {
      h.navigations.push(opts.to);
      h.navigationSearch.push(opts.search);
    },
    useRouterState: <T,>({ select }: { select: (s: { location: { pathname: string } }) => T }) => {
      const [, force] = react.useReducer((n: number) => n + 1, 0);
      react.useEffect(() => {
        h.subscribers.add(force);
        return () => {
          h.subscribers.delete(force);
        };
      }, []);
      return select({ location: { pathname: h.pathname } });
    },
  };
});

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    isAdmin: h.isAdmin,
    isSuperAdmin: h.isSuperAdmin,
    roles: h.roles,
    signOut: h.signOut,
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: new Proxy(
    {},
    {
      get() {
        throw new Error("test: cache zapytań jest zasiany - panel nie ma prawa wyjść do sieci");
      },
    },
  ),
}));

import { AdminShell } from "@/components/admin/AdminShell";
import { useAdminSidebarExtrasSlot, type ExtraNav } from "@/components/admin/AdminSidebarExtras";
import { ThemeProvider } from "@/components/ThemeProvider";
import { clubKeys } from "@/lib/clubs/queryKeys";
import { realT } from "@/test/i18nReal";
// Nakładka słownika z kluczami `admin.nav.*` używanymi przez mapę nawigacji
// (rejestruje się efektem ubocznym importu; panel ciąga ją przez trasę /admin).
import "@/lib/i18n-admin-extras";
// Słownik panelu `admin.*` (od 2026-10-17 poza rdzeniem języka) - w aplikacji
// rejestruje go `AdminSession`, a ten test montuje ekran bez niej.
import "@/lib/i18n-admin-core";

h.t = (lang) => realT(lang);

/** Słownik jako źródło asercji - test nie powtarza napisów z komponentu. */
const dict = (lang: "pl" | "en" = "pl"): TFunction => realT(lang);

/** Źródło powłoki - do asercji o propsie, którego atrapa `Link` nie oddaje. */
const SHELL_SOURCE = readFileSync("src/components/admin/AdminShell.tsx", "utf8");

/** Klucz preferencji zwiniętych grup - lustro stałej z `AdminShell.tsx`. */
const NAV_COLLAPSED_KEY = "nes.admin.nav.collapsedGroups";

/** Zapisany układ „nic nie jest zwinięte" - testy WIDOCZNOŚCI pozycji nie zależą od domyślnego. */
const ALL_GROUPS_OPEN = "[]";

/** Klucz zapytania zbiorczego `site_settings` (patrz `lib/useSiteSetting.ts`). */
const SETTINGS_QUERY_KEY = ["site_settings_public", "all"] as const;

/**
 * Konfiguracja logo panelu w kształcie wiersza `site_settings.theme_options`.
 * `null` jest tu CELOWO dopuszczone: wiersz w bazie jest JSON-em bez schematu,
 * a `deepMerge` przepuszcza wartość nie-obiektową ze źródła nad domyślną - to
 * jedyna droga, żeby zmierzyć zabezpieczenia `?? DEFAULTS`.
 */
interface ThemeOptionsRow {
  logo?: Partial<{
    sidebar_icon: string;
    sidebar_icon_dark: string;
    sidebar_expanded: string;
    sidebar_expanded_dark: string;
    main: string;
    main_dark: string;
  }> | null;
  sidebars?: { style?: string } | null;
}

interface ShellOptions {
  pathname?: string;
  themeOptions?: ThemeOptionsRow;
  /** `null` = zapytanie o kolejki klubów nie ma danych (rola bez dostępu). */
  clubCounts?: { moderationPending: number; joinRequests: number } | null;
  hideSidebar?: boolean;
  children?: ReactNode;
  /** Preferencja zwiniętych grup zapisana PRZED montowaniem powłoki. */
  collapsedGroups?: string;
  /** Motyw zapisany przez użytkownika (czytany przez `ThemeProvider`). */
  storedTheme?: "light" | "dark";
  /**
   * NIE ZASIEWAJ mapy ustawień - odwzorowanie PIERWSZEGO renderu panelu.
   *
   * `/admin` jest trasą `ssr: false`, więc pierwszy render klienta NIE MA
   * `site_settings`: nie ma ich skąd zhydratować. To jest jedyny stan, w którym
   * pamięć wariantu paska (`lib/admin/sidebarStylePreference.ts`) w ogóle
   * cokolwiek robi - i dlatego musi dać się go odtworzyć w teście.
   * Atrapa Supabase RZUCA, więc zapytanie kończy się błędem i `data` zostaje
   * `undefined`; to jest ten sam kształt stanu, co „odpowiedź jeszcze nie
   * przyjechała", i o niego tu chodzi.
   */
  unseededSettings?: boolean;
  /**
   * Zasiej mapę ustawień jako PRZETERMINOWANĄ (`updatedAt: 0`).
   *
   * To jest kształt, który zostawia loader korzenia, gdy fala 1 nic nie
   * dowiozła (`src/routes/__root.tsx` - zasiew MUSI rodzić się przeterminowany,
   * inaczej wbudowane domyślne przypinają się w cache'u klienta na minuty).
   * Z punktu widzenia paska bocznego to NIE jest rozstrzygnięcie, tylko
   * fallback - i pamięć wariantu nie ma prawa go zapamiętać.
   */
  expiredSeed?: boolean;
}

function renderShell(options: ShellOptions = {}) {
  const {
    pathname = "/admin",
    themeOptions,
    clubCounts = { moderationPending: 0, joinRequests: 0 },
    hideSidebar,
    children = <p>treść ekranu</p>,
    collapsedGroups,
    storedTheme,
    unseededSettings = false,
    expiredSeed = false,
  } = options;

  h.pathname = pathname;
  if (collapsedGroups !== undefined)
    window.localStorage.setItem(NAV_COLLAPSED_KEY, collapsedGroups);
  if (storedTheme) window.localStorage.setItem("theme", storedTheme);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Zasiew zamiast atrapy modułu: `useSiteSetting` robi PRAWDZIWY deep-merge
  // z domyślnymi, a `useClubPendingCounts` liczy sumę z dwóch pól.
  if (!unseededSettings) {
    queryClient.setQueryData(
      SETTINGS_QUERY_KEY,
      themeOptions ? { theme_options: themeOptions } : {},
      expiredSeed ? { updatedAt: 0 } : undefined,
    );
  }
  if (clubCounts) queryClient.setQueryData(clubKeys.pendingCounts(), clubCounts);

  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AdminShell hideSidebar={hideSidebar}>{children}</AdminShell>
        </ThemeProvider>
      </QueryClientProvider>,
    ),
  };
}

/** Zmiana trasy W TRAKCIE życia powłoki (atrapa `useRouterState` subskrybuje). */
function navigateTo(pathname: string) {
  act(() => {
    h.pathname = pathname;
    h.subscribers.forEach((notify) => notify());
  });
}

function sidebar(): HTMLElement {
  const el = document.querySelector<HTMLElement>('[data-sidebar="sidebar"]');
  if (!el) throw new Error("test: sidebar nie jest wyrenderowany");
  return el;
}

/** Kontener treści ekranu - pod paskiem kontekstu. */
function contentBox(): HTMLElement {
  const el = document.querySelector<HTMLElement>("main > [data-admin-content]");
  if (!el) throw new Error("test: kontener treści nie jest wyrenderowany");
  return el;
}

function savedCollapsedGroups(): unknown {
  return JSON.parse(window.localStorage.getItem(NAV_COLLAPSED_KEY) ?? "null");
}

function searchBox(): HTMLElement {
  return screen.getByRole("searchbox", { name: dict()("admin.sidebar.searchLabel") });
}

/** Publikuje nawigację wtórną panelu do slotu sidebara (jak `ThemeOptionsPane`). */
function ExtrasPublisher({ nav }: { nav: ExtraNav }) {
  const { setExtras } = useAdminSidebarExtrasSlot();
  useEffect(() => {
    setExtras(nav);
    return () => setExtras(null);
  }, [nav, setExtras]);
  return <p>panel z własnym menu</p>;
}

beforeEach(() => {
  h.lang = "pl";
  h.pathname = "/admin";
  h.navigations.length = 0;
  h.navigationSearch.length = 0;
  h.languageChanges.length = 0;
  h.isAdmin = true;
  h.isSuperAdmin = false;
  h.roles = [];
  h.signOut.mockClear();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.className = "";
  document.documentElement.style.colorScheme = "";
});

describe("AdminShell - tryby sidebara", () => {
  it("na zwykłej trasie panelu jest rozwinięty: wyszukiwarka, nazwa i przycisk zwijania", () => {
    renderShell({ pathname: "/admin" });

    expect(sidebar().className).toContain("w-56");
    expect(searchBox()).toBeInTheDocument();
    expect(screen.getByText("New European Strategies", { exact: false })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: dict()("admin.sidebar.mode.label") }),
    ).toBeInTheDocument();
    expect(screen.getByText("treść ekranu")).toBeInTheDocument();
  });

  it("wszystkie trzy tryby są dostępne spod tego samego przycisku", () => {
    renderShell({ pathname: "/admin" });

    const control = screen.getByRole("button", { name: dict()("admin.sidebar.mode.label") });
    fireEvent.click(control);
    expect(screen.getByRole("radio", { name: dict()("admin.sidebar.mode.auto") })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: dict()("admin.sidebar.mode.collapsed") }));
    expect(sidebar().className).toContain("w-12");
    expect(screen.queryByRole("searchbox")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: dict()("admin.sidebar.mode.expanded") }));
    expect(sidebar().className).toContain("w-56");
    expect(searchBox()).toBeInTheDocument();
    expect(control).toBeInTheDocument();
  });

  it.each([
    { pathname: "/admin/posts/abc", themeOptions: undefined },
    { pathname: "/admin", themeOptions: { sidebars: { style: "style-4" as const } } },
  ])("pozwala rozwinąć pasek z domyślnie zwiniętego widoku ($pathname)", (options) => {
    const { unmount } = renderShell(options);
    fireEvent.click(screen.getByRole("button", { name: dict()("admin.sidebar.mode.label") }));
    fireEvent.click(screen.getByRole("radio", { name: dict()("admin.sidebar.mode.expanded") }));
    expect(sidebar()).toHaveAttribute("data-sidebar-expanded", "true");
    expect(searchBox()).toBeInTheDocument();

    unmount();
    renderShell(options);
    expect(searchBox()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: dict()("admin.sidebar.mode.label") }));
    fireEvent.click(screen.getByRole("radio", { name: dict()("admin.sidebar.mode.auto") }));
    expect(sidebar()).not.toHaveAttribute("data-sidebar-expanded");
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("trasa edycji wpisu zwija sidebar bez klikania i zwęża kontener treści", () => {
    renderShell({ pathname: "/admin/posts/abc" });

    expect(sidebar().className).toContain("w-12");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    const main = screen.getByRole("main");
    expect(main.className).toContain("min-w-0");
    expect(contentBox().className).toBe("p-2");
    // Edytor ma własny pasek akcji, więc pasek kontekstu zostaje tylko na telefonie.
    expect(main.firstElementChild?.className).toBe("sm:hidden");
  });

  it("trasa wyglądu (`/admin/appearance/...`) też liczy się jako edycja", () => {
    renderShell({ pathname: "/admin/appearance/category-archive" });
    expect(sidebar().className).toContain("w-12");
  });

  it("styl sidebara `style-4` z ustawień zwija panel na KAŻDEJ trasie", () => {
    renderShell({ pathname: "/admin", themeOptions: { sidebars: { style: "style-4" } } });

    expect(sidebar()).toHaveAttribute("data-sidebar-style", "style-4");
    expect(sidebar().className).toContain("w-12");
  });

  it("domyślnym stylem sidebara jest `style-1` (deep-merge domyślnych ustawień)", () => {
    renderShell({
      pathname: "/admin",
      themeOptions: { logo: { main: "https://example.com/l.png" } },
    });
    expect(sidebar()).toHaveAttribute("data-sidebar-style", "style-1");
  });

  // PIERWSZE MALOWANIE PANELU - naprawa CLS 0,532 na `/admin`.
  //
  // Bez tej pamięci pierwszy render (trasa `ssr: false`, brak `site_settings`
  // w cache'u) rysował pasek ROZWINIĘTY, a po odpowiedzi bazy zwężał go do
  // 3 rem - czyli cała treść panelu przesuwała się o 176 px w poziomie.
  it("zanim przyjadą ustawienia, szerokość paska bierze się z ZAPAMIĘTANEGO wariantu", () => {
    window.localStorage.setItem("nes.admin.sidebar-style", "style-4");
    renderShell({ pathname: "/admin", unseededSettings: true });

    expect(sidebar().className).toContain("w-12");
    expect(sidebar()).toHaveAttribute("data-sidebar-style", "style-4");
  });

  it("bez zapamiętanego wariantu pierwsze malowanie zostaje przy `style-1`", () => {
    renderShell({ pathname: "/admin", unseededSettings: true });

    expect(sidebar().className).toContain("w-56");
    expect(sidebar()).toHaveAttribute("data-sidebar-style", "style-1");
  });

  it("USTAWIENIA WYGRYWAJĄ z pamięcią i ją nadpisują - pamięć nie może zamrozić układu", () => {
    // Kontrola negatywna: gdyby pamięć miała pierwszeństwo, zmiana wariantu
    // w panelu nigdy nie doszłaby do skutku na maszynie, która widziała stary.
    window.localStorage.setItem("nes.admin.sidebar-style", "style-4");
    renderShell({ pathname: "/admin", themeOptions: { sidebars: { style: "style-1" } } });

    expect(sidebar().className).toContain("w-56");
    expect(window.localStorage.getItem("nes.admin.sidebar-style")).toBe("style-1");
  });

  it("rozstrzygnięty wariant jest zapamiętywany na następne wejście", () => {
    renderShell({ pathname: "/admin", themeOptions: { sidebars: { style: "style-4" } } });

    expect(window.localStorage.getItem("nes.admin.sidebar-style")).toBe("style-4");
  });

  it("PRZETERMINOWANY zasiew korzenia NIE kasuje pamięci - to fallback, nie rozstrzygnięcie", () => {
    // Bez rozróżnienia `dataUpdatedAt > 0` naprawa CLS fundowałaby przesunięcie
    // przy NASTĘPNYM wejściu: jedna czkawka bazy nadpisywałaby zapamiętany
    // `style-4` wartością wyprowadzoną z wbudowanych domyślnych.
    window.localStorage.setItem("nes.admin.sidebar-style", "style-4");
    renderShell({ pathname: "/admin", expiredSeed: true });

    expect(sidebar().className).toContain("w-12");
    expect(window.localStorage.getItem("nes.admin.sidebar-style")).toBe("style-4");
  });

  it("panel z własną nawigacją (extras) ODBIERA zwinięcie trasie edycji", async () => {
    const nav: ExtraNav = {
      title: "Sekcje wyglądu",
      items: [{ id: "header", label: "Nagłówek" }],
      activeId: "header",
      onSelect: vi.fn(),
    };
    renderShell({ pathname: "/admin/posts/abc", children: <ExtrasPublisher nav={nav} /> });

    await waitFor(() => expect(sidebar().className).toContain("w-56"));
    expect(screen.getByText("Sekcje wyglądu")).toBeInTheDocument();
  });

  it("`hideSidebar` zdejmuje sidebar i wystawia pasek języka nad treścią", () => {
    renderShell({ pathname: "/admin/posts/abc", hideSidebar: true });

    expect(document.querySelector('[data-sidebar="sidebar"]')).toBeNull();
    expect(screen.getByRole("group", { name: dict()("admin.language") })).toBeInTheDocument();
    expect(screen.getByRole("main").className).toContain("w-full");
  });

  it("kontener treści ma osobny układ dla opcji motywu i dla zwykłego ekranu", () => {
    const { unmount } = renderShell({ pathname: "/admin/theme-options" });
    expect(contentBox().className).toContain("pl-3");
    unmount();

    renderShell({ pathname: "/admin/users" });
    expect(contentBox().className).toContain("px-3");
  });
});

describe("AdminShell - zwijanie grup nawigacji", () => {
  it("klik etykiety grupy chowa jej pozycje i zapisuje preferencję w localStorage", () => {
    renderShell({ pathname: "/admin" });
    const label = dict()("admin.navGroups.content");

    expect(screen.getByRole("link", { name: dict()("admin.nav.posts") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: label }));

    expect(screen.queryByRole("link", { name: dict()("admin.nav.posts") })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: label })).toHaveAttribute("aria-expanded", "false");
    // Pierwszy klik zapisuje CAŁY układ (domyślny plus zmiana), a nie samą
    // klikniętą grupę - inaczej klik w jedną etykietę otwierałby wszystkie inne.
    expect(savedCollapsedGroups()).toEqual(expect.arrayContaining(["content", "system"]));
  });

  it("bez zapisanego układu otwarte są treści i grupa bieżącej trasy, reszta stoi zwinięta", () => {
    renderShell({ pathname: "/admin/tags" });

    const expanded = within(sidebar())
      .getAllByRole("button", { expanded: true })
      .map((button) => button.getAttribute("aria-label"));
    expect(expanded).toEqual(
      expect.arrayContaining([
        dict()("admin.navGroups.content"),
        dict()("admin.navGroups.taxonomy"),
      ]),
    );
    expect(screen.getByRole("button", { name: dict()("admin.navGroups.system") })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("drugi klik rozwija grupę i usuwa ją z zapisanej preferencji", () => {
    renderShell({ pathname: "/admin" });
    const label = dict()("admin.navGroups.content");

    fireEvent.click(screen.getByRole("button", { name: label }));
    fireEvent.click(screen.getByRole("button", { name: label }));

    expect(screen.getByRole("link", { name: dict()("admin.nav.posts") })).toBeInTheDocument();
    expect(savedCollapsedGroups()).not.toContain("content");
  });

  it("zapisana preferencja jest wczytywana przy montowaniu powłoki", async () => {
    renderShell({ pathname: "/admin", collapsedGroups: JSON.stringify(["content", "taxonomy"]) });

    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: dict()("admin.nav.posts") }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("link", { name: dict()("admin.nav.tags") })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: dict()("admin.nav.settings") })).toBeInTheDocument();
  });

  it.each([
    ["uszkodzony JSON", "{nie-json"],
    ["wartość nie-tablicowa", JSON.stringify({ content: true })],
  ])("uszkodzona preferencja (%s) zostawia panel w układzie domyślnym", async (_opis, raw) => {
    renderShell({ pathname: "/admin", collapsedGroups: raw });

    await waitFor(() =>
      expect(screen.getByRole("link", { name: dict()("admin.nav.posts") })).toBeInTheDocument(),
    );
  });

  it("z zapisanej tablicy brane są wyłącznie identyfikatory tekstowe", async () => {
    renderShell({ pathname: "/admin", collapsedGroups: JSON.stringify([1, null, "content"]) });

    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: dict()("admin.nav.posts") }),
      ).not.toBeInTheDocument(),
    );
  });

  it("grupa z AKTYWNĄ trasą jest rozwinięta wbrew zapisanej preferencji", () => {
    renderShell({ pathname: "/admin", collapsedGroups: JSON.stringify(["content"]) });
    expect(screen.queryByRole("link", { name: dict()("admin.nav.posts") })).not.toBeInTheDocument();

    navigateTo("/admin/media/123");

    expect(screen.getByRole("link", { name: dict()("admin.nav.posts") })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: dict()("admin.navGroups.content") })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("grupa kokpitu nie ma etykiety, więc nie ma czym jej zwinąć - skrót stoi na każdej trasie", async () => {
    // Grupa `overview` jest jedyną BEZ etykiety, a etykieta jest jedynym
    // przełącznikiem zwijania. Nawet ręcznie dopisana preferencja jej nie
    // schowa - i to, a nie reguła „aktywnej trasy", trzyma skrót do kokpitu
    // na każdym ekranie panelu.
    renderShell({ pathname: "/admin/media", collapsedGroups: JSON.stringify(["overview"]) });

    const nav = within(sidebar()).getByRole("navigation");
    const dashboard = await within(nav).findByRole("link", {
      name: dict()("admin.nav.dashboard"),
    });
    const renderedGroups = Array.from(sidebar().querySelectorAll("nav > div"));
    const overviewGroup = renderedGroups.find((group) => group.contains(dashboard));

    expect(overviewGroup).toBeDefined();
    expect(overviewGroup?.querySelector('button[data-sidebar="group-label"]')).toBeNull();
  });

  it("w trybie zwiniętym grupa jest jedną ikoną, a jej pozycje wysuwają się po kliknięciu", async () => {
    renderShell({ pathname: "/admin/posts/abc", collapsedGroups: JSON.stringify(["content"]) });

    const nav = within(sidebar()).getByRole("navigation");
    expect(within(nav).queryByRole("link", { name: dict()("admin.nav.posts") })).toBeNull();
    const group = within(nav).getByRole("button", { name: dict()("admin.navGroups.content") });
    expect(group).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(group);

    const flyout = await screen.findByRole("dialog");
    const posts = within(flyout).getByRole("link", { name: dict()("admin.nav.posts") });
    expect(posts).toHaveAttribute("href", "/admin/posts");
    expect(group).toHaveAttribute("aria-expanded", "true");
    // Wysunięcie to nie rozwinięcie akordeonu - zapisany układ zostaje nietknięty.
    expect(savedCollapsedGroups()).toEqual(["content"]);
  });
});

describe("AdminShell - wyszukiwarka panelu", () => {
  it("filtruje mapę nawigacji bez oglądania się na diakrytyki i pokazuje nazwę grupy", () => {
    renderShell({ pathname: "/admin" });

    fireEvent.change(searchBox(), { target: { value: "slowniczek" } });

    const hit = screen.getByRole("link", {
      name: `${dict()("admin.nav.glossary")} ${dict()("admin.navGroups.taxonomy")}`,
    });
    expect(hit).toHaveAttribute("href", "/admin/glossary");
    expect(screen.queryByRole("link", { name: dict()("admin.nav.posts") })).not.toBeInTheDocument();
  });

  it("Enter przenosi do pierwszego trafienia i czyści pole", () => {
    renderShell({ pathname: "/admin" });
    const input = searchBox();

    fireEvent.change(input, { target: { value: "slowniczek" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(h.navigations).toEqual(["/admin/glossary"]);
    expect(input).toHaveValue("");
  });

  it("Enter bez trafień nigdzie nie nawiguje", () => {
    renderShell({ pathname: "/admin" });
    const input = searchBox();

    fireEvent.change(input, { target: { value: "zzzznieistnieje" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(h.navigations).toEqual([]);
    expect(input).toHaveValue("zzzznieistnieje");
  });

  it("Escape czyści zapytanie", () => {
    renderShell({ pathname: "/admin" });
    const input = searchBox();

    fireEvent.change(input, { target: { value: "media" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(input).toHaveValue("");
    expect(screen.getByRole("link", { name: dict()("admin.nav.posts") })).toBeInTheDocument();
  });

  it("krzyżyk czyści zapytanie i znika razem z nim", () => {
    renderShell({ pathname: "/admin" });
    const input = searchBox();
    fireEvent.change(input, { target: { value: "media" } });

    fireEvent.click(screen.getByRole("button", { name: dict()("admin.sidebar.searchClear") }));

    expect(input).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: dict()("admin.sidebar.searchClear") }),
    ).not.toBeInTheDocument();
  });

  it("brak trafień daje komunikat z wpisaną frazą", () => {
    renderShell({ pathname: "/admin" });

    fireEvent.change(searchBox(), { target: { value: "  zzzznieistnieje  " } });

    expect(
      screen.getByText(dict()("admin.sidebar.searchEmpty", { query: "zzzznieistnieje" })),
    ).toBeInTheDocument();
  });

  it("klik w trafienie czyści wyszukiwanie i przywraca listę grup", () => {
    renderShell({ pathname: "/admin" });
    const input = searchBox();
    fireEvent.change(input, { target: { value: "slowniczek" } });

    fireEvent.click(
      screen.getByRole("link", {
        name: `${dict()("admin.nav.glossary")} ${dict()("admin.navGroups.taxonomy")}`,
      }),
    );

    expect(input).toHaveValue("");
    expect(screen.getByRole("link", { name: dict()("admin.nav.posts") })).toBeInTheDocument();
  });

  it("Ctrl+K ustawia fokus na wyszukiwarce panelu", () => {
    renderShell({ pathname: "/admin" });

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(document.activeElement).toBe(searchBox());
  });

  it("Cmd+K działa tak samo, a samo `k` nie przechwytuje pisania", () => {
    renderShell({ pathname: "/admin" });

    fireEvent.keyDown(window, { key: "K", metaKey: true });
    expect(document.activeElement).toBe(searchBox());

    const main = screen.getByRole("main");
    main.focus();
    fireEvent.keyDown(window, { key: "k" });
    expect(document.activeElement).not.toBe(searchBox());
  });

  // Paleta globalna słucha na tym samym oknie i ustępuje zdarzeniu już
  // `defaultPrevented`. Panel musi je zająć W FAZIE PRZECHWYTYWANIA - inaczej
  // o tym, kto wygra, decyduje kolejność rejestracji nasłuchów.
  it("Ctrl+K jest zajęty, ZANIM dotrze do nasłuchów bąbelkowych okna (paleta globalna)", () => {
    const seen: boolean[] = [];
    const later = (e: KeyboardEvent) => seen.push(e.defaultPrevented);
    // Nasłuch zarejestrowany PRZED panelem - jak paleta w korzeniu aplikacji.
    window.addEventListener("keydown", later);
    try {
      renderShell({ pathname: "/admin" });
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    } finally {
      window.removeEventListener("keydown", later);
    }
    expect(seen).toEqual([true]);
    expect(document.activeElement).toBe(searchBox());
  });
});

describe("AdminShell - odznaka kolejki klubów", () => {
  it.each([
    ["sumę obu kolejek", { moderationPending: 3, joinRequests: 2 }, "5"],
    ["skrót 99+ dla dużych kolejek", { moderationPending: 100, joinRequests: 50 }, "99+"],
  ])("pokazuje %s", (_opis, counts, expected) => {
    renderShell({ pathname: "/admin", clubCounts: counts });

    const badge = screen.getByLabelText(dict()("admin.nav.pendingItems"));
    expect(badge).toHaveTextContent(expected);
  });

  it("zwinięta grupa niesie sumę kolejek, a rozwinięta oddaje ją pozycji", () => {
    renderShell({ pathname: "/admin", clubCounts: { moderationPending: 3, joinRequests: 2 } });
    const group = screen.getByRole("button", { name: dict()("admin.navGroups.community") });
    expect(within(group).getByLabelText(dict()("admin.nav.pendingItems"))).toHaveTextContent("5");

    fireEvent.click(group);

    expect(within(group).queryByLabelText(dict()("admin.nav.pendingItems"))).toBeNull();
    expect(screen.getByLabelText(dict()("admin.nav.pendingItems"))).toHaveTextContent("5");
  });

  it("przy pustych kolejkach odznaki nie ma wcale", () => {
    renderShell({
      pathname: "/admin",
      clubCounts: { moderationPending: 0, joinRequests: 0 },
      collapsedGroups: ALL_GROUPS_OPEN,
    });

    expect(screen.queryByLabelText(dict()("admin.nav.pendingItems"))).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: dict()("admin.nav.clubs") })).toBeInTheDocument();
  });

  it("dopóki zapytanie o kolejki nie ma danych, pozycja klubów stoi bez odznaki", () => {
    renderShell({ pathname: "/admin", clubCounts: null, collapsedGroups: ALL_GROUPS_OPEN });

    expect(screen.getByRole("link", { name: dict()("admin.nav.clubs") })).toBeInTheDocument();
    expect(screen.queryByLabelText(dict()("admin.nav.pendingItems"))).not.toBeInTheDocument();
  });

  it("wynik wyszukiwania nie niesie odznaki - w jej miejscu stoi nazwa grupy", () => {
    renderShell({ pathname: "/admin", clubCounts: { moderationPending: 7, joinRequests: 0 } });

    fireEvent.change(searchBox(), { target: { value: dict()("admin.nav.clubs") } });

    expect(screen.queryByLabelText(dict()("admin.nav.pendingItems"))).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: `${dict()("admin.nav.clubs")} ${dict()("admin.navGroups.community")}`,
      }),
    ).toBeInTheDocument();
  });
});

// Hub „Przychód i lejek" w panelu (I9a, decyzja właściciela 2026-10-20):
// pozycje paska i skróty ⌘K do zakładek, prawdziwym słownikiem PL.
describe("AdminShell - hub „Przychód i lejek”", () => {
  it("admin widzi hub w monetyzacji i Ścieżki komunikacji w CRM", () => {
    h.roles = ["admin"];
    renderShell({ pathname: "/admin", collapsedGroups: ALL_GROUPS_OPEN });

    expect(screen.getByRole("link", { name: "Przychód i lejek" })).toHaveAttribute(
      "href",
      "/admin/revenue",
    );
    expect(screen.getByRole("link", { name: "Ścieżki komunikacji" })).toHaveAttribute(
      "href",
      "/admin/revenue/journeys",
    );
  });

  it("redaktor też widzi hub; autor i sam super_admin - nie (pozycja = dostęp do trasy)", () => {
    h.roles = ["editor"];
    h.isAdmin = false;
    renderShell({ pathname: "/admin", collapsedGroups: ALL_GROUPS_OPEN });
    expect(screen.getByRole("link", { name: "Przychód i lejek" })).toBeInTheDocument();
    cleanup();

    for (const [roles, isAdmin] of [
      [["author"], false],
      [["super_admin"], true],
    ] as const) {
      h.roles = [...roles];
      h.isAdmin = isAdmin;
      renderShell({ pathname: "/admin", collapsedGroups: ALL_GROUPS_OPEN });
      expect(screen.queryByRole("link", { name: "Przychód i lejek" }), roles[0]).toBeNull();
      expect(screen.queryByRole("link", { name: "Ścieżki komunikacji" }), roles[0]).toBeNull();
      cleanup();
    }
  });

  it("na zakładce huba świeci się hub, a na edytorze ścieżki - Ścieżki komunikacji", async () => {
    h.roles = ["admin"];
    renderShell({ pathname: "/admin/revenue/retention", collapsedGroups: ALL_GROUPS_OPEN });
    expect(within(sidebar()).getByRole("link", { name: "Przychód i lejek" })).toHaveAttribute(
      "data-active",
      "true",
    );

    // Edytor ścieżki zwija pasek, więc pozycje czekają w wysuwanej grupie.
    navigateTo("/admin/revenue/journeys/j-1");
    const nav = within(sidebar()).getByRole("navigation");
    fireEvent.click(within(nav).getByRole("button", { name: dict()("admin.navGroups.crm") }));
    const flyout = await screen.findByRole("dialog");
    expect(within(flyout).getByRole("link", { name: "Ścieżki komunikacji" })).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(
      within(nav).getByRole("button", { name: dict()("admin.navGroups.monetization") }),
    ).toHaveAttribute("data-active", "false");
  });

  it("⌘K: „churn” daje adminowi Retencję z nazwą huba, a Enter tam przenosi", () => {
    h.roles = ["admin"];
    renderShell({ pathname: "/admin" });
    const input = searchBox();

    fireEvent.change(input, { target: { value: "churn" } });
    expect(screen.getByRole("link", { name: "Retencja Przychód i lejek" })).toHaveAttribute(
      "href",
      "/admin/revenue/retention",
    );

    fireEvent.change(input, { target: { value: "kohorty" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(h.navigations).toEqual(["/admin/revenue/retention"]);
    expect(h.navigationSearch).toEqual([undefined]);
  });

  it("⌘K: redaktor nie dostaje skrótu do zakładki z kwotami", () => {
    h.roles = ["editor"];
    h.isAdmin = false;
    renderShell({ pathname: "/admin" });

    fireEvent.change(searchBox(), { target: { value: "kohorty" } });
    expect(screen.queryByRole("link", { name: "Retencja Przychód i lejek" })).toBeNull();

    fireEvent.change(searchBox(), { target: { value: "lejek" } });
    expect(screen.getByRole("link", { name: "Lejek Przychód i lejek" })).toHaveAttribute(
      "href",
      "/admin/revenue/funnel",
    );
  });
});

describe("AdminShell - stopka sidebara", () => {
  it("przełącznik motywu zapala tryb ciemny i podmienia logo na wariant ciemny", async () => {
    renderShell({
      pathname: "/admin",
      themeOptions: {
        logo: {
          sidebar_expanded: "https://example.com/logo-jasne.png",
          sidebar_expanded_dark: "https://example.com/logo-ciemne.png",
        },
      },
    });

    expect(screen.getByAltText("Logo")).toHaveAttribute(
      "src",
      "https://example.com/logo-jasne.png",
    );

    fireEvent.click(screen.getByRole("button", { name: dict()("admin.theme") }));

    await waitFor(() =>
      expect(screen.getByAltText("Logo")).toHaveAttribute(
        "src",
        "https://example.com/logo-ciemne.png",
      ),
    );
    expect(window.localStorage.getItem("theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("przełącznik języka pokazuje bieżący język i przełącza na drugi", () => {
    renderShell({ pathname: "/admin" });

    fireEvent.click(screen.getByRole("button", { name: "PL" }));

    expect(h.languageChanges).toEqual(["en"]);
  });

  it("w wariancie angielskim etykieta to EN, a klik wraca na polski", () => {
    h.lang = "en";
    renderShell({ pathname: "/admin" });

    expect(screen.getByRole("link", { name: dict("en")("admin.viewSite") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "EN" }));

    expect(h.languageChanges).toEqual(["pl"]);
  });

  it("przed inicjalizacją i18next (brak `language`) przełącznik pokazuje polski", () => {
    h.lang = undefined;
    renderShell({ pathname: "/admin" });

    fireEvent.click(screen.getByRole("button", { name: "PL" }));

    expect(h.languageChanges).toEqual(["en"]);
  });

  it("wylogowanie kończy sesję i dopiero potem przenosi na stronę logowania", async () => {
    renderShell({ pathname: "/admin" });

    fireEvent.click(screen.getByRole("button", { name: dict()("admin.signout") }));

    // Kolejność jest istotna: przekierowanie przed zakończeniem `signOut`
    // zostawia w panelu zalogowaną sesję na następnej trasie.
    expect(h.signOut).toHaveBeenCalledTimes(1);
    expect(h.navigations).toEqual([]);
    await waitFor(() => expect(h.navigations).toEqual(["/login"]));
  });

  it('skrót „zobacz stronę" prowadzi na stronę publiczną', () => {
    renderShell({ pathname: "/admin" });

    expect(screen.getByRole("link", { name: dict()("admin.viewSite") })).toHaveAttribute(
      "href",
      "/",
    );
  });
});

describe("AdminShell - logo panelu", () => {
  it.each([
    [
      "rozwinięty, motyw jasny: podłużne logo jasne",
      "light" as const,
      false,
      {
        sidebar_expanded: "https://example.com/wide-light.png",
        sidebar_expanded_dark: "https://example.com/wide-dark.png",
      },
      "https://example.com/wide-light.png",
    ],
    [
      "rozwinięty, motyw ciemny: podłużne logo ciemne",
      "dark" as const,
      false,
      {
        sidebar_expanded: "https://example.com/wide-light.png",
        sidebar_expanded_dark: "https://example.com/wide-dark.png",
      },
      "https://example.com/wide-dark.png",
    ],
    [
      "rozwinięty bez logo sidebara: fallback na logo główne",
      "light" as const,
      false,
      { main: "https://example.com/main.png" },
      "https://example.com/main.png",
    ],
    [
      "zwinięty: ikona kwadratowa",
      "light" as const,
      true,
      { sidebar_icon: "https://example.com/icon.png" },
      "https://example.com/icon.png",
    ],
    [
      "zwinięty w ciemnym motywie bez wariantu ciemnego: ikona jasna",
      "dark" as const,
      true,
      { sidebar_icon: "https://example.com/icon.png" },
      "https://example.com/icon.png",
    ],
  ])("%s", async (_opis, storedTheme, compact, logo, expectedSrc) => {
    renderShell({
      pathname: compact ? "/admin/posts/abc" : "/admin",
      storedTheme,
      themeOptions: { logo },
    });

    await waitFor(() => expect(screen.getByAltText("Logo")).toHaveAttribute("src", expectedSrc));
  });

  it("bez żadnego logo panel pokazuje nazwę serwisu z dopiskiem Admin", () => {
    renderShell({ pathname: "/admin" });

    const brand = screen.getByRole("link", { name: /New European Strategies/ });
    expect(brand).toHaveTextContent("New European Strategies Admin");
    expect(screen.queryByAltText("Logo")).not.toBeInTheDocument();
  });

  it("bez logo w trybie zwiniętym zostaje sama nazwa, bez dopisku Admin", () => {
    renderShell({ pathname: "/admin/posts/abc" });

    const brand = screen.getByRole("link", { name: "New European Strategies" });
    expect(brand).not.toHaveTextContent("Admin");
  });

  it("uszkodzony wiersz ustawień (logo i sidebary jako `null`) nie wywraca powłoki", () => {
    // `deepMerge` przepuszcza wartość nie-obiektową ze źródła NAD domyślną,
    // więc panel dostaje dosłowne `null` - i to jest jedyny stan, w którym
    // zabezpieczenia `?? DEFAULTS` naprawdę pracują.
    renderShell({ pathname: "/admin", themeOptions: { logo: null, sidebars: null } });

    expect(sidebar()).toHaveAttribute("data-sidebar-style", "style-1");
    expect(sidebar().className).toContain("w-56");
    expect(screen.getByRole("link", { name: /New European Strategies/ })).toBeInTheDocument();
  });
});

describe("AdminShell - nawigacja wtórna panelu (extras)", () => {
  it("pokazuje tytuł i pozycje slotu, zaznacza aktywną i oddaje klik właścicielowi", async () => {
    const onSelect = vi.fn();
    const nav: ExtraNav = {
      title: "Sekcje wyglądu",
      items: [
        { id: "header", label: "Nagłówek" },
        { id: "footer", label: "Stopka" },
      ],
      activeId: "header",
      onSelect,
    };
    renderShell({ pathname: "/admin/theme-options", children: <ExtrasPublisher nav={nav} /> });

    const active = await screen.findByRole("button", { name: "Nagłówek" });
    expect(active.className).toContain("border-brand");
    const inactive = screen.getByRole("button", { name: "Stopka" });
    expect(inactive.className).not.toContain("bg-brand/10");

    fireEvent.click(inactive);
    expect(onSelect).toHaveBeenCalledWith("footer");
  });

  it("slot bez tytułu renderuje same pozycje", async () => {
    const nav: ExtraNav = {
      items: [{ id: "header", label: "Nagłówek" }],
      onSelect: vi.fn(),
    };
    renderShell({ pathname: "/admin/theme-options", children: <ExtrasPublisher nav={nav} /> });

    expect(await screen.findByRole("button", { name: "Nagłówek" })).toBeInTheDocument();
    expect(screen.queryByText("Sekcje wyglądu")).not.toBeInTheDocument();
  });
});

describe("AdminShell - widoczność pozycji według roli", () => {
  it('redaktor bez roli admina nie widzi grup „Analityka" i „System"', () => {
    h.isAdmin = false;
    renderShell({ pathname: "/admin" });

    expect(
      screen.queryByRole("button", { name: dict()("admin.navGroups.analytics") }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: dict()("admin.navGroups.system") }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: dict()("admin.nav.posts") })).toBeInTheDocument();
  });

  it('super-admin dostaje dodatkowe pozycje w grupach „Wygląd" i „System"', () => {
    h.isSuperAdmin = true;
    renderShell({ pathname: "/admin", collapsedGroups: ALL_GROUPS_OPEN });

    expect(
      screen.getByRole("link", { name: dict()("admin.nav.mobileDrawer") }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: dict()("admin.nav.loginSettings") }),
    ).toBeInTheDocument();
  });

  it("administrator bez rangi super-admina tych pozycji nie ma", () => {
    renderShell({ pathname: "/admin", collapsedGroups: ALL_GROUPS_OPEN });

    expect(
      screen.queryByRole("link", { name: dict()("admin.nav.loginSettings") }),
    ).not.toBeInTheDocument();
  });
});

describe("AdminShell - aktywna pozycja nawigacji", () => {
  it("na podtrasie świeci się DOKŁADNIE jedna pozycja - ta najgłębiej dopasowana", () => {
    renderShell({ pathname: "/admin/events/types" });

    const active = sidebar().querySelectorAll('[data-active="true"]');
    expect(active).toHaveLength(1);
    expect(active[0]).toHaveAccessibleName(dict()("admin.nav.eventTypes"));
  });

  it("zmiana trasy przenosi podświetlenie bez przemontowania powłoki", () => {
    renderShell({ pathname: "/admin/events/types" });

    navigateTo("/admin/media");

    const active = sidebar().querySelectorAll('[data-active="true"]');
    expect(active).toHaveLength(1);
    expect(active[0]).toHaveAccessibleName(dict()("admin.nav.media"));
  });
});

describe("AdminShell - podpowiedzi w trybie zwiniętym", () => {
  it("wiersz nawigacji dostaje podpowiedź (Radix oznacza wyzwalacz `data-state`)", () => {
    renderShell({ pathname: "/admin/posts/abc" });

    const nav = within(sidebar()).getByRole("navigation");
    const row = within(nav).getByRole("link", { name: dict()("admin.nav.dashboard") });
    expect(row).toHaveAttribute("data-state", "closed");
  });

  it("w trybie rozwiniętym podpowiedzi nie ma - etykieta jest widoczna wprost", () => {
    renderShell({ pathname: "/admin" });

    const row = screen.getByRole("link", { name: dict()("admin.nav.posts") });
    expect(row).not.toHaveAttribute("data-state");
    expect(row).toHaveAttribute("title", dict()("admin.nav.posts"));
  });

  it("przycisk motywu zachowuje dostępną nazwę i podpowiedź w zwiniętym pasku", () => {
    renderShell({ pathname: "/admin/posts/abc" });

    expect(screen.getByRole("button", { name: dict()("admin.theme") })).toHaveAttribute(
      "data-state",
      "closed",
    );
  });
});

describe("AdminShell - kontener treści", () => {
  it("treść ekranu żyje w regionie `main` z kotwicą pomijania nawigacji", () => {
    renderShell({ pathname: "/admin", children: <h1>Kokpit redakcji</h1> });

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(within(main).getByRole("heading", { name: "Kokpit redakcji" })).toBeInTheDocument();
  });
});

describe("AdminShell - przypięte pozycje", () => {
  const pinName = () => dict()("admin.sidebar.pin", { name: dict()("admin.nav.media") });
  const unpinName = () => dict()("admin.sidebar.unpin", { name: dict()("admin.nav.media") });

  it("przypięcie dokłada skrót na górze i przeżywa ponowne wejście, odpięcie go zdejmuje", () => {
    const { unmount } = renderShell({ pathname: "/admin" });
    expect(document.querySelector("[data-admin-nav-pinned]")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: pinName() }));
    unmount();
    renderShell({ pathname: "/admin" });

    const section = document.querySelector<HTMLElement>("[data-admin-nav-pinned]");
    if (!section) throw new Error("test: brak sekcji przypiętych");
    expect(within(section).getByRole("link", { name: dict()("admin.nav.media") })).toHaveAttribute(
      "href",
      "/admin/media",
    );

    fireEvent.click(within(section).getByRole("button", { name: unpinName() }));
    expect(document.querySelector("[data-admin-nav-pinned]")).toBeNull();
  });

  it("zapamiętana pozycja, której rola nie widzi, nie staje się martwym skrótem", () => {
    h.isAdmin = false;
    window.localStorage.setItem(
      "nes.admin.nav.pinned",
      JSON.stringify(["/admin/users", "/admin/media"]),
    );
    renderShell({ pathname: "/admin" });

    const section = document.querySelector<HTMLElement>("[data-admin-nav-pinned]");
    if (!section) throw new Error("test: brak sekcji przypiętych");
    expect(within(section).getAllByRole("link")).toHaveLength(1);
  });
});

describe("AdminShell - nazwa serwisu w pasku", () => {
  // Domyślna klasa `active` routera malowała napis kolorem pozycji aktywnej
  // (biały) na tle paska, więc na każdej podstronie nazwa znikała.
  it("odnośnik marki nie dostaje klasy aktywnej pozycji na podtrasach", () => {
    renderShell({ pathname: "/admin/posts" });

    const brand = document.querySelector("[data-sidebar-brand]");
    expect(brand).not.toBeNull();
    expect(brand?.className.split(" ")).not.toContain("active");
    expect(SHELL_SOURCE).toMatch(/data-sidebar-brand[\s\S]*?activeProps=\{NO_ACTIVE_PROPS\}/);
  });
});

describe("AdminShell - pasek kontekstu", () => {
  const crumbs = () =>
    screen.getByRole("navigation", { name: dict()("admin.contextBar.breadcrumbs") });

  it("okruszki mówią, gdzie jest ekran: panel, grupa i pozycja", () => {
    renderShell({ pathname: "/admin/tags" });

    expect(crumbs()).toHaveTextContent(dict()("admin.navGroups.taxonomy"));
    expect(within(crumbs()).getByText(dict()("admin.nav.tags"))).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("na podstronie ostatni okruszek prowadzi z powrotem do listy", () => {
    renderShell({ pathname: "/admin/media/123" });

    expect(within(crumbs()).getByRole("link", { name: dict()("admin.nav.media") })).toHaveAttribute(
      "href",
      "/admin/media",
    );
  });

  it("„Utwórz” pokazuje tylko to, do czego rola ma dostęp", async () => {
    h.isAdmin = false;
    h.roles = ["author"];
    renderShell({ pathname: "/admin" });
    fireEvent.click(screen.getByRole("button", { name: dict()("admin.contextBar.create") }));

    expect(
      await screen.findByRole("link", { name: dict()("admin.contextBar.newPost") }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: dict()("admin.contextBar.newPage") }),
    ).not.toBeInTheDocument();
  });

  it("przycisk menu otwiera szufladę z pełną nawigacją, a wybór pozycji ją zamyka", async () => {
    renderShell({ pathname: "/admin/posts/abc" });
    fireEvent.click(screen.getByRole("button", { name: dict()("admin.sidebar.openNav") }));

    const drawer = await screen.findByRole("dialog");
    fireEvent.click(within(drawer).getByRole("link", { name: dict()("admin.nav.media") }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
