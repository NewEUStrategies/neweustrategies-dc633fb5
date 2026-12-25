// Wycofanie zaproszenia na bazie w pamięci: atrapa NAPRAWDĘ filtruje i kasuje,
// więc test pyta o stan po akcji, a nie o listę wywołań.
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import {
  fail,
  ok,
  supabaseFromStub,
  type RecordedChain,
  type SupabaseResult,
} from "@/test/supabaseChain";
import { roleGrantFor } from "../invitationRoleGrant";
import { withdrawInvitation } from "../invitationWithdrawal.server";
import type { InviteAccount } from "../inviteTarget";

type Row = Record<string, unknown>;

const TENANT = "11111111-1111-4111-8111-111111111111";
const OTHER_TENANT = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const PERSON = "44444444-4444-4444-8444-444444444444";
const INVITATION = "55555555-5555-4555-8555-555555555555";
const SECOND = "66666666-6666-4666-8666-666666666666";
const GRANTED_ROLE = "77777777-7777-4777-8777-777777777777";
const OLDER_ROLE = "88888888-8888-4888-8888-888888888888";
const EMAIL = "nowa@example.org";

const grant = { role_grant: { id: GRANTED_ROLE, user_id: PERSON, role: "editor" } };

let tables: Record<string, Row[]>;
let account: InviteAccount | null;
let failures: Partial<Record<string, SupabaseResult>>;
const generateLink = vi.fn();
const updateUserById = vi.fn();

function matches(row: Row, chain: RecordedChain): boolean {
  return chain.calls.every(({ method, args }) => {
    if (method === "eq") return row[String(args[0])] === args[1];
    if (method === "neq") return row[String(args[0])] !== args[1];
    return true;
  });
}

function execute(table: string, chain: RecordedChain): SupabaseResult {
  const verb = ["insert", "update", "delete"].find((method) => chain.has(method)) ?? "select";
  const failure = failures[`${table}:${verb}`];
  if (failure) return failure;
  const rows = (tables[table] ??= []);
  if (verb === "insert") {
    rows.push(chain.argsOf("insert")?.[0] as Row);
    return ok(null);
  }
  const hits = rows.filter((row) => matches(row, chain));
  if (verb === "update") {
    for (const row of hits) Object.assign(row, chain.argsOf("update")?.[0]);
  }
  if (verb === "delete") tables[table] = rows.filter((row) => !hits.includes(row));
  return ok(chain.has("maybeSingle") ? (hits[0] ?? null) : hits);
}

function invitation(overrides: Row = {}): Row {
  return {
    id: INVITATION,
    tenant_id: TENANT,
    email: EMAIL,
    role: "editor",
    status: "sent",
    metadata: grant,
    auth_user_id: PERSON,
    sent_at: "2026-12-01T10:00:00Z",
    send_count: 1,
    ...overrides,
  };
}

function role(overrides: Row = {}): Row {
  return { id: GRANTED_ROLE, tenant_id: TENANT, user_id: PERSON, role: "editor", ...overrides };
}

function withdraw() {
  const stub = supabaseFromStub();
  for (const table of ["user_invitations", "user_roles", "profiles", "audit_log"]) {
    stub.setResponse(table, (chain) => execute(table, chain));
  }
  const client = {
    from: stub.from,
    auth: { admin: { generateLink, updateUserById } },
  } as unknown as SupabaseClient<Database>;
  return withdrawInvitation(
    {
      admin: client,
      session: client,
      tenantId: TENANT,
      actorId: ADMIN,
      loadAccount: async () => account,
      newPassword: () => "nowe-haslo",
    },
    INVITATION,
  );
}

const rolesOf = (userId: string) =>
  tables.user_roles.filter((row) => row.user_id === userId).map((row) => row.id);
const statusOf = (id: string) => tables.user_invitations.find((row) => row.id === id)?.status;

beforeEach(() => {
  tables = {
    user_invitations: [invitation()],
    user_roles: [role()],
    profiles: [{ id: PERSON, tenant_id: TENANT }],
    audit_log: [],
  };
  account = {
    id: PERSON,
    email: EMAIL,
    appTenantId: TENANT,
    everSignedIn: false,
    emailConfirmed: false,
    provisionedEmail: null,
  };
  failures = {};
  generateLink.mockReset().mockResolvedValue({ data: {}, error: null });
  updateUserById.mockReset().mockResolvedValue({ data: {}, error: null });
});

describe("rola", () => {
  it("nadana tym zaproszeniem znika razem z nim, a ślad trafia do dziennika", async () => {
    tables.user_roles.push(role({ id: OLDER_ROLE, role: "user" }));
    await expect(withdraw()).resolves.toEqual({
      ok: true,
      role: "editor",
      roleOutcome: "removed",
      linkOutcome: "disabled",
    });
    expect(rolesOf(PERSON)).toEqual([OLDER_ROLE]);
    expect(statusOf(INVITATION)).toBe("revoked");
    expect(tables.audit_log).toEqual([
      expect.objectContaining({
        actor_id: ADMIN,
        tenant_id: TENANT,
        action: "user_invitation_revoked",
        metadata: expect.objectContaining({ role: "editor", role_outcome: "removed" }),
      }),
    ]);
  });

  it("miana wcześniej zostaje - wysyłka zapisała ślad, ale wiersza nie dodała", async () => {
    tables.user_roles = [role({ id: OLDER_ROLE })];
    await expect(withdraw()).resolves.toMatchObject({ roleOutcome: "kept" });
    expect(rolesOf(PERSON)).toEqual([OLDER_ROLE]);
  });

  it("ze starego zaproszenia bez śladu zostaje, a wynik mówi, że nie wiadomo", async () => {
    tables.user_invitations = [invitation({ metadata: {} })];
    await expect(withdraw()).resolves.toMatchObject({ roleOutcome: "unknown" });
    expect(rolesOf(PERSON)).toEqual([GRANTED_ROLE]);
  });

  it("w innym najemcy i u innej osoby jest nietykalna", async () => {
    const foreign = role({ id: OLDER_ROLE, tenant_id: OTHER_TENANT });
    tables.user_roles = [foreign];
    await expect(withdraw()).resolves.toMatchObject({ roleOutcome: "none" });
    expect(tables.user_roles).toEqual([foreign]);
  });

  it("`super_admin` wpisany w zaproszenie wprost przez API nie jest odbierany", async () => {
    tables.user_invitations = [
      invitation({
        role: "super_admin",
        metadata: { role_grant: { ...grant.role_grant, role: "super_admin" } },
      }),
    ];
    tables.user_roles = [role({ role: "super_admin" })];
    await expect(withdraw()).resolves.toMatchObject({ roleOutcome: "kept" });
    expect(rolesOf(PERSON)).toEqual([GRANTED_ROLE]);
  });

  it("dwa zaproszenia z tą samą rolą: znika dopiero z wycofaniem ostatniego", async () => {
    tables.user_invitations.push(
      invitation({ id: SECOND, metadata: { role_grant: { ...grant.role_grant, id: OLDER_ROLE } } }),
    );
    await expect(withdraw()).resolves.toMatchObject({
      roleOutcome: "otherInvitation",
      linkOutcome: "otherInvitation",
    });
    expect(rolesOf(PERSON)).toEqual([GRANTED_ROLE]);
    expect(generateLink).not.toHaveBeenCalled();

    // Teraz drugie: rola jest z PIERWSZEGO, więc liczy się też jego ślad.
    const [first, second] = tables.user_invitations;
    first.id = SECOND;
    second.id = INVITATION;
    await expect(withdraw()).resolves.toMatchObject({ roleOutcome: "removed" });
    expect(rolesOf(PERSON)).toEqual([]);
  });

  it("wysyłka przerwana przed przypięciem konta: rolę i tak widać ze śladu", async () => {
    tables.user_invitations = [
      invitation({ auth_user_id: null, sent_at: null, status: "failed", send_count: 1 }),
    ];
    await expect(withdraw()).resolves.toMatchObject({ roleOutcome: "removed" });
  });
});

describe("link i hasło", () => {
  it("konto bez potwierdzonego adresu: nowy token zastępuje oba rodzaje linku", async () => {
    await withdraw();
    expect(generateLink.mock.calls.map(([payload]) => payload)).toEqual([
      { type: "invite", email: EMAIL },
      { type: "magiclink", email: EMAIL },
    ]);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("hasło tymczasowe nieużytego konta przestaje działać", async () => {
    account = { ...(account as InviteAccount), emailConfirmed: true, provisionedEmail: EMAIL };
    await withdraw();
    expect(generateLink.mock.calls.map(([payload]) => payload.type)).toEqual(["magiclink"]);
    expect(updateUserById).toHaveBeenCalledExactlyOnceWith(PERSON, { password: "nowe-haslo" });
  });

  it("konto już używane zachowuje swoje hasło", async () => {
    account = {
      ...(account as InviteAccount),
      emailConfirmed: true,
      provisionedEmail: EMAIL,
      everSignedIn: true,
    };
    await withdraw();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it.each([
    ["konto usunięte", () => (account = null)],
    ["inny adres konta", () => (account = { ...(account as InviteAccount), email: "x@y.org" })],
    ["profil w innym najemcy", () => (tables.profiles[0].tenant_id = OTHER_TENANT)],
  ])("%s: konta nie ruszamy i mówimy to jednym kodem", async (_name, arrange) => {
    arrange();
    await expect(withdraw()).resolves.toMatchObject({ linkOutcome: "unavailable" });
    expect(generateLink).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });
});

describe("odmowy i awarie", () => {
  it("przyjętego zaproszenia nie wycofuje i nie rusza roli", async () => {
    tables.user_invitations = [invitation({ status: "accepted" })];
    await expect(withdraw()).rejects.toThrow("invitation_already_accepted");
    expect(rolesOf(PERSON)).toEqual([GRANTED_ROLE]);
    expect(statusOf(INVITATION)).toBe("accepted");
  });

  it("zaproszenia innego najemcy nie widzi", async () => {
    tables.user_invitations = [invitation({ tenant_id: OTHER_TENANT })];
    await expect(withdraw()).rejects.toThrow("invitation_not_found");
    expect(statusOf(INVITATION)).toBe("sent");
  });

  it.each([
    ["odebranie roli", () => (failures["user_roles:delete"] = fail("timeout"))],
    ["wymiana linku", () => generateLink.mockResolvedValue({ error: new Error("503") })],
  ])("%s pada: zaproszenie nie udaje wycofanego i da się wycofać ponownie", async (_n, arrange) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    arrange();
    await expect(withdraw()).rejects.toThrow("invitation_withdrawal_incomplete");
    expect(statusOf(INVITATION)).toBe("failed");
    expect(tables.user_invitations[0].last_error).toBe("invitation_withdrawal_incomplete");
    expect(tables.audit_log).toEqual([]);

    failures = {};
    generateLink.mockResolvedValue({ data: {}, error: null });
    await withdraw();
    expect(statusOf(INVITATION)).toBe("revoked");
    expect(rolesOf(PERSON)).toEqual([]);
    log.mockRestore();
  });
});

describe("roleGrantFor", () => {
  it("zachowuje ślad tej samej osoby i roli, a dla innej roli zakłada nowy", () => {
    expect(roleGrantFor(grant, PERSON, "editor")).toEqual({
      grant: grant.role_grant,
      isNew: false,
    });
    const changed = roleGrantFor(grant, PERSON, "author");
    expect(changed.isNew).toBe(true);
    expect(changed.grant).toMatchObject({ user_id: PERSON, role: "author" });
    expect(changed.grant.id).not.toBe(GRANTED_ROLE);
    expect(roleGrantFor({ role_grant: "śmieci" }, PERSON, "editor").isNew).toBe(true);
  });
});
