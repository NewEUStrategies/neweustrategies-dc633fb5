// Odczyt zamówień płatniczych dla panelu admina - 0 z 7 funkcji pokrytych
// do 18.08.2026.
//
// Ten moduł czyta świadomie przez klienta ZALOGOWANEGO ADMINA (RLS), nie przez
// rolę serwisową: panel nie może zobaczyć więcej, niż baza przyzna adminowi.
// Testy pilnują tego kontraktu razem z regułą, o którą cały panel istnieje:
//
//   ZAMÓWIENIE „WISZĄCE" = `pending`/`processing` BEZ identyfikatora sesji
//   u operatora. To ono sygnalizuje przerwaną ścieżkę checkoutu - klient
//   kliknął „kup", a sesja nigdy nie powstała albo nie została powiązana.
//   Zamówienie oczekujące Z sesją jest normalne (klient jeszcze płaci).
import { describe, expect, it, beforeEach } from "vitest";

import {
  ok,
  supabaseFromStub,
  type RecordedChain,
  type SupabaseFromStub,
} from "@/test/supabaseChain";
import { loadPaymentOrders } from "@/lib/billing/paymentOrders.server";

/** Wiersz `payment_orders` w kształcie, jaki czyta ten moduł. */
function orderRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "order-1",
    created_at: "2026-08-18T10:00:00.000Z",
    paid_at: "2026-08-18T10:01:00.000Z",
    status: "paid",
    kind: "subscription",
    provider: "stripe",
    environment: "sandbox",
    provider_session_id: "cs_test_1",
    amount_cents: 4900,
    refunded_amount_cents: 0,
    currency: "PLN",
    plan_id: "plan-1",
    user_id: "user-me",
    receipt_email: "syntetyczny@example.test",
    ...overrides,
  };
}

let chain: SupabaseFromStub;

/** Klient w kształcie, jakiego oczekuje `loadPaymentOrders`. */
const client = () => ({ from: (table: string) => chain.from(table) }) as never;

const load = (status: Parameters<typeof loadPaymentOrders>[1]["status"] = "all", limit = 200) =>
  loadPaymentOrders(client(), { status, limit });

/** Zapytanie o listę (pierwsze) i licznik zamówień wiszących (`head`, drugie). */
const listQuery = (): RecordedChain => chain.chainsFor("payment_orders")[0]!;
const stuckQuery = (): RecordedChain => chain.chainsFor("payment_orders")[1]!;

/** Baza z `total` wierszami po filtrze, z których strona oddaje `rows`. */
function setOrders(rows: Record<string, unknown>[], total = rows.length, stuck = 0): void {
  chain.setResponse("payment_orders", (query: RecordedChain) =>
    query.has("range")
      ? { data: rows, error: null, count: total }
      : { data: null, error: null, count: stuck },
  );
}

beforeEach(() => {
  chain = supabaseFromStub();
  setOrders([orderRecord()]);
  chain.setResponse("access_plans", ok([]));
});

describe("loadPaymentOrders - kontrakt zapytania", () => {
  it("czyta stronę od najnowszych, w kolejności bez remisów i z licznikiem całości", async () => {
    // Do 24.12.2026 lista kończyła się na 200 wierszach i nie mówiła, że w bazie
    // jest ich ponad 1400. Sama data nie wystarcza: przy remisie strony gubią
    // i powtarzają wiersze.
    await loadPaymentOrders(client(), { status: "all", limit: 50, offset: 100 });

    const orders = listQuery().calls.filter((call) => call.method === "order");
    expect(orders.map((call) => call.args)).toEqual([["created_at", { ascending: false }], ["id"]]);
    expect(listQuery().argsOf("range")).toEqual([100, 149]);
    expect(listQuery().argsOf("select")?.[1]).toEqual({ count: "exact" });
  });

  it("filtr „all” NIE zawęża zapytania po statusie", async () => {
    await load("all");

    expect(listQuery().has("eq")).toBe(false);
    expect(listQuery().has("select")).toBe(true);
  });

  it("wybrany status zawęża zapytanie po stronie bazy, nie w pamięci", async () => {
    await load("failed");

    expect(listQuery().argsOf("eq")).toEqual(["status", "failed"]);
  });

  // Tabela trzyma piaskownicę i produkcję w jednej kolumnie NOT NULL. Zawężenie
  // musi pójść DO BAZY, przed wycięciem strony - filtr w pamięci zostawiał
  // okno zapełnione zamówieniami testowymi.
  it("środowisko zawęża zapytanie W BAZIE, razem ze statusem i przed odczytem", async () => {
    await loadPaymentOrders(client(), { status: "paid", limit: 200, environment: "live" });

    const filters = listQuery()
      .calls.filter((call) => call.method === "eq")
      .map((call) => call.args);
    expect(filters).toEqual([
      ["status", "paid"],
      ["environment", "live"],
    ]);
    expect(listQuery().argsOf("range")).toEqual([0, 199]);
  });

  it("BŁĄD ODCZYTU jest zgłaszany, nie zamieniany na pustą listę", async () => {
    chain.setResponse("payment_orders", {
      data: null,
      error: Object.assign(new Error("permission denied"), { name: "PostgrestError" }),
    });

    await expect(load()).rejects.toThrow("permission denied");
  });

  it("brak zamówień daje puste wiersze i zerowe podsumowanie", async () => {
    setOrders([]);

    const result = await load();

    expect(result.rows).toEqual([]);
    expect(result.summary).toEqual({ total: 0, stuck: 0 });
  });

  it("brak planów w zamówieniach nie generuje zapytania o plany", async () => {
    setOrders([orderRecord({ plan_id: null })]);

    await load();

    expect(chain.chainsFor("access_plans")).toHaveLength(0);
  });

  it("plany są dociągane JEDNYM zapytaniem po unikalnych identyfikatorach", async () => {
    setOrders([
      orderRecord({ id: "o1", plan_id: "plan-1" }),
      orderRecord({ id: "o2", plan_id: "plan-1" }),
      orderRecord({ id: "o3", plan_id: "plan-2" }),
    ]);

    await load();

    expect(chain.chainsFor("access_plans")).toHaveLength(1);
    expect(chain.lastChain("access_plans")!.argsOf("in")).toEqual(["id", ["plan-1", "plan-2"]]);
  });
});

describe("loadPaymentOrders - odwzorowanie wiersza", () => {
  it("przepisuje pola zamówienia na kształt czytelny dla panelu", async () => {
    const result = await load();

    expect(result.rows[0]).toMatchObject({
      id: "order-1",
      createdAt: "2026-08-18T10:00:00.000Z",
      status: "paid",
      amountCents: 4900,
      currency: "PLN",
      sessionId: "cs_test_1",
      buyerEmail: "syntetyczny@example.test",
    });
    expect(result.rows).toHaveLength(1);
  });

  it("dostawca i środowisko przechodzą z wiersza bez podmian", async () => {
    // `provider` i `environment` są w bazie NOT NULL - dawna zapasowa kreska
    // dla „braku dostawcy" była martwą gałęzią na stan, którego baza nie dopuszcza.
    setOrders([orderRecord({ provider: "stripe", environment: "live" })]);

    const result = await load();

    expect(result.rows[0]).toMatchObject({ provider: "stripe", environment: "live" });
  });

  it("brak sesji u operatora jest zachowany jako `null` (to sygnał, nie brak danych)", async () => {
    setOrders([orderRecord({ provider_session_id: null })]);

    const result = await load();

    expect(result.rows[0].sessionId).toBeNull();
    expect(result.rows[0].id).toBe("order-1");
  });

  it("zamówienie bez planu nie dostaje nazwy planu", async () => {
    setOrders([orderRecord({ plan_id: null })]);

    const result = await load();

    expect(result.rows[0].planId).toBeNull();
    expect(result.rows[0].planNamePl).toBeNull();
  });
});

describe("loadPaymentOrders - zwrot", () => {
  it("częściowy zwrot jest widoczny przy statusie `paid`", async () => {
    setOrders([orderRecord({ amount_cents: 10_000, refunded_amount_cents: 2_500 })]);

    const result = await load();

    expect(result.rows[0]).toMatchObject({
      status: "paid",
      amountCents: 10_000,
      refundedCents: 2_500,
    });
  });
});

describe("loadPaymentOrders - PODSUMOWANIE i zamówienia wiszące", () => {
  it("liczniki są z CAŁEJ tabeli, nie z wczytanej strony", async () => {
    setOrders([orderRecord()], 1_420, 37);

    const result = await load();

    expect(result.rows).toHaveLength(1);
    expect(result.summary).toEqual({ total: 1_420, stuck: 37 });
  });

  it("wiszące = `pending`/`processing` BEZ sesji, w wybranym środowisku i mimo filtra statusu", async () => {
    // `failed` bez sesji jest po prostu nieudane, `paid` - dowiezione webhookiem,
    // a `pending` Z sesją znaczy, że klient właśnie płaci.
    await loadPaymentOrders(client(), { status: "paid", limit: 50, environment: "live" });

    expect(stuckQuery().argsOf("select")).toEqual(["id", { count: "exact", head: true }]);
    expect(stuckQuery().argsOf("in")).toEqual(["status", ["pending", "processing"]]);
    expect(stuckQuery().argsOf("is")).toEqual(["provider_session_id", null]);
    expect(stuckQuery().argsOf("eq")).toEqual(["environment", "live"]);
  });

  it("BŁĄD LICZNIKA wiszących jest zgłaszany - brak ostrzeżenia nie może znaczyć „nie wiemy”", async () => {
    chain.setResponse("payment_orders", (query: RecordedChain) =>
      query.has("range")
        ? { data: [], error: null, count: 0 }
        : { data: null, error: Object.assign(new Error("timeout"), { name: "PostgrestError" }) },
    );

    await expect(load()).rejects.toThrow("timeout");
  });
});

describe("loadPaymentOrders - NAZWA PLANU (bramka po defekcie)", () => {
  // DEFEKT NAPRAWIONY 19.08.2026. Zapytanie o nazwy planów pytało o kolumnę
  // `access_plans.name`, której w tej tabeli NIE MA (są `name_pl` i `name_en`),
  // a błąd zapytania był odrzucany bez sprawdzenia (`const { data: plans } =`).
  // Skutek: mapa nazw zostawała pusta, `planName` był ZAWSZE `null`, a panel
  // administratora pokazywał w kolumnie „pozycja" wyłącznie ogólne „Subskrypcja"
  // dla każdego zamówienia - niezależnie od kupionego planu. Cicho, bez śladu
  // w logach, przy 200 wierszach na ekran.
  //
  // Te testy są bramką: gdyby ktoś wrócił do nieistniejącej kolumny albo znów
  // zgubił sprawdzenie błędu, plik natychmiast to pokaże.
  it("pyta o nazwy w OBU językach, nie o nieistniejącą kolumnę `name`", async () => {
    await load();

    const query = chain.lastChain("access_plans")!;
    const columns = String(query.argsOf("select")?.[0] ?? "");
    expect(columns).toContain("name_pl");
    expect(columns).toContain("name_en");
  });

  it("nazwa planu FAKTYCZNIE dociera do wiersza", async () => {
    chain.setResponse(
      "access_plans",
      ok([{ id: "plan-1", name_pl: "Członek miesięcznie", name_en: "Member monthly" }]),
    );

    const result = await load();

    expect(result.rows[0].planNamePl).toBe("Członek miesięcznie");
    expect(result.rows[0].planNameEn).toBe("Member monthly");
  });

  it("plan bez odpowiednika w tabeli planów zostaje bez nazwy, nie wywala odczytu", async () => {
    chain.setResponse("access_plans", ok([]));

    const result = await load();

    expect(result.rows[0].planNamePl).toBeNull();
    expect(result.rows[0].planId).toBe("plan-1");
  });

  it("BŁĄD ODCZYTU PLANÓW jest zgłaszany, a nie odrzucany w milczeniu", async () => {
    chain.setResponse("access_plans", {
      data: null,
      error: Object.assign(new Error("column does not exist"), { name: "PostgrestError" }),
    });

    await expect(load()).rejects.toThrow("column does not exist");
  });
});
