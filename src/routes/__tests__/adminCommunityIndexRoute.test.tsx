/**
 * Trasa `/admin/community/` ZAMONTOWANA - pulpit społeczności: dwanaście
 * kafelków metryk, dziesięć globalnych przełączników modułów, TTL wiadomości,
 * dwie akcje serwisowe i kolejka zgłoszeń użytkowników. Przed tym plikiem
 * 0/58 linii i 0/33 funkcji.
 *
 * GDZIE NAPRAWDĘ STOI BRAMKA UPRAWNIEŃ - USTALENIE, NIE ZAŁOŻENIE.
 * Zlecenie brzmiało „użytkownik bez roli sztabowej nie widzi panelu". Zanim
 * powstał ten plik, sprawdziłem, gdzie ten warunek FAKTYCZNIE mieszka:
 *
 *   1. `src/routes/admin.tsx` (wspólny layout `/admin`) - JEDYNA bramka
 *      renderu dla wszystkich tras panelu: `useAuth()` daje `isStaff`, efekt
 *      robi `navigate({ to: "/login" })`, a komponent zwraca `null`.
 *   2. `src/routes/admin.community.tsx` - tylko podnawigacja i `<Outlet/>`,
 *      zero warunku roli.
 *   3. TA trasa - zero warunku roli. Nie ma `useAuth`, nie ma `beforeLoad`,
 *      nie ma `redirect` ani `<Navigate/>`.
 *   4. Warstwa danych - i to jest tutaj RÓŻNICA wobec siostrzanej trasy ankiet.
 *      Trzy z czterech odczytów pulpitu (`admin_community_stats`,
 *      `admin_network_stats`, `admin_list_user_reports`) i obie akcje
 *      serwisowe idą przez RPC `SECURITY DEFINER`, które SAME sprawdzają
 *      `is_staff()` i SAME wyznaczają tenanta z `auth.uid()`. Panel nie
 *      przekazuje im ani roli, ani tenanta - nie ma czym skłamać.
 *
 * Dlatego NIE MA tu testu „bez roli nie widzi panelu" udającego dowód na
 * poziomie tej trasy: taki test albo mierzyłby atrapę `useAuth`, której ta
 * trasa nawet nie woła, albo przechodziłby zawsze. Zamiast tego są asercje
 * mierzące TO, CO JEST. Dowodu na sam layout `/admin` tu NIE DUBLUJEMY -
 * pilnuje go `adminRouteAuthority.gate.test.ts` dla wszystkich tras panelu
 * naraz.
 *
 * WIELOTENANTOWOŚĆ. Pulpit nie wysyła ŻADNEGO identyfikatora tenanta:
 * `fetchCommunityStats()`, `fetchNetworkStats()` i `fetchUserReports("open")`
 * to wywołania bez parametru tenanta, a każdy z tych RPC ma w ciele
 * `tenant_id = (SELECT p.tenant_id FROM public.profiles p WHERE p.id =
 * auth.uid())`. Test renderujący na atrapie tego nie udowodni - może
 * udowodnić dokładnie dwie rzeczy i obie tu są: (a) panel nie dokłada
 * własnego, konkurencyjnego argumentu tenanta, (b) pokazuje wyłącznie to, co
 * oddała warstwa. Trzecia połowa dowodu idzie odczytem migracji.
 *
 * KAFELEK BEZ DANYCH POKAZUJE „-", NIE „0". To jest tu osobny przedmiot
 * dowodu, bo zero na kafelku „Pytania czek." znaczy „kolejka pusta, nic nie
 * czeka" - a to nieprawda, gdy odczyt w ogóle nie doszedł. `StatCard` robi
 * `value ?? "-"`, więc kontrakt jest spełniony; ten plik go PRZYPINA, dla obu
 * grup kafelków osobno (metryki społeczności i metryki sieci liczą się
 * z dwóch różnych zapytań i mogą paść niezależnie).
 *
 * NAWIGACJA DO PODSTRON MIESZKA POZA TĄ TRASĄ. Pulpit nie ma ani jednego
 * `<Link/>`; zakładki (`chat`, `kluby`, `Q&A`, `ankiety`, `współtwórcy`,
 * `odznaki`, `powiadomienia`, `zaangażowanie`) renderuje `CommunitySubNav`
 * montowany przez layout `admin.community.tsx`. Harness montuje POJEDYNCZĄ
 * trasę pod zastępczym korzeniem, więc renderem nie da się tego tutaj
 * dosięgnąć - dowód idzie odczytem plików i mówi wprost, gdzie ta nawigacja
 * jest.
 *
 * CO JEST ATRAPĄ I DLACZEGO: dwie granice danych (`@/lib/admin/community`,
 * `@/lib/admin/network`) i toasty (`sonner`). Silnik wykresu atrapą już NIE
 * jest - uzasadnienie stoi w miejscu, w którym atrapa kiedyś stała (blok
 * „GRANICY WYKRESU JUŻ TU NIE MA" niżej). i18n, router, react-query i Radix
 * są PRAWDZIWE, więc asercje mierzą napisy ze słownika, a nie literały wpisane
 * w teście. Prawdziwy jest też cały `AdminBiStrip` z kartami wykresów; z
 * `useAuth` atrapą są wyłącznie ROLE, które pasek czyta, bo od 2026-10 widzi
 * go tylko admin najemcy (`h.roles`, domyślnie `admin`). Najemca zostaje
 * nieustalony (atrapa nie ma `user`, więc prawdziwy `useCurrentTenantId` nie
 * pyta bazy), więc pasek admina stoi na „Pomiar" i nie pyta serwera, a pasek
 * redaktora nie istnieje - asercje dotyczą tylko nagłówków.
 * `react-i18next` świadomie NIE
 * jest atrapowany - fabryka takiego mocka sięga po `@/lib/i18n`, czyli moduł
 * importujący właśnie mockowany pakiet, i zakleszcza plik (ostrzeżenie
 * z nagłówka `@/test/i18nReal`).
 *
 * RODO: żadnych prawdziwych osób ani treści - nazwy zgłaszających
 * i zgłaszanych oraz treści zgłoszeń są zmyślone i oczywiście fikcyjne.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { CommunityModulesSettings, CommunityStats } from "@/lib/admin/community";
import type { NetworkStats, UserReportRow } from "@/lib/admin/network";

const h = vi.hoisted(() => ({
  /** Role oddawane przez atrapę `useAuth` - czytają je `AdminBiStrip` i akcje serwisowe. */
  roles: ["admin"] as string[],
  /** Zalogowany - kolejka zgłoszeń rozpoznaje po nim sprawy, których nie rozstrzygnie. */
  userId: null as string | null,
  stats: null as CommunityStats | null,
  statsFails: false,
  statsCalls: 0,
  modules: null as CommunityModulesSettings | null,
  modulesFails: false,
  savedPatches: [] as Partial<CommunityModulesSettings>[],
  saveFails: false,
  networkStats: null as NetworkStats | null,
  networkFails: false,
  networkArgs: [] as unknown[],
  reports: [] as UserReportRow[],
  reportsFails: false,
  reportsCalls: [] as string[],
  resolveCalls: [] as { id: string; action: string }[],
  resolveFails: false,
  removeCalls: [] as string[],
  removeError: null as { message: string } | null,
  purgeCalls: 0,
  purgeCount: 0,
  purgeHolds: false,
  releasePurge: null as (() => void) | null,
  purgeFails: null as string | null,
  remindersCalls: 0,
  remindersCount: 0,
  remindersHolds: false,
  releaseReminders: null as (() => void) | null,
  remindersFails: null as string | null,
  toastSuccess: [] as string[],
  toastError: [] as string[],
}));

// Granica danych numer jeden: metryki, toggle modułów i akcje serwisowe.
vi.mock("@/lib/admin/community", () => ({
  fetchCommunityStats: async (): Promise<CommunityStats> => {
    h.statsCalls += 1;
    if (h.statsFails) throw new Error("test: odczyt metryk odrzucony");
    if (!h.stats) throw new Error("test: fixture metryk nieustawiony");
    return h.stats;
  },
  fetchCommunityModules: async (): Promise<CommunityModulesSettings> => {
    if (h.modulesFails) throw new Error("test: odczyt modułów odrzucony");
    if (!h.modules) throw new Error("test: fixture modułów nieustawiony");
    return h.modules;
  },
  updateCommunityModules: async (
    patch: Partial<CommunityModulesSettings>,
  ): Promise<CommunityModulesSettings> => {
    h.savedPatches.push(patch);
    if (h.saveFails) throw new Error("test: zapis modułów odrzucony");
    if (!h.modules) throw new Error("test: fixture modułów nieustawiony");
    const next = { ...h.modules, ...patch };
    h.modules = next;
    return next;
  },
  purgeExpiredMessages: async (): Promise<number> => {
    h.purgeCalls += 1;
    if (h.purgeHolds) {
      await new Promise<void>((resolve) => {
        h.releasePurge = resolve;
      });
    }
    if (h.purgeFails) throw new Error(h.purgeFails);
    return h.purgeCount;
  },
  runEventReminders: async (): Promise<number> => {
    h.remindersCalls += 1;
    if (h.remindersHolds) {
      await new Promise<void>((resolve) => {
        h.releaseReminders = resolve;
      });
    }
    if (h.remindersFails) throw new Error(h.remindersFails);
    return h.remindersCount;
  },
}));

// Granica danych numer dwa: metryki sieci kontaktów i kolejka zgłoszeń.
// Czyste funkcje (parser kopii, konflikt, klucze błędów) zostają PRAWDZIWE.
vi.mock("@/lib/admin/network", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/admin/network")>()),
  fetchNetworkStats: async (...args: unknown[]): Promise<NetworkStats | null> => {
    h.networkArgs.push(args);
    if (h.networkFails) throw new Error("test: odczyt metryk sieci odrzucony");
    return h.networkStats;
  },
  fetchUserReports: async (status: string): Promise<UserReportRow[]> => {
    h.reportsCalls.push(status);
    if (h.reportsFails) throw new Error("test: odczyt zgłoszeń odrzucony");
    return h.reports;
  },
  resolveUserReport: async (id: string, action: "resolved" | "dismissed"): Promise<void> => {
    h.resolveCalls.push({ id, action });
    if (h.resolveFails) throw new Error("test: rozstrzygnięcie odrzucone");
  },
  removeReportedMessage: async (id: string): Promise<void> => {
    h.removeCalls.push(id);
    if (h.removeError) throw h.removeError;
  },
}));

// Sesja: role dla paska analityki i identyfikator zalogowanego dla kolejki
// zgłoszeń. Trasa sama `useAuth` nie woła (przypięte niżej odczytem pliku),
// a brak `tenantId` trzyma prawdziwy `useCurrentTenantId` bez zapytania.
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    roles: h.roles,
    isSuperAdmin: h.roles.includes("super_admin"),
    loading: false,
    user: h.userId ? { id: h.userId } : null,
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (message: string) => h.toastSuccess.push(message),
    error: (message: string) => h.toastError.push(message),
  },
}));

// GRANICY WYKRESU JUŻ TU NIE MA - i to jest zmiana, nie przeoczenie. Pulpit
// osadza `<AdminBiStrip days={14} />`, a ten dwie karty `ChartCard`. Póki karty
// rysowały ECharts, ten plik MUSIAŁ je odciąć atrapą: ECharts maluje po
// canvasie, happy-dom canvasu nie ma, więc `getContext("2d")` oddawał `null`,
// a zrender wywalał się ASYNCHRONICZNIE - w klatce animacji i przy `dispose()`
// po odmontowaniu (`Cannot set properties of null (setting 'dpr')`,
// `... reading 'clearRect'`). Vitest przypisywał takie nieobsłużone wyjątki
// przypadkowi, który AKURAT trwał, więc czerwieniało kilkanaście testów bez ani
// jednej nieudanej asercji.
//
// Nasz silnik rysuje SVG w drzewie dokumentu, czyli dokładnie to, co happy-dom
// umie. Atrapa nie jest więc już potrzebna, a jej brak jest ZYSKIEM: przebieg
// axe niżej mierzy teraz także wnętrze rysunku - nazwę regionu, podpowiedź
// obsługi klawiatury i tabelę danych - a nie pusty `<div>` podstawiony w jego
// miejsce.

import { renderRoute, routeHead } from "@/test/routeHarness";
import { realT } from "@/test/i18nReal";
import { axeViolations, summarize } from "@/test/axe";
import { Route as CommunityIndexRoute } from "@/routes/admin.community.index";

const t = realT("pl");
const PATH = "/admin/community";
const ROUTE_FILE = "src/routes/admin.community.index.tsx";
const LAYOUT_FILE = "src/routes/admin.community.tsx";
const SUBNAV_FILE = "src/components/admin/community/CommunitySubNav.tsx";
const NETWORK_MIGRATION = "supabase/migrations/20260717170000_connections_v2.sql";
const COMMUNITY_STATS_MIGRATION =
  "supabase/migrations/20260713200000_chat_admin_tenant_scope_fix.sql";

function communityStats(over: Partial<CommunityStats> = {}): CommunityStats {
  return {
    conversations_total: 41,
    messages_last_24h: 128,
    events_upcoming: 6,
    events_drafts: 2,
    qa_sessions_open: 3,
    qa_questions_pending: 9,
    ...over,
  };
}

function modules(over: Partial<CommunityModulesSettings> = {}): CommunityModulesSettings {
  return {
    chat_enabled: true,
    connections_enabled: true,
    events_enabled: true,
    qa_enabled: true,
    polls_enabled: true,
    contributor_program_enabled: true,
    badges_enabled: true,
    push_enabled: true,
    expert_requests_enabled: true,
    clubs_enabled: false,
    default_message_ttl_seconds: null,
    attachment_retention_days: 90,
    ...over,
  };
}

function networkStats(over: Partial<NetworkStats> = {}): NetworkStats {
  return {
    connections_total: 210,
    pending_total: 12,
    invites_30d: 40,
    accepted_30d: 21,
    responded_30d: 30,
    members_with_connection: 88,
    avg_hours_to_accept_30d: 11,
    ...over,
  };
}

function userReport(over: Partial<UserReportRow> = {}): UserReportRow {
  return {
    id: "report-1",
    reporter_id: "user-zglaszajacy",
    reporter_name: "Anna Przykładowa",
    reported_id: "user-zglaszany",
    reported_name: "Bogdan Zmyślony",
    reason: "spam",
    details: "Zmyślona treść zgłoszenia do testu.",
    status: "open",
    created_at: "2026-08-30T08:00:00.000Z",
    resolved_at: "",
    resolution_note: "",
    total_count: 1,
    message_id: null,
    conversation_id: null,
    message_snapshot: null,
    ...over,
  };
}

/** Klient z wyłączonymi ponowieniami - test odmowy nie ma na co czekać. */
function testClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

async function mountOverview(queryClient?: QueryClient) {
  return renderRoute({
    route: CommunityIndexRoute,
    path: PATH,
    initialEntry: PATH,
    queryClient: queryClient ?? testClient(),
  });
}

/**
 * Wartość kafelka po jego ETYKIECIE.
 *
 * Kafelek to dwa rodzeństwa: wiersz „ikona + etykieta" i wiersz z liczbą.
 * Odczyt po etykiecie (a nie po pozycji w siatce) jest tu warunkiem sensu -
 * przestawienie kafelków miejscami nie może zamienić testu w fałszywy dowód,
 * że „Pytania czek." pokazują liczbę konwersacji.
 */
function statValue(label: string): string {
  const labelRow = screen.getByText(label);
  const valueRow = labelRow.nextElementSibling;
  if (!valueRow) throw new Error(`test: kafelek „${label}" nie ma wiersza z wartością`);
  return valueRow.textContent ?? "";
}

/** Przełącznik modułu po nazwie dostępnej, która zaczyna się od etykiety. */
function toggleSwitch(label: string): HTMLElement {
  const found = screen
    .getAllByRole("switch")
    .find((node) => node.closest("label")?.textContent?.startsWith(label));
  if (!found) throw new Error(`test: brak przełącznika przy etykiecie „${label}"`);
  return found;
}

/** Otwiera listę Radiksa klawiaturą - pointer events nie działają w happy-dom. */
function openSelect(trigger: HTMLElement): HTMLElement {
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  return screen.getByRole("listbox");
}

beforeEach(() => {
  h.roles = ["admin"];
  h.stats = communityStats();
  h.statsFails = false;
  h.statsCalls = 0;
  h.modules = modules();
  h.modulesFails = false;
  h.savedPatches = [];
  h.saveFails = false;
  h.networkStats = networkStats();
  h.networkFails = false;
  h.networkArgs = [];
  h.reports = [];
  h.reportsFails = false;
  h.reportsCalls = [];
  h.resolveCalls = [];
  h.resolveFails = false;
  h.removeCalls = [];
  h.removeError = null;
  h.userId = null;
  h.purgeCalls = 0;
  h.purgeCount = 0;
  h.purgeHolds = false;
  h.releasePurge = null;
  h.purgeFails = null;
  h.remindersCalls = 0;
  h.remindersCount = 0;
  h.remindersHolds = false;
  h.releaseReminders = null;
  h.remindersFails = null;
  h.toastSuccess = [];
  h.toastError = [];
});

afterEach(() => cleanup());

describe("pulpit społeczności - sklejenie trasy i gdzie stoi bramka uprawnień", () => {
  it("head() ustawia tytuł karty przeglądarki", async () => {
    // Czytamy DWIEMA drogami: wprost (kontrakt funkcji) i przez zamontowany
    // router (to, co faktycznie trafiłoby do `<HeadContent/>`).
    const title = "Społeczność | New European Strategies";
    expect(routeHead(CommunityIndexRoute).meta).toContainEqual({ title });

    const { meta } = await mountOverview();
    expect(meta()).toContainEqual({ title });
  });

  it("ta trasa NIE bramkuje dostępu sama - renderuje się bez pytania o rolę", async () => {
    // Dowód pozytywny: komponent nie woła `useAuth` i nie przekierowuje, więc
    // renderuje się w harnessie, w którym żadnej sesji nie ma. To NIE jest
    // dziura - to podział pracy: jedna bramka w layoucie zamiast stu
    // czterdziestu kopii w trasach.
    await mountOverview();
    expect(
      await screen.findByRole("heading", {
        name: t("adminCommunity.overview.communityPanel"),
      }),
    ).toBeInTheDocument();
  });

  it("plik trasy nie zawiera warunku roli ani przekierowania", () => {
    const source = readFileSync(ROUTE_FILE, "utf8");
    expect(source).not.toMatch(/isStaff|isAdmin|isSuperAdmin|useAuth/);
    expect(source).not.toMatch(/beforeLoad|redirect\(|<Navigate/);
  });

  it("trasa wisi pod `/admin`, więc chroni ją bramka `isStaff` z layoutu", () => {
    const source = readFileSync(ROUTE_FILE, "utf8");
    expect(source).toMatch(/createFileRoute\("\/admin\/community\/"\)/);
    const layout = readFileSync("src/routes/admin.tsx", "utf8");
    expect(layout).toMatch(/isStaff/);
    expect(layout).toMatch(/navigate\(\{\s*to:\s*"\/login"\s*\}\)/);
  });

  it("autorytetem odczytów pulpitu są RPC `SECURITY DEFINER` z `is_staff()`", () => {
    // RÓŻNICA wobec siostrzanej trasy ankiet, która czyta tabelę wprost i stoi
    // na samym RLS: tutaj rola jest sprawdzana w ciele funkcji bazy, więc
    // odmowa jest wyjątkiem, a nie pustą listą.
    const network = readFileSync(NETWORK_MIGRATION, "utf8");
    expect(network).toMatch(/FUNCTION public\.admin_network_stats\(\)/);
    expect(network).toMatch(/FUNCTION public\.admin_list_user_reports/);
    expect(network).toMatch(/public\.is_staff\(\)/);
    const community = readFileSync(COMMUNITY_STATS_MIGRATION, "utf8");
    expect(community).toMatch(/FUNCTION public\.admin_community_stats\(\)/);
    expect(community).toMatch(/RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'/);
  });
});

describe("pulpit społeczności - rozdział tenantów", () => {
  it("panel nie wysyła ŻADNEGO identyfikatora tenanta", async () => {
    // Gdyby wysyłał, mielibyśmy dwa niezależne źródła prawdy o tym, czyje to
    // dane, i pierwsza rozbieżność skończyłaby się pokazaniem cudzych metryk
    // albo ukryciem własnych. Rozdział ma być JEDEN i ma być w bazie.
    await mountOverview();
    await waitFor(() => expect(h.reportsCalls.length).toBeGreaterThan(0));
    expect(h.statsCalls).toBe(1);
    // `fetchUserReports` bierze wyłącznie status kolejki. `fetchNetworkStats`
    // jest przekazany do react-query jako `queryFn`, więc dostaje kontekst
    // zapytania - i to jest CAŁA jego lista argumentów: sygnatura funkcji jest
    // bezparametrowa, a RPC woła się bez ładunku.
    expect(h.networkArgs).toHaveLength(1);
    expect(h.reportsCalls).toEqual(["open"]);
    const layer = readFileSync("src/lib/admin/network.ts", "utf8");
    expect(layer).toMatch(
      /export async function fetchNetworkStats\(\): Promise<NetworkStats \| null>/,
    );
    expect(layer).toMatch(/supabase\.rpc\("admin_network_stats"\);/);
    expect(layer).toMatch(/p_status: status,/);
    // Bez komentarzy - nagłówek pliku OPISUJE tenanta, kod go nie dotyka.
    const code = layer
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n");
    expect(code).not.toMatch(/tenant/i);
  });

  it("tenanta wyznaczają RPC z profilu wołającego, nie parametr z przeglądarki", () => {
    const network = readFileSync(NETWORK_MIGRATION, "utf8");
    expect(network).toMatch(
      /tenant_id =\s*\(SELECT p\.tenant_id FROM public\.profiles p WHERE p\.id = auth\.uid\(\)\)/,
    );
    const community = readFileSync(COMMUNITY_STATS_MIGRATION, "utf8");
    expect(community).toMatch(/v_tenant uuid := public\.current_tenant_id\(\)/);
  });

  it("panel renderuje WYŁĄCZNIE zgłoszenia oddane przez warstwę - nic nie dorabia", async () => {
    h.reports = [userReport({ id: "report-tenant-a", reporter_name: "Anna z tenanta A" })];
    await mountOverview();
    expect(await screen.findByText(/Anna z tenanta A/)).toBeInTheDocument();
    expect(screen.queryByText(/tenanta B/)).toBeNull();
  });
});

describe("pulpit społeczności - kafelki metryk", () => {
  it("sześć kafelków społeczności pokazuje liczby z `admin_community_stats`", async () => {
    await mountOverview();
    await waitFor(() => expect(statValue(t("adminCommunity.overview.conversations"))).toBe("41"));
    expect(statValue(t("adminCommunity.overview.messages24h"))).toBe("128");
    expect(statValue(t("adminCommunity.overview.upcoming"))).toBe("6");
    expect(statValue(t("adminCommunity.overview.drafts"))).toBe("2");
    expect(statValue(t("adminCommunity.overview.openQ"))).toBe("3");
    expect(statValue(t("adminCommunity.overview.pendingQs"))).toBe("9");
  });

  it("sześć kafelków sieci pokazuje liczby z `admin_network_stats`", async () => {
    await mountOverview();
    await waitFor(() => expect(statValue(t("adminCommunity.overview.connections"))).toBe("210"));
    expect(statValue(t("adminCommunity.overview.pending"))).toBe("12");
    expect(statValue(t("adminCommunity.overview.invites30d"))).toBe("40");
    expect(statValue(t("adminCommunity.overview.accepted30d"))).toBe("21");
    expect(statValue(t("adminCommunity.overview.connectedMembers"))).toBe("88");
    // Skuteczność liczy się z dwóch pól, nie przychodzi z bazy: 21/30.
    expect(statValue(t("adminCommunity.overview.acceptance"))).toBe("70");
  });

  it("BRAK METRYK SPOŁECZNOŚCI pokazuje „-”, nie „0” ani „undefined”", async () => {
    // Zero na kafelku „Pytania czek." znaczy „kolejka pusta, nic nie czeka" -
    // a to nieprawda, gdy liczby w ogóle nie doszły. `undefined` z kolei jest
    // wyciekiem implementacji na ekran operatora.
    h.statsFails = true;
    await mountOverview();
    await screen.findByText(t("adminCommunity.overview.conversations"));
    for (const key of [
      "conversations",
      "messages24h",
      "upcoming",
      "drafts",
      "openQ",
      "pendingQs",
    ] as const) {
      expect(statValue(t(`adminCommunity.overview.${key}`))).toBe("-");
    }
  });

  it("BRAK METRYK SIECI pokazuje „-” niezależnie od metryk społeczności", async () => {
    // Dwa różne zapytania mogą paść niezależnie: kafelki sieci nie mogą
    // pokazać zer tylko dlatego, że sąsiednia siatka się wczytała.
    h.networkFails = true;
    await mountOverview();
    await waitFor(() => expect(statValue(t("adminCommunity.overview.conversations"))).toBe("41"));
    for (const key of [
      "connections",
      "pending",
      "invites30d",
      "accepted30d",
      "acceptance",
      "connectedMembers",
    ] as const) {
      expect(statValue(t(`adminCommunity.overview.${key}`))).toBe("-");
    }
  });

  it("pusty wynik RPC sieci (null) to też „-”, nie zera", async () => {
    // `admin_network_stats` oddaje ZERO WIERSZY, gdy wołający nie jest
    // sztabem - a wtedy „0 połączeń" byłoby zdaniem o stanie tenanta,
    // nie o odmowie.
    h.networkStats = null;
    await mountOverview();
    await screen.findByText(t("adminCommunity.overview.connections"));
    expect(statValue(t("adminCommunity.overview.connections"))).toBe("-");
    expect(statValue(t("adminCommunity.overview.acceptance"))).toBe("-");
  });

  it("skuteczność bez ani jednej odpowiedzi to „-”, nie „0”", async () => {
    // Dzielenie przez zero: brak odpowiedzi w oknie 30 dni znaczy „nie ma
    // z czego liczyć", a nie „nikt nie zaakceptował".
    h.networkStats = networkStats({ responded_30d: 0, accepted_30d: 0 });
    await mountOverview();
    await waitFor(() => expect(statValue(t("adminCommunity.overview.pending"))).toBe("12"));
    expect(statValue(t("adminCommunity.overview.acceptance"))).toBe("-");
  });
});

describe("pulpit społeczności - globalne przełączniki modułów", () => {
  it("przełączniki odwzorowują stan z `site_settings`, w tym opt-in klubów", async () => {
    h.modules = modules({ chat_enabled: false, clubs_enabled: true });
    await mountOverview();
    await waitFor(() =>
      expect(toggleSwitch(t("adminCommunity.overview.chat"))).toHaveAttribute(
        "aria-checked",
        "false",
      ),
    );
    // Kluby są jedynym modułem opt-in: brak wpisu ma znaczyć „wyłączone".
    expect(toggleSwitch(t("adminCommunity.overview.discussionClubs"))).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(toggleSwitch(t("adminCommunity.overview.events"))).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("przełączenie wysyła TYLKO zmieniony klucz, nie cały obiekt ustawień", async () => {
    // `updateCommunityModules` scala łatkę ze STANEM Z BAZY, więc wysłanie
    // całego obiektu z ekranu nadpisałoby zmiany zrobione w międzyczasie
    // przez innego administratora.
    await mountOverview();
    await screen.findAllByRole("switch");
    fireEvent.click(toggleSwitch(t("adminCommunity.overview.polls")));
    await waitFor(() => expect(h.savedPatches).toEqual([{ polls_enabled: false }]));
  });

  it("zapis wpisuje nowy stan do cache i UNIEWAŻNIA publiczne ustawienia witryny", async () => {
    // Bez unieważnienia `site_settings_public` wyłączony moduł nadal jest
    // widoczny w nawigacji użytkownika aż do przeładowania strony - czyli
    // przełącznik „działa" w panelu i nie działa w produkcie.
    const queryClient = testClient();
    const setData = vi.spyOn(queryClient, "setQueryData");
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    await mountOverview(queryClient);
    await waitFor(() =>
      expect(toggleSwitch(t("adminCommunity.overview.chat"))).toHaveAttribute(
        "aria-checked",
        "true",
      ),
    );

    fireEvent.click(toggleSwitch(t("adminCommunity.overview.chat")));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["site_settings_public"] }),
    );
    expect(setData).toHaveBeenCalledWith(
      ["admin-community-modules"],
      expect.objectContaining({ chat_enabled: false }),
    );
    expect(h.toastSuccess).toContain(t("adminCommunity.overview.saved"));
  });

  it("odmowa zapisu kończy się toastem błędu, nie cichym powrotem do starego stanu", async () => {
    h.saveFails = true;
    await mountOverview();
    await waitFor(() =>
      expect(toggleSwitch(t("adminCommunity.overview.badges"))).toHaveAttribute(
        "aria-checked",
        "true",
      ),
    );
    fireEvent.click(toggleSwitch(t("adminCommunity.overview.badges")));
    await waitFor(() => expect(h.toastError).toContain(t("adminCommunity.overview.failedSave")));
    expect(h.toastSuccess).toEqual([]);
  });

  it("każdy z dziesięciu modułów ma własny przełącznik i własny klucz", async () => {
    // Lista jest tu treścią: dołożenie modułu bez przełącznika znaczy, że
    // nowej funkcji nie da się wyłączyć bez wdrożenia.
    await mountOverview();
    await waitFor(() => expect(screen.getAllByRole("switch")).toHaveLength(10));
    const expected: [string, keyof CommunityModulesSettings][] = [
      [t("adminCommunity.overview.chat"), "chat_enabled"],
      [t("adminCommunity.overview.network"), "connections_enabled"],
      [t("adminCommunity.overview.events"), "events_enabled"],
      [t("adminCommunity.overview.qa"), "qa_enabled"],
      [t("adminCommunity.overview.polls"), "polls_enabled"],
      [t("adminCommunity.overview.contributorProgram"), "contributor_program_enabled"],
      [t("adminCommunity.overview.badges"), "badges_enabled"],
      [t("adminCommunity.overview.pushNotifications"), "push_enabled"],
      [t("adminCommunity.overview.discussionClubs"), "clubs_enabled"],
      [t("adminCommunity.overview.expertRequests"), "expert_requests_enabled"],
    ];
    for (const [label, key] of expected) {
      h.savedPatches = [];
      await waitFor(() => expect(toggleSwitch(label)).toBeEnabled());
      fireEvent.click(toggleSwitch(label));
      await waitFor(() => expect(h.savedPatches).toHaveLength(1));
      expect(Object.keys(h.savedPatches[0] ?? {})).toEqual([key]);
    }
  });
});

describe("pulpit społeczności - czas życia wiadomości", () => {
  const ttlTrigger = () =>
    screen.getByRole("combobox", { name: t("adminCommunity.overview.defaultMessageTtl") });

  it("brak TTL pokazuje „bez limitu”, a nie pustą listę", async () => {
    h.modules = modules({ default_message_ttl_seconds: null });
    await mountOverview();
    await waitFor(() =>
      expect(ttlTrigger()).toHaveTextContent(t("adminCommunity.overview.ttlOff")),
    );
  });

  it("ustawiony TTL pokazuje SWOJĄ pozycję, nie domyślną", async () => {
    h.modules = modules({ default_message_ttl_seconds: 604_800 });
    await mountOverview();
    await waitFor(() => expect(ttlTrigger()).toHaveTextContent(t("adminCommunity.overview.ttl7d")));
  });

  it("wybór okna czasowego zapisuje SEKUNDY, nie etykietę", async () => {
    await mountOverview();
    await waitFor(() =>
      expect(ttlTrigger()).toHaveTextContent(t("adminCommunity.overview.ttlOff")),
    );
    fireEvent.click(
      within(openSelect(ttlTrigger())).getByRole("option", {
        name: t("adminCommunity.overview.ttl24h"),
      }),
    );
    await waitFor(() => expect(h.savedPatches).toEqual([{ default_message_ttl_seconds: 86_400 }]));
  });

  it("powrót na „bez limitu” zapisuje `null`, a nie zero", async () => {
    // Zero sekund znaczyłoby „kasuj natychmiast" - dokładnie odwrotnie niż
    // „nie kasuj wcale". Ta różnica jest nieodwracalna po stronie crona.
    h.modules = modules({ default_message_ttl_seconds: 86_400 });
    await mountOverview();
    await waitFor(() =>
      expect(ttlTrigger()).toHaveTextContent(t("adminCommunity.overview.ttl24h")),
    );
    fireEvent.click(
      within(openSelect(ttlTrigger())).getByRole("option", {
        name: t("adminCommunity.overview.ttlOff"),
      }),
    );
    await waitFor(() => expect(h.savedPatches).toEqual([{ default_message_ttl_seconds: null }]));
  });
});

describe("pulpit społeczności - przechowywanie plików z czatu", () => {
  const retention = () =>
    screen.findByRole("combobox", { name: t("adminCommunity.overview.attachmentRetention") });

  it("pokazuje zapisany okres i mówi, że zmiana dotyczy tylko nowych plików", async () => {
    h.modules = modules({ attachment_retention_days: 180 });
    await mountOverview();
    expect(await retention()).toHaveTextContent(
      t("adminCommunity.overview.retentionDays", { count: 180 }),
    );
    expect(
      screen.getByText(t("adminCommunity.overview.attachmentRetentionHint")),
    ).toBeInTheDocument();
  });

  it("daje pięć okresów, a „bez limitu” zapisuje jako zero", async () => {
    await mountOverview();
    const list = openSelect(await retention());
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      ...[30, 90, 180, 365].map((count) => t("adminCommunity.overview.retentionDays", { count })),
      t("adminCommunity.overview.retentionForever"),
    ]);
    fireEvent.click(
      within(list).getByRole("option", { name: t("adminCommunity.overview.retentionForever") }),
    );
    await waitFor(() => expect(h.savedPatches).toEqual([{ attachment_retention_days: 0 }]));
  });
});

describe("pulpit społeczności - akcje serwisowe", () => {
  // Zadania działają w całej instalacji, więc serwer wpuszcza tylko administratora platformy.
  beforeEach(() => {
    h.roles = ["super_admin"];
  });

  it.each(["admin", "editor"])("%s nie widzi akcji, których serwer mu odmówi", async (role) => {
    h.roles = [role];
    await mountOverview();
    await screen.findByText(t("adminCommunity.overview.noOpenReports"));
    expect(screen.queryByText(t("adminCommunity.overview.maintenanceActions"))).toBeNull();
    expect(
      screen.queryByRole("button", { name: t("adminCommunity.overview.purgeExpiredMessages") }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: t("adminCommunity.overview.runEventReminders") }),
    ).toBeNull();
  });

  it("odmowa z powodu roli mówi, kto może to zrobić", async () => {
    h.purgeFails = "Forbidden: platform admin role (super_admin) required";
    await mountOverview();
    fireEvent.click(purgeButton());
    await waitFor(() =>
      expect(h.toastError).toEqual([t("adminCommunity.overview.platformAdminOnly")]),
    );
  });

  const purgeButton = () =>
    screen.getByRole("button", { name: t("adminCommunity.overview.purgeExpiredMessages") });
  const remindersButton = () =>
    screen.getByRole("button", { name: t("adminCommunity.overview.runEventReminders") });

  it("czyszczenie woła bazę i mówi, ILE wiadomości zniknęło", async () => {
    h.purgeCount = 3;
    await mountOverview();
    fireEvent.click(purgeButton());
    await waitFor(() => expect(h.purgeCalls).toBe(1));
    // Liczba jest treścią komunikatu, nie ozdobą: „wyczyszczono 0"
    // i „wyczyszczono 3000" to dwie różne informacje o stanie bazy, a formy
    // mnogie jadą przez słownik.
    const expected = t("adminCommunity.overview.purgedMessages", { count: 3 });
    await waitFor(() => expect(h.toastSuccess).toContain(expected));
    expect(expected).toContain("3");
  });

  it("czyszczenie bez trafień też raportuje wynik (zero to informacja)", async () => {
    h.purgeCount = 0;
    await mountOverview();
    fireEvent.click(purgeButton());
    await waitFor(() =>
      expect(h.toastSuccess).toContain(t("adminCommunity.overview.purgedMessages", { count: 0 })),
    );
  });

  it("przycisk czyszczenia jest zablokowany w trakcie - dwa kliki to dwa przebiegi", async () => {
    h.purgeHolds = true;
    await mountOverview();
    const button = purgeButton();
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    fireEvent.click(button);
    expect(h.purgeCalls).toBe(1);

    const release = h.releasePurge;
    if (!release) throw new Error("test: purge nie wystartował, nie ma czego zwolnić");
    release();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it("odmowa czyszczenia mówi o błędzie - cisza sugerowałaby, że kolejka zniknęła", async () => {
    h.purgeFails = "test: purge odrzucony";
    await mountOverview();
    fireEvent.click(purgeButton());
    await waitFor(() => expect(h.toastError).toContain(t("adminCommunity.overview.purgeFailed")));
    expect(h.toastSuccess).toEqual([]);
  });

  it("przypomnienia o wydarzeniach mówią, ILE wysłano", async () => {
    h.remindersCount = 5;
    await mountOverview();
    fireEvent.click(remindersButton());
    await waitFor(() => expect(h.remindersCalls).toBe(1));
    await waitFor(() =>
      expect(h.toastSuccess).toContain(
        t("adminCommunity.overview.remindersDispatched", { count: 5 }),
      ),
    );
  });

  it("przycisk przypomnień jest zablokowany w trakcie - powiadomienia są nieodwracalne", async () => {
    h.remindersHolds = true;
    await mountOverview();
    const button = remindersButton();
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    fireEvent.click(button);
    expect(h.remindersCalls).toBe(1);

    const release = h.releaseReminders;
    if (!release) throw new Error("test: przypomnienia nie wystartowały");
    release();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it("odmowa przypomnień mówi o błędzie zamiast udawać wysyłkę", async () => {
    h.remindersFails = "test: przypomnienia odrzucone";
    await mountOverview();
    fireEvent.click(remindersButton());
    await waitFor(() =>
      expect(h.toastError).toContain(t("adminCommunity.overview.remindersFailed")),
    );
    expect(h.toastSuccess).toEqual([]);
  });
});

describe("pulpit społeczności - kolejka zgłoszeń użytkowników", () => {
  it("pusta kolejka mówi wprost, że zgłoszeń nie ma", async () => {
    await mountOverview();
    expect(await screen.findByText(t("adminCommunity.overview.noOpenReports"))).toBeInTheDocument();
  });

  it("kolejka pokazuje strony sporu, powód i szczegóły oraz LICZNIK otwartych", async () => {
    h.reports = [
      userReport({ id: "report-1", reason: "spam", total_count: 64 }),
      userReport({
        id: "report-2",
        total_count: 64,
        reporter_name: "Cezary Fikcyjny",
        reported_name: "Dorota Nieistniejąca",
        reason: "harassment",
        details: undefined,
      }),
    ];
    await mountOverview();
    expect(await screen.findByText("Anna Przykładowa → Bogdan Zmyślony")).toBeInTheDocument();
    expect(screen.getByText("Cezary Fikcyjny → Dorota Nieistniejąca")).toBeInTheDocument();
    // Powód słowem, a nie kodem z bazy.
    expect(screen.getByText(t("adminCommunity.overview.reasonSpam"))).toBeInTheDocument();
    expect(screen.getByText(t("adminCommunity.overview.reasonHarassment"))).toBeInTheDocument();
    expect(screen.getByText("Zmyślona treść zgłoszenia do testu.")).toBeInTheDocument();
    // Plakietka liczy CAŁĄ kolejkę, nie to, co się zmieściło na liście.
    expect(
      screen.getByRole("heading", { name: `${t("adminCommunity.overview.userReports")} 64` }),
    ).toHaveAttribute("id", "user-reports");
    expect(
      screen.getByText(t("adminCommunity.overview.reportsShown", { shown: 2, total: 64 })),
    ).toBeInTheDocument();
  });

  it("rozstrzygnięcie idzie do RPC z akcją `resolved`, unieważnia kolejkę i potwierdza się", async () => {
    h.reports = [userReport({ id: "report-do-rozstrzygniecia" })];
    const queryClient = testClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    await mountOverview(queryClient);
    await screen.findByText("Anna Przykładowa → Bogdan Zmyślony");

    fireEvent.click(screen.getByRole("button", { name: t("adminCommunity.overview.resolve") }));
    await waitFor(() =>
      expect(h.resolveCalls).toEqual([{ id: "report-do-rozstrzygniecia", action: "resolved" }]),
    );
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin-user-reports"] }),
    );
    expect(h.toastSuccess).toContain(t("adminCommunity.overview.reportResolved"));
  });

  it("oddalenie jedzie z akcją `dismissed` - to inna decyzja niż rozstrzygnięcie", async () => {
    // Baza zapisuje status wprost z tego argumentu, a `admin_resolve_user_report`
    // przyjmuje wyłącznie te dwie wartości. Pomylenie ich zmieniłoby treść
    // wpisu w rejestrze moderacji.
    h.reports = [userReport({ id: "report-do-oddalenia" })];
    await mountOverview();
    await screen.findByText("Anna Przykładowa → Bogdan Zmyślony");

    fireEvent.click(screen.getByRole("button", { name: t("adminCommunity.overview.dismiss") }));
    await waitFor(() =>
      expect(h.resolveCalls).toEqual([{ id: "report-do-oddalenia", action: "dismissed" }]),
    );
  });

  it("odmowa rozstrzygnięcia mówi o błędzie zamiast udawać, że zgłoszenie zniknęło", async () => {
    h.reports = [userReport()];
    h.resolveFails = true;
    await mountOverview();
    await screen.findByText("Anna Przykładowa → Bogdan Zmyślony");

    fireEvent.click(screen.getByRole("button", { name: t("adminCommunity.overview.resolve") }));
    await waitFor(() => expect(h.toastError).toContain(t("adminCommunity.overview.failedResolve")));
    expect(h.toastSuccess).toEqual([]);
  });

  it("odmowa odczytu kolejki nie udaje pustej kolejki i pozwala spróbować ponownie", async () => {
    h.reportsFails = true;
    await mountOverview();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(t("adminCommunity.overview.reportsFailed"));
    expect(screen.queryByText(t("adminCommunity.overview.noOpenReports"))).toBeNull();

    h.reportsFails = false;
    fireEvent.click(
      within(alert).getByRole("button", { name: t("adminCommunity.overview.retry") }),
    );
    expect(await screen.findByText(t("adminCommunity.overview.noOpenReports"))).toBeInTheDocument();
  });

  it("odnośnik do kolejki przewija dopiero po wczytaniu zgłoszeń", async () => {
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    h.reports = [userReport()];
    window.location.hash = "#user-reports";
    try {
      await mountOverview();
      await screen.findByText("Anna Przykładowa → Bogdan Zmyślony");
      await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
      expect((scrolled.mock.contexts[0] as Element).id).toBe("user-reports");
    } finally {
      window.location.hash = "";
      scrolled.mockRestore();
    }
  });

  it.each([
    ["zgłoszenie na mnie", "user-zglaszany", "conflictReported"],
    ["moje zgłoszenie", "user-zglaszajacy", "conflictReporter"],
  ])("%s: zamiast przycisków zdanie, kto je rozstrzygnie", async (_label, userId, key) => {
    h.userId = userId;
    h.reports = [userReport()];
    await mountOverview();
    expect(await screen.findByText(t(`adminCommunity.overview.${key}`))).toBeInTheDocument();
    for (const action of ["resolve", "dismiss", "removeMessage"]) {
      expect(
        screen.queryByRole("button", { name: t(`adminCommunity.overview.${action}`) }),
      ).toBeNull();
    }
  });
});

describe("pulpit społeczności - zgłoszona wiadomość", () => {
  const o = (key: string, options?: Record<string, unknown>) =>
    t(`adminCommunity.overview.${key}`, options);
  const messageReport = (
    message_snapshot: UserReportRow["message_snapshot"],
    over: Partial<UserReportRow> = {},
  ) => userReport({ message_id: "msg-1", conversation_id: "conv-1", message_snapshot, ...over });

  it("pokazuje treść, miejsce i godzinę wysłania", async () => {
    h.reports = [
      messageReport({
        kind: "text",
        body: "Fikcyjna treść zgłoszonej wiadomości",
        sent_at: "2026-08-30T07:15:00.000Z",
        conversation_kind: "group",
      }),
    ];
    await mountOverview();
    expect(await screen.findByText("Fikcyjna treść zgłoszonej wiadomości")).toBeInTheDocument();
    expect(screen.getByText(o("reportedMessage"))).toBeInTheDocument();
    expect(screen.getByText(o("reportedInCircle"))).toBeInTheDocument();
    expect(document.querySelector("time")).toHaveAttribute("datetime", "2026-08-30T07:15:00.000Z");
  });

  it("znacznik HTML w treści zostaje tekstem, a adres nie jest linkiem", async () => {
    const body = '<img src=x onerror="alert(1)"> https://example.org';
    h.reports = [messageReport({ kind: "text", body, conversation_kind: "direct" })];
    await mountOverview();
    const text = await screen.findByText(body);
    expect(text.querySelector("img,a")).toBeNull();
    expect(screen.getByText(o("reportedInDirect"))).toBeInTheDocument();
  });

  it("paczka plików: każda nazwa z rozmiarem, bez linku do pliku", async () => {
    h.reports = [
      messageReport({
        kind: "file",
        attachments: [
          { name: "raport.pdf", size: 2048 },
          { name: "tabela.xlsx", size: 512 },
        ],
      }),
    ];
    await mountOverview();
    const files = (await screen.findByText(o("reportedMessageFiles"))).parentElement;
    if (!files) throw new Error("test: lista plików nie ma kontenera");
    expect(
      within(files)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["raport.pdf2,0 KB", "tabela.xlsx512 B"]);
    expect(files.querySelector("a")).toBeNull();
  });

  it("nagranie: „wiadomość głosowa”, a nie techniczna nazwa pliku", async () => {
    h.reports = [
      messageReport({ kind: "audio", attachments: [{ name: "voice-1.webm", size: 900 }] }),
    ];
    await mountOverview();
    expect(await screen.findByText(o("reportedMessageVoice"))).toBeInTheDocument();
    expect(screen.queryByText(/voice-1/)).toBeNull();
  });

  const openRemoval = async () => {
    fireEvent.click(await screen.findByRole("button", { name: o("removeMessage") }));
    return screen.findByRole("alertdialog", { name: o("removeMessageTitle") });
  };

  it("usunięcie wiadomości: potwierdzenie, RPC z jej identyfikatorem, ślad na liście", async () => {
    h.reports = [messageReport({ kind: "text", body: "Fikcyjna treść" })];
    await mountOverview();
    const dialog = await openRemoval();
    expect(dialog).toHaveAccessibleDescription(o("removeMessageBody"));
    expect(h.removeCalls).toEqual([]);

    fireEvent.click(within(dialog).getByRole("button", { name: o("removeMessage") }));
    await waitFor(() => expect(h.removeCalls).toEqual(["msg-1"]));
    await waitFor(() => expect(h.toastSuccess).toContain(o("messageRemoved")));
    // Zgłoszenie zostaje w kolejce: usunięcie wiadomości go nie rozstrzyga.
    expect(await screen.findByText(o("messageRemoved"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: o("resolve") })).toBeEnabled();
    expect(screen.queryByRole("button", { name: o("removeMessage") })).toBeNull();
  });

  it("rezygnacja w oknie niczego nie usuwa", async () => {
    h.reports = [messageReport({ kind: "text", body: "Fikcyjna treść" })];
    await mountOverview();
    const dialog = await openRemoval();
    fireEvent.click(within(dialog).getByRole("button", { name: t("common.cancel") }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(h.removeCalls).toEqual([]);
  });

  it("odmowa bazy ma zrozumiały tekst, a przycisk zostaje", async () => {
    h.removeError = { message: "chat: message not reported" };
    h.reports = [messageReport({ kind: "text", body: "Fikcyjna treść" })];
    await mountOverview();
    const dialog = await openRemoval();
    fireEvent.click(within(dialog).getByRole("button", { name: o("removeMessage") }));
    await waitFor(() => expect(h.toastError).toEqual([o("removeNotReported")]));
    expect(await screen.findByRole("button", { name: o("removeMessage") })).toBeEnabled();
  });

  it("zgłoszenie osoby nie ma czego usuwać", async () => {
    h.reports = [userReport()];
    await mountOverview();
    await screen.findByRole("button", { name: o("resolve") });
    expect(screen.queryByRole("button", { name: o("removeMessage") })).toBeNull();
  });

  it("rola bez prawa do treści dostaje wyjaśnienie zamiast pustego miejsca", async () => {
    h.reports = [messageReport(null, { conversation_id: null })];
    await mountOverview();
    expect(await screen.findByText(new RegExp(o("reportedMessageRestricted")))).toBeInTheDocument();
    // Ta sama rola nie może też usunąć wiadomości.
    expect(screen.queryByRole("button", { name: o("removeMessage") })).toBeNull();
  });

  it("zgłoszenie dotyczące czytającego nie zdradza, kto je wysłał", async () => {
    h.reports = [
      userReport({
        reporter_id: null,
        reporter_name: null,
        details: null,
        message_id: null,
        conversation_id: null,
        message_snapshot: null,
      }),
    ];
    await mountOverview();
    expect(await screen.findByText(`${o("reporterHidden")} → Bogdan Zmyślony`)).toBeInTheDocument();
    // Dla tej osoby baza ukrywa też sam fakt, że chodzi o wiadomość.
    expect(screen.queryByText(o("reportedMessage"))).toBeNull();
    expect(screen.queryByText(new RegExp(o("reportedMessageRestricted")))).toBeNull();
  });
});

describe("pulpit społeczności - nawigacja do podstron", () => {
  it("pulpit sam nie linkuje nigdzie - zakładki daje layout `/admin/community`", () => {
    // Odczyt plików, nie render: harness montuje POJEDYNCZĄ trasę pod
    // zastępczym korzeniem, więc `CommunitySubNav` z rodzica jest tu poza
    // zasięgiem. Ten test mówi, GDZIE ta nawigacja mieszka, zamiast udawać,
    // że jej nie ma.
    const source = readFileSync(ROUTE_FILE, "utf8");
    expect(source).not.toMatch(/<Link/);

    const layout = readFileSync(LAYOUT_FILE, "utf8");
    expect(layout).toMatch(/<CommunitySubNav \/>/);
    expect(layout).toMatch(/<Outlet \/>/);
  });

  it("podnawigacja prowadzi do wszystkich siostrzanych podstron modułu", () => {
    const subnav = readFileSync(SUBNAV_FILE, "utf8");
    for (const to of [
      "/admin/community",
      "/admin/community/chat",
      "/admin/community/clubs",
      "/admin/community/qa",
      "/admin/community/polls",
      "/admin/community/contributors",
      "/admin/community/badges",
      "/admin/community/notifications",
      "/admin/community/engagement",
    ]) {
      expect(subnav).toContain(`to: "${to}" as const`);
    }
    // Zakładka pulpitu jest DOKŁADNA, reszta prefiksowa - inaczej „/admin/community"
    // podświetlałoby się na każdej podstronie modułu.
    expect(subnav).toMatch(/to: "\/admin\/community" as const[\s\S]{0,200}exact: true/);
  });
});

describe("pulpit społeczności - dostępność", () => {
  it("nie ma naruszeń axe - z kolejką zgłoszeń i ustawieniami", async () => {
    h.reports = [userReport()];
    const { container } = await mountOverview();
    await screen.findByText("Anna Przykładowa → Bogdan Zmyślony");
    await screen.findAllByRole("switch");
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });

  it("każdy przełącznik i lista mają nazwę dostępną", async () => {
    await mountOverview();
    const controls = [
      ...(await screen.findAllByRole("switch")),
      ...screen.getAllByRole("combobox"),
    ];
    expect(controls).toHaveLength(12);
    for (const control of controls) expect(control).toHaveAccessibleName();
  });

  /**
   * DEFEKT ZAMKNIĘTY, NIE WYCISZONY - `it`, nie `it.fails`.
   *
   * Do 2026-09-02 pulpit otwierał się `<h1>` („Panel społeczności"), a NASTĘPNYM
   * nagłówkiem w drzewie był `<h3>` kolejki zgłoszeń - poziom drugi nie
   * istniał, bo tytuły kart (`CardTitle`) renderują się jako `<div>`. Ten test
   * i jego kontrola dodatnia stały wtedy w sekcji „defekty zastane" jako
   * `it.fails` + opis stanu dzisiejszego.
   *
   * CO SIĘ ZMIENIŁO. Commit 3d4b684 dołożył `AdminBiStrip` (pasek analityki
   * modułu 17), a `src/routes/admin.community.index.tsx` osadza go zaraz pod
   * nagłówkiem strony (`<AdminBiStrip days={14} />`). Pasek renderuje własny
   * `<h2>{t("adminAnalytics.bi.stripTitle")}</h2>`, więc drabina nagłówków
   * stała się pełna: `h1` -> `h2` -> `h3`. Zgodnie z zasadą z nagłówka sekcji
   * „defekty zastane" („naprawa defektu zapali kontrolę i wymusi aktualizację
   * obu") oba przypadki są zaktualizowane i PRZENIESIONE tutaj - od tej chwili
   * pilnują braku przeskoku, a nie jego obecności.
   *
   * I ZMIENIŁO SIĘ DRUGI RAZ (2026-10). Pasek widzi już tylko admin najemcy
   * (redaktor dostawał w nim kartę „Forbidden"), więc dla redaktora `h2` z
   * paska zniknął i przeskok `h1` -> `h3` wróciłby po cichu. Drabina nie stoi
   * więc dłużej na pasku: tytuł karty „Sieć kontaktów" - rodzica kolejki
   * zgłoszeń `<h3>` - jest teraz `<h2>`. Dlatego oba testy niżej biegną dla
   * OBU ról: z paskiem i bez niego.
   *
   * CZEGO TEN TEST NIE TWIERDZI: że pozostałe tytuły sekcji („Dostępność
   * modułów", „Akcje serwisowe") są już nagłówkami. Nadal są `<div>` i nadal
   * nie da się po nich nawigować czytnikiem ekranu - to jednak nie jest
   * naruszenie reguły `heading-order` i nie ma tu udawać, że jest.
   */
  it.each([
    ["admin (z paskiem analityki)", ["admin"]],
    ["redaktor (bez paska analityki)", ["editor"]],
  ])("%s: kolejność poziomów nagłówków nie przeskakuje poziomu", async (_, roles) => {
    h.roles = roles;
    const { container } = await mountOverview();
    await screen.findByText(t("adminCommunity.overview.userReports"));
    const violations = await axeViolations(container);
    expect(
      violations.map((v) => v.id),
      summarize(violations),
    ).not.toContain("heading-order");
  });

  it("admin: drabina `h1` -> `h2` (pasek) -> `h2` (sieć kontaktów) -> `h3`", async () => {
    // Kontrola nazywa ŹRÓDŁO każdego poziomu drugiego. Sama lista tagów
    // przeszłaby też wtedy, gdyby `h2` przyszedł skądkolwiek.
    await mountOverview();
    await screen.findByText(t("adminCommunity.overview.userReports"));
    const headings = screen.getAllByRole("heading");
    expect(headings.map((el) => el.tagName)).toEqual(["H1", "H2", "H2", "H3"]);
    expect(headings[1]).toHaveTextContent(t("adminAnalytics.bi.stripTitle"));
    expect(headings[2]).toHaveTextContent(t("adminCommunity.overview.network"));
    expect(headings[3]).toHaveTextContent(t("adminCommunity.overview.userReports"));
  });

  it("redaktor: bez paska analityki drabina to nadal `h1` -> `h2` -> `h3`", async () => {
    // Redaktor nie widzi paska (i nie dostaje karty „Forbidden"), a poziom
    // drugi niesie tytuł karty sieci kontaktów - rodzic kolejki zgłoszeń.
    h.roles = ["editor"];
    await mountOverview();
    await screen.findByText(t("adminCommunity.overview.userReports"));
    expect(screen.queryByText(t("adminAnalytics.bi.stripTitle"))).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    const headings = screen.getAllByRole("heading");
    expect(headings.map((el) => el.tagName)).toEqual(["H1", "H2", "H3"]);
    expect(headings[1]).toHaveTextContent(t("adminCommunity.overview.network"));
  });
});

describe("pulpit społeczności - nieznany stan ustawień", () => {
  it("odmowa odczytu modułów mówi o błędzie, zamiast rysować zmyślone „włączone”", async () => {
    h.modulesFails = true;
    await mountOverview();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(t("adminCommunity.overview.modulesFailed"));
    expect(screen.queryAllByRole("switch")).toEqual([]);

    h.modulesFails = false;
    fireEvent.click(
      within(alert).getByRole("button", { name: t("adminCommunity.overview.retry") }),
    );
    expect(await screen.findAllByRole("switch")).toHaveLength(10);
  });
});
