// Job `legal-terms`: cztery kroki obsługi zapisu akceptacji regulaminu
// (migracja 20261124103000_legal_terms_acceptance.sql).
//
//   1. promocja wersji zaplanowanych, których termin minął - publiczna strona
//      dokumentu czyta `status = 'published'`;
//   2. dren e-maili o zmianie istotnej (art. 384¹ KC): dzierżawa partii,
//      wysyłka przez wspólną pocztę transakcyjną, wynik do dziennika
//      `legal_notices` (sent z identyfikatorem wiadomości albo ponowienie);
//   3. usunięcie kont Google bez akceptacji, którym okno akceptacji pokazano
//      ponad 30 dni temu (decyzja właściciela 2026-11-24) - bez kont z historią
//      płatności i bez kont z rolą inną niż `user`;
//   4. usunięcie spseudonimizowanych zapisów po 6 latach od końca roku
//      usunięcia konta (art. 118 KC).
//
// GRANICA NAJEMCY. Klient jest service_role (ponad RLS), ale ten moduł nie
// czyta tabel - woła wyłącznie funkcje SQL, które same niosą najemcę z wiersza
// (powiadomienie, wersja). Najemca wysyłki trafia do `sendTxEmail`, więc lista
// wykluczeń i redakcja treści są zawsze tego najemcy, do którego należy konto.
//
// Każdy krok jest osobno odporny: awaria jednego nie zatrzymuje pozostałych,
// a wołający (community-cron) raportuje błędy kroków w `errors`.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { formatDate } from "@/lib/i18n/format";
import { deterministicMessageId } from "@/lib/email/messageId";
import { txCopy } from "@/lib/email-templates/tx-copy";

type AdminClient = SupabaseClient<Database>;

/** Partia e-maili na przebieg - 14 dni wyprzedzenia to tysiące przebiegów zapasu. */
export const LEGAL_NOTICE_EMAIL_BATCH = 50;
/** Konta usuwane w jednym przebiegu - mało, bo każde to osobne wywołanie admin API. */
export const LEGAL_UNACCEPTED_ACCOUNT_BATCH = 10;

export interface LegalTermsJobResult {
  promoted: number;
  emails: { claimed: number; sent: number; retried: number; failed: number };
  accountsDeleted: number;
  accountErrors: number;
  purged: { acceptances: number; notices: number };
}

interface ClaimedNotice {
  notice_id: string;
  recipient_tenant: string;
  recipient_user: string;
  recipient_email: string;
  recipient_lang: string;
  notice_version: string;
  version_label: string;
  version_effective_from: string;
  version_change_summary: unknown;
  notice_attempts: number;
}

/** Klucz idempotencji wiadomości: jedna wiadomość na konto i wersję. */
export function legalNoticeIdempotencyKey(versionId: string, userId: string): string {
  return `legal-terms-change:${versionId}:${userId}`;
}

/** Podsumowanie zmian w języku odbiorcy, z drugim językiem jako zapasem. */
export function changeSummaryFor(summary: unknown, lang: "pl" | "en"): string | null {
  if (!summary || typeof summary !== "object") return null;
  const record = summary as Record<string, unknown>;
  const pick = (key: string) => (typeof record[key] === "string" ? String(record[key]).trim() : "");
  const primary = pick(lang);
  if (primary) return primary;
  const fallback = pick(lang === "pl" ? "en" : "pl");
  return fallback || null;
}

async function promote(client: AdminClient): Promise<number> {
  const { data, error } = await client.rpc("promote_scheduled_legal_versions");
  if (error) throw new Error(`promote_scheduled_legal_versions: ${error.message}`);
  return typeof data === "number" ? data : 0;
}

async function drainEmails(
  client: AdminClient,
  limit: number,
): Promise<LegalTermsJobResult["emails"]> {
  const out = { claimed: 0, sent: 0, retried: 0, failed: 0 };
  const { data, error } = await client.rpc("claim_legal_email_notices", { p_limit: limit });
  if (error) throw new Error(`claim_legal_email_notices: ${error.message}`);
  const rows = (data ?? []) as ClaimedNotice[];
  out.claimed = rows.length;
  if (rows.length === 0) return out;

  const { sendTxEmail } = await import("@/lib/email/transactional.server");
  for (const row of rows) {
    const lang = row.recipient_lang === "en" ? "en" : "pl";
    const idempotencyKey = legalNoticeIdempotencyKey(row.notice_version, row.recipient_user);
    let ok = false;
    let reason: string | null = null;
    try {
      const result = await sendTxEmail({
        type: "legal_terms_changed",
        to: row.recipient_email,
        lang,
        tenantId: row.recipient_tenant,
        idempotencyKey,
        intro: changeSummaryFor(row.version_change_summary, lang),
        details: [
          {
            label: txCopy("legal_terms_changed", lang).labels.effectiveFrom,
            value: formatDate(row.version_effective_from, lang),
          },
        ],
        ctaPath: lang === "en" ? "/en/regulamin" : "/regulamin",
      });
      // `duplicate` = ta sama wiadomość wyszła już wcześniej (ten sam klucz).
      ok = result.ok;
      reason = result.ok
        ? null
        : (result.reason ?? result.skipped ?? result.error ?? "send_failed");
    } catch (err) {
      reason = String(err).slice(0, 500);
    }
    const messageId = ok ? await deterministicMessageId(idempotencyKey) : null;
    const { data: outcome, error: recordError } = await client.rpc(
      "record_legal_email_notice_result",
      {
        p_notice_id: row.notice_id,
        p_ok: ok,
        p_message_id: messageId ?? undefined,
        p_error: reason ?? undefined,
      },
    );
    if (recordError) throw new Error(`record_legal_email_notice_result: ${recordError.message}`);
    if (outcome === "sent") out.sent += 1;
    else if (outcome === "failed") out.failed += 1;
    else if (outcome === "retry") out.retried += 1;
  }
  return out;
}

async function deleteUnacceptedAccounts(
  client: AdminClient,
  limit: number,
): Promise<{ deleted: number; errors: number }> {
  const { data, error } = await client.rpc("legal_unaccepted_google_accounts_due", {
    p_limit: limit,
  });
  if (error) throw new Error(`legal_unaccepted_google_accounts_due: ${error.message}`);
  let deleted = 0;
  let errors = 0;
  for (const row of data ?? []) {
    // Jawna pseudonimizacja przed usunięciem - ta sama kolejność co
    // `deleteMyAccount`; wyzwalacz BEFORE DELETE jest drugą warstwą.
    const { error: pseudoError } = await client.rpc("pseudonymize_legal_records_for_user", {
      p_user_id: row.account_id,
    });
    if (pseudoError) {
      errors += 1;
      continue;
    }
    const { error: deleteError } = await client.auth.admin.deleteUser(row.account_id);
    if (deleteError) errors += 1;
    else deleted += 1;
  }
  return { deleted, errors };
}

async function purge(client: AdminClient): Promise<LegalTermsJobResult["purged"]> {
  const { data, error } = await client.rpc("purge_expired_legal_records");
  if (error) throw new Error(`purge_expired_legal_records: ${error.message}`);
  const record = (data ?? {}) as Record<string, unknown>;
  const num = (key: string) => (typeof record[key] === "number" ? (record[key] as number) : 0);
  return { acceptances: num("acceptances"), notices: num("notices") };
}

/**
 * Jeden przebieg joba. Rzuca dopiero na końcu, jeśli któryś krok padł - po
 * wykonaniu pozostałych, żeby awaria poczty nie wstrzymywała promocji wersji.
 */
export async function runLegalTermsJob(
  client: AdminClient,
  opts: { emailLimit?: number; accountLimit?: number } = {},
): Promise<LegalTermsJobResult> {
  const result: LegalTermsJobResult = {
    promoted: 0,
    emails: { claimed: 0, sent: 0, retried: 0, failed: 0 },
    accountsDeleted: 0,
    accountErrors: 0,
    purged: { acceptances: 0, notices: 0 },
  };
  const failures: string[] = [];
  const attempt = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  await attempt("promote", async () => {
    result.promoted = await promote(client);
  });
  await attempt("emails", async () => {
    result.emails = await drainEmails(client, opts.emailLimit ?? LEGAL_NOTICE_EMAIL_BATCH);
  });
  await attempt("accounts", async () => {
    const outcome = await deleteUnacceptedAccounts(
      client,
      opts.accountLimit ?? LEGAL_UNACCEPTED_ACCOUNT_BATCH,
    );
    result.accountsDeleted = outcome.deleted;
    result.accountErrors = outcome.errors;
  });
  await attempt("purge", async () => {
    result.purged = await purge(client);
  });

  if (failures.length > 0) {
    throw new Error(`legal-terms: ${failures.join("; ")}`);
  }
  return result;
}
