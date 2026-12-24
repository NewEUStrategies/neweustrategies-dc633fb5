// Bramka: funkcja serwerowa panelu bez kontroli drugiego składnika oblewa CI.
//
// Reguła i jej granice: `src/lib/ci/serverFnMfaGate.ts`. Tutaj leżą dwie listy,
// obie są DECYZJAMI, a nie wyjątkami z rozpędu:
//   - `MFA_DEBT`: funkcje panelu, które kontroli jeszcze NIE MAJĄ. Lista może
//     tylko maleć - nowa funkcja na nią nie wchodzi, a naprawiona musi z niej
//     zejść (inaczej wpis byłby cichą zgodą na cofnięcie poprawki);
//   - `NOT_STAFF`: funkcje ze śladem panelu, które z panelu tylko korzystają
//     albo służą własnemu kontu. Każda z powodem.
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

/** Panel bez kontroli drugiego składnika - do spłacenia, nie do rozszerzania. */
const MFA_DEBT: readonly string[] = [
  "src/lib/admin/consentAudit.functions.ts#listConsentDecisions",
  "src/lib/admin/consentAudit.functions.ts#listConsentStats",
  "src/lib/admin/dashboard/dashboard.functions.ts#getDashboardAudience",
  "src/lib/admin/dashboard/dashboard.functions.ts#getDashboardContent",
  "src/lib/admin/dashboard/dashboard.functions.ts#getDashboardCrm",
  "src/lib/admin/dashboard/dashboard.functions.ts#getDashboardMarketing",
  "src/lib/admin/dashboard/dashboard.functions.ts#getDashboardRealtime",
  "src/lib/admin/dashboard/dashboard.functions.ts#getDashboardTraffic",
  "src/lib/analytics/audience.functions.ts#getAudienceSegments",
  "src/lib/analytics/gsc.functions.ts#inspectGscUrl",
  "src/lib/analytics/gsc.functions.ts#listGscSitemaps",
  "src/lib/analytics/gsc.functions.ts#listGscSites",
  "src/lib/analytics/gsc.functions.ts#queryGscAnalytics",
  "src/lib/analytics/gsc.functions.ts#submitGscSitemap",
  "src/lib/analytics/semantic/benchmarks/benchmarks.functions.ts#getBenchmarkGroup",
  "src/lib/analytics/semantic/revenueSnapshot.functions.ts#getRevenueSnapshot",
  "src/lib/analytics/status.functions.ts#getAnalyticsStatus",
  "src/lib/billing/paymentOrders.functions.ts#listPaymentOrders",
  "src/lib/billing/ticketOrders.functions.ts#getTicketOrderHistory",
  "src/lib/billing/ticketOrders.functions.ts#listTicketOrders",
  "src/lib/clubs/applicationNotify.functions.ts#notifyClubApplicationStatus",
  "src/lib/events/cfpNotify.functions.ts#notifyCfpDecision",
  "src/lib/events/eventInvoiceFx.functions.ts#prepareEventInvoiceFx",
  "src/lib/events/eventInvoiceNotify.functions.ts#notifyEventInvoicesIssued",
  "src/lib/events/eventInvoiceVies.functions.ts#verifyEventInvoiceVies",
  "src/lib/events/registrationNotify.functions.ts#notifyEventRegistrationDecision",
  "src/lib/events/ticketResend.functions.ts#resendEventTicket",
  "src/lib/menus/menu.functions.ts#saveMenu",
  "src/lib/mobileDrawer.functions.ts#upsertMobileDrawerConfig",
  "src/lib/observability/clientErrors.functions.ts#getClientErrorsReport",
  "src/lib/observability/vitals.functions.ts#getVitalsSummary",
  "src/lib/organizations/teamSeats.functions.ts#linkTeamSubscription",
  "src/lib/organizations/teamSeats.functions.ts#runSeatGraceExpiry",
  "src/lib/organizations/teamSeats.functions.ts#runSeatGraceReminders",
  // Te cztery woła też właściciel organizacji (nie personel), więc spłatą jest
  // `assertMfaStepUp` w handlerze, a nie `requireAdmin`.
  "src/lib/organizations/teamSeats.functions.ts#reconcileTeamSeats",
  "src/lib/organizations/teamSeats.functions.ts#setTeamSeatGraceDays",
  "src/lib/organizations/teamSeats.functions.ts#setTeamSeatGraceReminderDays",
  "src/lib/organizations/teamSeats.functions.ts#setTeamSeatLimit",
  "src/lib/relatedInsights.functions.ts#getRelatedInsights",
  "src/lib/seo/linkSuggestions.functions.ts#suggestInternalLinks",
];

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
      .filter((decl) => !MFA_DEBT.includes(serverFnKey(decl)) && !(serverFnKey(decl) in NOT_STAFF))
      .map((decl) => `${decl.file}:${decl.line} ${decl.name} (ślad: ${decl.adminSignal})`);

    expect(
      violations,
      "Funkcja panelu stoi na samym `requireSupabaseAuth`: sesja z samym hasłem administratora przejdzie. " +
        "Użyj bramki z require-staff.ts (requireStaff/requireAdminEditor/requireAdmin/...). " +
        "Jeżeli funkcja nie jest dla personelu, dopisz ją do NOT_STAFF z powodem.",
    ).toEqual([]);
  });

  it("lista długu nie zawiera funkcji naprawionych ani nieistniejących", () => {
    const stale = [...MFA_DEBT, ...Object.keys(NOT_STAFF)].filter((key) => {
      const decl = byKey.get(key);
      return !decl || decl.mfaEvidence !== null;
    });
    expect(stale, "Usuń te wpisy - kontrola już jest albo funkcji nie ma.").toEqual([]);
  });

  it("dług nie rośnie", () => {
    expect(new Set(MFA_DEBT).size).toBe(MFA_DEBT.length);
    expect(MFA_DEBT.length).toBeLessThanOrEqual(40);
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
