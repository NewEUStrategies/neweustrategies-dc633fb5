// Bramka: funkcja serwerowa panelu bez kontroli drugiego składnika oblewa CI.
//
// Reguła i jej granice: `src/lib/ci/serverFnMfaGate.ts`. Dług został spłacony
// w całości (2026-12-24), więc jedyna lista to `NOT_STAFF`: funkcje ze śladem
// panelu, które z panelu tylko korzystają albo służą własnemu kontu. Każda
// z powodem.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  importedNames,
  mfaMiddlewareNames,
  scanServerFns,
  serverFnKey,
  type ServerFnDecl,
} from "@/lib/ci/serverFnMfaGate";

const ROOT = process.cwd();
const REQUIRE_STAFF = "src/integrations/supabase/require-staff.ts";

const NOT_STAFF: Readonly<Record<string, string>> = {
  "src/lib/admin/impersonation.functions.ts#endImpersonation":
    "Woła ją sesja konta PODSZYTEGO (bez roli personelu); zamyka wyłącznie własny wpis audytu.",
  "src/lib/billing/donations.functions.ts#getDonationsPublicStats":
    "Publiczne sumy zbiórki ze strony darowizn; panel pokazuje te same liczby.",
  "src/lib/events/smsAvailability.functions.ts#getParticipantSmsAvailability":
    "Publiczna informacja, czy instalacja ma włączone SMS-y.",
  "src/lib/profile/export.functions.ts#exportMyData":
    "Eksport WŁASNYCH danych konta (art. 20 RODO); rola jest treścią eksportu, nie uprawnieniem.",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const mfaMiddleware = mfaMiddlewareNames(read(REQUIRE_STAFF));

function scanRepo(): ServerFnDecl[] {
  const files = sourceFiles("src");
  const panelImports = new Set(
    files
      .filter((path) => /^src\/(?:routes\/admin|components\/admin\/)/.test(path))
      .flatMap((path) => importedNames(read(path))),
  );
  return files.flatMap((path) => scanServerFns(path, read(path), { mfaMiddleware, panelImports }));
}

describe("bramka drugiego składnika w funkcjach serwerowych panelu", () => {
  const declared = scanRepo();
  const byKey = new Map(declared.map((decl) => [serverFnKey(decl), decl]));

  it("ma co mierzyć: bramki z `require-staff.ts` i setki funkcji", () => {
    expect([...mfaMiddleware]).toEqual(
      expect.arrayContaining(["requireStaff", "requireAdmin", "requireSuperAdmin"]),
    );
    expect(declared.length).toBeGreaterThan(300);
  });

  it("żadna NOWA funkcja panelu nie omija kontroli drugiego składnika", () => {
    const violations = declared
      .filter((decl) => decl.adminSignal !== null && decl.mfaEvidence === null)
      .filter((decl) => !(serverFnKey(decl) in NOT_STAFF))
      .map((decl) => `${decl.file}:${decl.line} ${decl.name} (ślad: ${decl.adminSignal})`);

    expect(
      violations,
      "Funkcja panelu stoi na samym `requireSupabaseAuth`: sesja z samym hasłem administratora przejdzie. " +
        "Użyj bramki z require-staff.ts (requireStaff/requireAdminEditor/requireAdmin/..., a gdy rolę " +
        "sprawdza baza albo sam handler - requireStepUp). " +
        "Jeżeli funkcja nie jest dla personelu, dopisz ją do NOT_STAFF z powodem.",
    ).toEqual([]);
  });

  it("lista wyjątków nie zawiera funkcji naprawionych ani nieistniejących", () => {
    const stale = Object.keys(NOT_STAFF).filter((key) => {
      const decl = byKey.get(key);
      return !decl || decl.mfaEvidence !== null;
    });
    expect(stale, "Usuń te wpisy - kontrola już jest albo funkcji nie ma.").toEqual([]);
  });

  it("funkcje, od których zaczął się defekt, stoją za kontrolą", () => {
    for (const key of [
      "src/lib/admin/invitations.functions.ts#createInvitations",
      "src/lib/admin/invitations.functions.ts#provisionTeamMembers",
      "src/lib/admin/impersonation.functions.ts#startImpersonation",
      "src/lib/billing/webhookRetry.functions.ts#retryWebhookEvent",
      "src/lib/analytics/ga4.functions.ts#runGa4Report",
      "src/lib/analytics/semantic/snapshot.functions.ts#getSemanticSnapshot",
    ]) {
      expect(byKey.get(key)?.mfaEvidence, key).toBeTruthy();
    }
  });
});

describe("skaner na przykładach", () => {
  const scan = (source: string, file = "src/lib/x.functions.ts", panel: string[] = []) =>
    scanServerFns(file, source, { mfaMiddleware, panelImports: new Set(panel) });

  it("łapie rolę sprawdzaną w lokalnym pomocniku, nie w samym handlerze", () => {
    const [decl] = scan(`
async function gate(supabase) {
  const { data } = await supabase.rpc("has_role", { _role: "admin" });
}
export const wipe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => { await gate(context.supabase); });
`);
    expect(decl).toMatchObject({ name: "wipe", adminSignal: "has_role", mfaEvidence: null });
  });

  it("uznaje middleware, wywołanie `assertMfaStepUp` i bramkę rozliczeń", () => {
    const gated = scan(`
import { assertAdmin } from "@/lib/billing/diagnostics.server";
export const a = createServerFn().middleware([requireAdmin]).handler(async () => 1);
export const b = createServerFn().middleware([requireSupabaseAuth]).handler(async () => {
  await assertMfaStepUp(x, y, "z");
});
export const c = createServerFn().middleware([requireSupabaseAuth]).handler(async () => {
  await assertAdmin(x, y);
});
`);
    expect(gated.map((decl) => decl.mfaEvidence)).toEqual([
      "requireAdmin",
      "assertMfaStepUp",
      "assertAdmin",
    ]);
  });

  it("lokalna `assertAdmin` spoza rozliczeń NIE jest dowodem - to był ten defekt", () => {
    const [decl] = scan(`
async function assertAdmin(supabase) { await supabase.from("user_roles").select("role"); }
export const invite = createServerFn().middleware([requireSupabaseAuth]).handler(async () => {
  await assertAdmin(x);
});
`);
    expect(decl).toMatchObject({ mfaEvidence: null });
    expect(decl.adminSignal).not.toBeNull();
  });

  it("wzmianka w komentarzu nie jest śladem, a import w ekranie panelu jest", () => {
    const source = `
// has_role sprawdza baza
export const listThings = createServerFn().middleware([requireSupabaseAuth]).handler(async () => 1);
`;
    expect(scan(source)[0].adminSignal).toBeNull();
    expect(scan(source, undefined, ["listThings"])[0].adminSignal).toBe("import w ekranie panelu");
    expect(importedNames(`import { a, b as c } from "x"; // import { d } from "y"`)).toEqual([
      "a",
      "b",
    ]);
  });
});
