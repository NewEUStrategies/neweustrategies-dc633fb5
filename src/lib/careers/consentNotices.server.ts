// Job rekrutacji (RODO) - strona wykonawcza ścieżki zgód i retencji zgłoszeń.
//
// Dwa kroki joba `career-cv-retention` (obok retencji plików CV):
//   1. `runCareerApplicationRetention` - skan retencji CAŁYCH zgłoszeń
//      (`career_application_retention_scan`): SQL decyduje i anonimizuje,
//      plik CV trafia do kolejki, którą drenuje `runCareerCvRetention`.
//   2. `runCareerConsentNotices` - wiadomości E1 (zamknięcie procesu),
//      E2 (prośba o przedłużenie zgody), E3 (przypomnienie) i EL (informacja
//      o uznaniu zgody z formularza sprzed 2026-11-23). Baza wydaje
//      pozycje (`career_consent_notice_claim`, znacznik przy wydaniu); ten
//      moduł robi to, czego SQL nie umie: podpisuje link sekretem serwera,
//      renderuje treść PL/EN i kolejkuje ją wspólną kolejką poczty
//      transakcyjnej. Nieudana wysyłka oddaje pozycję
//      (`career_consent_notice_release`) - następny przebieg ją ponowi.
//
// IDEMPOTENCJA: klucz `career_consent:<rodzaj>:<zgłoszenie>:<termin zgody>`
// - jeden mail na rodzaj i okres zgody, także gdy zwolnienie padnie po
// zakolejkowaniu (kolejka zwróci `duplicate`).
//
// Kategoria poczty: `transactional` - wiadomość dotyczy toczącej się relacji
// (zgłoszenie, zgoda udzielona przez kandydata) i nie niesie treści
// marketingowych (`recruitmentEmails.ts`).
//
// Moduł ładowany WYŁĄCZNIE dynamicznie z `community-cron` (`*.server`).
import { publicFacingOrigin } from "@/lib/http/host";
import {
  CAREER_CONSENT_INVITE_TTL_DAYS,
  careerConsentUrl,
  type CareerConsentIntent,
} from "@/lib/careers/futureConsentLink";
import { recruitmentNoticeHref, type RecruitmentLang } from "@/lib/careers/recruitmentConsent";
import {
  buildConsentRenewalEmail,
  buildLegacyConsentNoticeEmail,
  buildProcessClosedEmail,
  type RecruitmentEmail,
} from "@/lib/careers/recruitmentEmails";
import { signCareerConsentToken } from "@/lib/careers/futureConsentToken.server";

type RpcCallable = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

type FromCallable = {
  from: (table: string) => {
    select: (columns: string) => {
      in: (
        column: string,
        values: string[],
      ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
  };
};

const DAY_MS = 24 * 60 * 60 * 1000;
const NOTICE_BATCH = 50;
const RETENTION_BATCH = 100;

export interface CareerApplicationRetentionResult {
  due: number;
  preview: number;
  purged: number;
  skipped?: "migration_pending";
}

export interface CareerConsentNoticeResult {
  claimed: number;
  queued: number;
  duplicate: number;
  suppressed: number;
  failed: number;
  skipped?: "migration_pending";
}

export type CareerConsentNoticeKind = "closure" | "renewal" | "reminder" | "legacy";

export interface CareerConsentNoticeClaim {
  applicationId: string;
  tenantId: string;
  kind: CareerConsentNoticeKind;
  stage: string;
  email: string;
  firstName: string;
  lang: RecruitmentLang;
  roleLabel: string;
  nonce: string;
  futureConsentUntil: Date | null;
  retentionUntil: Date | null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function date(value: unknown): Date | null {
  if (typeof value !== "string" || !value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const KINDS: readonly CareerConsentNoticeKind[] = ["closure", "renewal", "reminder", "legacy"];

/** Wynik `career_consent_notice_claim` (jsonb) -> pozycje; zły kształt odpada. */
export function parseCareerConsentNoticeClaims(raw: unknown): CareerConsentNoticeClaim[] {
  if (!Array.isArray(raw)) return [];
  const out: CareerConsentNoticeClaim[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const row = item as Record<string, unknown>;
    const kind = str(row.kind) as CareerConsentNoticeKind;
    const applicationId = str(row.application_id);
    const email = str(row.email).trim();
    const nonce = str(row.nonce);
    if (!KINDS.includes(kind) || !applicationId || !email || !nonce) continue;
    out.push({
      applicationId,
      tenantId: str(row.tenant_id),
      kind,
      stage: str(row.stage),
      email,
      firstName: str(row.first_name),
      lang: str(row.lang) === "en" ? "en" : "pl",
      roleLabel: str(row.role_label),
      nonce,
      futureConsentUntil: date(row.future_consent_until),
      retentionUntil: date(row.retention_until),
    });
  }
  return out;
}

async function isMigrationPendingError(error: { message: string; code?: string }) {
  const { isMigrationPending } = await import("@/lib/supabase/migrationPending");
  return isMigrationPending(error);
}

/** Krok 1: retencja całych zgłoszeń (SQL decyduje i wykonuje). */
export async function runCareerApplicationRetention(): Promise<CareerApplicationRetentionResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as unknown as RpcCallable).rpc(
    "career_application_retention_scan",
    { _limit: RETENTION_BATCH },
  );
  if (error) {
    if (await isMigrationPendingError(error)) {
      return { due: 0, preview: 0, purged: 0, skipped: "migration_pending" };
    }
    throw new Error(`career_application_retention_scan: ${error.message}`);
  }
  const row = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  return { due: num(row.due), preview: num(row.preview), purged: num(row.purged) };
}

/** Treść wiadomości dla pozycji kolejki - czysta, testowalna bez bazy. */
export function renderCareerConsentNotice(
  claim: CareerConsentNoticeClaim,
  origin: string,
  now: Date,
): RecruitmentEmail | null {
  const noticeUrl = `${origin}${recruitmentNoticeHref(claim.lang)}`;
  const consentActive =
    claim.futureConsentUntil !== null && claim.futureConsentUntil.getTime() > now.getTime();

  const link = (intent: CareerConsentIntent, expiresAt: Date) =>
    careerConsentUrl(
      origin,
      signCareerConsentToken({ applicationId: claim.applicationId, nonce: claim.nonce, expiresAt }),
      claim.lang,
      intent,
    );

  if (claim.kind === "closure") {
    if (claim.stage !== "rejected" && claim.stage !== "withdrawn") return null;
    if (!claim.retentionUntil) return null;
    return buildProcessClosedEmail({
      lang: claim.lang,
      firstName: claim.firstName,
      roleLabel: claim.roleLabel,
      stage: claim.stage,
      retentionUntil: claim.retentionUntil,
      futureConsentUntil: consentActive ? claim.futureConsentUntil : null,
      // Przy ważnej zgodzie link wycofania żyje do jej końca; zaproszenie do
      // bazy kandydatów - 30 dni.
      decisionUrl: consentActive
        ? link("withdraw", claim.futureConsentUntil as Date)
        : link("grant", new Date(now.getTime() + CAREER_CONSENT_INVITE_TTL_DAYS * DAY_MS)),
      noticeUrl,
    });
  }

  if (!consentActive) return null;
  const until = claim.futureConsentUntil as Date;

  if (claim.kind === "legacy") {
    // EL: uznanie zgody z dawnego formularza - link do strony decyzji
    // (wycofanie albo świadome udzielenie), ważny do końca uznanej zgody.
    return buildLegacyConsentNoticeEmail({
      lang: claim.lang,
      firstName: claim.firstName,
      roleLabel: claim.roleLabel,
      futureConsentUntil: until,
      decisionUrl: link("withdraw", until),
      noticeUrl,
    });
  }

  const retentionAfterConsent =
    claim.retentionUntil && claim.retentionUntil.getTime() > until.getTime()
      ? claim.retentionUntil
      : null;
  return buildConsentRenewalEmail({
    lang: claim.lang,
    firstName: claim.firstName,
    kind: claim.kind,
    futureConsentUntil: until,
    retentionUntil: retentionAfterConsent,
    processOpen: claim.retentionUntil === null,
    decisionUrl: link("grant", until),
    noticeUrl,
  });
}

/** Krok 2: wiadomości E1-E3. */
export async function runCareerConsentNotices(
  options: { now?: () => Date } = {},
): Promise<CareerConsentNoticeResult> {
  const now = options.now ?? (() => new Date());
  const result: CareerConsentNoticeResult = {
    claimed: 0,
    queued: 0,
    duplicate: 0,
    suppressed: 0,
    failed: 0,
  };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const rpc = supabaseAdmin as unknown as RpcCallable;
  const { data, error } = await rpc.rpc("career_consent_notice_claim", { _limit: NOTICE_BATCH });
  if (error) {
    if (await isMigrationPendingError(error)) return { ...result, skipped: "migration_pending" };
    throw new Error(`career_consent_notice_claim: ${error.message}`);
  }
  const claims = parseCareerConsentNoticeClaims(data);
  result.claimed = claims.length;
  if (claims.length === 0) return result;

  const tenantIds = [...new Set(claims.map((c) => c.tenantId).filter(Boolean))];
  const domains = new Map<string, string | null>();
  const { data: tenants, error: tenantError } = await (supabaseAdmin as unknown as FromCallable)
    .from("tenants")
    .select("id, domain")
    .in("id", tenantIds);
  if (tenantError) {
    console.error("[career-consent] tenants read failed", tenantError.message);
  } else {
    for (const row of (tenants ?? []) as Array<{ id: string; domain: string | null }>) {
      domains.set(row.id, row.domain);
    }
  }

  const { enqueueRawEmail } = await import("@/lib/email/transactional.server");
  const release = async (claim: CareerConsentNoticeClaim) => {
    const { error: releaseError } = await rpc.rpc("career_consent_notice_release", {
      _application: claim.applicationId,
      _kind: claim.kind,
    });
    if (releaseError) console.error("[career-consent] release failed", releaseError.message);
  };

  for (const claim of claims) {
    const origin = publicFacingOrigin(domains.get(claim.tenantId) ?? null);
    let mail: RecruitmentEmail | null;
    try {
      mail = renderCareerConsentNotice(claim, origin, now());
    } catch (err) {
      // Brak sekretu podpisu albo zły nonce - oddajemy pozycję, nic nie wychodzi.
      console.error("[career-consent] render failed", err instanceof Error ? err.message : err);
      await release(claim);
      result.failed += 1;
      continue;
    }
    if (!mail) {
      // Stan zmienił się między wydaniem a renderem (np. zgoda wygasła) -
      // wiadomość nie ma już sensu; znacznik zostaje.
      continue;
    }
    const sent = await enqueueRawEmail({
      to: claim.email,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      label: `career_consent_${claim.kind}`,
      category: "transactional",
      tenantId: claim.tenantId || null,
      idempotencyKey: `career_consent:${claim.kind}:${claim.applicationId}:${claim.futureConsentUntil?.toISOString() ?? "none"}`,
    });
    if (sent.ok) {
      if (sent.skipped === "duplicate") result.duplicate += 1;
      else result.queued += 1;
    } else if (sent.skipped === "suppressed") {
      // Adres na liście wykluczeń (odbicie, skarga) - jak wysłana: kolejna
      // próba trafiłaby w tę samą blokadę.
      result.suppressed += 1;
    } else {
      await release(claim);
      result.failed += 1;
    }
  }
  return result;
}
