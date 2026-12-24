// Cala strona listy kuponow B2B.
//
// PO CO TEN PLIK ISTNIEJE. Kupon B2B to zobowiazanie finansowe: kazdy kod
// realnie obniza fakture albo przyznaje abonament. Panel jest jedynym miejscem,
// w ktorym widac, KTORE kody dzialaja. Ryzyka, ktore te testy pilnuja:
//   1. FILTR, KTORY KLAMIE. „Wygasle" liczy sie wzgledem `valid_until`
//      i BIEZACEJ chwili. Odwrocone porownanie pokazuje jako wygasle wszystkie
//      kody wazne - i ktos zaczyna wystawiac nowe zamiast istniejacych.
//   2. KAFELKI LICZONE Z WCZYTANYCH WIERSZY. Cztery liczby na gorze maja
//      opisywac CALY zbior kuponow, nie biezaca strone. Do 2026-12 liczyly sie
//      z pierwszego 1000 wierszy (sufit PostgREST), tak samo jak wyszukiwarka -
//      starszych kodow z duzej kampanii nie dalo sie znalezc.
//   3. RABAT POKAZANY W ZLYCH JEDNOSTKACH. Kwoty siedza w bazie w GROSZACH.
//      Pominiety podzial przez 100 zamienia 10,00 PLN w 1000 PLN - i taki
//      kupon idzie do klienta.
//   4. PRZELACZNIK, KTORY NIE ZAPISUJE. „Aktywny" to jedyny hamulec dla kodu,
//      ktory wyciekl; musi trafic do bazy z odwrocona wartoscia i zawezony do
//      TEGO wiersza.
//   5. ANALITYKA, KTORA NIE WIE O ZMIANIE. Ranking na /admin/coupons/analytics
//      mieszka pod fabryka analityki (`["admin-analytics", <najemca>,
//      "b2b-coupons", od, do]`), a nie pod kluczem listy. Do 2026-10 kazda
//      mutacja uniewazniala wylacznie liste - skasowany kod zostawal
//      w rankingu, a nowy sie w nim nie pojawial az do `staleTime`.
//
// GRANICE vs SASIEDZI. `CouponCreateDialog` i `Stat` biegna PRAWDZIWE - to
// sasiedzi z `@/components/admin/coupons/*`. Atrapowane sa wylacznie granice:
// klient Supabase, toasty, i18n, schowek przegladarki, najemca
// (`useCurrentTenantId` - prawdziwy czyta `profiles` dla sesji `useAuth`)
// i Radiksowe prymitywy, ktore pod happy-dom nie reaguja na klikniecie.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import {
  fail,
  ok,
  type RecordedChain,
  type SupabaseFromStub,
  type SupabaseResult,
} from "@/test/supabaseChain";
import { analyticsCouponsKey, analyticsStatusKey } from "@/lib/analytics/queryKeys";
import { freezeClock } from "@/test/time";
import type { ExtRow } from "../CouponsListPage";

/** Ksztalt pytania, ktore panel zadaje przed usunieciem (patrz `@/lib/appDialogs`). */
type ConfirmDialogOptions = {
  title: string;
  description?: string;
  destructive?: boolean;
  confirmLabel?: string;
};

// Zegar zamrożony (`check:clock-freeze`): kupony "przeszłe" (2020) i "przyszłe"
// (2099-12-31) mają takie zostać względem stałego "teraz" (FIXED_NOW, 2099-06-15),
// a nie względem dnia przebiegu; daty w kluczach analityki to tylko etykiety zakresu.
freezeClock();

const h = vi.hoisted(() => ({
  from: null as unknown,
  /** `admin_coupon_stats` - kafle z calej tabeli. */
  rpc: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  ensureI18n: vi.fn(),
  clipboard: vi.fn(async () => undefined),
  // Dialog aplikacji jest GRANICA (`@/lib/appDialogs`): prawdziwy renderuje go
  // `<AppDialogHost />` z `__root.tsx`, ktorego w tym drzewie nie ma, wiec bez
  // atrapy obietnica nigdy by sie nie rozwiazala. Sygnatura z argumentem, bo
  // test asertuje TRESC pytania (kod kuponu, wariant destrukcyjny).
  confirm: vi.fn<(opts: ConfirmDialogOptions) => Promise<boolean>>(),
  // happy-dom NIE implementuje `window.confirm`. Atrapa zostaje jako DOWOD
  // negatywny: panel przeszedl na `confirmDialog`, wiec ta funkcja nie moze
  // byc juz wolana.
  natywneConfirm: vi.fn((_message?: string) => true),
  /** Jezyk interfejsu widziany przez panel (przelaczany per przypadek). */
  lang: "pl",
  /** Najemca z `useCurrentTenantId` (null = jeszcze nieustalony). */
  tenantId: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa" as string | null,
}));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.lang),
);
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));
vi.mock("@/lib/i18n-admin-coupons", () => ({ ensureI18n: h.ensureI18n }));
vi.mock("@/lib/appDialogs", () => ({ confirmDialog: h.confirm }));
vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => h.tenantId }));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  h.from = from;
  return { supabase: { from: from.from, rpc: h.rpc } };
});

vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/components/ui/switch", async () =>
  (await import("@/test/reactStubs")).radixSwitchStub(await import("react")),
);
vi.mock("@/components/ui/checkbox", async () => {
  const React = await import("react");
  return {
    Checkbox: ({
      checked,
      onCheckedChange,
    }: {
      checked?: boolean;
      onCheckedChange?: (next: boolean) => void;
    }) =>
      React.createElement("input", {
        type: "checkbox",
        checked: !!checked,
        onChange: (event: { target: { checked: boolean } }) =>
          onCheckedChange?.(event.target.checked),
      }),
  };
});

// Radiksowy Dialog montuje tresc w portalu i domyka fokus - pod happy-dom nie
// otwiera sie od klikniecia w trigger. Atrapa zachowuje to, co jest tresc
// zachowania: tresc pojawia sie DOPIERO gdy `open` jest prawdziwe, a trigger
// wola `onOpenChange(true)`.
vi.mock("@/components/ui/dialog", async () => {
  const React = await import("react");
  const stan: { open: boolean; onOpenChange?: (open: boolean) => void } = { open: false };
  return {
    Dialog: ({
      open,
      onOpenChange,
      children,
    }: {
      open: boolean;
      onOpenChange?: (open: boolean) => void;
      children?: ReactNode;
    }) => {
      stan.open = open;
      stan.onOpenChange = onOpenChange;
      return React.createElement("div", { "data-open": String(open) }, children as never);
    },
    DialogTrigger: ({ children }: { asChild?: boolean; children?: ReactNode }) =>
      React.createElement("div", { onClick: () => stan.onOpenChange?.(true) }, children as never),
    DialogContent: ({ children }: { children?: ReactNode }) =>
      stan.open ? React.createElement("div", { role: "dialog" }, children as never) : null,
    DialogHeader: ({ children }: { children?: ReactNode }) =>
      React.createElement("div", null, children as never),
    DialogFooter: ({ children }: { children?: ReactNode }) =>
      React.createElement("div", null, children as never),
    DialogTitle: ({ children }: { children?: ReactNode }) =>
      React.createElement("h2", null, children as never),
    DialogDescription: ({ children }: { children?: ReactNode }) =>
      React.createElement("p", null, children as never),
  };
});

import { CouponsListPage } from "../CouponsListPage";

const db = () => h.from as SupabaseFromStub;

const PRZESZLOSC = "2020-01-15T00:00:00.000Z";
const PRZYSZLOSC = "2099-12-31T00:00:00.000Z";

function kupon(over: Partial<ExtRow> = {}): ExtRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    code: "NES-B2B-10",
    name: "Partner strategiczny",
    description: null,
    discount_kind: "percent",
    discount_percent: 10,
    discount_cents: null,
    currency: null,
    active: true,
    max_redemptions: 100,
    redemptions_count: 7,
    valid_from: null,
    valid_until: null,
    plan_ids: [],
    organization_id: null,
    metadata: {},
    created_at: "2026-02-01T10:00:00.000Z",
    updated_at: "2026-02-01T10:00:00.000Z",
    campaign_id: null,
    grants_tier_key: null,
    grants_duration_days: null,
    assigned_company_id: null,
    assigned_lead_id: null,
    ...over,
  };
}

const jestZapisem = (chain: RecordedChain) =>
  chain.has("update") || chain.has("delete") || chain.has("insert");

/** Strona listy tak, jak oddaje ja PostgREST: filtr, licznik calosci, wycinek. */
function strona(chain: RecordedChain, rows: ExtRow[]): SupabaseResult {
  const fraza = /code\.ilike\."%(.*)%",name/.exec(String(chain.argsOf("or")?.[0] ?? ""))?.[1];
  const aktywne = chain.argsOf("eq")?.[1];
  const granica = chain.argsOf("lt")?.[1];
  const pasuje = rows.filter(
    (c) =>
      (fraza === undefined ||
        [c.code, c.name ?? ""].some((v) => v.toLowerCase().includes(fraza.toLowerCase()))) &&
      (aktywne === undefined || c.active === aktywne) &&
      (granica === undefined || (c.valid_until !== null && c.valid_until < String(granica))),
  );
  const [od, doWiersza] = (chain.argsOf("range") ?? [0, 49]) as [number, number];
  return { data: pasuje.slice(od, doWiersza + 1), error: null, count: pasuje.length };
}

/** Odpowiedz listy; zapisy trafiaja w jeden wiersz. */
function kupony(rows: ExtRow[]) {
  return (chain: RecordedChain): SupabaseResult =>
    jestZapisem(chain) ? ok([{ id: "zmieniony" }]) : strona(chain, rows);
}

function statystyki(rows: ExtRow[]) {
  return {
    total: rows.length,
    active: rows.filter((c) => c.active).length,
    expired: rows.filter((c) => c.valid_until === PRZESZLOSC).length,
    redemptions: rows.reduce((suma, c) => suma + c.redemptions_count, 0),
  };
}

function withData(rows: ExtRow[]): void {
  db().setResponse("b2b_coupons", kupony(rows));
  h.rpc.mockResolvedValue({ data: statystyki(rows), error: null });
  db().setResponse(
    "access_plans",
    ok([{ id: "plan-1", name_pl: "Plan", name_en: "Plan", active: true }]),
  );
  db().setResponse(
    "membership_tiers",
    ok([{ key: "premium", name_pl: "Premium", name_en: "Premium", active: true }]),
  );
}

async function renderPage(rows: ExtRow[]) {
  withData(rows);
  const utils = renderWithQueryClient(<CouponsListPage />);
  await waitFor(() => expect(db().chainsFor("b2b_coupons").length).toBeGreaterThan(0));
  return utils;
}

/** Wiersz tabeli po kodzie kuponu; czeka, az lista sie wyrenderuje. */
async function wiersz(kod: string): Promise<HTMLElement> {
  return (await screen.findByText(kod)).closest("tr") as HTMLElement;
}

/** Kafelek liczby - etykieta i wartosc leza w tej samej karcie. */
function kafelek(etykieta: string): string {
  const label = screen.getAllByText(etykieta).find((el) => el.className.includes("uppercase"));
  return label?.parentElement?.querySelector("div:last-child")?.textContent ?? "";
}

beforeEach(() => {
  db().reset();
  h.rpc.mockReset();
  h.rpc.mockResolvedValue({ data: statystyki([]), error: null });
  h.lang = "pl";
  h.tenantId = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
  h.toastSuccess.mockReset();
  h.toastError.mockReset();
  h.ensureI18n.mockClear();
  h.clipboard.mockClear();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: h.clipboard },
  });
  h.confirm.mockReset();
  h.confirm.mockResolvedValue(true);
  h.natywneConfirm.mockReset();
  h.natywneConfirm.mockReturnValue(true);
  Object.defineProperty(window, "confirm", {
    configurable: true,
    writable: true,
    value: h.natywneConfirm,
  });
});

describe("CouponsListPage - odczyt i stany", () => {
  it("REJESTRUJE slownik kuponow przy renderze", () => {
    withData([]);
    renderWithQueryClient(<CouponsListPage />);
    expect(h.ensureI18n).toHaveBeenCalled();
  });

  it("ZANIM dane dojada, lista mowi `wczytuje`", () => {
    withData([]);
    renderWithQueryClient(<CouponsListPage />);
    expect(screen.getByText("adminCoupons.loading")).toBeInTheDocument();
  });

  it("PUSTA lista konczy sie komunikatem, a nie sama naglowkiem tabeli", async () => {
    await renderPage([]);
    expect(await screen.findByText("adminCoupons.results")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("odczyt idzie STRONAMI, od najnowszych, w stalej kolejnosci", async () => {
    // `created_at` powtarza sie w calej hurtowej kampanii - bez `id` ten sam kod
    // wracalby na dwoch stronach, a inny nie pojawilby sie nigdzie.
    await renderPage([]);
    const chain = db().lastChain("b2b_coupons");
    expect(chain?.calls.filter((c) => c.method === "order").map((c) => c.args)).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: true }],
    ]);
    expect(chain?.argsOf("range")).toEqual([0, 49]);
    expect(chain?.argsOf("select")?.[1]).toEqual({ count: "exact" });
  });

  it("KOD SPOZA pierwszego 1000 jest osiagalny: stronami i wyszukiwarka", async () => {
    const wszystkie = Array.from({ length: 1301 }, (_, i) =>
      kupon({ id: `k-${i}`, code: `K-${i}` }),
    );
    await renderPage(wszystkie);
    await screen.findByText("K-0");
    expect(kafelek("adminCoupons.total")).toBe("1301");
    expect(kafelek("adminCoupons.totalRedemptions")).toBe(String(1301 * 7));
    fireEvent.click(screen.getByRole("button", { name: "admin.pagination.next" }));
    expect(await screen.findByText("K-50")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("adminCoupons.searchCodeName"), {
      target: { value: "k-1300" },
    });
    expect(await screen.findByText("K-1300")).toBeInTheDocument();
    // Nowa fraza zaczyna od pierwszej strony - inaczej trafienie by zniknelo.
    expect(db().lastChain("b2b_coupons")?.argsOf("range")).toEqual([0, 49]);
  });

  it("AWARIA samych licznikow: kafle z kreska i komunikat, lista dziala", async () => {
    withData([kupon()]);
    h.rpc.mockResolvedValue({ data: null, error: new Error("forbidden") });
    renderWithQueryClient(<CouponsListPage />);
    expect(await screen.findByText("NES-B2B-10")).toBeInTheDocument();
    expect(await screen.findByText("adminCoupons.statsError")).toBeInTheDocument();
    expect(kafelek("adminCoupons.total")).toBe("-");
  });

  it("BLAD odczytu nie udaje pustej listy", async () => {
    // `queryFn` rzuca przy `error`, wiec react-query wchodzi w stan bledu
    // zamiast zapisac `[]`. Do 2026-10 render tego stanu NIE czytal: lista
    // mowila „Brak wynikow.", a kafle - same zera, czyli dokladnie to, co
    // ten test (wbrew tytulowi) wtedy utrwalal. Teraz panel mowi, ze odczyt
    // sie nie powiodl (kafle maja wlasny odczyt i wlasny komunikat).
    db().setResponse("b2b_coupons", fail("permission denied", "42501"));
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    renderWithQueryClient(<CouponsListPage />);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("adminCoupons.loadError.title")).toBeInTheDocument();
    expect(screen.queryByText("adminCoupons.results")).toBeNull();
  });

  it("odpowiedz BEZ wierszy (`data: null`) to pusta lista i same zera", async () => {
    // PostgREST potrafi oddac `null` zamiast `[]`. `null.filter` wywrocilby
    // caly panel, razem z kafelkami i przyciskiem tworzenia kuponu.
    db().setResponse("b2b_coupons", { data: null, error: null, count: 0 });
    db().setResponse("access_plans", ok(null));
    db().setResponse("membership_tiers", ok(null));
    renderWithQueryClient(<CouponsListPage />);
    expect(await screen.findByText("adminCoupons.results")).toBeInTheDocument();
    expect(kafelek("adminCoupons.total")).toBe("0");
    expect(kafelek("adminCoupons.expired")).toBe("0");
  });
});

describe("CouponsListPage - odmowy odczytu katalogow", () => {
  it("ODMOWA odczytu planow i poziomow NIE blokuje formularza kuponu", async () => {
    // Plany i poziomy sa w formularzu tylko opcjami do zaznaczenia. Ich
    // odmowa nie moze zablokowac wystawienia zwyklego kuponu rabatowego -
    // ani podsunac planu, ktorego panel w rzeczywistosci nie odczytal.
    db().setResponse("b2b_coupons", kupony([]));
    db().setResponse("access_plans", fail("permission denied", "42501"));
    db().setResponse("membership_tiers", fail("permission denied", "42501"));
    renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("adminCoupons.results");
    await waitFor(() => expect(db().chainsFor("access_plans")).toHaveLength(1));
    await waitFor(() => expect(db().chainsFor("membership_tiers")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: /adminCoupons\.newCoupon/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("adminCoupons.plansAvailable")).toBeInTheDocument();
    const poziomy = dialog.getByLabelText(/adminCoupons\.grantsSubscription/) as HTMLSelectElement;
    expect(Array.from(poziomy.options).map((o) => o.value)).toEqual(["none"]);
    expect(dialog.getByRole("button", { name: "adminCoupons.createCoupon" })).toBeEnabled();
  });

  it("katalogi BEZ wierszy (`data: null`) daja pusty wybor, a nie wywrotke dialogu", async () => {
    withData([]);
    db().setResponse("access_plans", ok(null));
    db().setResponse("membership_tiers", ok(null));
    renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("adminCoupons.results");
    await waitFor(() => expect(db().chainsFor("membership_tiers")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: /adminCoupons\.newCoupon/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("adminCoupons.plansAvailable")).toBeInTheDocument();
    expect(dialog.queryByRole("option", { name: "Premium" })).toBeNull();
  });
});

describe("CouponsListPage - wiersz kuponu", () => {
  it("rabat PROCENTOWY pokazuje sie z procentem", async () => {
    await renderPage([kupon({ discount_kind: "percent", discount_percent: 25 })]);
    expect(within(await wiersz("NES-B2B-10")).getByText("25%")).toBeInTheDocument();
  });

  it("rabat KWOTOWY przelicza sie z GROSZY na jednostki waluty", async () => {
    // Najkosztowniejsza pomylka na tej liscie: 1000 groszy to 10,00 PLN,
    // a nie 1000 PLN.
    await renderPage([
      kupon({
        discount_kind: "fixed",
        discount_percent: null,
        discount_cents: 1000,
        currency: "PLN",
      }),
    ]);
    expect(within(await wiersz("NES-B2B-10")).getByText("10.00 PLN")).toBeInTheDocument();
  });

  it("rabat KWOTOWY bez kwoty i waluty pokazuje 0.00, a nie `NaN` ani `null`", async () => {
    // Wiersz niedokonczony recznie w bazie. „NaN null" w kolumnie rabatu
    // wyglada jak awaria panelu; „0.00" mowi wprost, ze kwoty nie ustawiono.
    await renderPage([
      kupon({
        discount_kind: "fixed",
        discount_percent: null,
        discount_cents: null,
        currency: null,
      }),
    ]);
    const komorka = within(await wiersz("NES-B2B-10")).getByText(/^0\.00/);
    expect(komorka.textContent?.trim()).toBe("0.00");
    expect(komorka.textContent).not.toMatch(/NaN|null|undefined/);
  });

  it("w interfejsie ANGIELSKIM daty waznosci ida formatem angielskim", async () => {
    // Ta sama data w dwoch formatach („31.12.2099" vs „12/31/2099") to dla
    // redakcji pracujacej po angielsku roznica miedzy grudniem a bledem.
    h.lang = "en";
    await renderPage([kupon({ valid_from: PRZESZLOSC, valid_until: PRZYSZLOSC })]);
    const tekst = (await wiersz("NES-B2B-10")).textContent ?? "";
    expect(tekst).toContain(new Date(PRZYSZLOSC).toLocaleDateString("en"));
    expect(tekst).toContain(new Date(PRZESZLOSC).toLocaleDateString("en"));
    expect(tekst).not.toContain(new Date(PRZYSZLOSC).toLocaleDateString("pl"));
  });

  it("licznik wykorzystan pokazuje limit, gdy limit istnieje", async () => {
    await renderPage([kupon({ redemptions_count: 7, max_redemptions: 100 })]);
    expect(within(await wiersz("NES-B2B-10")).getByText("7 / 100")).toBeInTheDocument();
  });

  it("kupon BEZ limitu nie pokazuje mianownika", async () => {
    // „7 / null" albo „7 / 0" czytaloby sie jak wyczerpany limit.
    await renderPage([kupon({ redemptions_count: 7, max_redemptions: null })]);
    const cells = within(await wiersz("NES-B2B-10"));
    expect(cells.getByText("7")).toBeInTheDocument();
    expect(cells.queryByText(/\//)).toBeNull();
  });

  it("kupon przyznajacy ABONAMENT pokazuje klucz poziomu i liczbe dni", async () => {
    // To jedyne miejsce, w ktorym widac, ze kod nie tylko obniza cene, ale
    // NADAJE dostep - czyli koszt, ktory nie pojawi sie na zadnej fakturze.
    await renderPage([kupon({ grants_tier_key: "premium", grants_duration_days: 90 })]);
    const cells = within(await wiersz("NES-B2B-10"));
    expect(cells.getByText("premium")).toBeInTheDocument();
    expect(cells.getByText("90d")).toBeInTheDocument();
  });

  it("abonament na 0 dni nie wstawia literalu `0` obok klucza poziomu", async () => {
    // BYLO: `{c.grants_duration_days && ...}` - przy 0 React renderowal liczbe.
    await renderPage([kupon({ grants_tier_key: "premium", grants_duration_days: 0 })]);
    const cells = within(await wiersz("NES-B2B-10"));
    expect(cells.getByText("premium")).toBeInTheDocument();
    expect(cells.queryByText("0")).toBeNull();
    expect(cells.queryByText("0d")).toBeNull();
  });

  it("status AKTYWNY i NIEAKTYWNY maja rozne odznaki", async () => {
    await renderPage([kupon({ active: true }), kupon({ id: "2", code: "NES-OFF", active: false })]);
    expect(
      within(await wiersz("NES-B2B-10")).getByText("adminCoupons.active2"),
    ).toBeInTheDocument();
    expect(within(await wiersz("NES-OFF")).getByText("adminCoupons.inactive2")).toBeInTheDocument();
  });

  it("okno waznosci pokazuje OBIE granice, sformatowane wg jezyka interfejsu", async () => {
    // Data waznosci decyduje o tym, czy kod zadziala przy kasie. Formatowanie
    // surowym ISO („2020-01-15T00:00:00.000Z") byloby dla redakcji nieczytelne,
    // a pokazanie tylko jednej granicy ukrywa polowe informacji.
    await renderPage([kupon({ valid_from: PRZESZLOSC, valid_until: PRZYSZLOSC })]);
    const tekst = (await wiersz("NES-B2B-10")).textContent ?? "";
    expect(tekst).toContain(new Date(PRZESZLOSC).toLocaleDateString("pl"));
    expect(tekst).toContain(new Date(PRZYSZLOSC).toLocaleDateString("pl"));
  });

  it("KOPIOWANIE kodu wklada do schowka DOKLADNIE kod, i melduje sukces", async () => {
    // Kod idzie stad prosto do wiadomosci dla klienta. Skopiowanie nazwy
    // zamiast kodu (albo kodu z bialymi znakami) konczy sie odmowa przy kasie.
    await renderPage([kupon()]);
    fireEvent.click(
      within(await wiersz("NES-B2B-10")).getByRole("button", { name: "adminCoupons.copyCode" }),
    );
    expect(h.clipboard).toHaveBeenCalledWith("NES-B2B-10");
    expect(h.toastSuccess).toHaveBeenCalledWith("adminCoupons.copied");
  });

  it("kupon nalezacy do KAMPANII jest oznaczony ikona", async () => {
    // Rozroznienie ma znaczenie operacyjne: kod z kampanii masowej kasuje sie
    // przez kampanie, a nie pojedynczo. ZMIANA SWIADOMA (S1): nazwa dostepna
    // ikony szla polskim literalem „kampania" niezaleznie od jezyka panelu -
    // teraz idzie ze slownika (atrapa i18n oddaje klucz).
    await renderPage([kupon({ campaign_id: "kampania-1" })]);
    expect(
      within(await wiersz("NES-B2B-10")).getByRole("img", { name: "adminCoupons.campaignLink" }),
    ).toBeInTheDocument();
  });
});

describe("CouponsListPage - filtr z adresu (`?code=`, S1)", () => {
  it("kod z adresu wypelnia wyszukiwarke i zaweza liste od pierwszego renderu", async () => {
    // Deep link z huba „Przychod i lejek" prowadzi do JEDNEGO kodu - lista
    // nie moze najpierw pokazac wszystkich kuponow.
    db().setResponse(
      "b2b_coupons",
      kupony([kupon({ id: "a", code: "NES-AAA" }), kupon({ id: "b", code: "NES-BBB" })]),
    );
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    renderWithQueryClient(<CouponsListPage code="NES-BBB" />);
    expect(await screen.findByText("NES-BBB")).toBeInTheDocument();
    expect(screen.queryByText("NES-AAA")).toBeNull();
    expect(screen.getByDisplayValue("NES-BBB")).toBeInTheDocument();
  });

  it("nowy `?code=` (krok w historii) ustawia filtr od nowa", async () => {
    db().setResponse(
      "b2b_coupons",
      kupony([kupon({ id: "a", code: "NES-AAA" }), kupon({ id: "b", code: "NES-BBB" })]),
    );
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    const { rerender, queryClient } = renderWithQueryClient(<CouponsListPage code="NES-BBB" />);
    await screen.findByText("NES-BBB");
    rerender(
      <QueryClientProvider client={queryClient}>
        <CouponsListPage code="NES-AAA" />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("NES-AAA")).toBeInTheDocument();
    expect(screen.queryByText("NES-BBB")).toBeNull();
  });

  it("katalogi formularza leza pod kluczami z fabryki `couponKeys` (bez literalow)", async () => {
    await renderPage([]);
    // `tiers` to ten sam wpis cache co w kampaniach (`couponTiersQueryOptions`).
    await waitFor(() => expect(db().chainsFor("membership_tiers").length).toBe(1));
    expect(db().lastChain("membership_tiers")?.argsOf("eq")).toEqual(["active", true]);
  });
});

describe("CouponsListPage - filtry", () => {
  const ZBIOR = [
    kupon({ id: "a", code: "NES-AKTYWNY", name: "Partner", active: true }),
    kupon({ id: "b", code: "NES-WYLACZONY", name: "Archiwum", active: false }),
    kupon({ id: "c", code: "NES-WYGASLY", name: "Stary", active: true, valid_until: PRZESZLOSC }),
  ];

  it("wyszukiwarka filtruje po KODZIE, bez rozroznienia wielkosci liter", async () => {
    await renderPage(ZBIOR);
    await screen.findByText("NES-AKTYWNY");
    fireEvent.change(screen.getByPlaceholderText("adminCoupons.searchCodeName"), {
      target: { value: "wygasly" },
    });
    expect(await screen.findByText("NES-WYGASLY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-AKTYWNY")).toBeNull());
  });

  it("wyszukiwarka filtruje TAKZE po nazwie wewnetrznej", async () => {
    // Nazwa jest opisem dla redakcji („Partner strategiczny"), a nie dla
    // klienta - i to po niej szuka sie kodu, ktorego nikt nie pamieta.
    await renderPage(ZBIOR);
    await screen.findByText("NES-AKTYWNY");
    fireEvent.change(screen.getByPlaceholderText("adminCoupons.searchCodeName"), {
      target: { value: "archiwum" },
    });
    expect(await screen.findByText("NES-WYLACZONY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-AKTYWNY")).toBeNull());
  });

  it("kupon BEZ nazwy da sie znalezc po kodzie", async () => {
    // `name` jest opcjonalne (kody z kampanii masowej nie maja nazwy).
    await renderPage([
      kupon({ id: "a", code: "NES-BEZNAZWY", name: null }),
      kupon({ id: "b", code: "NES-INNY", name: "Partner" }),
    ]);
    await screen.findByText("NES-BEZNAZWY");
    const szukaj = screen.getByPlaceholderText("adminCoupons.searchCodeName");
    fireEvent.change(szukaj, { target: { value: "partner" } });
    expect(await screen.findByText("NES-INNY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-BEZNAZWY")).toBeNull());
    fireEvent.change(szukaj, { target: { value: "beznazwy" } });
    expect(await screen.findByText("NES-BEZNAZWY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-INNY")).toBeNull());
  });

  it("wyszukiwanie bez trafien konczy sie komunikatem, nie pusta tabela", async () => {
    await renderPage(ZBIOR);
    await screen.findByText("NES-AKTYWNY");
    fireEvent.change(screen.getByPlaceholderText("adminCoupons.searchCodeName"), {
      target: { value: "nie-ma-takiego" },
    });
    expect(await screen.findByText("adminCoupons.results")).toBeInTheDocument();
  });

  it("filtr AKTYWNE zostawia wylacznie kody wlaczone", async () => {
    await renderPage(ZBIOR);
    await screen.findByText("NES-AKTYWNY");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "active" } });
    expect(await screen.findByText("NES-AKTYWNY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-WYLACZONY")).toBeNull());
  });

  it("filtr NIEAKTYWNE zostawia wylacznie kody wylaczone", async () => {
    await renderPage(ZBIOR);
    await screen.findByText("NES-AKTYWNY");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "inactive" } });
    expect(await screen.findByText("NES-WYLACZONY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-AKTYWNY")).toBeNull());
  });

  it("filtr WYGASLE liczy sie wzgledem BIEZACEJ chwili, nie flagi `active`", async () => {
    // Kod moze byc `active: true` i jednoczesnie po dacie waznosci - kasa go
    // odrzuci, a panel bez tego filtra pokaze go jako sprawny.
    await renderPage(ZBIOR);
    await screen.findByText("NES-AKTYWNY");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "expired" } });
    expect(await screen.findByText("NES-WYGASLY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-AKTYWNY")).toBeNull());
    await waitFor(() => expect(screen.queryByText("NES-WYLACZONY")).toBeNull());
  });

  it("kod BEZ daty koncowej nigdy nie wpada do `wygasle`", async () => {
    await renderPage([kupon({ code: "NES-BEZTERMINOWY", valid_until: null })]);
    await screen.findByText("NES-BEZTERMINOWY");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "expired" } });
    expect(await screen.findByText("adminCoupons.results")).toBeInTheDocument();
  });

  it("filtry SKLADAJA sie ze soba", async () => {
    await renderPage(ZBIOR);
    await screen.findByText("NES-AKTYWNY");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "active" } });
    fireEvent.change(screen.getByPlaceholderText("adminCoupons.searchCodeName"), {
      target: { value: "wygasly" },
    });
    expect(await screen.findByText("NES-WYGASLY")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("NES-AKTYWNY")).toBeNull());
  });

  it("znaki specjalne frazy szukaja SIEBIE, a nie dowolnego znaku", async () => {
    // `_` i `%` sa wieloznacznikami LIKE, a przecinek i nawias dzielilyby filtr
    // `or` - kod „NES_VIP" musi znalezc tylko siebie.
    await renderPage(ZBIOR);
    fireEvent.change(screen.getByPlaceholderText("adminCoupons.searchCodeName"), {
      target: { value: 'NES_V,I)P"' },
    });
    const wzorzec = String.raw`"%NES\\_V,I)P\"%"`;
    await waitFor(() =>
      expect(db().lastChain("b2b_coupons")?.argsOf("or")).toEqual([
        `code.ilike.${wzorzec},name.ilike.${wzorzec}`,
      ]),
    );
  });
});

describe("CouponsListPage - kafelki liczb", () => {
  const ZBIOR = [
    kupon({ id: "a", code: "A", active: true, redemptions_count: 3 }),
    kupon({ id: "b", code: "B", active: false, redemptions_count: 4 }),
    kupon({ id: "c", code: "C", active: true, redemptions_count: 0, valid_until: PRZESZLOSC }),
  ];

  it("licza CALY zbior kuponow: razem, aktywne, wykorzystania, wygasle", async () => {
    await renderPage(ZBIOR);
    await screen.findByText("A");
    expect(kafelek("adminCoupons.total")).toBe("3");
    expect(kafelek("adminCoupons.active")).toBe("2");
    expect(kafelek("adminCoupons.totalRedemptions")).toBe("7");
    expect(kafelek("adminCoupons.expired")).toBe("1");
  });

  it("kafelki NIE reaguja na filtr widoku", async () => {
    // Liczby na gorze opisuja stan systemu, a nie to, co akurat widac po
    // wpisaniu frazy.
    await renderPage(ZBIOR);
    await screen.findByText("A");
    fireEvent.change(screen.getByPlaceholderText("adminCoupons.searchCodeName"), {
      target: { value: "A" },
    });
    expect(kafelek("adminCoupons.total")).toBe("3");
    expect(kafelek("adminCoupons.active")).toBe("2");
  });

  it("pusta lista daje same zera, a nie puste kafelki", async () => {
    await renderPage([]);
    await screen.findByText("adminCoupons.results");
    expect(kafelek("adminCoupons.total")).toBe("0");
    expect(kafelek("adminCoupons.totalRedemptions")).toBe("0");
  });
});

describe("CouponsListPage - zmiany stanu kuponu", () => {
  it("PRZELACZNIK odwraca `active` i zapisuje ZAWEZONY do tego wiersza", async () => {
    await renderPage([kupon({ active: true })]);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(screen.getByRole("switch", { name: "adminCoupons.toggleActive" }));
    await waitFor(() =>
      expect(
        db()
          .chainsFor("b2b_coupons")
          .some((c) => c.has("update")),
      ).toBe(true),
    );
    const update = db()
      .chainsFor("b2b_coupons")
      .find((c) => c.has("update"));
    expect(update?.argsOf("update")?.[0]).toEqual({ active: false });
    expect(update?.argsOf("eq")).toEqual(["id", "11111111-1111-4111-8111-111111111111"]);
  });

  it("ODMOWA zapisu przelacznika konczy sie komunikatem", async () => {
    db().setResponse("b2b_coupons", (chain) =>
      chain.has("update") ? fail("permission denied", "42501") : strona(chain, [kupon()]),
    );
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(screen.getByRole("switch", { name: "adminCoupons.toggleActive" }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("permission denied"));
  });

  it("POTWIERDZONE usuniecie kasuje TEN kupon", async () => {
    h.confirm.mockResolvedValue(true);
    await renderPage([kupon()]);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(screen.getByRole("button", { name: "adminCoupons.deleteAction" }));
    await waitFor(() =>
      expect(
        db()
          .chainsFor("b2b_coupons")
          .some((c) => c.has("delete")),
      ).toBe(true),
    );
    expect(
      db()
        .chainsFor("b2b_coupons")
        .find((c) => c.has("delete"))
        ?.argsOf("eq"),
    ).toEqual(["id", "11111111-1111-4111-8111-111111111111"]);
    // Pytanie zawiera KOD kuponu - bez niego potwierdzenie nie mowi, co ginie -
    // i jest oznaczone jako destrukcyjne, bo kasowania kuponu nie da sie cofnac.
    expect(h.confirm.mock.calls[0]![0]).toMatchObject({
      title: "adminCoupons.deleteCoupon",
      destructive: true,
      confirmLabel: "adminCoupons.deleteConfirm",
    });
    expect(String(h.confirm.mock.calls[0]![0].description)).toContain("NES-B2B-10");
  });

  it("ODMOWA usuniecia konczy sie komunikatem, a kupon ZOSTAJE na liscie", async () => {
    // Cisza po odmowie wygladalaby jak udane kasowanie, ktore „jeszcze sie
    // nie odswiezylo" - a kod, ktory mial zniknac (np. wyciekl), dalej dziala.
    db().setResponse("b2b_coupons", (chain) =>
      chain.has("delete") ? fail("permission denied", "42501") : strona(chain, [kupon()]),
    );
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(screen.getByRole("button", { name: "adminCoupons.deleteAction" }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("permission denied"));
    expect(screen.getByText("NES-B2B-10")).toBeInTheDocument();
    // Odmowa NIE uniewaznia listy - zadnego drugiego odczytu.
    expect(
      db()
        .chainsFor("b2b_coupons")
        .filter((c) => !jestZapisem(c)),
    ).toHaveLength(1);
  });

  it.each([
    ["wylaczenie", () => screen.getByRole("switch", { name: "adminCoupons.toggleActive" })],
    ["usuniecie", () => screen.getByRole("button", { name: "adminCoupons.deleteAction" })],
  ])("%s, ktore nie zmienilo ZADNEGO wiersza, jest bledem, nie sukcesem", async (_, akcja) => {
    // RLS oddaje wtedy pusta odpowiedz bez bledu - wyciekly kod dzialalby
    // dalej, a panel milczalby.
    db().setResponse("b2b_coupons", (chain) =>
      jestZapisem(chain) ? ok([]) : strona(chain, [kupon()]),
    );
    renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(akcja());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("adminCoupons.notChanged"));
  });

  it("UDANE usuniecie odswieza liste - kupon znika bez przeladowania strony", async () => {
    let skasowany = false;
    db().setResponse("b2b_coupons", (chain) => {
      if (chain.has("delete")) {
        skasowany = true;
        return ok([{ id: "zmieniony" }]);
      }
      return strona(chain, skasowany ? [] : [kupon()]);
    });
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(screen.getByRole("button", { name: "adminCoupons.deleteAction" }));
    await waitFor(() => expect(screen.queryByText("NES-B2B-10")).toBeNull());
    expect(screen.getByText("adminCoupons.results")).toBeInTheDocument();
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("ANULOWANE potwierdzenie NIE kasuje niczego", async () => {
    h.confirm.mockResolvedValue(false);
    await renderPage([kupon()]);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(screen.getByRole("button", { name: "adminCoupons.deleteAction" }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalled());
    expect(
      db()
        .chainsFor("b2b_coupons")
        .some((c) => c.has("delete")),
    ).toBe(false);
  });
});

describe("CouponsListPage - dialog tworzenia", () => {
  it("dialog jest ZAMKNIETY przy wejsciu na strone", async () => {
    await renderPage([]);
    await screen.findByText("adminCoupons.results");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("przycisk `nowy kupon` otwiera PRAWDZIWY formularz tworzenia", async () => {
    // `CouponCreateDialog` biegnie prawdziwy - to sasiad, nie granica. Dzieki
    // temu widac takze, ze plany i poziomy pobrane przez te strone naprawde do
    // niego dojezdzaja.
    await renderPage([]);
    await screen.findByText("adminCoupons.results");
    fireEvent.click(screen.getByRole("button", { name: /adminCoupons\.newCoupon/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("adminCoupons.newB2bCoupon")).toBeInTheDocument();
  });

  it("UTWORZENIE kuponu zamyka dialog i ODSWIEZA liste", async () => {
    // `onCreated` strony zamyka dialog i uniewaznia klucz listy. Bez
    // uniewaznienia nowy kod nie pojawia sie w tabeli, redakcja uznaje zapis
    // za nieudany i probuje drugi raz - konczac na bledzie duplikatu.
    let utworzony = false;
    db().setResponse("b2b_coupons", (chain) => {
      if (chain.has("insert")) {
        utworzony = true;
        return ok(null);
      }
      return strona(chain, utworzony ? [kupon({ code: "NES-NOWY" })] : []);
    });
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("adminCoupons.results");
    fireEvent.click(screen.getByRole("button", { name: /adminCoupons\.newCoupon/ }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("adminCoupons.code"), {
      target: { value: "NES-NOWY" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "adminCoupons.createCoupon" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("NES-NOWY")).toBeInTheDocument();
    expect(h.toastSuccess).toHaveBeenCalledWith("adminCoupons.couponCreated");
  });

  it("plany i poziomy z zapytan strony dojezdzaja do formularza", async () => {
    await renderPage([]);
    await screen.findByText("adminCoupons.results");
    fireEvent.click(screen.getByRole("button", { name: /adminCoupons\.newCoupon/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Plan")).toBeInTheDocument();
    expect(dialog.getByRole("option", { name: "Premium" })).toBeInTheDocument();
  });
});

describe("CouponsListPage - uniewaznianie analityki kuponow", () => {
  const TENANT = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
  const OBCY = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";
  // Zakres zapamietany na /admin/coupons/analytics jest dowolny - mutacja go
  // nie zna, wiec pilnujemy DWOCH roznych zakresow tego samego najemcy.
  const ZAKRES = analyticsCouponsKey(
    TENANT,
    "2026-07-01T00:00:00.000Z",
    "2026-10-01T00:00:00.000Z",
  );
  const BEZ_GRANIC = analyticsCouponsKey(TENANT, null, null);
  const CUDZY = analyticsCouponsKey(OBCY, null, null);
  const STATUS = analyticsStatusKey(TENANT);

  /** Wpisy analityki, jakie zostawilaby wczesniejsza wizyta na jej ekranie. */
  function posiej(qc: QueryClient): void {
    for (const key of [ZAKRES, BEZ_GRANIC, CUDZY, STATUS]) qc.setQueryData(key, []);
  }

  function uniewazniony(qc: QueryClient, key: readonly unknown[]): boolean | undefined {
    return qc.getQueryState(key)?.isInvalidated;
  }

  /** Wszystkie odpowiedzi udane - mutacje przechodza, lista ma jeden kupon. */
  function zgoda(): void {
    db().setResponse("b2b_coupons", kupony([kupon()]));
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
  }

  it("PRZELACZNIK uniewaznia analityke kuponow SWOJEGO najemcy w kazdym zakresie", async () => {
    zgoda();
    const { queryClient } = renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    posiej(queryClient);
    fireEvent.click(screen.getByRole("switch", { name: "adminCoupons.toggleActive" }));

    await waitFor(() => expect(uniewazniony(queryClient, ZAKRES)).toBe(true));
    expect(uniewazniony(queryClient, BEZ_GRANIC)).toBe(true);
    // Cudzy najemca i inne dziedziny analityki zostaja swieze.
    expect(uniewazniony(queryClient, CUDZY)).toBe(false);
    expect(uniewazniony(queryClient, STATUS)).toBe(false);
  });

  it("USUNIECIE uniewaznia analityke kuponow - skasowany kod znika tez z rankingu", async () => {
    zgoda();
    const { queryClient } = renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    posiej(queryClient);
    fireEvent.click(screen.getByRole("button", { name: "adminCoupons.deleteAction" }));

    await waitFor(() => expect(uniewazniony(queryClient, ZAKRES)).toBe(true));
    expect(uniewazniony(queryClient, BEZ_GRANIC)).toBe(true);
    expect(uniewazniony(queryClient, CUDZY)).toBe(false);
  });

  it("UTWORZENIE kuponu uniewaznia analityke kuponow - nowy kod staje w rankingu", async () => {
    zgoda();
    const { queryClient } = renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    posiej(queryClient);
    fireEvent.click(screen.getByRole("button", { name: /adminCoupons\.newCoupon/ }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("adminCoupons.code"), {
      target: { value: "NES-NOWY" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "adminCoupons.createCoupon" }));

    await waitFor(() => expect(uniewazniony(queryClient, ZAKRES)).toBe(true));
    expect(uniewazniony(queryClient, BEZ_GRANIC)).toBe(true);
    expect(uniewazniony(queryClient, CUDZY)).toBe(false);
  });

  it("ODMOWA zapisu NIE uniewaznia analityki - nic sie nie zmienilo", async () => {
    db().setResponse("b2b_coupons", (chain) =>
      chain.has("delete") ? fail("permission denied", "42501") : strona(chain, [kupon()]),
    );
    db().setResponse("access_plans", ok([]));
    db().setResponse("membership_tiers", ok([]));
    const { queryClient } = renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    posiej(queryClient);
    fireEvent.click(screen.getByRole("button", { name: "adminCoupons.deleteAction" }));

    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("permission denied"));
    expect(uniewazniony(queryClient, ZAKRES)).toBe(false);
    expect(uniewazniony(queryClient, BEZ_GRANIC)).toBe(false);
  });

  it("najemca NIEUSTALONY: zapis sie odbyl, wiec analityka i tak traci swiezosc", async () => {
    // Bez najemcy nie wiadomo, pod ktorym prefiksem lezy jego analityka -
    // uniewaznienie idzie wtedy po korzeniu analityki, nigdy nie jest pomijane.
    h.tenantId = null;
    zgoda();
    const { queryClient } = renderWithQueryClient(<CouponsListPage />);
    await screen.findByText("NES-B2B-10");
    posiej(queryClient);
    fireEvent.click(screen.getByRole("switch", { name: "adminCoupons.toggleActive" }));

    await waitFor(() => expect(uniewazniony(queryClient, ZAKRES)).toBe(true));
    expect(uniewazniony(queryClient, BEZ_GRANIC)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// DEFEKTY NAPRAWIONE (dawne `it.fails`).
// ---------------------------------------------------------------------------
describe("CouponsListPage - dawne defekty", () => {
  it("usuwanie kuponu idzie przez dialog aplikacji, nie przez `window.confirm`", async () => {
    // CO BYLO ZLE. Wiersz kuponu kasowal sie natywnym `confirm(...)`. Reszta
    // panelu administracyjnego - w tym oba panele reklam obok - uzywa
    // `confirmDialog` z `@/lib/appDialogs`.
    //
    // JAKIE TO BYLO RYZYKO. Natywne okno (a) blokuje CALA karte przegladarki,
    // (b) nie da sie go ostylowac ani przetlumaczyc poza tekstem tresci,
    // (c) czesc przegladarek pozwala uzytkownikowi ZABLOKOWAC kolejne takie
    // okna („nie pozwalaj tej stronie tworzyc wiecej okien dialogowych") -
    // a wtedy `confirm` zwraca `false` bez pytania i przycisk kasowania
    // przestawal dzialac bez zadnego komunikatu, (d) nie bylo oznaczone jako
    // destrukcyjne, wiec kasowanie kuponu wygladalo jak zwykle pytanie „OK?".
    //
    // JAK NAPRAWIONE. `askAndRemove()` czeka na `confirmDialog` z tytulem
    // `adminCoupons.deleteCoupon`, trescia niosaca KOD kuponu
    // (`adminCoupons.deleteCouponBody`), wariantem destrukcyjnym i etykieta
    // `adminCoupons.deleteConfirm`. Natywne `window.confirm` nie jest juz
    // wolane - tego pilnuje asercja nizej.
    await renderPage([kupon()]);
    await screen.findByText("NES-B2B-10");
    fireEvent.click(screen.getByRole("button", { name: "adminCoupons.deleteAction" }));
    await waitFor(() =>
      expect(
        db()
          .chainsFor("b2b_coupons")
          .some((c) => c.has("delete")),
      ).toBe(true),
    );
    expect(h.natywneConfirm).not.toHaveBeenCalled();
  });

  it("etykiety przyciskow wiersza sa PRZETLUMACZONE, nie surowe", async () => {
    // CO BYLO ZLE. Trzy sterowniki w wierszu mialy etykiety wpisane wprost:
    // `aria-label="Kopiuj"` (polski literal), `aria-label="toggle-active"`
    // i `aria-label="delete"` (angielskie nazwy techniczne).
    //
    // JAKIE TO BYLO RYZYKO. To sa JEDYNE nazwy tych kontrolek - kazda z nich to
    // sama ikona bez tekstu. Uzytkownik czytnika ekranu slyszal w wierszu
    // „toggle-active, przelacznik" i „delete, przycisk": nazwy z kodu, nie
    // z interfejsu, w innym jezyku niz reszta panelu. „delete" kasuje kupon
    // nieodwracalnie.
    //
    // JAK NAPRAWIONE. Klucze `adminCoupons.copyCode`, `adminCoupons.toggleActive`
    // i `adminCoupons.deleteAction` w PL i EN; pozostale przypadki w tym pliku
    // szukaja tych kontrolek juz po nazwach ze slownika.
    await renderPage([kupon()]);
    await screen.findByText("NES-B2B-10");
    expect(screen.queryByRole("button", { name: "delete" })).toBeNull();
  });

  it("puste pola tabeli uzywaja DYWIZU ASCII, nie pauzy", async () => {
    // CO BYLO ZLE. Kolumny „waznosc" i „plan" wstawialy „—" (U+2014) dla pustej
    // wartosci; konwencja repozytorium to dywiz ASCII. Ta sama tabela uzywala
    // dodatkowo „∞" dla braku daty koncowej.
    //
    // JAKIE TO BYLO RYZYKO. Poza rozjazdem z reszta panelu, byly to ZNAKI, a nie
    // klucze slownika - nie dalo sie ich zamienic na czytelne „bezterminowo"
    // w zadnym jezyku, a czytnik ekranu odczytuje pauze i symbol
    // nieskonczonosci roznie zaleznie od syntezatora.
    //
    // JAK NAPRAWIONE. Pusta wartosc to dywiz ASCII, a brak daty koncowej idzie
    // przez istniejacy klucz `adminCoupons.unlimited2` („bezterminowo" /
    // „unlimited") zamiast symbolu nieskonczonosci.
    await renderPage([kupon({ valid_from: null, valid_until: null, grants_tier_key: null })]);
    const cells = within(await wiersz("NES-B2B-10"));
    expect(cells.queryByText("—")).toBeNull();
  });
});
