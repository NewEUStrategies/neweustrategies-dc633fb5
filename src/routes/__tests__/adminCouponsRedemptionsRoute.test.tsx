// Trasa `/admin/coupons/redemptions` - zakładka REALIZACJE kuponów B2B.
// Do dziś: 0 z 8 funkcji, 0 instrukcji. W odróżnieniu od sąsiednich tras tego
// modułu ta NIE jest cienkim opakowaniem - niesie własny panel, więc testuje
// się ją jak panel: przez `renderRoute`, czyli razem ze sklejeniem adresu.
//
// PO CO TEN EKRAN MUSI BYĆ DOWIEDZIONY. To jedyne miejsce, w którym widać, co
// kupony B2B zrobiły z pieniędzmi: ile faktur obniżyły i ile z nich zostało.
// Cztery reguły, których złamania nie widać z zewnątrz:
//
//   1. JEDNA DEFINICJA PIENIĘDZY. Kafle pochodzą z `admin_coupon_money` - tego
//      samego źródła, co Analityka: opłacone, prawdziwe płatności, po rabacie
//      i po zwrotach. Dawniej ten ekran dodawał rezerwacje, za które nikt nie
//      zapłacił, więc „Przychód netto" miał dwie wartości.
//   2. ZAKRES DAT JEST CZĘŚCIĄ ODPOWIEDZI. Okno czasowe jedzie do bazy jako
//      `p_from`/`p_to`. Filtr, który nie dojeżdża do zapytania, daje raport
//      z innego okresu, niż pokazuje formularz - i nikt tego nie zauważy,
//      bo liczby wyglądają wiarygodnie.
//   3. KUPON NADAJĄCY PLAN MA DWA STANY. Rezerwacja (`state: reserved`) przy
//      kuponie z `grants_tier_key` to zamówienie NIEOPŁACONE. Zlanie obu
//      stanów w jeden znaczek to abonament uznany za nadany, którego klient
//      nie ma (albo odwrotnie - dopłata ścigana od kogoś, kto już zapłacił).
//   4. EKSPORT CSV IDZIE DO KSIĘGOWOŚCI. Nagłówek i kolejność kolumn są
//      kontraktem pliku; `discount` to rabat, `paid` to kwota zapłacona.
//      Plik obejmuje CAŁY okres, nie wczytaną stronę.
//
// GRANICE vs SĄSIEDZI. Atrapowane są WYŁĄCZNIE granice: klient Supabase
// (`rpc`), najemca, role, i18n
// i API obiektów URL przeglądarki (happy-dom go nie implementuje, a to jedyne
// miejsce, z którego da się odczytać wygenerowany plik). PRAWDZIWE biegną:
// atom `Stat`, `DatePickerField` i `couponMoneyQueries` (sąsiedzi z
// `@/components/admin/coupons/*`) oraz formater CSV. Same sumy mają dowód
// w pgTAP (`coupon_money_one_definition_test.sql`).
//
// ZERO SIECI. RODO: żadnych prawdziwych danych osobowych - identyfikatory
// użytkowników są syntetycznymi UUID-ami.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { axeViolations, summarize } from "@/test/axe";
import type { CouponRedemptionItem } from "@/components/admin/coupons/couponMoneyQueries";

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  lang: "pl",
  roles: ["admin"] as string[],
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: h.toastError } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ loading: false, roles: h.roles }) }));
vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => "tenant-kupony" }));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.lang),
);

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (name: string, args: unknown) => h.rpc(name, args) },
}));

import { renderRoute } from "@/test/routeHarness";
import { Route as RedemptionsRoute } from "@/routes/admin.coupons.redemptions";

const PATH = "/admin/coupons/redemptions";
const LISTA = "admin_coupon_redemptions";
const PIENIADZE = "admin_coupon_money";

/**
 * Dzień kalendarza używany w testach zakresu dat - ZAWSZE inny niż dzisiejszy.
 * Kalendarz otwiera się na bieżącym miesiącu, a domyślny zakres panelu sięga
 * DZIŚ: klik w dzisiejszy dzień KASUJE wybór, więc test przypięty na sztywno
 * do „15" przewracał się dokładnie 15. dnia miesiąca.
 */
const DZIEN: string = new Date().getDate() === 15 ? "14" : "15";

/** Blob-y oddane przeglądarce - z nich czytamy treść wyeksportowanego pliku. */
const pobraneBloby: Blob[] = [];
const zwolnioneUrl: string[] = [];
let numerTestu = 0;
const adresBloba = (numer: number) => `blob:test/${numerTestu}-${numer}`;

/** Opłacona realizacja: 100,00 PLN przed rabatem, 20,00 rabatu, 80,00 zapłacone. */
function realizacja(over: Partial<CouponRedemptionItem> = {}): CouponRedemptionItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    coupon_id: "22222222-2222-4222-8222-222222222222",
    user_id: "33333333-3333-4333-8333-333333333333",
    order_id: "44444444-4444-4444-8444-444444444444",
    created_at: "2026-08-20T10:00:00.000Z",
    effects_applied_at: null,
    code: "NES-AAA111",
    name: "Partner A",
    grants_tier_key: null,
    currency: "PLN",
    state: "paid",
    original_minor: 10_000,
    discount_minor: 2_000,
    refunds_minor: 0,
    net_minor: 8_000,
    ...over,
  };
}

interface Kwota {
  currency: string;
  net_minor: number;
  discount_minor: number;
  refunds_minor?: number;
}

function pieniadze(kwoty: Kwota[] = [], reserved = 0) {
  return {
    issued: 1,
    issued_converted: 1,
    paid: kwoty.length,
    reserved,
    currencies: kwoty.map((k) => ({
      paid: 1,
      reserved: 0,
      reserved_minor: 0,
      refunds_minor: 0,
      ...k,
    })),
  };
}

const PLN_80 = pieniadze([{ currency: "PLN", net_minor: 8_000, discount_minor: 2_000 }]);

interface ArgumentyListy {
  p_from: string | null;
  p_to: string | null;
  p_limit: number;
  p_offset: number;
}

/** Baza: lista oddaje żądaną stronę, kafle osobne sumy; `null` = odmowa. */
function zBazy(rows: CouponRedemptionItem[] | null, kwoty: unknown = PLN_80): void {
  h.rpc.mockImplementation((name: string, args: ArgumentyListy) => {
    const odmowa = { data: null, error: new Error("test: odmowa") };
    if (name === PIENIADZE) {
      return Promise.resolve(kwoty === null ? odmowa : { data: kwoty, error: null });
    }
    if (name !== LISTA || rows === null) return Promise.resolve(odmowa);
    return Promise.resolve({
      data: {
        total: rows.length,
        rows: rows.slice(args.p_offset, args.p_offset + args.p_limit),
      },
      error: null,
    });
  });
}

/** Argumenty kolejnych pytań o listę realizacji. */
function pytania(): ArgumentyListy[] {
  return h.rpc.mock.calls.filter(([name]) => name === LISTA).map(([, args]) => args);
}

async function zamontuj() {
  return renderRoute({ route: RedemptionsRoute, path: PATH, initialEntry: PATH });
}

/** Kafel liczby (`Stat`) po widocznej etykiecie - zwraca całą zawartość karty. */
function kafel(etykieta: string): HTMLElement {
  const label = screen.getByText(etykieta);
  const karta = label.parentElement;
  if (!karta) throw new Error(`test: kafel "${etykieta}" nie ma zawartości`);
  return karta;
}

/** Przycisk pola daty (`DatePickerField`) po widocznej etykiecie pola. */
function poleDaty(etykieta: string): HTMLElement {
  const label = screen.getByText(etykieta);
  const przycisk = label.parentElement?.querySelector("button");
  if (!przycisk) throw new Error(`test: pole daty "${etykieta}" nie ma przycisku`);
  return przycisk;
}

/**
 * Klika w dzień kalendarza i czeka, aż panel POŚLE nowe zapytanie do bazy.
 *
 * Klikamy w pętli, bo warstwa Radiksa PRZEMONTOWUJE kalendarz przy kolejnych
 * renderach panelu: uchwyt złapany raz bywa już odpięty od dokumentu w chwili
 * kliknięcia, a klik w odpięty węzeł jest bezgłośny. Dowodem jest więc dopiero
 * NOWE zapytanie, a nie samo zdarzenie myszy.
 */
async function klikDzien(dzien: string, poprzednieZapytania: number): Promise<void> {
  await screen.findByRole("gridcell", { name: dzien });
  await waitFor(() => {
    const komorka = screen.getByRole("gridcell", { name: dzien });
    fireEvent.click(komorka.querySelector("button") ?? komorka);
    expect(pytania().length).toBeGreaterThan(poprzednieZapytania);
  });
}

function granica(pole: "p_from" | "p_to"): Date {
  const wartosc = pytania().at(-1)?.[pole];
  if (!wartosc) throw new Error(`test: zapytanie nie zawęża okresu polem \`${pole}\``);
  return new Date(wartosc);
}

beforeEach(() => {
  h.rpc.mockReset();
  h.toastError.mockReset();
  h.lang = "pl";
  h.roles = ["admin"];
  pobraneBloby.length = 0;
  zwolnioneUrl.length = 0;
  numerTestu += 1;
  // happy-dom nie implementuje API obiektów URL. To granica przeglądarki,
  // a zarazem jedyne miejsce, z którego da się odczytać wygenerowany plik.
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: (blob: Blob) => {
      pobraneBloby.push(blob);
      return adresBloba(pobraneBloby.length);
    },
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: (url: string) => {
      zwolnioneUrl.push(url);
    },
  });
});

describe("trasa /admin/coupons/redemptions - sklejenie i stany listy", () => {
  it("montuje się POD SWOIM ADRESEM i odpytuje rejestr realizacji", async () => {
    zBazy([]);
    const view = await zamontuj();
    expect(view.currentPath()).toBe(PATH);
    expect(screen.getByText("Historia realizacji")).toBeInTheDocument();
    await waitFor(() => expect(pytania().length).toBe(1));
    cleanup();
  });

  it("PUSTY zakres mówi wprost, że nie ma realizacji", async () => {
    zBazy([]);
    await zamontuj();
    expect(await screen.findByText("Brak realizacji w zakresie.")).toBeInTheDocument();
    cleanup();
  });

  it("WIERSZ pokazuje kod, nazwę kuponu i skrócony identyfikator użytkownika", async () => {
    // Pełny identyfikator w tabeli byłby nieczytelny; skrót do ośmiu znaków
    // wystarcza do zestawienia wiersza z zamówieniem.
    zBazy([realizacja()]);
    await zamontuj();
    expect(await screen.findByText("NES-AAA111")).toBeInTheDocument();
    expect(screen.getByText("Partner A")).toBeInTheDocument();
    expect(screen.getByText("33333333")).toBeInTheDocument();
    cleanup();
  });

  it("BRAK dołączonego kuponu nie wywraca wiersza - pokazuje kreskę", async () => {
    // Realizacja osierocona (kupon skasowany) nadal jest zdarzeniem
    // finansowym i musi być widoczna w rejestrze.
    zBazy([realizacja({ code: null, name: null, user_id: null })]);
    await zamontuj();
    await waitFor(() => expect(screen.getAllByText("-").length).toBeGreaterThan(0));
    expect(screen.queryByText("Brak realizacji w zakresie.")).toBeNull();
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - pieniądze", () => {
  it("kolumny liczą PRZED rabatem, RABAT i ZAPŁACONO - a nie rabat jako przychód", async () => {
    // 100,00 - 20,00 = 80,00. Zamiana rabatu z zapłatą żyła już raz w bazie.
    zBazy([realizacja()]);
    await zamontuj();
    // Zawężenie do WIERSZA jest konieczne, odkąd kafle też podają walutę:
    // przy jednej realizacji kafel „Przychód netto" niesie tę samą kwotę co
    // kolumna „Zapłacono", a ten przypadek dowodzi kolumn, nie kafli.
    const wiersz = (await screen.findByText("NES-AAA111")).closest("tr") as HTMLElement;
    expect(within(wiersz).getByText("100.00 PLN")).toBeInTheDocument();
    expect(within(wiersz).getByText("-20.00 PLN")).toBeInTheDocument();
    expect(within(wiersz).getByText("80.00 PLN")).toBeInTheDocument();
    cleanup();
  });

  it("kafle pochodzą z podsumowania bazy, a nie z wierszy na ekranie", async () => {
    // Lista ma opłaconą realizację i rezerwację na 250 zł; dawny kafel dodałby
    // obie. Zwrot 30 zł pomniejsza przychód i jest nazwany pod kaflami.
    zBazy(
      [
        realizacja(),
        realizacja({
          id: "55555555-5555-4555-8555-555555555555",
          code: "NES-BBB222",
          state: "reserved",
          original_minor: 30_000,
          discount_minor: 5_000,
          net_minor: 0,
        }),
      ],
      pieniadze(
        [{ currency: "PLN", net_minor: 5_000, discount_minor: 2_000, refunds_minor: 3_000 }],
        1,
      ),
    );
    await zamontuj();
    await screen.findByText("NES-AAA111");
    expect(within(kafel("Realizacje")).getByText("2")).toBeInTheDocument();
    expect(within(kafel("Przychód netto")).getByText("50.00 PLN")).toBeInTheDocument();
    expect(within(kafel("Rabat udzielony")).getByText("20.00 PLN")).toBeInTheDocument();
    expect(within(kafel("adminCoupons.money.reserved")).getByText("1")).toBeInTheDocument();
    expect(
      screen.getByText(/adminCoupons\.money\.refunds\(amounts=30\.00 PLN\)/),
    ).toBeInTheDocument();
    cleanup();
  });

  it("REZERWACJA ma własną etykietę i nie udaje zapłaty; zwrot ma własną kolumnę", async () => {
    zBazy([
      realizacja({ refunds_minor: 3_000, net_minor: 5_000 }),
      realizacja({
        id: "55555555-5555-4555-8555-555555555555",
        code: "NES-BBB222",
        state: "reserved",
        net_minor: 0,
      }),
    ]);
    await zamontuj();
    const oplacona = within((await screen.findByText("NES-AAA111")).closest("tr") as HTMLElement);
    expect(oplacona.getByText("adminCoupons.money.states.paid")).toBeInTheDocument();
    expect(oplacona.getByText("80.00 PLN")).toBeInTheDocument();
    expect(oplacona.getByText("-30.00 PLN")).toBeInTheDocument();
    const rezerwacja = within(screen.getByText("NES-BBB222").closest("tr") as HTMLElement);
    expect(rezerwacja.getByText("adminCoupons.money.states.reserved")).toBeInTheDocument();
    expect(rezerwacja.queryByText("80.00 PLN")).toBeNull();
    cleanup();
  });

  it("REDAKTOR widzi listę i adnotację, a o kwoty nie pyta", async () => {
    h.roles = ["editor"];
    zBazy([realizacja()]);
    await zamontuj();
    expect(await screen.findByText("NES-AAA111")).toBeInTheDocument();
    expect(screen.getByText("adminCoupons.analytics.adminOnly")).toBeInTheDocument();
    expect(within(kafel("Przychód netto")).getByText("-")).toBeInTheDocument();
    expect(h.rpc.mock.calls.some(([name]) => name === PIENIADZE)).toBe(false);
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - kupon nadający plan", () => {
  it("PO opłaceniu wiersz melduje nadanie planu", async () => {
    zBazy([
      realizacja({
        code: "NES-VIP",
        grants_tier_key: "premium",
        effects_applied_at: "2026-08-20T10:05:00.000Z",
      }),
    ]);
    await zamontuj();
    expect(await screen.findByText("premium")).toBeInTheDocument();
    expect(screen.getByText("nadano")).toBeInTheDocument();
    expect(screen.queryByText("czeka na płatność")).toBeNull();
    cleanup();
  });

  it("BEZ opłacenia ten sam kupon czeka na płatność - to nie jest ten sam stan", async () => {
    zBazy([
      realizacja({
        code: "NES-VIP",
        grants_tier_key: "premium",
        state: "reserved",
      }),
    ]);
    await zamontuj();
    expect(await screen.findByText("czeka na płatność")).toBeInTheDocument();
    expect(screen.queryByText("nadano")).toBeNull();
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - zakres dat", () => {
  it("domyślne okno to OSTATNIE 30 DNI PEŁNYMI DOBAMI i jedzie do bazy jako `p_from`/`p_to`", async () => {
    // ZMIANA ŚWIADOMA (S1, AGENTS: lokalne daty bez przesunięć doby). Dawniej
    // oba końce niosły bieżącą godzinę: „od" zaczynał się w połowie doby
    // sprzed 30 dni, a wybrany w kalendarzu „do" kończył się o północy -
    // cała ostatnia doba wypadała z sum. Teraz: od północy 30 dni temu do
    // 23:59:59.999 dziś, w strefie przeglądarki.
    zBazy([]);
    await zamontuj();
    await waitFor(() => expect(pytania().length).toBe(1));
    const od = granica("p_from");
    const doDaty = granica("p_to");
    const oczekiwanyStart = new Date();
    oczekiwanyStart.setHours(0, 0, 0, 0);
    oczekiwanyStart.setDate(oczekiwanyStart.getDate() - 30);
    expect(od.getTime()).toBe(oczekiwanyStart.getTime());
    const koniecDzis = new Date();
    koniecDzis.setHours(23, 59, 59, 999);
    expect(doDaty.getTime()).toBe(koniecDzis.getTime());
    cleanup();
  });

  it("rejestr czyta się STRONAMI, a licznik mówi o całym okresie", async () => {
    zBazy(
      Array.from({ length: 120 }, (_, i) => realizacja({ id: `r-${i}`, code: `NES-${i}-KOD` })),
    );
    await zamontuj();
    await screen.findByText("NES-0-KOD");
    expect(pytania()[0]).toMatchObject({ p_limit: 50, p_offset: 0 });
    expect(within(kafel("Realizacje")).getByText("120")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "admin.pagination.next" }));
    expect(await screen.findByText("NES-50-KOD")).toBeInTheDocument();
    expect(pytania().at(-1)).toMatchObject({ p_limit: 50, p_offset: 50 });
    cleanup();
  });

  it("wybrana data DO obejmuje CAŁĄ dobę - nie kończy się o północy", async () => {
    zBazy([]);
    await zamontuj();
    await waitFor(() => expect(pytania().length).toBe(1));
    fireEvent.click(poleDaty("Do"));
    await klikDzien(DZIEN, 1);
    const doDaty = granica("p_to");
    expect(doDaty.getDate()).toBe(Number(DZIEN));
    expect([doDaty.getHours(), doDaty.getMinutes(), doDaty.getSeconds()]).toEqual([23, 59, 59]);
    cleanup();
  });

  it("zmiana daty OD wysyła NOWE zapytanie z nowym początkiem zakresu", async () => {
    // To jest cały sens filtra: bez ponownego odczytu z nowym `gte` panel
    // pokazywałby liczby z poprzedniego okna pod nowym opisem zakresu.
    zBazy([]);
    await zamontuj();
    await waitFor(() => expect(pytania().length).toBe(1));
    fireEvent.click(poleDaty("Od"));
    await screen.findByRole("gridcell", { name: DZIEN });
    // Kalendarz w warstwie Radiksa PRZEMONTOWUJE się przy kolejnych renderach
    // panelu, więc uchwyt do komórki złapany raz bywa już odpięty od dokumentu
    // w chwili kliknięcia (klik w odpięty węzeł jest bezgłośny). Dlatego
    // komórkę wyszukujemy i klikamy WEWNĄTRZ pętli oczekiwania - dowodem jest
    // dopiero NOWE zapytanie do bazy.
    await waitFor(() => {
      const komorka = screen.getByRole("gridcell", { name: DZIEN });
      fireEvent.click(komorka.querySelector("button") ?? komorka);
      expect(pytania().length).toBeGreaterThan(1);
    });
    expect(granica("p_from").getDate()).toBe(Number(DZIEN));
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - zakres otwarty i puste dane", () => {
  it("WYCZYSZCZENIE daty OD zdejmuje dolne ograniczenie z zapytania", async () => {
    // Ponowne kliknięcie zaznaczonego dnia kasuje wybór - i to jest jedyna
    // droga do zapytania o CAŁĄ historię realizacji. Panel musi wtedy wysłać
    // zapytanie BEZ `p_from`, a nie z ograniczeniem sprzed czyszczenia.
    // Wybieramy dzień z BIEŻĄCEGO miesiąca (kalendarz otwiera się właśnie na
    // nim), żeby test nie zależał od dzisiejszej daty.
    zBazy([]);
    await zamontuj();
    await waitFor(() => expect(pytania().length).toBe(1));
    fireEvent.click(poleDaty("Od"));
    await klikDzien(DZIEN, 1);
    await klikDzien(DZIEN, pytania().length);
    expect(pytania().at(-1)?.p_from).toBeNull();
    // Górna granica zostaje - czyszczenie jednego pola nie może po cichu
    // rozszerzyć zakresu w drugą stronę.
    expect(pytania().at(-1)?.p_to).not.toBeNull();
    cleanup();
  });

  it("WYCZYSZCZENIE daty DO otwiera zakres w górę", async () => {
    // Symetria do poprzedniego przypadku i osobna gałąź w kodzie: puste pole
    // „Do" ma zdjąć ograniczenie GÓRNE, zostawiając dolne nietknięte. Wersja,
    // która przy okazji gubi `p_from`, pokazałaby całą historię pod opisem
    // wybranego okna.
    zBazy([]);
    await zamontuj();
    await waitFor(() => expect(pytania().length).toBe(1));
    fireEvent.click(poleDaty("Do"));
    await klikDzien(DZIEN, 1);
    await klikDzien(DZIEN, pytania().length);
    expect(pytania().at(-1)?.p_to).toBeNull();
    expect(pytania().at(-1)?.p_from).not.toBeNull();
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - eksport księgowy", () => {
  async function eksportuj(): Promise<string> {
    zBazy([realizacja()]);
    await zamontuj();
    await screen.findByText("NES-AAA111");
    fireEvent.click(screen.getByRole("button", { name: /Eksport CSV/ }));
    await waitFor(() => expect(pobraneBloby).toHaveLength(1));
    return pobraneBloby[0].text();
  }

  it("plik ma nagłówek nazywający kolumny PO ZNACZENIU", async () => {
    // „applied" w nagłówku sugerowało kwotę zapłaconą i utrwalało inwersję
    // rabatu w każdym wyeksportowanym arkuszu księgowym.
    const csv = await eksportuj();
    // Znacznik UTF-8 na początku - bez niego Excel psuje polskie znaki.
    expect(csv.split("\n")[0]).toBe(
      "\ufeffdate,code,user_id,order_id,original,discount,paid,currency,refunded,net,state",
    );
    cleanup();
  });

  it("wiersz pliku niesie kwotę przed rabatem, rabat I kwotę zapłaconą", async () => {
    const csv = await eksportuj();
    const wiersz = csv.split("\n")[1];
    expect(wiersz).toContain("NES-AAA111");
    expect(wiersz.endsWith("100,20,80,PLN,0,80,paid")).toBe(true);
    cleanup();
  });

  it("wiersz BEZ kuponu, użytkownika i zamówienia zostawia kolumny PUSTE", async () => {
    // Puste pole ma zostać puste, a nie zniknąć - inaczej wszystkie kolumny
    // po nim przesuwają się o jedną i arkusz księgowy czyta walutę jako plan.
    zBazy([realizacja({ code: null, user_id: null, order_id: null })]);
    await zamontuj();
    // Eksport składa plik z tego, co panel MA w ręku - czekamy na wiersz,
    // nie na samo zapytanie.
    await screen.findByText("100.00 PLN");
    fireEvent.click(screen.getByRole("button", { name: /Eksport CSV/ }));
    await waitFor(() => expect(pobraneBloby).toHaveLength(1));
    const wiersz = (await pobraneBloby[0].text()).split("\n")[1];
    expect(wiersz.split(",")).toHaveLength(11);
    expect(wiersz).toContain(",,,");
    cleanup();
  });

  it("plik obejmuje CAŁY okres, choć na ekranie jest jedna strona", async () => {
    zBazy(Array.from({ length: 2300 }, (_, i) => realizacja({ id: `r-${i}`, code: `NES-${i}` })));
    await zamontuj();
    await screen.findByText("NES-0");
    fireEvent.click(screen.getByRole("button", { name: /Eksport CSV/ }));
    await waitFor(() => expect(pobraneBloby).toHaveLength(1));
    const linie = (await pobraneBloby[0].text()).split("\n");
    expect(linie).toHaveLength(2301);
    expect(linie.at(-1)).toContain("NES-2299");
    cleanup();
  });

  it("kod wyglądający jak FORMUŁA nie wykona się w arkuszu", async () => {
    zBazy([realizacja({ code: '=HYPERLINK("http://x")' })]);
    await zamontuj();
    await screen.findByText('=HYPERLINK("http://x")');
    fireEvent.click(screen.getByRole("button", { name: /Eksport CSV/ }));
    await waitFor(() => expect(pobraneBloby).toHaveLength(1));
    const wiersz = (await pobraneBloby[0].text()).split("\n")[1];
    expect(wiersz).toContain(`"'=HYPERLINK(""http://x"")"`);
    cleanup();
  });

  it("ODMOWA w trakcie eksportu kończy się komunikatem, nie krótszym plikiem", async () => {
    zBazy([realizacja()]);
    await zamontuj();
    await screen.findByText("NES-AAA111");
    zBazy(null);
    fireEvent.click(screen.getByRole("button", { name: /Eksport CSV/ }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("test: odmowa"));
    expect(pobraneBloby).toHaveLength(0);
    cleanup();
  });

  it("zwalnia adres obiektu po pobraniu - inaczej blob zostaje w pamięci karty", async () => {
    await eksportuj();
    // Zwolnienie idzie po sekundzie (`downloadBlob`), więc liczy się adres TEGO testu.
    await waitFor(() => expect(zwolnioneUrl).toContain(adresBloba(1)), { timeout: 2000 });
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - język i dostępność", () => {
  it("wersja angielska opisuje kafle i pustą listę po angielsku", async () => {
    h.lang = "en";
    zBazy([]);
    await zamontuj();
    expect(await screen.findByText("No redemptions in range.")).toBeInTheDocument();
    expect(screen.getByText("Net revenue")).toBeInTheDocument();
    expect(screen.getByText("Discount granted")).toBeInTheDocument();
    cleanup();
  });

  it("panel z wierszami nie ma naruszeń dostępności", async () => {
    zBazy([realizacja()]);
    const view = await zamontuj();
    await screen.findByText("NES-AAA111");
    const naruszenia = await axeViolations(view.container);
    expect(summarize(naruszenia)).toBe("");
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - DEFEKTY (naprawione)", () => {
  it("BŁĄD ODCZYTU nie wygląda już jak pusty zakres", async () => {
    // CO BYŁO ZŁE. `useQuery` w tej trasie nie miał ŻADNEJ gałęzi błędu:
    // `rows = q.data ?? []`, a render pytał tylko o `q.isLoading` i o długość
    // listy. Odmowa RLS, padnięty PostgREST i zerwana sieć dawały więc ten sam
    // ekran co poprawny odczyt pustego okna: napis „Brak realizacji
    // w zakresie." i kafle 0 / 0.00 / 0.00.
    //
    // DLACZEGO TO BYŁO RYZYKO. To ekran rozliczeniowy. Administrator, który
    // zobaczył „brak realizacji", wyciągał wniosek O PIENIĄDZACH: że w danym
    // okresie nikt nie użył kuponów - i tak raportował. Cichy błąd odczytu
    // zamieniał awarię uprawnień w fałszywy fakt księgowy, a eksport CSV
    // zrobiony z tego samego stanu utrwalał go w arkuszu.
    //
    // JAK NAPRAWIONE. Trasa czyta `q.isError` i wtedy: (1) pokazuje komunikat
    // `role="alert"` ze słownika `adminCoupons.loadError.*` - ten sam kształt
    // i te same klucze co zakładka Analityki, (2) stawia w kaflach KRESKI
    // zamiast zer (zero jest twierdzeniem o pieniądzach), (3) BLOKUJE eksport
    // CSV, żeby nie dało się pobrać pustego „kompletu", (4) w miejscu listy
    // mówi o niedostępności danych, a nie o braku realizacji.
    zBazy(null, null);
    await zamontuj();
    // Awaria MA własny komunikat - i nie udaje pustego zakresu.
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Brak realizacji w zakresie.")).toBeNull();
    // Kafle nie meldują zer, których nikt nie policzył.
    expect(within(kafel("Przychód netto")).getByText("-")).toBeInTheDocument();
    expect(within(kafel("Realizacje")).getByText("-")).toBeInTheDocument();
    // Eksport księgowy ze stanu błędu jest zablokowany.
    expect(screen.getByRole("button", { name: /Eksport CSV/ })).toBeDisabled();
    cleanup();
  });

  it("kafle rozbijają RÓŻNE WALUTY zamiast sumować je w jedną liczbę", async () => {
    // CO BYŁO ZŁE. Kafel dodawał grosze złotych do centów euro („120.00"),
    // a tabela pod nim podaje walutę przy każdym wierszu - czytał się więc jak
    // podsumowanie tych samych kwot.
    zBazy(
      [realizacja()],
      pieniadze([
        { currency: "PLN", net_minor: 8_000, discount_minor: 2_000 },
        { currency: "EUR", net_minor: 4_000, discount_minor: 1_000 },
      ]),
    );
    await zamontuj();
    await screen.findByText("NES-AAA111");
    // 80,00 PLN i 40,00 EUR stoją OSOBNO, każde ze swoją walutą - żadnej
    // liczby „120.00", która nie jest kwotą w żadnej walucie.
    const przychod = kafel("Przychód netto");
    expect(przychod.textContent ?? "").toContain("80.00 PLN");
    expect(przychod.textContent ?? "").toContain("40.00 EUR");
    expect(przychod.textContent ?? "").not.toContain("120.00");
    // Kwota w kaflu niesie walutę, tak jak w tabeli.
    expect(przychod.textContent ?? "").toMatch(/PLN|EUR/);
    cleanup();
  });
});

describe("trasa /admin/coupons/redemptions - S1 (nagłówek sekcji)", () => {
  it("ma SEKCYJNY tytuł karty i jest wyłączona z indeksu (D14)", async () => {
    zBazy([]);
    const view = await zamontuj();
    expect(view.meta()).toContainEqual({ title: "Realizacje kuponów | New European Strategies" });
    expect(view.meta()).toContainEqual({ name: "robots", content: "noindex, nofollow" });
    cleanup();
  });
});
