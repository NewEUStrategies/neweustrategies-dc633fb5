// Wycofanie zaproszenia: status, rola nadana tym zaproszeniem, link i hasło.
//
// Rola jest nadawana już przy wysyłce, więc sama zmiana statusu zostawiała
// konto z dostępem do panelu, a link z wiadomości nadal logował.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  readRoleGrant,
  type LinkOutcome,
  type RoleOutcome,
  type WithdrawalResult,
} from "./invitationRoleGrant";
import {
  INVITATION_ALREADY_ACCEPTED,
  INVITATION_NOT_FOUND,
  INVITATION_WITHDRAWAL_INCOMPLETE,
  isInvitableRole,
  type InviteAccount,
} from "./inviteTarget";

type Client = SupabaseClient<Database>;
type InvitationRow = Database["public"]["Tables"]["user_invitations"]["Row"];
type Invitation = Pick<
  InvitationRow,
  "id" | "email" | "role" | "metadata" | "auth_user_id" | "sent_at" | "send_count"
>;
type OtherInvitation = Pick<InvitationRow, "id" | "status" | "role" | "metadata">;

export interface WithdrawalDeps {
  /** Klient serwisowy: `user_roles` i konta logowania. */
  admin: Client;
  /** Klient sesji administratora: zaproszenia i dziennik idą przez RLS. */
  session: Client;
  /** Najemca wołającego, z jego profilu. */
  tenantId: string;
  actorId: string;
  loadAccount: (id: string) => Promise<InviteAccount | null>;
  newPassword: () => string;
}

const normalizeEmail = (value: string | null): string => (value ?? "").trim().toLowerCase();

function isActivation(metadata: unknown): boolean {
  const record = metadata as { activation_for_user_id?: unknown } | null | undefined;
  return typeof record?.activation_for_user_id === "string";
}

function wasSent(invitation: Invitation): boolean {
  return invitation.sent_at !== null || invitation.send_count > 0;
}

async function withdrawRole(
  { admin, tenantId }: WithdrawalDeps,
  invitation: Invitation,
  accountId: string,
  others: readonly OtherInvitation[],
): Promise<RoleOutcome> {
  // Zaproszenie nie nadaje `super_admin`, więc jego wycofanie też go nie rusza.
  if (!isInvitableRole(invitation.role)) return "kept";
  const { data: held, error } = await admin
    .from("user_roles")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("user_id", accountId)
    .eq("role", invitation.role);
  if (error) throw new Error(error.message);
  if (!held || held.length === 0) return "none";

  const promisedElsewhere = others.some(
    (other) =>
      (other.status === "sent" || other.status === "accepted") &&
      other.role === invitation.role &&
      !isActivation(other.metadata),
  );
  if (promisedElsewhere) return "otherInvitation";

  // Ślady także z innych zaproszeń tej osoby: rolę mogło nadać wcześniejsze,
  // przy którego wycofaniu została, bo to było jeszcze czynne.
  const grantIds = new Set(
    [invitation, ...others]
      .map((row) => readRoleGrant(row.metadata))
      .flatMap((grant) => (grant?.user_id === accountId ? [grant.id] : [])),
  );
  const granted = held.find((row) => grantIds.has(row.id));
  if (!granted) {
    const traceable =
      isActivation(invitation.metadata) ||
      readRoleGrant(invitation.metadata) !== null ||
      !wasSent(invitation);
    return traceable ? "kept" : "unknown";
  }

  const { data: removed, error: removeError } = await admin
    .from("user_roles")
    .delete()
    .eq("id", granted.id)
    .eq("tenant_id", tenantId)
    .eq("user_id", accountId)
    .eq("role", invitation.role)
    .select("id");
  if (removeError) throw new Error(removeError.message);
  return removed && removed.length > 0 ? "removed" : "none";
}

async function disableLink(
  { admin, tenantId, loadAccount, newPassword }: WithdrawalDeps,
  invitation: Invitation,
  accountId: string,
  others: readonly OtherInvitation[],
): Promise<LinkOutcome> {
  if (!wasSent(invitation)) return "notSent";
  // Link jest własnością konta, nie zaproszenia: nowszy unieważnia starszy,
  // więc zgaszenie go tutaj zgasiłoby link z drugiego, czynnego zaproszenia.
  if (others.some((other) => other.status === "sent")) return "otherInvitation";

  // `auth_user_id` i adres zapisuje administrator wprost przez PostgREST -
  // konta spoza jego najemcy ta ścieżka nie rusza.
  const account = await loadAccount(accountId);
  if (!account || normalizeEmail(account.email) !== normalizeEmail(invitation.email)) {
    return "unavailable";
  }
  const { data: profile, error } = await admin
    .from("profiles")
    .select("tenant_id")
    .eq("id", account.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (profile?.tenant_id !== tenantId) return "unavailable";

  // Supabase Auth trzyma po jednym tokenie każdego rodzaju na konto: nowy,
  // którego nikomu nie wysyłamy, zastępuje ten z wiadomości. `invite` działa
  // tylko na koncie bez potwierdzonego adresu.
  const kinds: readonly ("invite" | "magiclink")[] = account.emailConfirmed
    ? ["magiclink"]
    : ["invite", "magiclink"];
  for (const type of kinds) {
    const { error: linkError } = await admin.auth.admin.generateLink({
      type,
      email: invitation.email,
    });
    if (linkError) throw linkError;
  }

  // Hasło tymczasowe z wiadomości - te same warunki co przy ponowieniu
  // wysyłki: konto założone dla tego adresu i najemcy, nikt się nie zalogował.
  if (
    !account.everSignedIn &&
    account.appTenantId === tenantId &&
    account.provisionedEmail === normalizeEmail(invitation.email)
  ) {
    const { error: passwordError } = await admin.auth.admin.updateUserById(account.id, {
      password: newPassword(),
    });
    if (passwordError) throw passwordError;
  }
  return "disabled";
}

export async function withdrawInvitation(
  deps: WithdrawalDeps,
  invitationId: string,
): Promise<WithdrawalResult> {
  const { session, tenantId, actorId } = deps;
  const { data: invitation, error } = await session
    .from("user_invitations")
    .select("id, email, role, metadata, auth_user_id, sent_at, send_count")
    .eq("id", invitationId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!invitation) throw new Error(INVITATION_NOT_FOUND);

  // Status najpierw i warunkowo: od tej chwili logowanie nie przyjmie już
  // zaproszenia, a przyjęte przed chwilą nie straci roli.
  const { data: claimed, error: claimError } = await session
    .from("user_invitations")
    .update({ status: "revoked", last_error: null })
    .eq("id", invitationId)
    .eq("tenant_id", tenantId)
    .neq("status", "accepted")
    .select("id");
  if (claimError) throw new Error(claimError.message);
  if (!claimed || claimed.length === 0) throw new Error(INVITATION_ALREADY_ACCEPTED);

  // Wysyłka przerwana po nadaniu roli nie przypina konta - zna je tylko ślad.
  const accountId = invitation.auth_user_id ?? readRoleGrant(invitation.metadata)?.user_id ?? null;
  let roleOutcome: RoleOutcome = "none";
  let linkOutcome: LinkOutcome = "notSent";
  if (accountId) {
    try {
      const { data: others, error: othersError } = await session
        .from("user_invitations")
        .select("id, status, role, metadata")
        .eq("tenant_id", tenantId)
        .eq("email", invitation.email)
        .neq("id", invitationId);
      if (othersError) throw new Error(othersError.message);
      roleOutcome = await withdrawRole(deps, invitation, accountId, others ?? []);
      linkOutcome = await disableLink(deps, invitation, accountId, others ?? []);
    } catch (cause) {
      // Zaproszenie „wycofane", którego rola dalej działa, byłoby niewidoczne.
      // Status błędu zostawia je na liście z powodem i z czynnym „Wycofaj".
      console.error("[withdrawInvitation] cleanup failed", { invitationId, cause });
      const { error: markError } = await session
        .from("user_invitations")
        .update({ status: "failed", last_error: INVITATION_WITHDRAWAL_INCOMPLETE })
        .eq("id", invitationId)
        .eq("tenant_id", tenantId);
      if (markError) {
        console.error("[withdrawInvitation] status update failed", {
          invitationId,
          code: markError.code,
        });
      }
      throw new Error(INVITATION_WITHDRAWAL_INCOMPLETE);
    }
  }

  const { error: auditError } = await session.from("audit_log").insert({
    actor_id: actorId,
    action: "user_invitation_revoked",
    entity_type: "user_invitation",
    entity_id: invitationId,
    tenant_id: tenantId,
    metadata: {
      auth_user_id: accountId,
      role: invitation.role,
      role_outcome: roleOutcome,
      link_outcome: linkOutcome,
    },
  });
  if (auditError) {
    console.error("[withdrawInvitation] audit write failed", {
      invitationId,
      code: auditError.code,
    });
  }
  return { ok: true, role: invitation.role, roleOutcome, linkOutcome };
}
