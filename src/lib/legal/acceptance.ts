// Kontrakt zapisu akceptacji regulaminu po stronie klienta (migracja
// 20261124103000_legal_terms_acceptance.sql). Jedno miejsce, z którego
// interfejs - formularze rejestracji, okno akceptacji, belka o zmianie,
// historia w centrum prywatności - woła RPC i czyta ich wynik.
//
// DLACZEGO PARSER, A NIE RZUTOWANIE. RPC zwracają `jsonb`, więc typy
// wygenerowane z bazy mówią tylko `Json`. Rzutowanie przepuściłoby po cichu
// rozjazd kształtu (np. zmianę nazwy pola w SQL) aż do błędu w oknie, które
// blokuje konto. Parser zamienia taki rozjazd na jawny błąd tutaj.
//
// BEZ ADRESU IP (decyzja właściciela 2026-11-24): klient przekazuje wyłącznie
// User-Agent, przycinany do 512 znaków tak samo jak w bazie.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import type { LegalDocKey } from "./types";

type Client = SupabaseClient<Database>;

/** Maksymalna długość nagłówka User-Agent w zapisie (CHECK w bazie). */
export const LEGAL_USER_AGENT_MAX = 512;

/**
 * Klucze metadanych rejestracji hasłem czytane przez wyzwalacz
 * `on_auth_user_created_terms_acceptance`. Zmiana nazwy tutaj BEZ zmiany SQL
 * oznacza, że akceptacja przy rejestracji przestaje się zapisywać.
 */
export const TERMS_SIGNUP_METADATA_KEYS = {
  versionId: "terms_version_id",
  lang: "terms_lang",
  userAgent: "terms_user_agent",
} as const;

/** Źródła akceptacji (CHECK `legal_acceptances.source`). */
export const LEGAL_ACCEPTANCE_SOURCES = [
  "signup_password",
  "signup_google_gate",
  "reaccept_dialog",
  "notice_bar",
  "legacy_confirm",
] as const;
export type LegalAcceptanceSource = (typeof LEGAL_ACCEPTANCE_SOURCES)[number];

/** Źródła dozwolone w `accept_legal_document` (rejestrację zapisuje wyzwalacz). */
export type LegalRpcAcceptanceSource = Exclude<LegalAcceptanceSource, "signup_password">;

export type LegalTermsGate = "none" | "hard" | "soft";

export type LegalLang = "pl" | "en";

export function clampUserAgent(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed.slice(0, LEGAL_USER_AGENT_MAX) : null;
}

/**
 * Metadane do `supabase.auth.signUp({ options: { data } })`: wersja, którą
 * użytkownik widział przy zaznaczaniu pola akceptacji, język i User-Agent.
 */
export function termsSignupMetadata(input: {
  versionId: string;
  lang: LegalLang;
  userAgent?: string | null;
}): Record<string, string> {
  const meta: Record<string, string> = {
    [TERMS_SIGNUP_METADATA_KEYS.versionId]: input.versionId,
    [TERMS_SIGNUP_METADATA_KEYS.lang]: input.lang === "en" ? "en" : "pl",
  };
  const ua = clampUserAgent(input.userAgent);
  if (ua) meta[TERMS_SIGNUP_METADATA_KEYS.userAgent] = ua;
  return meta;
}

const changeSummarySchema = z
  .object({ pl: z.string().optional(), en: z.string().optional() })
  .passthrough()
  .nullable();

const versionSummarySchema = z.object({
  id: z.string(),
  doc_key: z.string(),
  label: z.string(),
  status: z.string(),
  effective_from: z.string().nullable(),
  published_at: z.string().nullable(),
  material_change: z.boolean(),
  change_summary: changeSummarySchema,
  content_sha256: z.string().nullable(),
});
export type LegalVersionSummary = z.infer<typeof versionSummarySchema>;

const currentVersionSchema = z.object({
  doc_key: z.string(),
  current: versionSummarySchema.nullable(),
  upcoming: versionSummarySchema.nullable(),
});
export type LegalCurrentVersion = z.infer<typeof currentVersionSchema>;

const termsStatusSchema = z.object({
  gate: z.enum(["none", "hard", "soft"]),
  reason: z.string(),
  suggested_source: z.enum(LEGAL_ACCEPTANCE_SOURCES).nullable().optional(),
  current: versionSummarySchema.nullable().optional(),
  upcoming: versionSummarySchema.nullable().optional(),
  accepted_current: z.boolean().optional(),
  upcoming_accepted: z.boolean().optional(),
  upcoming_notice_displayed: z.boolean().optional(),
  last_acceptance: z
    .object({
      version_id: z.string(),
      accepted_at: z.string(),
      source: z.enum(LEGAL_ACCEPTANCE_SOURCES),
    })
    .nullable()
    .optional(),
});
export type LegalTermsStatus = z.infer<typeof termsStatusSchema>;

const acceptResultSchema = z.object({
  version_id: z.string(),
  accepted_at: z.string(),
  already: z.boolean(),
});
export type LegalAcceptResult = z.infer<typeof acceptResultSchema>;

export function parseLegalCurrentVersion(value: unknown): LegalCurrentVersion {
  return currentVersionSchema.parse(value);
}

export function parseLegalTermsStatus(value: unknown): LegalTermsStatus {
  return termsStatusSchema.parse(value);
}

export function parseLegalAcceptResult(value: unknown): LegalAcceptResult {
  return acceptResultSchema.parse(value);
}

/** Błędy RPC, na które interfejs reaguje inaczej niż ogólnym komunikatem. */
export const LEGAL_RPC_ERRORS = [
  "legal_version_not_current",
  "legal_version_not_found",
  "invalid_acceptance_source",
  "not_authenticated",
  "invalid_doc_key",
] as const;
export type LegalRpcError = (typeof LEGAL_RPC_ERRORS)[number];

/** Rozpoznaje kod błędu RPC z komunikatu Postgresa (RAISE EXCEPTION '<kod>'). */
export function legalRpcErrorCode(
  error: { message?: string } | null | undefined,
): LegalRpcError | null {
  const message = error?.message ?? "";
  return LEGAL_RPC_ERRORS.find((code) => message.includes(code)) ?? null;
}

/** Obowiązująca i nadchodząca wersja dokumentu (gość: najemca hosta; zalogowany: najemca konta). */
export async function fetchLegalCurrentVersion(
  client: Client,
  docKey: LegalDocKey,
): Promise<LegalCurrentVersion> {
  const { data, error } = await client.rpc("legal_current_version", { p_doc_key: docKey });
  if (error) throw error;
  return parseLegalCurrentVersion(data);
}

/** Stan akceptacji regulaminu zalogowanego użytkownika i rodzaj okna. */
export async function fetchLegalTermsStatus(client: Client): Promise<LegalTermsStatus> {
  const { data, error } = await client.rpc("legal_terms_status");
  if (error) throw error;
  return parseLegalTermsStatus(data);
}

/** Akceptacja wersji (idempotentna - drugie wywołanie zwraca `already: true`). */
export async function acceptLegalDocument(
  client: Client,
  input: {
    versionId: string;
    source: LegalRpcAcceptanceSource;
    lang: LegalLang;
    userAgent?: string | null;
  },
): Promise<LegalAcceptResult> {
  const { data, error } = await client.rpc("accept_legal_document", {
    p_version_id: input.versionId,
    p_source: input.source,
    p_lang: input.lang === "en" ? "en" : "pl",
    p_user_agent: clampUserAgent(input.userAgent) ?? undefined,
  });
  if (error) throw error;
  return parseLegalAcceptResult(data);
}

/**
 * Zapis wyświetlenia okna akceptacji albo belki o zmianie (raz na wersję).
 * Dla okna twardego to także początek 30-dniowego terminu konta Google bez
 * akceptacji - okno, które się nie zapisze, nie liczy terminu.
 */
export async function recordLegalNoticeDisplayed(
  client: Client,
  versionId: string,
): Promise<boolean> {
  const { data, error } = await client.rpc("record_legal_notice_displayed", {
    p_version_id: versionId,
  });
  if (error) throw error;
  return data === true;
}
