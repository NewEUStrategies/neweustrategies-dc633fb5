// KATALOG CZŁONKÓW - WARSTWA SERWEROWA (`src/lib/admin/membersDirectory.functions.ts`).
//
// Do tego pliku warstwa stała na ZERZE (133 linie, 31 funkcji, 187 gałęzi):
// jedyny test obszaru (`membersDirectoryPanel.test.tsx`) mockuje cały moduł
// pustymi obiektami, więc nie wykonywał ani jednej linii handlera.
//
// PRZEDMIOT DOWODU - to, na czym operator podejmuje decyzję o człowieku:
//   1. WARSTWA, FILTR I LICZNIK - liczy je RPC `admin_members_directory` tą
//      samą funkcją co bramki treści (reguły: `members_directory_tier_test.sql`);
//      tu dowodem jest to, że plik pyta RPC i niczego nie dolicza po swojemu;
//   2. PIENIĄDZE - pozycje per waluta z RPC, nigdy zsumowane;
//   3. GRANICA NAJEMCY - klient serwisowy omija RLS, więc KAŻDE zapytanie musi
//      nieść `tenant_id` WOŁAJĄCEGO, nigdy celu;
//   4. AWARIA ODCZYTU NIE UDAJE PUSTKI - także odpowiedź RPC bez listy;
//   5. NADANIE i COFNIĘCIE - wygaszenie poprzedniego nadania, termin w miesiącach
//      kalendarzowych, ślad audytowy, który mówi prawdę.
//
// CZEGO TEN HARNESS NIE UDAJE: middleware `requireAdmin` (patrz nagłówek
// `@/test/serverFnHarness`). Jego obecność jest sprawdzana strukturalnie
// w sekcji 0; o tym, kto przechodzi bramkę, rozstrzyga sama bramka i jej testy.
//
// RODO: wyłącznie adresy `example.com` / `example.org`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import {
  fail,
  ok,
  supabaseFromStub,
  type SupabaseFromStub,
  type SupabaseResult,
} from "@/test/supabaseChain";
import {
  callServerFn,
  serverFnMiddlewareNames,
  validateServerFnInput,
  type ServerFnContext,
} from "@/test/serverFnHarness";

const h = vi.hoisted(() => ({
  db: null as SupabaseFromStub | null,
  rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
  rpcResult: { data: null, error: null } as { data: unknown; error: { message: string } | null },
  syncCalls: [] as Record<string, unknown>[],
  /** Odpowiedź `syncMemberToCrm` - `null` = synchronizacja nie doszła do skutku. */
  syncSnapshot: { leadId: "lead-1", companyCreated: false } as {
    leadId: string;
    companyCreated: boolean;
  } | null,
}));

vi.mock("@tanstack/react-start", async () => {
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return serverFnStubModule();
});
vi.mock("@/integrations/supabase/require-staff", () => ({
  requireAdmin: { name: "requireAdmin" },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (!h.db) throw new Error("test: atrapa bazy nieustawiona");
      return h.db.from(table);
    },
  },
}));
vi.mock("@/lib/crm/memberSync.server", () => ({
  syncMemberToCrm: async (_admin: unknown, input: Record<string, unknown>) => {
    h.syncCalls.push(input);
    return h.syncSnapshot;
  },
}));

import {
  addCalendarMonthsUtc,
  getMemberBilling,
  listMembers,
  revokeMemberTier,
  setMemberTier,
  syncMembersWithCrm,
  type MemberBillingResult,
  type MemberDirectoryResult,
} from "@/lib/admin/membersDirectory.functions";

const T = {
  caller: "11111111-1111-4111-8111-111111111111",
  tenant: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ana: "a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1",
  bob: "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2",
  cyd: "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3",
  grant: "d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4",
} as const;

/** Zegar testu - stały, żeby reguły dat nie zależały od dnia uruchomienia. */
const NOW = new Date("2026-06-15T12:00:00.000Z");
const PAST = "2026-01-01T00:00:00.000Z";
const FUTURE = "2027-01-01T00:00:00.000Z";

/** Kontekst wołającego. Najemcę i katalog czyta klient UŻYTKOWNIKA, nie serwisowy. */
function context(tenantId: string | null = T.tenant): ServerFnContext {
  const user = supabaseFromStub();
  user.setResponse("profiles", ok(tenantId === null ? null : { tenant_id: tenantId }));
  return {
    supabase: {
      from: user.from,
      rpc: (name: string, args: Record<string, unknown>) => {
        h.rpcCalls.push({ name, args });
        return Promise.resolve(h.rpcResult);
      },
    },
    userId: T.caller,
  };
}

function db(): SupabaseFromStub {
  if (!h.db) throw new Error("test: atrapa bazy nieustawiona");
  return h.db;
}

/** Każdy łańcuch klienta serwisowego MUSI nieść `tenant_id` wołającego. */
function expectEveryChainTenantScoped(): void {
  for (const chain of db().chains) {
    const scoped = chain.calls.some(
      (call) =>
        (call.method === "eq" && call.args[0] === "tenant_id" && call.args[1] === T.tenant) ||
        (call.method === "insert" &&
          (call.args[0] as { tenant_id?: string } | undefined)?.tenant_id === T.tenant),
    );
    expect(scoped, `łańcuch ${chain.table} bez zawężenia do najemcy`).toBe(true);
  }
}

/** Wiersz RPC - wartości domyślne: osoba bez nadań, subskrypcji i wpłat. */
function member(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    user_id: id,
    email: `${id.slice(0, 4)}@example.com`,
    display_name: `Osoba ${id.slice(0, 4)}`,
    job_title: null,
    company: null,
    created_at: PAST,
    tier_key: "reader",
    tier_source: "default",
    grant_id: null,
    grant_source: null,
    grant_expires_at: null,
    subscription_status: null,
    subscription_period_end: null,
    payments: [],
    payments_count: 0,
    last_payment_at: null,
    ...overrides,
  };
}

const TIERS = [
  { key: "reader", name_pl: "Czytelnik", name_en: "Reader", rank: 0 },
  { key: "member", name_pl: "Członek", name_en: "Member", rank: 10 },
  { key: "pro", name_pl: "", name_en: "Pro", rank: 30 },
];

interface Plan {
  tiers?: SupabaseResult;
  members?: Record<string, unknown>[];
  total?: number;
  leads?: unknown[];
  companies?: unknown[];
  errorOn?: string;
}

function plan(p: Plan = {}): void {
  const d = db();
  const members = p.members ?? [];
  h.rpcResult = ok({ total: p.total ?? members.length, rows: members });
  d.setResponse("membership_tiers", p.tiers ?? ok(TIERS));
  const table = (name: string, rows: unknown[] | undefined) =>
    d.setResponse(name, p.errorOn === name ? fail("permission denied") : ok(rows ?? []));
  table("crm_leads", p.leads);
  table("crm_companies", p.companies);
}

async function list(input: unknown = {}, ctx = context()): Promise<MemberDirectoryResult> {
  return callServerFn<MemberDirectoryResult>(listMembers, { data: input, context: ctx });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  h.db = supabaseFromStub();
  h.rpcCalls = [];
  h.syncCalls = [];
  h.syncSnapshot = { leadId: "lead-1", companyCreated: false };
  return () => vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// 0. OBUDOWA
// ---------------------------------------------------------------------------

describe("katalog członków - obudowa server functions", () => {
  it.each([
    ["listMembers", listMembers],
    ["getMemberBilling", getMemberBilling],
    ["setMemberTier", setMemberTier],
    ["revokeMemberTier", revokeMemberTier],
    ["syncMembersWithCrm", syncMembersWithCrm],
  ])("%s stoi za bramką `requireAdmin`", (_name, fn) => {
    expect(serverFnMiddlewareNames(fn)).toEqual(["requireAdmin"]);
  });

  it("walidator listy: wartości domyślne, przycinanie, granice strony i długości", () => {
    expect(validateServerFnInput(listMembers, undefined)).toEqual({
      search: null,
      tierKey: null,
      page: 1,
    });
    expect(validateServerFnInput(listMembers, { search: "  ana  " })).toMatchObject({
      search: "ana",
    });
    expect(() => validateServerFnInput(listMembers, { page: 0 })).toThrow(ZodError);
    expect(() => validateServerFnInput(listMembers, { page: 401 })).toThrow(ZodError);
    expect(() => validateServerFnInput(listMembers, { search: "x".repeat(161) })).toThrow(ZodError);
  });

  it("walidator nadania: UUID, niepusta warstwa, miesiące 1-120 albo bezterminowo", () => {
    const base = { userId: T.ana, tierKey: "pro" };
    expect(validateServerFnInput(setMemberTier, base)).toEqual({
      ...base,
      months: null,
      note: null,
    });
    expect(() => validateServerFnInput(setMemberTier, { ...base, userId: "x" })).toThrow(ZodError);
    expect(() => validateServerFnInput(setMemberTier, { ...base, tierKey: "  " })).toThrow(
      ZodError,
    );
    expect(() => validateServerFnInput(setMemberTier, { ...base, months: 0 })).toThrow(ZodError);
    expect(() => validateServerFnInput(setMemberTier, { ...base, months: 121 })).toThrow(ZodError);
    expect(() => validateServerFnInput(revokeMemberTier, { grantId: "x" })).toThrow(ZodError);
    expect(() => validateServerFnInput(getMemberBilling, { userId: "x" })).toThrow(ZodError);
    expect(validateServerFnInput(syncMembersWithCrm, undefined)).toEqual({
      cursor: null,
      batchSize: 25,
    });
    expect(() => validateServerFnInput(syncMembersWithCrm, { batchSize: 101 })).toThrow(ZodError);
  });
});

// ---------------------------------------------------------------------------
// 1. GRANICA NAJEMCY
// ---------------------------------------------------------------------------

describe("katalog członków - granica najemcy", () => {
  it("wołający bez najemcy dostaje odmowę, a baza nie jest pytana WCALE", async () => {
    plan({ members: [member(T.ana)] });
    await expect(list({}, context(null))).rejects.toThrow("Forbidden: missing tenant");
    expect(db().chains).toHaveLength(0);
    expect(h.rpcCalls).toHaveLength(0);
  });

  it("KAŻDE zapytanie klienta serwisowego jest zawężone do najemcy WOŁAJĄCEGO", async () => {
    plan({
      members: [member(T.ana, { email: "Ana@Example.com" })],
      leads: [
        {
          id: "lead-1",
          email_norm: "ana@example.com",
          stage: "won",
          company_id: "co-1",
          company: null,
        },
      ],
      companies: [{ id: "co-1", name: "Nowak Consulting" }],
    });
    await list();
    // Osoby, nadania, subskrypcje i wpłaty oddaje RPC z najemcą z sesji - klient
    // serwisowy czyta już tylko nazwy warstw i CRM.
    expect(
      db()
        .chains.map((chain) => chain.table)
        .sort(),
    ).toEqual(["crm_companies", "crm_leads", "membership_tiers"]);
    expectEveryChainTenantScoped();
  });
});

// ---------------------------------------------------------------------------
// 2. WARSTWA, FILTR I STRONY Z BAZY
// ---------------------------------------------------------------------------

describe("katalog członków - warstwa, filtr i strony z bazy", () => {
  it("filtr warstwy, fraza i strona jadą do RPC, a licznik jest PO filtrze", async () => {
    // Wcześniej serwer pomijał `tierKey`: panel filtrował wczytaną stronę,
    // a stronicowanie obiecywało stron tyle, ile ma cały katalog.
    plan({ members: [member(T.ana, { tier_key: "pro", tier_source: "organization" })], total: 26 });
    const result = await list({ search: "  ana%  ", tierKey: "pro", page: 2 });
    expect(h.rpcCalls).toEqual([
      {
        name: "admin_members_directory",
        args: { p_search: "ana%", p_tier_key: "pro", p_limit: 25, p_offset: 25 },
      },
    ]);
    expect(result).toMatchObject({ total: 26, page: 2, pageSize: 25 });
    expect(result.rows[0]).toMatchObject({
      tierKey: "pro",
      tierName: "Pro",
      tierSource: "organization",
    });
  });

  it("bez filtrów: parametry puste, pierwsza strona od zera", async () => {
    plan();
    await list({ search: "   " });
    expect(h.rpcCalls[0]?.args).toEqual({
      p_search: null,
      p_tier_key: null,
      p_limit: 25,
      p_offset: 0,
    });
  });

  it("subskrypcja `pending` NIE podnosi warstwy - stan jest tylko pokazany", async () => {
    // Baza oddaje warstwę domyślną i stan `pending`; dawne liczenie po stronie
    // serwera robiło z tego opłaconą warstwę, której bramki nie otwierały.
    plan({
      members: [member(T.bob, { subscription_status: "pending", subscription_period_end: FUTURE })],
    });
    expect((await list()).rows[0]).toMatchObject({
      tierKey: "reader",
      tierSource: "default",
      subscriptionStatus: "pending",
      subscriptionPeriodEnd: FUTURE,
    });
  });

  it("nadanie decydujące o warstwie niesie identyfikator i termin", async () => {
    plan({
      members: [
        member(T.ana, {
          tier_key: "member",
          tier_source: "grant",
          grant_id: T.grant,
          grant_expires_at: FUTURE,
        }),
      ],
    });
    expect((await list()).rows[0]).toMatchObject({
      tierName: "Członek",
      tierSource: "grant",
      grantId: T.grant,
      grantExpiresAt: FUTURE,
    });
  });

  it("warstwa spoza katalogu zostaje kluczem; katalog idzie po randze, nazwa PL, potem EN, potem klucz", async () => {
    plan({
      tiers: ok([TIERS[2], { key: "basic", name_pl: null, name_en: null, rank: null }, TIERS[1]]),
      members: [member(T.ana, { tier_key: "usunieta" })],
    });
    const result = await list();
    expect(result.rows[0]).toMatchObject({ tierKey: "usunieta", tierName: "usunieta" });
    expect(result.tiers).toEqual([
      { key: "basic", name: "basic", rank: 0 },
      { key: "member", name: "Członek", rank: 10 },
      { key: "pro", name: "Pro", rank: 30 },
    ]);
  });

  it("pusta strona oddaje licznik bazy i ten sam katalog warstw", async () => {
    plan({ tiers: ok([TIERS[2], TIERS[0]]), members: [], total: 7 });
    expect(await list({ page: 2 })).toEqual({
      rows: [],
      total: 7,
      page: 2,
      pageSize: 25,
      tiers: [
        { key: "reader", name: "Czytelnik", rank: 0 },
        { key: "pro", name: "Pro", rank: 30 },
      ],
    });
    expect(db().chainsFor("crm_leads")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 3. PIENIĄDZE
// ---------------------------------------------------------------------------

describe("katalog członków - wpłaty", () => {
  it("waluta główna to PIERWSZA pozycja RPC (ostatnia wpłata), reszta osobno - nic nie jest dodawane", async () => {
    plan({
      members: [
        member(T.ana, {
          payments: [
            { currency: "EUR", net_minor: 7000 },
            { currency: "PLN", net_minor: 15000 },
          ],
          payments_count: 3,
          last_payment_at: "2026-05-02T10:00:00.000Z",
        }),
      ],
    });
    expect((await list()).rows[0]).toMatchObject({
      paidCents: 7000,
      currency: "EUR",
      paidOther: [{ cents: 15000, currency: "PLN" }],
      paymentsCount: 3,
      lastPaymentAt: "2026-05-02T10:00:00.000Z",
    });
  });

  it("osoba bez wpłat ma zero, PLN i „nigdy”", async () => {
    plan({ members: [member(T.bob)] });
    expect((await list()).rows[0]).toMatchObject({
      paidCents: 0,
      currency: "PLN",
      paidOther: [],
      paymentsCount: 0,
      lastPaymentAt: null,
    });
  });
});

// ---------------------------------------------------------------------------
// 4. CRM
// ---------------------------------------------------------------------------

describe("katalog członków - CRM", () => {
  it("kontakt CRM jest dopasowany po adresie BEZ wielkości liter i spacji; firma z katalogu wygrywa z tekstem", async () => {
    plan({
      members: [
        member(T.ana, { email: "  Ana@Example.com " }),
        member(T.bob, { email: "bob@example.org" }),
        member(T.cyd, { email: "cyd@example.org" }),
      ],
      leads: [
        {
          id: "lead-a",
          email_norm: "ana@example.com",
          stage: "won",
          company_id: "co-1",
          company: "stara nazwa",
        },
        {
          id: "lead-b",
          email_norm: "bob@example.org",
          stage: "new",
          company_id: null,
          company: "Bob Sp. z o.o.",
        },
        {
          id: "lead-c",
          email_norm: "cyd@example.org",
          stage: "new",
          company_id: "co-missing",
          company: "Tekst",
        },
      ],
      companies: [{ id: "co-1", name: "Nowak Consulting" }],
    });
    const rows = (await list()).rows;
    expect(rows[0]).toMatchObject({
      crmLeadId: "lead-a",
      crmStage: "won",
      crmCompanyId: "co-1",
      crmCompanyName: "Nowak Consulting",
    });
    expect(rows[1]).toMatchObject({
      crmLeadId: "lead-b",
      crmCompanyId: null,
      crmCompanyName: "Bob Sp. z o.o.",
    });
    expect(rows[2]).toMatchObject({ crmCompanyName: "Tekst" });
    expect(db().lastChain("crm_leads")?.argsOf("in")).toEqual([
      "email_norm",
      ["ana@example.com", "bob@example.org", "cyd@example.org"],
    ]);
    expect(db().lastChain("crm_companies")?.argsOf("in")).toEqual(["id", ["co-1", "co-missing"]]);
  });

  it("bez adresów nie ma zapytania do CRM; bez firm - nie ma zapytania o firmy", async () => {
    plan({ members: [member(T.ana, { email: null })] });
    const [row] = (await list()).rows;
    expect(row).toMatchObject({ email: "", crmLeadId: null, crmCompanyName: null });
    expect(db().chainsFor("crm_leads")).toHaveLength(0);
    expect(db().chainsFor("crm_companies")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 5. AWARIA ODCZYTU NIE UDAJE PUSTKI
// ---------------------------------------------------------------------------

describe("katalog członków - awaria odczytu jest błędem, nie pustką", () => {
  it("odmowa RPC (także brak funkcji w starej bazie) to błąd, nie „brak członków”", async () => {
    plan();
    h.rpcResult = fail("statement timeout");
    await expect(list()).rejects.toThrow("admin_members_directory: statement timeout");
  });

  it("odpowiedź RPC bez listy wierszy to błąd kształtu, nie „0 osób”", async () => {
    plan();
    h.rpcResult = ok(null);
    await expect(list()).rejects.toThrow("admin_members_directory: unexpected_shape");
  });

  it("odmowa odczytu katalogu warstw to błąd, nie „wszyscy na planie reader”", async () => {
    plan({ tiers: fail("permission denied"), members: [member(T.ana)] });
    await expect(list()).rejects.toThrow("membership_tiers: permission denied");
  });

  it.each(["crm_leads", "crm_companies"])("odmowa odczytu `%s` przerywa listę", async (table) => {
    plan({
      members: [member(T.ana, { email: "ana@example.com" })],
      leads: [
        {
          id: "lead-a",
          email_norm: "ana@example.com",
          stage: "new",
          company_id: "co-1",
          company: null,
        },
      ],
      errorOn: table,
    });
    await expect(list()).rejects.toThrow(`${table}: permission denied`);
  });
});

// ---------------------------------------------------------------------------
// 6. HISTORIA ROZLICZEŃ CZŁONKA
// ---------------------------------------------------------------------------

describe("getMemberBilling - historia wpłat i nadań", () => {
  async function billing(): Promise<MemberBillingResult> {
    return callServerFn<MemberBillingResult>(getMemberBilling, {
      data: { userId: T.ana },
      context: context(),
    });
  }

  it("mapuje wpłaty i nadania, zawężając OBA odczyty do najemcy i osoby", async () => {
    db().setResponse(
      "payment_orders",
      ok([
        {
          id: "o-1",
          kind: "subscription",
          status: "paid",
          amount_cents: 4900,
          currency: "EUR",
          paid_at: "2026-02-02T00:00:00Z",
          created_at: "2026-02-01T00:00:00Z",
          provider: "stripe",
          invoice_url: "https://example.com/inv",
          environment: "live",
        },
        {
          id: "o-2",
          kind: "donation",
          status: "pending",
          amount_cents: null,
          currency: null,
          paid_at: null,
          created_at: "2026-03-01T00:00:00Z",
          provider: null,
          invoice_url: null,
          environment: null,
        },
      ]),
    );
    db().setResponse(
      "membership_grants",
      ok([
        {
          id: "g-1",
          tier_key: "pro",
          source: "manual",
          note: "barter",
          starts_at: PAST,
          expires_at: FUTURE,
          revoked_at: null,
          created_at: PAST,
        },
      ]),
    );
    const result = await billing();
    expect(result.payments).toEqual([
      {
        id: "o-1",
        kind: "subscription",
        status: "paid",
        amountCents: 4900,
        currency: "EUR",
        date: "2026-02-02T00:00:00Z",
        provider: "stripe",
        invoiceUrl: "https://example.com/inv",
        environment: "live",
      },
      {
        id: "o-2",
        kind: "donation",
        status: "pending",
        amountCents: 0,
        currency: "PLN",
        // Niezapłacone zamówienie datujemy chwilą utworzenia.
        date: "2026-03-01T00:00:00Z",
        provider: null,
        invoiceUrl: null,
        environment: null,
      },
    ]);
    expect(result.grants).toEqual([
      {
        id: "g-1",
        tierKey: "pro",
        source: "manual",
        note: "barter",
        startsAt: PAST,
        expiresAt: FUTURE,
        revokedAt: null,
        createdAt: PAST,
      },
    ]);
    expectEveryChainTenantScoped();
    for (const chain of db().chains) {
      expect(chain.calls).toContainEqual({ method: "eq", args: ["user_id", T.ana] });
      expect(chain.argsOf("limit")).toEqual([100]);
    }
  });

  it("puste odpowiedzi dają puste listy", async () => {
    db().setResponse("payment_orders", ok(null));
    db().setResponse("membership_grants", ok(null));
    await expect(billing()).resolves.toEqual({ payments: [], grants: [] });
  });

  it.each(["payment_orders", "membership_grants"])(
    "NAPRAWA: odmowa odczytu `%s` jest błędem, nie pustą historią",
    async (table) => {
      db().setResponse("payment_orders", ok([]));
      db().setResponse("membership_grants", ok([]));
      db().setResponse(table, fail("permission denied"));
      await expect(billing()).rejects.toThrow(`${table}: permission denied`);
    },
  );
});

// ---------------------------------------------------------------------------
// 7. NADANIE RĘCZNE
// ---------------------------------------------------------------------------

// S1 (def. 6): JEDNA ŚCIEŻKA NADAŃ. Do S1 handler wygaszał nadania, wstawiał
// nowe i pisał audyt klientem serwisowym (bez transakcji, wygaszając także
// darowizny i domeny organizacji). Teraz cały zapis jest w RPC
// `admin_membership_grant_set` wołanym klientem SESJI - rola i najemca
// w SQL, audyt i outbox CRM w tej samej transakcji. Oczekiwania tej sekcji
// zmieniły się ŚWIADOMIE: dowodzimy RPC literałem, braku zapisu klientem
// serwisowym i niezmienionego wyjścia (konsument: `MemberTierDialog`).

interface RpcResult {
  data: unknown;
  error: { message: string; code?: string } | null;
}

/** Kontekst sesji z RPC: `profiles` (najemca), `membership_grants` (odczyt osoby). */
function sessionContext(
  rpc: RpcResult,
  grant: { user_id: string | null } | null = { user_id: T.ana },
) {
  const user = supabaseFromStub();
  user.setResponse("profiles", ok({ tenant_id: T.tenant }));
  user.setResponse("membership_grants", ok(grant));
  const rpcCalls: { fn: string; args: unknown }[] = [];
  const ctx: ServerFnContext = {
    supabase: {
      from: user.from,
      rpc: (fn: string, args: unknown) => {
        rpcCalls.push({ fn, args });
        return Promise.resolve(rpc);
      },
    },
    userId: T.caller,
  };
  return { ctx, rpcCalls, user };
}

describe("setMemberTier - ręczne nadanie warstwy (jedna ścieżka RPC)", () => {
  async function grant(rpc: RpcResult, input: Record<string, unknown> = {}) {
    const session = sessionContext(rpc);
    const result = callServerFn<{ grantId: string; crmSynced: boolean }>(setMemberTier, {
      data: { userId: T.ana, tierKey: "pro", ...input },
      context: session.ctx,
    });
    return { result, ...session };
  }

  it("RPC `admin_membership_grant_set` literałem, termin z miesięcy kalendarzowych, wyjście bez zmian", async () => {
    const { result, rpcCalls } = await grant(ok(T.grant), { months: 12, note: "  barter  " });
    await expect(result).resolves.toEqual({ grantId: T.grant, crmSynced: true });
    expect(rpcCalls).toEqual([
      {
        fn: "admin_membership_grant_set",
        args: {
          p_user_id: T.ana,
          p_tier_key: "pro",
          p_expires_at: addCalendarMonthsUtc(NOW, 12).toISOString(),
          p_note: "barter",
        },
      },
    ]);
    expect(h.syncCalls).toEqual([
      {
        userId: T.ana,
        tenantId: T.tenant,
        tierKey: "pro",
        actorId: T.caller,
        reason: "manual_grant",
      },
    ]);
  });

  it("ZAPIS NADANIA BEZ KLIENTA SERWISOWEGO: zero zapytań `supabaseAdmin` (wygaszanie, insert, audyt są w SQL)", async () => {
    const { result } = await grant(ok(T.grant));
    await result;
    expect(db().chains).toEqual([]);
  });

  it("bezterminowo = `p_expires_at: null`; nieudana synchronizacja CRM jest zgłaszana, nie ukrywana", async () => {
    h.syncSnapshot = null;
    const { result, rpcCalls } = await grant(ok(T.grant));
    await expect(result).resolves.toEqual({ grantId: T.grant, crmSynced: false });
    expect(rpcCalls[0].args).toMatchObject({ p_expires_at: null, p_note: null });
  });

  it("odmowa SQL oddaje kod i komunikat maszynowy; CRM nie jest ruszany", async () => {
    const { result } = await grant(fail("user_not_in_tenant", "P0002"));
    await expect(result).rejects.toMatchObject({ message: "user_not_in_tenant", code: "P0002" });
    expect(h.syncCalls).toHaveLength(0);
  });

  it("odpowiedź RPC bez identyfikatora nadania to błąd kształtu, nie sukces", async () => {
    const { result } = await grant(ok(null));
    await expect(result).rejects.toThrow("invalid_rpc_shape:admin_membership_grant_set");
  });
});

describe("addCalendarMonthsUtc - termin nadania w miesiącach kalendarzowych", () => {
  it("zwykły dzień: ta sama data i godzina N miesięcy później, przez granicę roku", () => {
    expect(addCalendarMonthsUtc(new Date("2026-06-15T12:34:56Z"), 1).toISOString()).toBe(
      "2026-07-15T12:34:56.000Z",
    );
    expect(addCalendarMonthsUtc(new Date("2026-11-10T00:00:00Z"), 3).toISOString()).toBe(
      "2027-02-10T00:00:00.000Z",
    );
  });

  it("NAPRAWA: koniec miesiąca jest PRZYCINANY, a nie przelewany na następny miesiąc", () => {
    // Wcześniej 31 stycznia + 1 miesiąc = 3 marca (Date.UTC przelewa 31 lutego).
    expect(addCalendarMonthsUtc(new Date("2026-01-31T09:00:00Z"), 1).toISOString()).toBe(
      "2026-02-28T09:00:00.000Z",
    );
    expect(addCalendarMonthsUtc(new Date("2028-01-31T09:00:00Z"), 1).toISOString()).toBe(
      "2028-02-29T09:00:00.000Z",
    );
    expect(addCalendarMonthsUtc(new Date("2026-08-31T09:00:00Z"), 1).toISOString()).toBe(
      "2026-09-30T09:00:00.000Z",
    );
    expect(addCalendarMonthsUtc(new Date("2026-01-31T09:00:00Z"), 120).toISOString()).toBe(
      "2036-01-31T09:00:00.000Z",
    );
  });
});

// ---------------------------------------------------------------------------
// 8. COFNIĘCIE NADANIA
// ---------------------------------------------------------------------------

describe("revokeMemberTier - cofnięcie ręcznego nadania (jedna ścieżka RPC)", () => {
  async function revoke(
    rpc: RpcResult,
    grantRow: { user_id: string | null } | null = { user_id: T.ana },
  ) {
    const session = sessionContext(rpc, grantRow);
    const result = callServerFn<{ ok: true; crmSynced: boolean }>(revokeMemberTier, {
      data: { grantId: T.grant },
      context: session.ctx,
    });
    return { result, ...session };
  }

  it("RPC `admin_membership_grant_revoke` literałem; osoba z odczytu sesji; CRM po cofnięciu", async () => {
    const { result, rpcCalls, user } = await revoke(ok(T.grant));
    await expect(result).resolves.toEqual({ ok: true, crmSynced: true });
    expect(rpcCalls).toEqual([
      { fn: "admin_membership_grant_revoke", args: { p_grant_id: T.grant, p_reason: null } },
    ]);
    const read = user.lastChain("membership_grants")!;
    expect(read.has("update")).toBe(false);
    expect(read.argsOf("eq")).toEqual(["id", T.grant]);
    expect(h.syncCalls).toEqual([
      {
        userId: T.ana,
        tenantId: T.tenant,
        tierKey: null,
        actorId: T.caller,
        reason: "manual_revoke",
      },
    ]);
    // Stempel cofnięcia i audyt są w SQL - klient serwisowy nic nie pisze.
    expect(db().chains).toEqual([]);
  });

  it("nieudana synchronizacja CRM po cofnięciu jest zgłaszana", async () => {
    h.syncSnapshot = null;
    const { result } = await revoke(ok(T.grant));
    await expect(result).resolves.toEqual({ ok: true, crmSynced: false });
  });

  it("cofnięty wiersz bez osoby nie jest synchronizowany - i to nie jest porażka CRM", async () => {
    const { result } = await revoke(ok(T.grant), { user_id: null });
    await expect(result).resolves.toEqual({ ok: true, crmSynced: true });
    expect(h.syncCalls).toHaveLength(0);
  });

  it("nadanie już cofnięte albo cudze: kod P0002 `grant_not_found` z SQL, bez synchronizacji", async () => {
    const { result } = await revoke(fail("grant_not_found", "P0002"));
    await expect(result).rejects.toMatchObject({ message: "grant_not_found", code: "P0002" });
    expect(h.syncCalls).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 9. PEŁNA SYNCHRONIZACJA Z CRM
// ---------------------------------------------------------------------------

describe("syncMembersWithCrm - partia synchronizacji", () => {
  async function sync(input: Record<string, unknown> = {}) {
    return callServerFn<{
      people: number;
      nextCursor: string | null;
      done: boolean;
      skipped: number;
    }>(syncMembersWithCrm, { data: input, context: context() });
  }

  it("pierwsza partia: profile najemcy po `id` rosnąco, bez kursora, z limitem +1 na sprawdzenie końca", async () => {
    db().setResponse(
      "profiles",
      ok([
        { id: T.ana, email: "ana@example.com" },
        { id: T.bob, email: "   " },
      ]),
    );
    const result = await sync({ batchSize: 5 });
    expect(result).toMatchObject({ people: 1, skipped: 1, nextCursor: T.bob, done: true });
    const chain = db().lastChain("profiles");
    expect(chain?.argsOf("order")).toEqual(["id", { ascending: true }]);
    expect(chain?.argsOf("limit")).toEqual([6]);
    expect(chain?.has("gt")).toBe(false);
    expect(h.syncCalls).toEqual([
      { userId: T.ana, tenantId: T.tenant, tierKey: null, actorId: T.caller, reason: "backfill" },
    ]);
    expectEveryChainTenantScoped();
  });

  it("kolejna partia czyta od kursora; pusta odpowiedź kończy synchronizację", async () => {
    db().setResponse("profiles", ok(null));
    const result = await sync({ cursor: T.ana });
    expect(result).toMatchObject({ people: 0, nextCursor: T.ana, done: true });
    expect(db().lastChain("profiles")?.argsOf("gt")).toEqual(["id", T.ana]);
  });

  it("odmowa odczytu profili przerywa partię błędem", async () => {
    db().setResponse("profiles", fail("permission denied"));
    await expect(sync()).rejects.toThrow("permission denied");
  });
});
