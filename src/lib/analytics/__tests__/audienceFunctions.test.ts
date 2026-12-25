// PO CO TEN PLIK. `src/lib/analytics/audience.functions.ts` (190 linii, jedna
// server fn) wchodzi tu z ZEREM wykonanych linii, a jest jedynym źródłem
// zakładki „audytorium" w panelu BI: dzieli ruch na zalogowanych i anonimowych,
// liczy unikalnych czytelników i pokazuje top posty. Handler czyta przez
// `supabaseAdmin`, czyli klienta SERVICE ROLE, który OMIJA RLS - jedyna granica
// najemcy jest tu ręcznie dopisanym `.eq("tenant_id", …)`. Skasowanie tego
// jednego ogniwa przechodzi przez `tsc`, przez lintera i przez oczy recenzenta,
// a w produkcji oznacza, że admin najemcy A czyta odsłony (i tytuły!) najemcy B.
// Ten plik jest jedynym miejscem, które taki błąd zatrzymuje.
//
// Klasy defektów, które te testy łapią:
//
//  1. BRAMKA ROLI, KTÓRA WPUSZCZA. `has_role` oddaje `{ data, error }`.
//     Potraktowanie błędu jak „nie wiem, przepuść", uznanie `null` za prawdę
//     albo zapytanie o CUDZĄ tożsamość otwiera panel bez zmiany logiki
//     biznesowej. Dowodzimy odmowy PRZED jakimkolwiek odczytem tabeli - odmowa
//     ma wyprzedzić pracę, a nie ją posprzątać.
//  2. UCIECZKA POZA NAJEMCĘ. Atrapa PostgREST oddaje wiersze OBU najemców, gdy
//     w łańcuchu nie ma filtra `tenant_id` - dokładnie tak zachowuje się
//     service role. Dwóch adminów, dwa najemce, te same identyfikatory postów:
//     każdy widzi wyłącznie swoje liczby i swoje tytuły.
//  3. GRANICE OKNA. Walidator (1..365, całkowite, domyślnie 28) oraz `since`
//     liczone od `Date.now()` - wiersz starszy o godzinę od granicy NIE MOŻE
//     wejść do KPI.
//  4. MAPOWANIE AGREGATU. Podział logged/anon po `user_id`, unikalność po
//     `user_id` (zalogowani) i `viewer_hash` (anonimowi), seria z zerami dla
//     dni bez ruchu, top-10 posortowany malejąco, fallback tytułu
//     (`title_pl` -> `title_en` -> „(bez tytułu)").
//  5. AWARIA UDAJĄCA PUSTKĘ. Nieudany odczyt odsłon ma odrzucić wywołanie z
//     przyczyną; zera w panelu wolno pokazać wyłącznie z udanego odczytu.
//  6. LICZENIE Z PRÓBKI. API oddaje najwyżej 1000 wierszy, więc liczby idą
//     z funkcji bazy, a na bazie bez niej - ze wszystkich stron okna.
//
// CZEGO TEN PLIK NIE UDAJE. Harness `@/test/serverFnHarness` nie uruchamia
// middleware, więc „nieuwierzytelniony nie wejdzie" nie jest tu dowodzone -
// od tego jest runtime i bramka statyczna `check:authz-snapshot`. Tutaj
// dowodzimy DEKLARACJI middleware (test strukturalny) oraz bramki roli, która
// żyje w ciele handlera. RLS tabel `post_views`/`posts` to domena pgTAP.
//
// RODO: zero prawdziwych danych. Identyfikatory są umowne, hashe czytelników
// syntetyczne, żadnego adresu e-mail ani IP.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ok,
  okCount,
  fail,
  supabaseFromStub,
  type RecordedChain,
  type SupabaseResult,
} from "@/test/supabaseChain";
import { supabaseRpcStub } from "@/test/supabase/rpc";
import {
  callServerFn,
  serverFnMiddlewareNames,
  validateServerFnInput,
  type ServerFnContext,
} from "@/test/serverFnHarness";

vi.mock("@tanstack/react-start", async () => {
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return serverFnStubModule();
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { name: "requireSupabaseAuth" },
}));
vi.mock("@/integrations/supabase/require-staff", () => ({
  requireStepUp: { name: "requireStepUp" },
}));

/**
 * Uchwyt na atrapę klienta service role. `vi.mock` jest hoistowane nad importy,
 * więc fabryka nie może zamknąć się na obiekcie zbudowanym niżej - czyta więc
 * mutowalne pole, które `beforeEach` podstawia przed każdym testem.
 */
const h = vi.hoisted(() => ({
  adminFrom: null as ((table: string) => unknown) | null,
  adminRpc: null as ((name: string, args?: Record<string, unknown>) => unknown) | null,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (!h.adminFrom) throw new Error("test: atrapa supabaseAdmin nie zostala podstawiona");
      return h.adminFrom(table);
    },
    rpc: (name: string, args?: Record<string, unknown>) => h.adminRpc?.(name, args),
  },
}));

import { getAudienceSegments, type AudienceSegmentsResult } from "../audience.functions";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const ADMIN_A = "33333333-3333-4333-8333-333333333333";
const ADMIN_B = "44444444-4444-4444-8444-444444444444";

/** Zamrożony „teraz" - seria dni i granica okna muszą być deterministyczne. */
const NOW = new Date("2026-03-15T12:00:00.000Z");

interface ViewRow {
  tenant_id: string;
  post_id: string;
  user_id: string | null;
  viewer_hash: string;
  viewed_at: string;
}

interface PostRow {
  tenant_id: string;
  id: string;
  title_pl: string | null;
  title_en: string | null;
  slug: string | null;
}

/** Katalog ról - kto jest adminem. Modeluje `has_role(_user_id, 'admin')`. */
const ADMINI = new Set<string>([ADMIN_A, ADMIN_B]);
/** Przypisanie użytkownik -> najemca, czytane z `profiles` jak w produkcji. */
const NAJEMCA: Record<string, string> = { [ADMIN_A]: TENANT_A, [ADMIN_B]: TENANT_B };

interface WywolanieRpc {
  readonly fn: string;
  readonly args: unknown;
}

const stub = supabaseFromStub();
/** Funkcja bazy; domyślnie jej nie ma, więc handler idzie ścieżką awaryjną. */
const adminRpc = supabaseRpcStub();
const rpcCalls: WywolanieRpc[] = [];

/** Stan sterujący odpowiedzią bramki roli - osobno dla błędu i dla wartości. */
const gate = {
  value: null as unknown,
  error: null as string | null,
};

/**
 * Klient najemcy wstrzykiwany przez middleware. Ma WYŁĄCZNIE `rpc` - gdyby
 * handler kiedykolwiek sięgnął po `from()` na tym kliencie, test wywali się
 * z komunikatem, a nie po cichu przejdzie.
 */
function klientNajemcy(): ServerFnContext["supabase"] {
  return {
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      if (gate.error) return { data: null, error: new Error(gate.error) };
      const explicit = gate.value;
      if (explicit !== null) return { data: explicit, error: null };
      const userId = (args as { _user_id?: string })?._user_id ?? "";
      return { data: ADMINI.has(userId), error: null };
    },
    from: (table: string) => {
      throw new Error(`test: handler siegnal po klienta najemcy dla tabeli "${table}"`);
    },
  };
}

function kontekst(userId: string): ServerFnContext {
  return { supabase: klientNajemcy(), userId, claims: { sub: userId } };
}

/** Zbiór wierszy „bazy": oba najemce naraz, żeby wyciek było widać. */
let widoki: ViewRow[] = [];
let posty: PostRow[] = [];

function czyLiczace(chain: RecordedChain): boolean {
  const opcje = chain.argsOf("select")?.[1];
  return typeof opcje === "object" && opcje !== null && "head" in opcje && opcje.head === true;
}

/**
 * Odpowiedź dla `post_views` odtwarzająca zachowanie PostgREST: filtr `eq`,
 * granica `gte`, sortowanie `order` i strona `range` (najwyżej 1000 wierszy).
 * BRAK filtra `tenant_id` oddaje wiersze WSZYSTKICH najemców - dokładnie tak,
 * jak zrobiłby to service role.
 */
function odpowiedzWidokow(): void {
  stub.setResponse("post_views", (chain): SupabaseResult => {
    const eq = chain.argsOf("eq");
    const gte = chain.argsOf("gte");
    const range = chain.argsOf("range");
    let rows = [...widoki];
    if (eq && eq[0] === "tenant_id") rows = rows.filter((r) => r.tenant_id === eq[1]);
    if (gte && gte[0] === "viewed_at") rows = rows.filter((r) => r.viewed_at >= String(gte[1]));
    if (czyLiczace(chain)) return okCount(rows.length);
    rows.sort((a, b) => (a.viewed_at < b.viewed_at ? 1 : -1));
    const [start, end] = [Number(range?.[0] ?? 0), Number(range?.[1] ?? 999)];
    rows = rows.slice(start, Math.min(end + 1, start + 1000));
    return ok(rows.map(({ tenant_id: _t, ...rest }) => rest));
  });
}

function odpowiedzPostow(): void {
  stub.setResponse("posts", (chain): SupabaseResult => {
    const eq = chain.argsOf("eq");
    const inArgs = chain.argsOf("in");
    let rows = [...posty];
    if (eq && eq[0] === "tenant_id") rows = rows.filter((r) => r.tenant_id === eq[1]);
    if (inArgs && inArgs[0] === "id" && Array.isArray(inArgs[1])) {
      const ids = new Set(inArgs[1].map(String));
      rows = rows.filter((r) => ids.has(r.id));
    }
    return ok(rows.map(({ tenant_id: _t, ...rest }) => rest));
  });
}

function odpowiedzProfili(): void {
  stub.setResponse("profiles", (chain): SupabaseResult => {
    const eq = chain.argsOf("eq");
    const userId = eq && eq[0] === "id" ? String(eq[1]) : "";
    const tenant = NAJEMCA[userId];
    return ok(tenant ? { tenant_id: tenant } : null);
  });
}

/** Znacznik czasu przesunięty o `hours` godzin wstecz od zamrożonego „teraz". */
function godzinTemu(hours: number): string {
  return new Date(NOW.getTime() - hours * 3_600_000).toISOString();
}

async function wywolaj(userId: string, data?: unknown): Promise<AudienceSegmentsResult> {
  return callServerFn<AudienceSegmentsResult>(getAudienceSegments, {
    data,
    context: kontekst(userId),
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  stub.reset();
  rpcCalls.length = 0;
  gate.value = null;
  gate.error = null;
  widoki = [];
  posty = [];
  h.adminFrom = stub.from;
  adminRpc.reset();
  adminRpc.setError("post_views_audience_segments", "Could not find the function", "PGRST202");
  h.adminRpc = adminRpc.rpc;
  odpowiedzProfili();
  odpowiedzWidokow();
  odpowiedzPostow();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("getAudienceSegments - obudowa server fn", () => {
  it("deklaruje uwierzytelnienie, metodę POST i walidator wejścia", () => {
    expect(serverFnMiddlewareNames(getAudienceSegments)).toContain("requireStepUp");
    expect(Reflect.get(getAudienceSegments as object, "method")).toBe("POST");
    expect(validateServerFnInput(getAudienceSegments, {})).toEqual({ days: 28 });
  });
});

describe("getAudienceSegments - walidator okna", () => {
  it("brak wejścia oznacza okno 28 dni, a nie brak okna", () => {
    expect(validateServerFnInput(getAudienceSegments, undefined)).toEqual({ days: 28 });
    expect(validateServerFnInput(getAudienceSegments, null)).toEqual({ days: 28 });
  });

  it("przyjmuje skrajne dopuszczalne okna 1 i 365", () => {
    expect(validateServerFnInput(getAudienceSegments, { days: 1 })).toEqual({ days: 1 });
    expect(validateServerFnInput(getAudienceSegments, { days: 365 })).toEqual({ days: 365 });
  });

  it.each([
    ["zero", 0],
    ["ujemne", -1],
    ["ponad rok", 366],
    ["ulamkowe", 2.5],
  ])("odrzuca okno %s", (_nazwa, days) => {
    expect(() => validateServerFnInput(getAudienceSegments, { days })).toThrow();
  });

  it("odrzuca liczbę podaną jako tekst - brak cichej koercji", () => {
    expect(() => validateServerFnInput(getAudienceSegments, { days: "30" })).toThrow();
  });
});

describe("getAudienceSegments - bramka roli admina", () => {
  it("pyta o rolę WOŁAJĄCEGO i o rolę admin", async () => {
    await wywolaj(ADMIN_A, { days: 7 });
    expect(rpcCalls).toEqual([{ fn: "has_role", args: { _user_id: ADMIN_A, _role: "admin" } }]);
  });

  it("brak roli admina kończy się odmową PRZED jakimkolwiek odczytem tabeli", async () => {
    gate.value = false;
    await expect(wywolaj("55555555-5555-4555-8555-555555555555")).rejects.toThrow(
      "Forbidden: admin role required",
    );
    expect(stub.chains).toHaveLength(0);
  });

  it("puste `data` z has_role (brak wiersza roli) nie otwiera panelu", async () => {
    gate.value = null;
    // Katalog ról nie zna tego użytkownika - has_role oddaje `false`.
    await expect(wywolaj("66666666-6666-4666-8666-666666666666")).rejects.toThrow("Forbidden");
    expect(stub.chains).toHaveLength(0);
  });

  it("błąd odczytu roli jest awarią, a nie domyślnym „przepuść”", async () => {
    gate.error = "role lookup exploded";
    await expect(wywolaj(ADMIN_A)).rejects.toThrow("role lookup exploded");
    expect(stub.chains).toHaveLength(0);
  });
});

describe("getAudienceSegments - izolacja najemców", () => {
  beforeEach(() => {
    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: "user-a",
        viewer_hash: "ha1",
        viewed_at: godzinTemu(2),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "ha2",
        viewed_at: godzinTemu(3),
      },
      {
        tenant_id: TENANT_B,
        post_id: "post-1",
        user_id: "user-b",
        viewer_hash: "hb1",
        viewed_at: godzinTemu(2),
      },
      {
        tenant_id: TENANT_B,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "hb2",
        viewed_at: godzinTemu(3),
      },
      {
        tenant_id: TENANT_B,
        post_id: "post-9",
        user_id: null,
        viewer_hash: "hb3",
        viewed_at: godzinTemu(4),
      },
    ];
    posty = [
      {
        tenant_id: TENANT_A,
        id: "post-1",
        title_pl: "Analiza najemcy A",
        title_en: null,
        slug: "a-1",
      },
      {
        tenant_id: TENANT_B,
        id: "post-1",
        title_pl: "Analiza najemcy B",
        title_en: null,
        slug: "b-1",
      },
      { tenant_id: TENANT_B, id: "post-9", title_pl: "Tylko u B", title_en: null, slug: "b-9" },
    ];
  });

  it("odczyt odsłon jest zawężony do najemcy WOŁAJĄCEGO, ustalonego z profiles", async () => {
    const wynik = await wywolaj(ADMIN_A, { days: 7 });

    const profil = stub.lastChain("profiles");
    expect(profil?.argsOf("eq")).toEqual(["id", ADMIN_A]);

    expect(adminRpc.lastCall("post_views_audience_segments")?.arg("p_tenant")).toBe(TENANT_A);
    const [licznik, widok] = stub.chainsFor("post_views");
    expect(licznik.argsOf("eq")).toEqual(["tenant_id", TENANT_A]);
    expect(widok.argsOf("eq")).toEqual(["tenant_id", TENANT_A]);
    expect(widok.argsOf("range")).toEqual([0, 1]);
    // Klucz unikalny na końcu - bez niego strony gubią odsłony z tej samej chwili.
    expect(widok.calls.filter((c) => c.method === "order").map((c) => c.args)).toEqual([
      ["viewed_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);

    expect(wynik.kpi.views_total).toBe(2);
  });

  it("admin najemcy A nie widzi ANI JEDNEJ odsłony najemcy B", async () => {
    const a = await wywolaj(ADMIN_A, { days: 7 });
    expect(a.kpi).toMatchObject({ views_total: 2, views_logged: 1, views_anon: 1 });
    expect(a.top_anon.map((p) => p.post_id)).toEqual(["post-1"]);
    expect(a.top_anon.map((p) => p.post_id)).not.toContain("post-9");
  });

  it("admin najemcy B widzi wyłącznie swoje liczby - ta sama atrapa, inny kontekst", async () => {
    const b = await wywolaj(ADMIN_B, { days: 7 });
    expect(b.kpi).toMatchObject({ views_total: 3, views_logged: 1, views_anon: 2 });
    expect(b.top_anon.map((p) => p.post_id).sort()).toEqual(["post-1", "post-9"]);
  });

  it("tytuły top postów też są czytane z najemcy wołającego - ten sam id, inny tytuł", async () => {
    const a = await wywolaj(ADMIN_A, { days: 7 });
    const b = await wywolaj(ADMIN_B, { days: 7 });

    expect(a.top_logged[0]).toMatchObject({
      post_id: "post-1",
      title: "Analiza najemcy A",
      slug: "a-1",
    });
    expect(b.top_logged[0]).toMatchObject({
      post_id: "post-1",
      title: "Analiza najemcy B",
      slug: "b-1",
    });

    const zapytaniaPostow = stub.chainsFor("posts");
    expect(zapytaniaPostow[0].argsOf("eq")).toEqual(["tenant_id", TENANT_A]);
    expect(zapytaniaPostow[1].argsOf("eq")).toEqual(["tenant_id", TENANT_B]);
    expect(zapytaniaPostow[0].argsOf("in")).toEqual(["id", ["post-1"]]);
  });

  it("użytkownik bez najemcy nie dostaje odczytu bez filtra, tylko odmowę", async () => {
    ADMINI.add("77777777-7777-4777-8777-777777777777");
    try {
      await expect(wywolaj("77777777-7777-4777-8777-777777777777")).rejects.toThrow(
        "No tenant for current user",
      );
      expect(stub.chainsFor("post_views")).toHaveLength(0);
    } finally {
      ADMINI.delete("77777777-7777-4777-8777-777777777777");
    }
  });
});

describe("getAudienceSegments - granica okna", () => {
  it("`since` odcina wiersz starszy o godzinę od granicy okna", async () => {
    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "h1",
        viewed_at: godzinTemu(7 * 24 - 1),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "h2",
        viewed_at: godzinTemu(7 * 24 + 1),
      },
    ];
    const wynik = await wywolaj(ADMIN_A, { days: 7 });

    expect(stub.lastChain("post_views")?.argsOf("gte")).toEqual([
      "viewed_at",
      new Date(NOW.getTime() - 7 * 86_400_000).toISOString(),
    ]);
    expect(wynik.kpi.views_total).toBe(1);
    expect(wynik.kpi.unique_anon).toBe(1);
  });

  it("długość serii równa się długości okna, a ostatni punkt to dzisiaj", async () => {
    const wynik = await wywolaj(ADMIN_A, { days: 5 });
    expect(wynik.series).toHaveLength(5);
    expect(wynik.series.map((p) => p.day)).toEqual([
      "2026-03-11",
      "2026-03-12",
      "2026-03-13",
      "2026-03-14",
      "2026-03-15",
    ]);
    expect(wynik.kpi.window_days).toBe(5);
  });
});

describe("getAudienceSegments - mapowanie agregatu", () => {
  beforeEach(() => {
    widoki = [
      // Zalogowany: dwie odsłony tego samego użytkownika = jeden unikalny.
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: "user-1",
        viewer_hash: "h1",
        viewed_at: godzinTemu(2),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: "user-1",
        viewer_hash: "h1",
        viewed_at: godzinTemu(3),
      },
      // Anonimowi: dwa hashe na post-2 i jeden powtórzony hash na post-1.
      {
        tenant_id: TENANT_A,
        post_id: "post-2",
        user_id: null,
        viewer_hash: "h2",
        viewed_at: godzinTemu(28),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-2",
        user_id: null,
        viewer_hash: "h3",
        viewed_at: godzinTemu(29),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "h2",
        viewed_at: godzinTemu(52),
      },
    ];
    posty = [
      {
        tenant_id: TENANT_A,
        id: "post-1",
        title_pl: "Pierwsza analiza",
        title_en: "First",
        slug: "pierwsza",
      },
      {
        tenant_id: TENANT_A,
        id: "post-2",
        title_pl: null,
        title_en: "Second analysis",
        slug: null,
      },
    ];
  });

  it("dzieli odsłony po obecności user_id i liczy unikalnych po właściwym kluczu", async () => {
    const wynik = await wywolaj(ADMIN_A, { days: 7 });
    expect(wynik.kpi).toEqual({
      views_total: 5,
      views_logged: 2,
      views_anon: 3,
      unique_readers: 3,
      unique_logged: 1,
      unique_anon: 2,
      window_days: 7,
    });
  });

  it("seria rozkłada odsłony na właściwe dni i zeruje dni bez ruchu", async () => {
    const wynik = await wywolaj(ADMIN_A, { days: 4 });
    expect(wynik.series).toEqual([
      { day: "2026-03-12", logged: 0, anon: 0 },
      { day: "2026-03-13", logged: 0, anon: 1 },
      { day: "2026-03-14", logged: 0, anon: 2 },
      { day: "2026-03-15", logged: 2, anon: 0 },
    ]);
  });

  it("top anonimowych jest posortowany malejąco, a `uniques` liczy hashe, nie odsłony", async () => {
    const wynik = await wywolaj(ADMIN_A, { days: 7 });
    expect(wynik.top_anon).toEqual([
      { post_id: "post-2", title: "Second analysis", slug: null, views: 2, uniques: 2 },
      { post_id: "post-1", title: "Pierwsza analiza", slug: "pierwsza", views: 1, uniques: 1 },
    ]);
  });

  it("tytuł zalogowanych bierze title_pl przed title_en", async () => {
    const wynik = await wywolaj(ADMIN_A, { days: 7 });
    expect(wynik.top_logged).toEqual([
      { post_id: "post-1", title: "Pierwsza analiza", slug: "pierwsza", views: 2, uniques: 1 },
    ]);
    expect(wynik.truncated).toBe(false);
  });

  it("pusty i białoznakowy tytuł spadają na fallback, tak jak brak wiersza posta", async () => {
    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-puste",
        user_id: null,
        viewer_hash: "h1",
        viewed_at: godzinTemu(1),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-spacje",
        user_id: null,
        viewer_hash: "h2",
        viewed_at: godzinTemu(1),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-brak",
        user_id: null,
        viewer_hash: "h3",
        viewed_at: godzinTemu(1),
      },
    ];
    posty = [
      { tenant_id: TENANT_A, id: "post-puste", title_pl: "", title_en: "", slug: null },
      {
        tenant_id: TENANT_A,
        id: "post-spacje",
        title_pl: "   ",
        title_en: "Ignorowany",
        slug: "s",
      },
    ];
    const wynik = await wywolaj(ADMIN_A, { days: 2 });
    const wgId = Object.fromEntries(wynik.top_anon.map((p) => [p.post_id, p]));
    expect(wgId["post-puste"]).toMatchObject({ title: "(bez tytułu)", slug: null });
    expect(wgId["post-spacje"]).toMatchObject({ title: "(bez tytułu)", slug: "s" });
    expect(wgId["post-brak"]).toMatchObject({ title: "(bez tytułu)", slug: null });
  });

  it("top jest przycięty do dziesięciu postów mimo dwunastu w oknie", async () => {
    widoki = Array.from({ length: 12 }, (_v, i) => ({
      tenant_id: TENANT_A,
      post_id: `post-${i}`,
      user_id: null,
      viewer_hash: `h-${i}`,
      viewed_at: godzinTemu(i + 1),
    }));
    posty = [];
    const wynik = await wywolaj(ADMIN_A, { days: 3 });
    expect(wynik.top_anon).toHaveLength(10);
    expect(wynik.kpi.views_anon).toBe(12);
  });

  it("nie pyta o tytuły, gdy okno nie ma ani jednej odsłony", async () => {
    widoki = [];
    const wynik = await wywolaj(ADMIN_A, { days: 3 });
    expect(stub.chainsFor("posts")).toHaveLength(0);
    expect(wynik.top_logged).toEqual([]);
    expect(wynik.series).toHaveLength(3);
  });

  it("`data: null` z odczytu odsłon to puste okno, a nie wyjątek", async () => {
    stub.setResponse("post_views", () => ok(null));

    const wynik = await wywolaj(ADMIN_A, { days: 3 });
    expect(wynik.kpi.views_total).toBe(0);
    expect(wynik.truncated).toBe(false);
    expect(wynik.series).toHaveLength(3);
  });

  it("błąd odczytu tytułów nie wywraca raportu - zostają same identyfikatory", async () => {
    stub.setResponse("posts", () => fail("posts read denied"));
    const wynik = await wywolaj(ADMIN_A, { days: 7 });
    expect(wynik.kpi.views_total).toBe(5);
    expect(wynik.top_logged[0]).toMatchObject({
      post_id: "post-1",
      title: "(bez tytułu)",
      slug: null,
    });
  });

  it("na bazie bez funkcji okno ponad 1000 odsłon schodzi stronami w całości", async () => {
    widoki = Array.from({ length: 3005 }, (_v, i) => ({
      tenant_id: TENANT_A,
      post_id: "post-1",
      user_id: null,
      viewer_hash: `h-${i % 3}`,
      viewed_at: godzinTemu(1),
    }));
    const wynik = await wywolaj(ADMIN_A, { days: 2 });
    expect(wynik.kpi.views_total).toBe(3005);
    expect(wynik.truncated).toBe(false);
    expect(wynik.top_anon[0]).toMatchObject({ views: 3005, uniques: 3 });
  });

  it("`truncated` podnosi się, gdy okno ma więcej niż 50 000 odsłon", async () => {
    const strona = Array.from({ length: 1000 }, (_v, i) => ({
      post_id: "post-1",
      user_id: null,
      viewer_hash: `h-${i % 3}`,
      viewed_at: godzinTemu(1),
    }));
    const okno = (total: number) =>
      stub.setResponse("post_views", (chain) => (czyLiczace(chain) ? okCount(total) : ok(strona)));

    okno(50_000);
    expect((await wywolaj(ADMIN_A, { days: 2 })).truncated).toBe(false);

    okno(50_001);
    const wynik = await wywolaj(ADMIN_A, { days: 2 });
    expect(wynik.truncated).toBe(true);
    expect(wynik.kpi.views_anon).toBe(50_000);
  });
});

describe("getAudienceSegments - liczenie w bazie", () => {
  const AGREGAT = {
    views_logged: 600,
    views_anon: 2405,
    unique_logged: 2,
    unique_anon: 811,
    daily: [
      { day: "2026-03-13", logged: 0, anon: 5 },
      { day: "2026-03-14", logged: 0, anon: 2400 },
      { day: "2026-03-16", logged: 600, anon: 0 },
    ],
    top_logged: [{ post_id: "post-1", views: 600, uniques: 3 }],
    top_anon: [{ post_id: "post-1", views: 2405, uniques: 811 }],
  };

  it("liczby pochodzą z funkcji bazy, bez pobierania odsłon; dni spoza siatki domykają brzegi", async () => {
    adminRpc.setData("post_views_audience_segments", AGREGAT);
    posty = [
      { tenant_id: TENANT_A, id: "post-1", title_pl: "Analiza", title_en: null, slug: "analiza" },
    ];

    const wynik = await wywolaj(ADMIN_A, { days: 2 });

    expect(adminRpc.lastCall("post_views_audience_segments")?.args).toEqual({
      p_tenant: TENANT_A,
      p_since: new Date(NOW.getTime() - 2 * 86_400_000).toISOString(),
    });
    expect(stub.chainsFor("post_views")).toHaveLength(0);
    expect(wynik).toEqual({
      kpi: {
        views_total: 3005,
        views_logged: 600,
        views_anon: 2405,
        unique_readers: 813,
        unique_logged: 2,
        unique_anon: 811,
        window_days: 2,
      },
      series: [
        { day: "2026-03-14", logged: 0, anon: 2405 },
        { day: "2026-03-15", logged: 600, anon: 0 },
      ],
      top_logged: [
        { post_id: "post-1", title: "Analiza", slug: "analiza", views: 600, uniques: 3 },
      ],
      top_anon: [
        { post_id: "post-1", title: "Analiza", slug: "analiza", views: 2405, uniques: 811 },
      ],
      truncated: false,
    });
  });
});

describe("getAudienceSegments - awaria odczytu nie udaje pustego okna", () => {
  it("awaria funkcji bazy odrzuca wywołanie i nie schodzi na próbkę", async () => {
    adminRpc.setError("post_views_audience_segments", "statement timeout", "57014");

    await expect(wywolaj(ADMIN_A, { days: 14 })).rejects.toThrow("statement timeout");
    expect(stub.chainsFor("post_views")).toHaveLength(0);
  });

  it("wynik o nieznanym kształcie jest błędem, a nie panelem zer", async () => {
    adminRpc.setData("post_views_audience_segments", null);

    await expect(wywolaj(ADMIN_A, { days: 14 })).rejects.toThrow();
  });

  it("na bazie bez funkcji awaria licznika i awaria wierszy też odrzucają wywołanie", async () => {
    stub.setResponse("post_views", () => fail("post_views unavailable"));
    await expect(wywolaj(ADMIN_A, { days: 14 })).rejects.toThrow("post_views unavailable");

    stub.setResponse("post_views", (chain) =>
      czyLiczace(chain) ? okCount(5) : fail("canceling statement due to statement timeout"),
    );
    await expect(wywolaj(ADMIN_A, { days: 14 })).rejects.toThrow("canceling statement");
    expect(stub.chainsFor("posts")).toHaveLength(0);
  });

  it("awaria nie przecieka do kolejnego wywołania - poprawny odczyt znów działa", async () => {
    stub.setResponse("post_views", () => fail("chwilowa awaria"));
    await expect(wywolaj(ADMIN_A, { days: 3 })).rejects.toThrow("chwilowa awaria");

    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: "user-1",
        viewer_hash: "h1",
        viewed_at: godzinTemu(1),
      },
    ];
    odpowiedzWidokow();
    expect((await wywolaj(ADMIN_A, { days: 3 })).kpi.views_total).toBe(1);
  });
});

describe("getAudienceSegments - KPI i wykres opisują JEDNO okno", () => {
  // Mechanizm rozjazdu: KPI liczy WSZYSTKO od `since` (= teraz minus days*24h,
  // godzina w godzinę - dokładnie tak filtruje zapytanie), a seria ma `days`
  // punktów KALENDARZOWYCH liczonych od dzisiaj wstecz, czyli zaczyna się od
  // `today - (days-1)`. Pierwsza doba okna jest więc częściowa i wiersz z niej
  // ma prawo wejść do `views_total`. Rację przyznaliśmy oknu KPI (uzasadnienie
  // w komentarzu przy agregacji w `audience.functions.ts`: to ono decyduje, co
  // przyszło z bazy, a zawężenie do północy cicho wyrzucałoby dane, o które
  // użytkownik poprosił), a brzegowe kubełki siatki domykają okno - dlatego
  // suma słupków JEST liczbą nad wykresem i da się to wyjaśnić patrzącemu.
  it("suma serii równa się views_total dla wiersza z częściowej pierwszej doby", async () => {
    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "h1",
        viewed_at: godzinTemu(7 * 24 - 6),
      },
    ];
    const wynik = await wywolaj(ADMIN_A, { days: 7 });
    const sumaSerii = wynik.series.reduce((acc, p) => acc + p.logged + p.anon, 0);
    expect(wynik.kpi.views_total).toBe(1);
    expect(sumaSerii).toBe(wynik.kpi.views_total);
  });

  it("wiersz z częściowej doby ląduje w PIERWSZYM punkcie siatki, a nie poza nią", async () => {
    // Domknięcie ma być widoczne w konkretnym słupku - inaczej „suma się zgadza"
    // dałoby się spełnić także przez doklejenie punktu poza oknem wykresu.
    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "h1",
        viewed_at: godzinTemu(7 * 24 - 6),
      },
    ];
    const wynik = await wywolaj(ADMIN_A, { days: 7 });
    expect(wynik.series).toHaveLength(7);
    expect(wynik.series[0]).toEqual({ day: "2026-03-09", logged: 0, anon: 1 });
    expect(wynik.series.map((p) => p.day).at(-1)).toBe("2026-03-15");
  });

  it("odsłona ze znacznikiem z PRZYSZŁOŚCI ląduje w ostatnim punkcie, a nie poza siatką", async () => {
    // Drugi brzeg tego samego domknięcia. Zapytanie ma WYŁĄCZNIE dolną granicę
    // (`gte("viewed_at", since)`), więc wiersz z sekundy „po" dzisiejszym dniu
    // przechodzi przez odczyt jak każdy inny - a takie wiersze powstają
    // naprawdę: `viewed_at` bywa znacznikiem z przestawionego zegara klienta,
    // a między instancjami bazy i aplikacji potrafi być kilka sekund dryfu.
    // Bez domknięcia górnego brzegu ten wiersz wpadałby do `views_total`
    // (bo KPI liczy wszystko, co przyszło z bazy) i JEDNOCZEŚNIE nie miałby
    // swojego słupka - panel pokazywałby wtedy liczbę nad wykresem większą od
    // sumy słupków, czyli sam sobie przeczył. Siatka zostaje `days`-punktowa:
    // dorysowanie jutra byłoby drugim błędem zamiast naprawy.
    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: "user-1",
        viewer_hash: "h1",
        viewed_at: "2026-03-16T03:00:00.000Z",
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "h2",
        viewed_at: godzinTemu(1),
      },
    ];
    const wynik = await wywolaj(ADMIN_A, { days: 7 });

    expect(wynik.series).toHaveLength(7);
    expect(wynik.series.map((p) => p.day)).not.toContain("2026-03-16");
    expect(wynik.series.at(-1)).toEqual({ day: "2026-03-15", logged: 1, anon: 1 });
    expect(wynik.kpi.views_total).toBe(2);
    expect(wynik.series.reduce((acc, p) => acc + p.logged + p.anon, 0)).toBe(wynik.kpi.views_total);
  });

  it("niezmiennik trzyma się także przy oknie jednodniowym i przy pełnym ruchu", async () => {
    widoki = [
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: "user-1",
        viewer_hash: "h1",
        viewed_at: godzinTemu(23),
      },
      {
        tenant_id: TENANT_A,
        post_id: "post-1",
        user_id: null,
        viewer_hash: "h2",
        viewed_at: godzinTemu(1),
      },
    ];
    const wynik = await wywolaj(ADMIN_A, { days: 1 });
    expect(wynik.series).toHaveLength(1);
    expect(wynik.kpi.views_total).toBe(2);
    expect(wynik.series.reduce((acc, p) => acc + p.logged + p.anon, 0)).toBe(2);
  });
});
