// PODSZYWANIE SIĘ POD KONTO - WARSTWA SERWEROWA
// (`src/lib/admin/impersonation.functions.ts`) - dwie funkcje serwerowe,
// ZERO wykonanych linii przed tym plikiem.
//
// CO TEN PLIK DOWODZI I DLACZEGO WŁAŚNIE TO. To jedyne miejsce w platformie,
// które WYSTAWIA CUDZY TOKEN LOGOWANIA: `generateLink({ type: "magiclink" })`
// pod kluczem service_role, czyli poza RLS. Kto przejdzie tę funkcję, jest
// dowolnym użytkownikiem - z jego zgodami, jego danymi osobowymi i jego
// subskrypcją. Dlatego przedmiotem dowodu jest KOLEJNOŚĆ ODMÓW, a nie kształt
// odpowiedzi:
//
//   1. BRAMKA ROLI (`is_super_admin`) jest PIERWSZA i przy każdej odmowie
//      handler NIE TYKA niczego dalej: żadnego odczytu konta celu, żadnego
//      tokenu, żadnego wiersza audytu. Odmowa musi wyprzedzić pracę.
//   2. GRANICA NAJEMCY JEST SPRAWDZANA JAWNIE I PRZED PRACĄ (sekcja 5).
//      `is_super_admin()` odpowiada wyłącznie o tenancie WOŁAJĄCEGO, a dalej
//      pracuje klucz serwisowy, czyli poza RLS - więc bez osobnego porównania
//      profilu aktora z profilem celu super admin tenanta A wystawiał sobie
//      token logowania do konta w tenancie B. Porównanie stoi PRZED
//      `generateLink`, bo magic link jest ważny niezależnie od tego, czy
//      handler go odda. Brak profilu i obcy tenant dają JEDEN komunikat -
//      inaczej funkcja jest wyrocznią o istnieniu kont w cudzym tenancie.
//   3. BRAK TOKENU BEZ ŚLADU. Gdy zapis do `impersonation_sessions` padnie,
//      handler MUSI odmówić - token magic link już istnieje, ale bez wiersza
//      audytowego nikt nie wie, kto się pod kogo podszył. Osobna asercja
//      pilnuje, że w tej sytuacji token NIE wychodzi z funkcji.
//   4. ZAMKNIĘCIE SESJI JEST ZAWĘŻONE DO AKTORA. `endImpersonation` nie ma
//      bramki roli (świadomie - patrz komentarz produkcyjny), więc jej jedyną
//      obroną są DWA filtry: `id` ORAZ `actor_user_id = context.userId`.
//      Bez drugiego każdy zalogowany użytkownik zamykałby dowolny wiersz
//      audytu, czyli fałszował ślad. Test czyta ogniwa łańcucha, nie wynik.
//   5. WARTOŚCI FAŁSZYWE, ALE PRAWIDŁOWE: konto z adresem `""`, token `""`,
//      powód `""`, błąd z komunikatem `""`. To tutaj `??` i `?.` decydują,
//      czy funkcja odmówi, czy wpuści.
//
// CZEGO TEN HARNESS NIE UDAJE - I DLACZEGO TO NIE JEST LUKA.
// `@/test/serverFnHarness` NIE URUCHAMIA middleware (patrz jego nagłówek),
// więc „brak sesji” nie jest tu dowodzony jako zachowanie handlera, a jako
// DEKLARACJA middleware na obu eksportach (sekcja 1). Test, który
// udawałby jedno drugim, dawałby fałszywą pewność co do warstwy, której
// w ogóle nie dotyka. Kompletności zestawu middleware pilnuje osobno bramka
// `check:authz-snapshot`.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
// - AUTORYTETU BAZY: czy `is_super_admin()` mówi prawdę, czy RLS na
//   `impersonation_sessions` przepuszcza odczyt tylko super adminowi i czy
//   najemca jest zawężony - `role_management_test.sql`,
//   `rls_tenant_isolation_test.sql`, `security_definer_tenant_scope_test.sql`,
//   `tenant_isolation_three_tenants_test.sql`. Na atrapie nie ma RLS, więc
//   żaden test tutaj nie może o tym mówić.
// - KONTRAKTU RPC (sygnatura i typ zwrotny `is_super_admin`):
//   bramki `check:rpc-contract` i `check:db-contract`.
// - KLIENTA PODSZYCIA (`src/lib/admin/impersonation.ts`: sessionStorage,
//   `verifyOtp`, przywrócenie sesji) - to osobny moduł i osobna praca.
//
// RODO: żadnych realnych danych osobowych. Adresy wyłącznie w `example.com`,
// identyfikatory umowne, zero adresów IP. Osobna asercja pilnuje, że wynik
// funkcji nie wynosi NIC PONAD to, co potrzebne (dokładny zestaw kluczy),
// i że token nie jest zbudowany z adresu e-mail celu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecordedChain, SupabaseFromStub } from "@/test/supabaseChain";

/** Ustalona „teraz” - `endImpersonation` stempluje `ended_at`. */
const BASE_NOW = new Date("2026-03-15T12:00:00.000Z");
const BASE_NOW_ISO = "2026-03-15T12:00:00.000Z";

/** Odpowiedź `auth.admin.getUserById` w kształcie, jaki czyta handler. */
interface AdminUserResponse {
  data: { user: { email: string | null } | null } | null;
  error: { message?: string } | null;
}

/** Odpowiedź `auth.admin.generateLink`. */
interface GenerateLinkResponse {
  data: { properties: { hashed_token: string } | null } | null;
  error: { message?: string } | null;
}

const h = vi.hoisted(() => ({
  db: null as SupabaseFromStub | null,
  /** Kroki warstwy auth w KOLEJNOŚCI wywołania - z argumentami. */
  authCalls: [] as { step: "getUserById" | "generateLink"; args: unknown }[],
  /** Wynik odczytu konta celu. */
  userResponse: null as AdminUserResponse | null,
  /** Wynik generowania tokenu magic link. */
  linkResponse: null as GenerateLinkResponse | null,
  /**
   * Nagłówki żądania widziane przez handler. `null` = BRAK kontekstu żądania
   * (`getRequest()` rzuca) - handler ma wtedy zapisać wiersz audytu bez `ip`
   * i `user_agent`, a nie odmówić.
   */
  headers: null as Record<string, string> | null,
  /**
   * `getRequest()` oddaje obiekt żądania BEZ `headers`. To trzeci, osobny stan
   * od dwóch wyżej: kontekst żądania ISTNIEJE (nie ma wyjątku), ale nie niesie
   * nagłówków. Zdarza się to poza ścieżką HTTP - w zadaniu w tle albo pod
   * adapterem, który podaje uproszczony obiekt żądania.
   */
  requestWithoutHeaders: false,
}));

vi.mock("@tanstack/react-start", async () => {
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return serverFnStubModule();
});

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { name: "requireSupabaseAuth" },
}));
vi.mock("@/integrations/supabase/require-staff", () => ({
  requireSuperAdmin: { name: "requireSuperAdmin" },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => {
    if (h.requestWithoutHeaders) return {};
    const headers = h.headers;
    if (!headers) throw new Error("test: brak kontekstu żądania");
    return { headers: { get: (name: string) => headers[name.toLowerCase()] ?? null } };
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        getUserById: (userId: string) => {
          h.authCalls.push({ step: "getUserById", args: userId });
          if (!h.userResponse) throw new Error("test: brak zaplanowanego odczytu konta celu");
          return Promise.resolve(h.userResponse);
        },
        generateLink: (payload: unknown) => {
          h.authCalls.push({ step: "generateLink", args: payload });
          if (!h.linkResponse) throw new Error("test: brak zaplanowanej odpowiedzi generateLink");
          return Promise.resolve(h.linkResponse);
        },
      },
    },
    from: (table: string) => {
      if (!h.db) throw new Error("test: atrapa bazy nieustawiona");
      return h.db.from(table);
    },
  },
}));

import { fail, ok, supabaseFromStub, type SupabaseResult } from "@/test/supabaseChain";
import {
  callServerFn,
  serverFnMiddlewareNames,
  validateServerFnInput,
  type ServerFnContext,
} from "@/test/serverFnHarness";
import { endImpersonation, startImpersonation } from "@/lib/admin/impersonation.functions";

const IDS = {
  actor: "11111111-1111-4111-8111-111111111111",
  target: "22222222-2222-4222-8222-222222222222",
  tenant: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  /** Najemca OBCY wobec aktora - cała sekcja 5 stoi na tym rozróżnieniu. */
  otherTenant: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  session: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
} as const;

const TARGET_EMAIL = "cel.podszycia@example.com";
const TOKEN_HASH = "hashed-token-abc123";

/** Wywołania RPC klienta użytkownika (nie service_role) - nazwa + argumenty. */
let rpcCalls: { name: string; args: unknown }[] = [];
/** Wynik `is_super_admin`. `data` jest `unknown`, bo testujemy też nie-logiczne. */
let rpcResult: { data: unknown; error: { message: string } | null } = { data: true, error: null };

function db(): SupabaseFromStub {
  const value = h.db;
  if (!value) throw new Error("test: atrapa bazy nieustawiona");
  return value;
}

function chain(table: string): RecordedChain {
  const last = db().lastChain(table);
  if (!last) throw new Error(`test: brak zapytania do tabeli "${table}"`);
  return last;
}

/** Strażnik runtime zamiast rzutowania - wzorzec z `src/test/routeHarness.tsx`. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Pole specyfikacji server fn (metoda, walidator) czytane STRAŻNIKIEM, nie
 * rzutowaniem: `serverFnStubModule()` oddaje zwykły obiekt, więc `isRecord`
 * wystarcza i nie musimy udawać, że znamy pełny kształt typu z TanStacka.
 */
function specField(fn: unknown, field: string): unknown {
  if (!isRecord(fn)) throw new Error("test: eksport nie jest specyfikacją server fn");
  return fn[field];
}

/**
 * Przechwytuje odmowę handlera jako WARTOŚĆ. Dzięki temu asercja na treści
 * komunikatu nie wymaga rzutowania na typ błędu - dowodzimy jej strażnikiem
 * `err instanceof Error`.
 */
async function rejection(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (err: unknown) {
    return err;
  }
  throw new Error("test: handler NIE odmówił, choć miał odmówić");
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : `nie-Error: ${String(err)}`;
}

/** Wiersz wstawiany do `impersonation_sessions`, zawężony strażnikiem. */
function insertedRow(): Record<string, unknown> {
  const args = chain("impersonation_sessions").argsOf("insert");
  const row = args?.[0];
  if (!isRecord(row)) throw new Error("test: `insert` nie dostał obiektu wiersza");
  return row;
}

/** Ładunek `update(...)`, zawężony strażnikiem. */
function updatedRow(): Record<string, unknown> {
  const args = chain("impersonation_sessions").argsOf("update");
  const row = args?.[0];
  if (!isRecord(row)) throw new Error("test: `update` nie dostał obiektu wiersza");
  return row;
}

function context(userId: string = IDS.actor): ServerFnContext {
  return {
    supabase: {
      rpc: (name: string, args?: unknown) => {
        rpcCalls.push({ name, args });
        return Promise.resolve(rpcResult);
      },
    },
    userId,
  };
}

/**
 * Ustawia całą szczęśliwą ścieżkę: super admin, oba profile w TYM SAMYM
 * najemcy, konto z adresem, token, zapis.
 *
 * Dwa odczyty `profiles` (aktor, potem cel) muszą być zaplanowane OSOBNO -
 * atrapa odpowiada per tabela, a bez rozróżnienia po filtrze `eq("id", …)`
 * drugi odczyt dostałby odpowiedź pierwszego. Responder czyta zapisany łańcuch
 * (`TableResponder`), więc atrapa REALNIE FILTRUJE po identyfikatorze, zamiast
 * zwracać stałą - inaczej test „czyta profil celu" nie dowodziłby niczego.
 */
function happyPath(
  options: {
    tenantId?: string | null;
    actorProfile?: SupabaseResult;
    targetProfile?: SupabaseResult;
    /** Role celu w najemcy aktora (domyślnie: zwykłe konto, bez ról). */
    targetRoles?: SupabaseResult;
  } = {},
): void {
  rpcResult = { data: true, error: null };
  h.userResponse = { data: { user: { email: TARGET_EMAIL } }, error: null };
  h.linkResponse = { data: { properties: { hashed_token: TOKEN_HASH } }, error: null };
  const actor = options.actorProfile ?? ok({ tenant_id: options.tenantId ?? IDS.tenant });
  const target = options.targetProfile ?? ok({ tenant_id: options.tenantId ?? IDS.tenant });
  db().setResponse("profiles", (recorded) => {
    const [, id] = recorded.argsOf("eq") ?? [];
    return id === IDS.actor ? actor : target;
  });
  db().setResponse("user_roles", options.targetRoles ?? ok([]));
  db().setResponse("impersonation_sessions", ok({ id: IDS.session }));
}

/** Minimalne poprawne wejście `startImpersonation`. */
function startInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { targetUserId: IDS.target, ...overrides };
}

beforeEach(() => {
  h.db = supabaseFromStub();
  h.authCalls = [];
  h.userResponse = null;
  h.linkResponse = null;
  h.headers = {};
  h.requestWithoutHeaders = false;
  rpcCalls = [];
  rpcResult = { data: true, error: null };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(BASE_NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// 1. OBUDOWA - bramka strukturalna dla obu eksportów.
// ---------------------------------------------------------------------------

describe("podszycie - obudowa server functions", () => {
  // `startImpersonation` oddaje link logujący jako CUDZE konto, więc wymaga
  // roli ORAZ drugiego składnika (`requireSuperAdmin`). `endImpersonation` woła
  // sesja konta podszytego - bez roli admina - i zamyka wyłącznie własny wpis.
  const EXPORTS: readonly { name: string; fn: unknown; gate: string }[] = [
    { name: "startImpersonation", fn: startImpersonation, gate: "requireSuperAdmin" },
    { name: "endImpersonation", fn: endImpersonation, gate: "requireSupabaseAuth" },
  ];

  it.each(EXPORTS)("$name stoi za `$gate`", ({ fn, gate }) => {
    // Jedyne miejsce, w którym da się to dowieść: harness nie uruchamia
    // middleware. Cofnięcie `startImpersonation` do samego
    // `requireSupabaseAuth` znów wpuszcza sesję bez drugiego składnika.
    expect(serverFnMiddlewareNames(fn)).toEqual([gate]);
  });

  it.each(EXPORTS)("$name jest metodą POST, nie GET", ({ fn }) => {
    // `GET` dałoby się wywołać z `<img src>` na obcej stronie - metoda jest
    // częścią obrony przed CSRF, nie kosmetyką.
    expect(specField(fn, "method")).toBe("POST");
  });

  it.each(EXPORTS)("$name waliduje wejście", ({ fn }) => {
    expect(specField(fn, "validator")).toBeTypeOf("function");
  });
});

// ---------------------------------------------------------------------------
// 2. WALIDATOR `startImpersonation`.
// ---------------------------------------------------------------------------

describe("podszycie - walidator startImpersonation", () => {
  const REJECTED: readonly { label: string; input: unknown }[] = [
    { label: "brak wejścia (undefined)", input: undefined },
    { label: "wejście `null`", input: null },
    { label: "pusty obiekt - brak `targetUserId`", input: {} },
    { label: "`targetUserId` liczbą, nie napisem", input: { targetUserId: 12345678 } },
    { label: "`targetUserId` jako `null`", input: { targetUserId: null } },
    { label: "`targetUserId` krótszy niż 8 znaków", input: { targetUserId: "1234567" } },
    { label: "`targetUserId` pusty napis", input: { targetUserId: "" } },
  ];

  it.each(REJECTED)("odrzuca: $label", ({ input }) => {
    expect(() => validateServerFnInput(startImpersonation, input)).toThrow("targetUserId required");
  });

  it("przepuszcza identyfikator o granicznej długości 8 znaków", () => {
    // Granica jest w produkcji dosłownie `< 8`. Test przypina ją z obu stron,
    // bo to jedyna walidacja kształtu celu - reszta jest po stronie bazy.
    const parsed = validateServerFnInput<{ targetUserId: string }>(startImpersonation, {
      targetUserId: "12345678",
    });
    expect(parsed.targetUserId).toBe("12345678");
  });

  const REASONS: readonly { label: string; reason: unknown; expected: string | undefined }[] = [
    { label: "powód podany", reason: "audyt zgłoszenia 42", expected: "audyt zgłoszenia 42" },
    { label: "powód pusty (FAŁSZYWY, ale PRAWIDŁOWY)", reason: "", expected: "" },
    { label: "brak powodu", reason: undefined, expected: undefined },
    { label: "powód jako `null`", reason: null, expected: undefined },
    { label: "powód liczbą - odrzucany jako nie-napis", reason: 7, expected: undefined },
    {
      label: "powód obiektem - odrzucany jako nie-napis",
      reason: { text: "x" },
      expected: undefined,
    },
  ];

  it.each(REASONS)("$label", ({ reason, expected }) => {
    // Powód jest treścią wpisu audytowego. `typeof === "string"` jest tu
    // jedyną zaporą: obiekt wstawiony do kolumny tekstowej wywaliłby zapis
    // audytu, czyli zablokował podszycie z komunikatem o niczym.
    const parsed = validateServerFnInput<{ reason?: string }>(startImpersonation, {
      targetUserId: IDS.target,
      reason,
    });
    expect(parsed.reason).toBe(expected);
  });

  it("obcina powód do 500 znaków", () => {
    const parsed = validateServerFnInput<{ reason?: string }>(startImpersonation, {
      targetUserId: IDS.target,
      reason: "x".repeat(900),
    });
    expect(parsed.reason).toHaveLength(500);
  });
});

// ---------------------------------------------------------------------------
// 3. BRAMKA ROLI - granica bezpieczeństwa.
// ---------------------------------------------------------------------------

describe("podszycie - bramka roli super_admin", () => {
  const DENIALS: readonly {
    label: string;
    result: { data: unknown; error: null | { message: string } };
  }[] = [
    { label: "RPC padło", result: { data: null, error: { message: "permission denied" } } },
    { label: "`false` - nie jest super adminem", result: { data: false, error: null } },
    { label: "`null` - brak odpowiedzi", result: { data: null, error: null } },
    { label: "`undefined` - brak pola", result: { data: undefined, error: null } },
    { label: "`0` (wartość FAŁSZYWA, ale PRAWIDŁOWA)", result: { data: 0, error: null } },
    { label: "pusty napis (wartość FAŁSZYWA, ale PRAWIDŁOWA)", result: { data: "", error: null } },
  ];

  it.each(DENIALS)("odmawia, gdy $label", async ({ result }) => {
    rpcResult = result;
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("Forbidden: super_admin required");
  });

  it.each(DENIALS)("przy odmowie ($label) NIE tyka niczego dalej", async ({ result }) => {
    // Najważniejsza asercja w tym pliku: odmowa musi wyprzedzić PRACĘ.
    // Gdyby handler najpierw wygenerował token, a potem sprawdził rolę, token
    // i tak by już istniał - a magic link jest ważny niezależnie od tego, czy
    // funkcja zwróci go wywołującemu.
    rpcResult = result;
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow();
    expect(h.authCalls).toEqual([]);
    expect(db().chains).toEqual([]);
    expect(rpcCalls.map((call) => call.name)).toEqual(["is_super_admin"]);
  });

  it("bramka roli jest PRZED zakazem podszycia się pod siebie", async () => {
    // Kolejność ma znaczenie dla komunikatu: nie-super-admin nie ma się
    // dowiedzieć, że jego identyfikator jest rozpoznawany - dostaje odmowę
    // roli, nie „nie możesz siebie”.
    rpcResult = { data: false, error: null };
    await expect(
      callServerFn(startImpersonation, {
        data: startInput({ targetUserId: IDS.actor }),
        context: context(),
      }),
    ).rejects.toThrow("Forbidden: super_admin required");
  });

  it("super admin NIE MOŻE podszyć się pod samego siebie", async () => {
    // Wpis audytowy „aktor = cel” jest bez sensu, a wymiana sesji na własną
    // rozwala klientowi zapisany token powrotny.
    happyPath();
    await expect(
      callServerFn(startImpersonation, {
        data: startInput({ targetUserId: IDS.actor }),
        context: context(),
      }),
    ).rejects.toThrow("Cannot impersonate yourself");
    expect(h.authCalls).toEqual([]);
    expect(db().chains).toEqual([]);
  });

  it("wartość PRAWDZIWA, ale nie logiczna, przechodzi - autorytetem jest kontrakt RPC", () => {
    // Stan faktyczny, przypięty świadomie: `!isSuper` przepuści każdą wartość
    // prawdziwą. Że `is_super_admin()` oddaje BOOLEAN, pilnują bramki
    // `check:rpc-contract` / `check:db-contract` i pgTAP
    // (`role_management_test.sql`) - nie ten plik. Test istnieje, żeby nikt nie
    // czytał tej linii jako walidacji typu.
    rpcResult = { data: "yes", error: null };
    happyPath();
    return expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).resolves.toMatchObject({ ok: true });
  });
});

// ---------------------------------------------------------------------------
// 4. ODCZYT KONTA CELU.
// ---------------------------------------------------------------------------

describe("podszycie - konto celu", () => {
  const MISSING: readonly { label: string; response: AdminUserResponse }[] = [
    {
      label: "odczyt padł",
      response: { data: null, error: { message: "user not found" } },
    },
    { label: "brak `data`", response: { data: null, error: null } },
    { label: "`data.user` jest `null`", response: { data: { user: null }, error: null } },
    {
      label: "konto bez adresu (`null`)",
      response: { data: { user: { email: null } }, error: null },
    },
    {
      label: "adres pusty (wartość FAŁSZYWA, ale PRAWIDŁOWA)",
      response: { data: { user: { email: "" } }, error: null },
    },
  ];

  it.each(MISSING)("odmawia, gdy $label", async ({ response }) => {
    happyPath();
    h.userResponse = response;
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("Target user not found or has no email");
  });

  it.each(MISSING)(
    "przy odmowie ($label) NIE generuje tokenu i NIE pisze audytu",
    async ({ response }) => {
      // Konto bez adresu nie może dostać magic linku - ale ważniejsze jest to,
      // że nie powstaje wtedy ŻADEN wiersz w `impersonation_sessions`. Wpis
      // audytowy bez podszycia zaśmieca dowód i podnosi fałszywy alarm.
      happyPath();
      h.userResponse = response;
      await expect(
        callServerFn(startImpersonation, { data: startInput(), context: context() }),
      ).rejects.toThrow();
      expect(h.authCalls.map((call) => call.step)).toEqual(["getUserById"]);
      expect(db().chainsFor("impersonation_sessions")).toEqual([]);
    },
  );

  it("pyta o DOKŁADNIE ten identyfikator, który przyszedł na wejściu", async () => {
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(h.authCalls[0]).toEqual({ step: "getUserById", args: IDS.target });
  });
});

// ---------------------------------------------------------------------------
// 5. GRANICA NAJEMCY - CEL W TYM SAMYM TENANCIE.
// ---------------------------------------------------------------------------

describe("podszycie - granica najemcy", () => {
  const CROSS_TENANT = "Forbidden: target user is outside your tenant";
  const UNVERIFIED = "Forbidden: could not verify tenant";

  it("odmawia, gdy cel jest w INNYM tenancie", async () => {
    // REGRESJA ZGŁOSZONEJ DZIURY. `is_super_admin()` mówi wyłącznie
    // „wołający jest super adminem WE WŁASNYM tenancie" - o celu nie mówi nic.
    // Dalej pracuje klucz serwisowy, czyli poza RLS, więc bez tego porównania
    // super admin tenanta A wystawiał sobie token logowania do konta z B.
    happyPath({ targetProfile: ok({ tenant_id: IDS.otherTenant }) });
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow(CROSS_TENANT);
  });

  it("przy celu z obcego tenanta NIE czyta konta, NIE generuje tokenu, NIE pisze audytu", async () => {
    // NAJWAŻNIEJSZA ASERCJA SEKCJI: magic link ma NIE POWSTAĆ. Token jest ważny
    // niezależnie od tego, czy handler go odda, więc odmowa musi wyprzedzić
    // pracę - sprawdzenie granicy stoi PRZED `generateLink`.
    happyPath({ targetProfile: ok({ tenant_id: IDS.otherTenant }) });
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow();
    expect(h.authCalls).toEqual([]);
    expect(db().chainsFor("impersonation_sessions")).toEqual([]);
  });

  it("komunikat dla braku profilu celu jest IDENTYCZNY jak dla obcego tenanta", async () => {
    // ZAKAZ WYROCZNI: gdyby „nie ma takiego profilu" brzmiało inaczej niż
    // „inny tenant", funkcja potwierdzałaby istnienie identyfikatora w obcym
    // tenancie - czyli oddawała informację, której wołający nie ma prawa mieć.
    happyPath({ targetProfile: ok(null) });
    const missing = await rejection(() =>
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    );
    db().reset();
    h.authCalls = [];
    happyPath({ targetProfile: ok({ tenant_id: IDS.otherTenant }) });
    const foreign = await rejection(() =>
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    );
    expect(errorMessage(missing)).toBe(CROSS_TENANT);
    expect(errorMessage(missing)).toBe(errorMessage(foreign));
  });

  it("odmawia, gdy odczyt profilu CELU padł", async () => {
    // Fail closed: brak odpowiedzi bazy o najemcy celu nie może znaczyć „pewnie
    // swój". Komunikat jest INNY niż przy obcym tenancie, bo nie mówi nic
    // o istnieniu konta - mówi o niedostępności weryfikacji.
    happyPath({ targetProfile: fail("connection reset") });
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow(UNVERIFIED);
    expect(h.authCalls).toEqual([]);
    expect(db().chainsFor("impersonation_sessions")).toEqual([]);
  });

  const ACTOR_DENIALS: readonly { label: string; profile: SupabaseResult }[] = [
    { label: "brak wiersza profilu aktora", profile: ok(null) },
    { label: "profil aktora z `tenant_id: null`", profile: ok({ tenant_id: null }) },
    { label: "odczyt profilu aktora PADŁ", profile: fail("connection reset") },
  ];

  it.each(ACTOR_DENIALS)("odmawia, gdy $label", async ({ profile }) => {
    // ZMIANA KONTRAKTU WOBEC POPRZEDNIEJ WERSJI TEGO PLIKU, świadoma: dopóki
    // najemca był TYLKO etykietą wiersza audytu, błąd odczytu profilu mógł nie
    // blokować podszycia (wpis powstawał z `tenant_id = null`). Odkąd najemca
    // jest PREDYKATEM BEZPIECZEŃSTWA - to z nim porównujemy tenant celu - brak
    // odpowiedzi znaczy odmowę. `profiles.tenant_id` jest w schemacie NOT NULL,
    // więc zaostrzenie nie odbiera żadnej działającej ścieżki.
    happyPath({ actorProfile: profile });
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow(UNVERIFIED);
    expect(h.authCalls).toEqual([]);
    expect(db().chainsFor("impersonation_sessions")).toEqual([]);
  });

  it("ścieżka zgodna: oba profile w tym samym tenancie", async () => {
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(insertedRow().tenant_id).toBe(IDS.tenant);
  });

  it("pyta o profil aktora PIERWSZY, potem o profil celu", async () => {
    // Kolejność jest tu treścią reguły: najemca aktora jest punktem odniesienia,
    // więc musi być znany, zanim cokolwiek porównamy z celem.
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    const [first, second] = db().chainsFor("profiles");
    expect(first?.argsOf("eq")).toEqual(["id", IDS.actor]);
    expect(second?.argsOf("eq")).toEqual(["id", IDS.target]);
    expect(second?.argsOf("select")).toEqual(["tenant_id"]);
  });
});

// ---------------------------------------------------------------------------
// 5b. RANGA CELU - bez podszycia pod innego super_admina.
// ---------------------------------------------------------------------------
// Magic link loguje JAKO cel i omija jego TOTP: podszycie pod równorzędnego
// super_admina dawałoby sesję najwyższej rangi bez jego drugiego składnika.

describe("podszycie - ranga celu", () => {
  it("odmawia podszycia pod super_admina - bez konta celu, tokenu i audytu", async () => {
    happyPath({ targetRoles: ok([{ role: "editor" }, { role: "super_admin" }]) });
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("Forbidden: cannot impersonate a super_admin");
    expect(h.authCalls).toEqual([]);
    expect(db().chainsFor("impersonation_sessions")).toEqual([]);
  });

  it("czyta role celu po identyfikatorze celu, w najemcy aktora", async () => {
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    const roles = chain("user_roles");
    expect(roles.argsOf("select")).toEqual(["role"]);
    expect(roles.calls.filter((call) => call.method === "eq").map((call) => call.args)).toEqual([
      ["user_id", IDS.target],
      ["tenant_id", IDS.tenant],
    ]);
  });

  it("fail closed: błąd odczytu ról celu to odmowa, nie brak ról", async () => {
    happyPath({ targetRoles: fail("connection reset") });
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("Forbidden: could not verify target role");
    expect(h.authCalls).toEqual([]);
    expect(db().chainsFor("impersonation_sessions")).toEqual([]);
  });

  it("admin i redakcja pozostają dostępne do podszycia", async () => {
    happyPath({ targetRoles: ok([{ role: "admin" }, { role: "editor" }]) });
    const result = await callServerFn<{ ok: boolean }>(startImpersonation, {
      data: startInput(),
      context: context(),
    });
    expect(result.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 6. NAJEMCA AKTORA W WIERSZU AUDYTU.
// ---------------------------------------------------------------------------

describe("podszycie - najemca aktora we wpisie audytowym", () => {
  it("profil aktora z najemcą daje `tenant_id` = najemca aktora", async () => {
    // Po zamknięciu granicy najemca aktora JEST najemcą celu, więc jedna
    // kolumna w audycie wystarcza - i nigdy nie jest `null`. Pozostałe kształty
    // odczytu (brak wiersza, `tenant_id: null`, błąd) są teraz ODMOWĄ i mieszkają
    // w sekcji 5.
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(insertedRow().tenant_id).toBe(IDS.tenant);
  });

  it("czyta profil aktora PIERWSZY - po `id` z kontekstu", async () => {
    // Pomyłka tutaj wpisałaby do audytu najemcę osoby, pod którą się
    // podszywamy, czyli wskazywała nie tego, kto ponosi odpowiedzialność.
    // Bierzemy PIERWSZY łańcuch `profiles` świadomie: ostatni jest teraz
    // odczytem profilu CELU.
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    const profiles = db().chainsFor("profiles")[0];
    expect(profiles?.argsOf("select")).toEqual(["tenant_id"]);
    expect(profiles?.argsOf("eq")).toEqual(["id", IDS.actor]);
    expect(profiles?.has("maybeSingle")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 7. TOKEN MAGIC LINK.
// ---------------------------------------------------------------------------

describe("podszycie - token magic link", () => {
  it("prosi o magic link DLA ADRESU CELU", async () => {
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(h.authCalls[1]).toEqual({
      step: "generateLink",
      args: { type: "magiclink", email: TARGET_EMAIL },
    });
  });

  const LINK_FAILURES: readonly { label: string; response: GenerateLinkResponse }[] = [
    { label: "brak `data`", response: { data: null, error: null } },
    {
      label: "`properties` jest `null`",
      response: { data: { properties: null }, error: null },
    },
    {
      label: "token pusty (wartość FAŁSZYWA, ale PRAWIDŁOWA)",
      response: { data: { properties: { hashed_token: "" } }, error: null },
    },
    {
      label: "błąd bez komunikatu",
      response: { data: null, error: {} },
    },
  ];

  it.each(LINK_FAILURES)("odmawia z komunikatem domyślnym, gdy $label", async ({ response }) => {
    // `linkErr?.message ?? "Could not generate impersonation token"` - te
    // cztery kształty mają dać JEDEN czytelny komunikat, nie „undefined”.
    happyPath();
    h.linkResponse = response;
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("Could not generate impersonation token");
  });

  it("przy braku tokenu NIE powstaje wiersz audytu", async () => {
    happyPath();
    h.linkResponse = { data: null, error: null };
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow();
    expect(db().chainsFor("impersonation_sessions")).toEqual([]);
  });

  it("przekazuje komunikat błędu z warstwy auth", async () => {
    happyPath();
    h.linkResponse = { data: null, error: { message: "email rate limit exceeded" } };
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("email rate limit exceeded");
  });

  it("stan faktyczny: błąd z komunikatem PUSTYM daje wyjątek bez treści", async () => {
    // KONTROLA DODATNIA do defektu niżej - przypina to, co jest dziś.
    happyPath();
    h.linkResponse = { data: null, error: { message: "" } };
    const err = await rejection(() =>
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    );
    expect(err).toBeInstanceOf(Error);
    expect(errorMessage(err)).toBe("");
  });

  it.fails("DEFEKT: błąd z komunikatem PUSTYM gubi treść odmowy", async () => {
    // CO JEST ZŁE: `linkErr?.message ?? "Could not generate impersonation token"`
    // używa `??`, które łapie tylko `null`/`undefined`. Komunikat `""` jest
    // wartością FAŁSZYWĄ, ALE PRAWIDŁOWĄ - przechodzi na wyjście i staje się
    // treścią wyjątku.
    //
    // SKUTEK DLA UŻYTKOWNIKA: super admin klika „Zaloguj jako”, podszycie się
    // nie udaje, a toast jest PUSTY - nie ma czego wkleić do zgłoszenia i nie
    // wiadomo, czy to limit wysyłki, czy konto bez adresu.
    //
    // DLACZEGO NAPRAWA TO OSOBNA PRACA: to samo `??` na komunikacie błędu
    // powtarza się w kilku funkcjach serwerowych, więc poprawka to decyzja
    // o jednym helperze („komunikat albo domyślny”) i przejrzenie wszystkich
    // miejsc, a nie zmiana jednej linii w tym pliku.
    happyPath();
    h.linkResponse = { data: null, error: { message: "" } };
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("Could not generate impersonation token");
  });
});

// ---------------------------------------------------------------------------
// 8. WIERSZ AUDYTU I WYNIK.
// ---------------------------------------------------------------------------

describe("podszycie - wpis audytowy i wynik", () => {
  it("wstawia DOKŁADNIE sześć pól i pyta o `id`", async () => {
    happyPath();
    h.headers = {
      "x-forwarded-for": "203.0.113.7, 70.41.3.18",
      "user-agent": "Mozilla/5.0 (test)",
    };
    await callServerFn(startImpersonation, {
      data: startInput({ reason: "zgłoszenie 42" }),
      context: context(),
    });
    expect(insertedRow()).toEqual({
      actor_user_id: IDS.actor,
      target_user_id: IDS.target,
      tenant_id: IDS.tenant,
      reason: "zgłoszenie 42",
      ip: "70.41.3.18",
      user_agent: "Mozilla/5.0 (test)",
    });
    const sessions = chain("impersonation_sessions");
    expect(sessions.argsOf("select")).toEqual(["id"]);
    expect(sessions.has("single")).toBe(true);
  });

  const ORIGINS: readonly {
    label: string;
    headers: Record<string, string> | null;
    ip: string | null;
    userAgent: string | null;
  }[] = [
    {
      label: "`cf-connecting-ip` wygrywa z `x-forwarded-for`",
      headers: { "cf-connecting-ip": "198.51.100.9", "x-forwarded-for": "203.0.113.7" },
      ip: "198.51.100.9",
      userAgent: null,
    },
    {
      label: "z `x-forwarded-for` bierzemy OSTATNI adres - proxy, nie deklarację klienta",
      headers: { "x-forwarded-for": "203.0.113.7, 70.41.3.18" },
      ip: "70.41.3.18",
      userAgent: null,
    },
    {
      label: "`x-real-ip` jako ostatnia deska ratunku",
      headers: { "x-real-ip": "192.0.2.44" },
      ip: "192.0.2.44",
      userAgent: null,
    },
    {
      label: 'pusty `x-forwarded-for` (FAŁSZYWY, ale PRAWIDŁOWY) daje `null`, nie `""`',
      headers: { "x-forwarded-for": "" },
      ip: null,
      userAgent: null,
    },
    {
      label: "brak nagłówków - wiersz powstaje bez `ip` i `user_agent`",
      headers: {},
      ip: null,
      userAgent: null,
    },
    {
      label: "BRAK kontekstu żądania - `getRequest()` rzuca, wiersz i tak powstaje",
      headers: null,
      ip: null,
      userAgent: null,
    },
  ];

  it.each(ORIGINS)("$label", async ({ headers, ip, userAgent }) => {
    // Dziennik podszyć ma odpowiadać na pytanie „skąd”, ale metadane są
    // best-effort: brak nagłówka albo brak kontekstu żądania NIE MOŻE blokować
    // zapisu śladu. Odmowa należy się za brak granicy najemcy, nie za brak UA.
    //
    // KOLEJNOŚĆ NAGŁÓWKÓW jest wspólna dla całego repo (`clientIpFromHeaders`):
    // `cf-connecting-ip` -> `x-real-ip` -> OSTATNI wpis `x-forwarded-for`.
    // Pierwszy wpis XFF pochodzi od KLIENTA - dowód „skąd” oparty na wartości,
    // którą wpisuje sam podejrzany, nie jest dowodem. „unknown” sprowadzamy do
    // NULL, bo w wierszu audytu brak dowodu jest uczciwszy niż napis udający adres.
    happyPath();
    h.headers = headers;
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(insertedRow().ip).toBe(ip);
    expect(insertedRow().user_agent).toBe(userAgent);
  });

  it("żądanie BEZ nagłówków - wiersz powstaje, a podszycie NIE jest odmawiane", async () => {
    // Czwarty stan kontekstu żądania, osobny od „są nagłówki" i od „getRequest()
    // rzuca": obiekt żądania jest, ale nie niesie `headers`. Dzieje się tak poza
    // ścieżką HTTP - w zadaniu w tle albo pod adapterem podającym uproszczone
    // żądanie. Metadane dziennika są best-effort, więc ma zadziałać ta sama
    // reguła co przy wyjątku: wiersz audytu POWSTAJE, tylko bez `ip` i `user_agent`.
    // Odmowa należy się za brak granicy najemcy, nie za brak nagłówków.
    happyPath();
    h.requestWithoutHeaders = true;
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(insertedRow().ip).toBeNull();
    expect(insertedRow().user_agent).toBeNull();
  });

  it("obcina `user_agent` do 500 znaków", async () => {
    // Kolumna jest tekstowa i bez limitu, ale nagłówek przychodzi od klienta -
    // bez obcięcia dowolnie długi UA rośnie w dzienniku audytu bez granicy.
    happyPath();
    h.headers = { "user-agent": "u".repeat(900) };
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(insertedRow().user_agent).toHaveLength(500);
  });

  const REASON_ROWS: readonly { label: string; reason: unknown; stored: string | null }[] = [
    {
      label: "powód podany trafia do audytu",
      reason: "kontrola zgłoszenia",
      stored: "kontrola zgłoszenia",
    },
    { label: "brak powodu zapisuje `null`", reason: undefined, stored: null },
    { label: "powód PUSTY zapisuje pusty napis, nie `null`", reason: "", stored: "" },
  ];

  it.each(REASON_ROWS)("$label", async ({ reason, stored }) => {
    // `data.reason ?? null`: pusty napis jest wartością FAŁSZYWĄ, ale
    // PRAWIDŁOWĄ, więc idzie do bazy jako `""`. Rozróżnienie „nie podano”
    // (`null`) od „podano nic” (`""`) jest w audycie realną różnicą.
    happyPath();
    await callServerFn(startImpersonation, {
      data: startInput(reason === undefined ? {} : { reason }),
      context: context(),
    });
    expect(insertedRow().reason).toBe(stored);
  });

  const AUDIT_FAILURES: readonly { label: string; response: SupabaseResult }[] = [
    { label: "zapis audytu padł", response: fail("insert violates policy", "42501") },
    { label: "zapis nie oddał wiersza", response: ok(null) },
  ];

  it.each(AUDIT_FAILURES)("odmawia, gdy $label", async ({ response }) => {
    happyPath();
    db().setResponse("impersonation_sessions", response);
    await expect(
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    ).rejects.toThrow("Could not record impersonation session");
  });

  it.each(AUDIT_FAILURES)("gdy $label, token NIE WYCHODZI z funkcji", async ({ response }) => {
    // NAJWAŻNIEJSZA WŁASNOŚĆ BEZPIECZEŃSTWA tej funkcji: bez śladu nie ma
    // podszycia. Token magic link w tym momencie już istnieje w Supabase, ale
    // handler nie może go oddać - inaczej powstałaby sesja pod cudzym kontem,
    // o której nie ma ani jednego wiersza dowodu.
    happyPath();
    db().setResponse("impersonation_sessions", response);
    const err = await rejection(() =>
      callServerFn(startImpersonation, { data: startInput(), context: context() }),
    );
    expect(errorMessage(err)).toBe("Could not record impersonation session");
    expect(errorMessage(err)).not.toContain(TOKEN_HASH);
    expect(JSON.stringify(err)).not.toContain(TOKEN_HASH);
  });

  it("wynik ma DOKŁADNIE pięć pól - nic ponad to, co potrzebne klientowi", async () => {
    // RODO/minimalizacja: klient potrzebuje tokenu, adresu (do etykiety
    // banera), identyfikatora celu i sesji audytowej. Cokolwiek więcej
    // (rola celu, jego najemca, metadane konta) wyciekałoby do przeglądarki.
    happyPath();
    const result = await callServerFn<Record<string, unknown>>(startImpersonation, {
      data: startInput(),
      context: context(),
    });
    expect(Object.keys(result).sort()).toEqual([
      "email",
      "ok",
      "sessionId",
      "targetUserId",
      "tokenHash",
    ]);
    expect(result).toEqual({
      ok: true,
      tokenHash: TOKEN_HASH,
      email: TARGET_EMAIL,
      targetUserId: IDS.target,
      sessionId: IDS.session,
    });
  });

  it("token NIE jest zbudowany z adresu e-mail celu", async () => {
    // Gdyby „hash” zawierał adres, sam token stawałby się nośnikiem danych
    // osobowych w sessionStorage przeglądarki i w logach.
    happyPath();
    const result = await callServerFn<{ tokenHash: string }>(startImpersonation, {
      data: startInput(),
      context: context(),
    });
    expect(result.tokenHash).not.toContain(TARGET_EMAIL);
    expect(result.tokenHash).not.toContain("example.com");
  });

  it("kolejność kroków: rola, profil aktora, profil celu, ranga celu, konto celu, token, audyt", async () => {
    // Kolejność JEST regułą, nie szczegółem: każdy krok dalej jest droższy
    // i bardziej nieodwracalny od poprzedniego. Oba odczyty `profiles` stoją
    // PRZED `generateLink`, więc odmowa za obcy tenant wyprzedza powstanie
    // magic linku - a nie tylko jego zwrócenie.
    happyPath();
    await callServerFn(startImpersonation, { data: startInput(), context: context() });
    expect(rpcCalls.map((call) => call.name)).toEqual(["is_super_admin"]);
    expect(h.authCalls.map((call) => call.step)).toEqual(["getUserById", "generateLink"]);
    expect(db().chains.map((entry) => entry.table)).toEqual([
      "profiles",
      "profiles",
      "user_roles",
      "impersonation_sessions",
    ]);
  });
});

// ---------------------------------------------------------------------------
// 9. `endImpersonation` - zamknięcie śladu.
// ---------------------------------------------------------------------------

describe("podszycie - endImpersonation", () => {
  const REJECTED: readonly { label: string; input: unknown }[] = [
    { label: "brak wejścia", input: undefined },
    { label: "wejście `null`", input: null },
    { label: "pusty obiekt", input: {} },
    { label: "`sessionId` liczbą", input: { sessionId: 1 } },
    { label: "`sessionId` jako `null`", input: { sessionId: null } },
  ];

  it.each(REJECTED)("walidator odrzuca: $label", ({ input }) => {
    expect(() => validateServerFnInput(endImpersonation, input)).toThrow("sessionId required");
  });

  it("stan faktyczny: PUSTY `sessionId` przechodzi walidator", () => {
    // Przypięcie faktu, nie pochwała: walidator sprawdza TYP, nie treść.
    // Skutek jest niegroźny (filtr `id = ''` nie trafia w nic i baza odrzuci
    // rzutowanie na uuid), ale test ma to mówić wprost, żeby nikt nie zakładał
    // walidacji formatu tam, gdzie jej nie ma.
    const parsed = validateServerFnInput<{ sessionId: string }>(endImpersonation, {
      sessionId: "",
    });
    expect(parsed.sessionId).toBe("");
  });

  it("zamyka wiersz ZAWĘŻONY do aktora - trzy filtry, nie jeden", async () => {
    // TU JEST CAŁA OBRONA TEJ FUNKCJI. Nie ma bramki roli (świadomie), więc
    // gdyby zniknął `eq("actor_user_id", …)`, każdy zalogowany użytkownik
    // mógłby oznaczyć dowolną sesję podszycia jako zakończoną - czyli
    // sfałszować ślad audytowy cudzej operacji.
    db().setResponse("impersonation_sessions", ok(null));
    await callServerFn(endImpersonation, {
      data: { sessionId: IDS.session },
      context: context(),
    });
    const sessions = chain("impersonation_sessions");
    expect(sessions.calls.map((call) => call.method)).toEqual(["update", "eq", "eq", "is"]);
    expect(sessions.calls[1]?.args).toEqual(["id", IDS.session]);
    expect(sessions.calls[2]?.args).toEqual(["actor_user_id", IDS.actor]);
    expect(sessions.calls[3]?.args).toEqual(["ended_at", null]);
  });

  it("nie zamyka wiersza JUŻ zamkniętego (`is ended_at null`)", async () => {
    // Bez tego filtra powtórne kliknięcie „Wróć do siebie” przesunęłoby
    // stempel zakończenia, czyli skróciło udokumentowany czas podszycia.
    db().setResponse("impersonation_sessions", ok(null));
    await callServerFn(endImpersonation, {
      data: { sessionId: IDS.session },
      context: context(),
    });
    expect(chain("impersonation_sessions").argsOf("is")).toEqual(["ended_at", null]);
  });

  it("stempluje `ended_at` USTALONYM czasem, bez innych pól", async () => {
    db().setResponse("impersonation_sessions", ok(null));
    await callServerFn(endImpersonation, {
      data: { sessionId: IDS.session },
      context: context(),
    });
    expect(updatedRow()).toEqual({ ended_at: BASE_NOW_ISO });
  });

  it("NIE pyta o rolę - bramką jest zawężenie do aktora", async () => {
    // Świadoma asymetria wobec `startImpersonation`. Test pilnuje, żeby nikt
    // nie „poprawił” tego dokładaniem `is_super_admin`: super admin, który
    // JEST w trakcie podszycia, ma w tym momencie sesję CELU, więc bramka
    // roli zablokowałaby mu powrót do własnego konta.
    db().setResponse("impersonation_sessions", ok(null));
    await callServerFn(endImpersonation, {
      data: { sessionId: IDS.session },
      context: context(),
    });
    expect(rpcCalls).toEqual([]);
  });

  it("nie tyka żadnej innej tabeli", async () => {
    db().setResponse("impersonation_sessions", ok(null));
    await callServerFn(endImpersonation, {
      data: { sessionId: IDS.session },
      context: context(),
    });
    expect(new Set(db().chains.map((entry) => entry.table))).toEqual(
      new Set(["impersonation_sessions"]),
    );
  });

  it("stan faktyczny: oddaje `ok: true` także wtedy, gdy NIC nie zamknął", async () => {
    // Handler nie czyta ani błędu, ani liczby zmienionych wierszy - zawsze
    // `{ ok: true }`. To jest zamierzone (klient woła to jako best-effort
    // w `finally`), ale znaczy, że sukces w odpowiedzi NIE JEST dowodem
    // zamknięcia śladu. Test mówi to wprost, żeby nikt nie budował na tym
    // sukcesie interfejsu „ślad zamknięty”.
    db().setResponse("impersonation_sessions", fail("row not found"));
    const result = await callServerFn(endImpersonation, {
      data: { sessionId: IDS.session },
      context: context("99999999-9999-4999-8999-999999999999"),
    });
    expect(result).toEqual({ ok: true });
  });
});
