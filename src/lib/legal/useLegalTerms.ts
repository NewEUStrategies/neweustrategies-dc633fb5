// Hooki interfejsu akceptacji regulaminu na kontrakcie `./acceptance.ts`.
// Jedno miejsce dla kluczy zapytań, żeby formularze rejestracji, okno
// akceptacji, belka o zmianie i historia w centrum prywatności odświeżały się
// razem po akceptacji.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatDate } from "@/lib/i18n/format";
import { LEGAL_DOC_INDEX } from "./documentIndex";
import {
  acceptLegalDocument,
  fetchLegalCurrentVersion,
  fetchLegalTermsStatus,
  LEGAL_ACCEPTANCE_SOURCES,
  recordLegalNoticeDisplayed,
  type LegalAcceptanceSource,
  type LegalLang,
  type LegalRpcAcceptanceSource,
  type LegalTermsStatus,
  type LegalVersionSummary,
} from "./acceptance";

export const LEGAL_TERMS_QUERY_ROOT = "legal-terms" as const;
export const legalCurrentTermsKey = [LEGAL_TERMS_QUERY_ROOT, "current"] as const;
export const legalTermsStatusKey = (userId: string | null | undefined) =>
  [LEGAL_TERMS_QUERY_ROOT, "status", userId ?? null] as const;
export const legalAcceptanceHistoryKey = (userId: string | null | undefined) =>
  [LEGAL_TERMS_QUERY_ROOT, "history", userId ?? null] as const;

/** Pięć minut: wersja regulaminu zmienia się rzadko, a RPC jest tani. */
const STALE_MS = 5 * 60 * 1000;

/**
 * Obowiązująca wersja regulaminu dla formularza rejestracji. `version` = null
 * oznacza brak opublikowanej wersji (albo błąd odczytu): formularz wtedy nie
 * wymaga pola i nie wysyła metadanych - konto dostanie okno po zalogowaniu.
 */
export function useCurrentTermsVersion(enabled = true): {
  version: LegalVersionSummary | null;
  loading: boolean;
} {
  const query = useQuery({
    queryKey: legalCurrentTermsKey,
    queryFn: async () => (await fetchLegalCurrentVersion(supabase, "terms")).current,
    enabled,
    staleTime: STALE_MS,
    retry: 1,
  });
  return { version: query.data ?? null, loading: enabled && query.isPending };
}

/** Stan akceptacji zalogowanego użytkownika (okno, belka). */
export function useLegalTermsStatus(userId: string | null | undefined) {
  return useQuery({
    queryKey: legalTermsStatusKey(userId),
    queryFn: () => fetchLegalTermsStatus(supabase),
    enabled: Boolean(userId),
    staleTime: STALE_MS,
    retry: 1,
  });
}

/** Źródło akceptacji z okna: sugestia serwera, bez `signup_password` (zapisuje je wyzwalacz). */
export function dialogAcceptanceSource(status: LegalTermsStatus): LegalRpcAcceptanceSource {
  const suggested = status.suggested_source;
  if (suggested && suggested !== "signup_password") return suggested;
  return status.reason === "legacy_account" ? "legacy_confirm" : "reaccept_dialog";
}

export function useAcceptLegalTerms(userId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { versionId: string; source: LegalRpcAcceptanceSource; lang: LegalLang }) =>
      acceptLegalDocument(supabase, {
        ...input,
        userAgent: typeof navigator === "undefined" ? null : navigator.userAgent,
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: legalTermsStatusKey(userId) });
      void qc.invalidateQueries({ queryKey: legalAcceptanceHistoryKey(userId) });
    },
  });
}

/** Zapis wyświetlenia okna albo belki; błąd nie może zablokować interfejsu. */
export async function recordNoticeDisplayedSafely(versionId: string): Promise<void> {
  try {
    await recordLegalNoticeDisplayed(supabase, versionId);
  } catch {
    // Brak zapisu wyświetlenia oznacza tylko, że termin 30 dni nie biegnie.
  }
}

export interface LegalAcceptanceHistoryRow {
  id: string;
  docKey: string;
  versionId: string;
  versionLabel: string | null;
  acceptedAt: string;
  source: LegalAcceptanceSource | string;
}

/** Historia akceptacji własnego konta (RLS: tylko własne wiersze). */
export function useLegalAcceptanceHistory(userId: string | null | undefined) {
  return useQuery({
    queryKey: legalAcceptanceHistoryKey(userId),
    enabled: Boolean(userId),
    staleTime: STALE_MS,
    queryFn: async (): Promise<LegalAcceptanceHistoryRow[]> => {
      const { data, error } = await supabase
        .from("legal_acceptances")
        .select("id, doc_key, version_id, accepted_at, source")
        .eq("user_id", userId as string)
        .order("accepted_at", { ascending: false });
      if (error) throw error;
      const rows = data ?? [];
      // Etykiety wersji osobnym odczytem: zarchiwizowana wersja może być
      // niewidoczna dla polityk odczytu, a wtedy wiersz historii i tak zostaje.
      const ids = [...new Set(rows.map((r) => r.version_id))];
      const labels = new Map<string, string>();
      if (ids.length) {
        const { data: versions } = await supabase
          .from("legal_document_versions")
          .select("id, label")
          .in("id", ids);
        for (const v of versions ?? []) labels.set(v.id, v.label);
      }
      return rows.map((r) => ({
        id: r.id,
        docKey: r.doc_key,
        versionId: r.version_id,
        versionLabel: labels.get(r.version_id) ?? null,
        acceptedAt: r.accepted_at,
        source: r.source,
      }));
    },
  });
}

export function isKnownAcceptanceSource(value: string): value is LegalAcceptanceSource {
  return (LEGAL_ACCEPTANCE_SOURCES as readonly string[]).includes(value);
}

/** Data, którą pokazujemy jako „wersja z …”: wejście w życie, potem publikacja. */
export function legalVersionDate(
  version: Pick<LegalVersionSummary, "effective_from" | "published_at">,
  lang: string,
): string {
  const iso = version.effective_from ?? version.published_at;
  return iso ? formatDate(iso, lang) : "";
}

/** Podsumowanie zmian w języku interfejsu, z drugim językiem jako zapasem. */
export function pickChangeSummary(
  summary: LegalVersionSummary["change_summary"],
  lang: LegalLang,
): string {
  if (!summary) return "";
  const own = (lang === "en" ? summary.en : summary.pl)?.trim();
  if (own) return own;
  return ((lang === "en" ? summary.pl : summary.en) ?? "").trim();
}

/**
 * Trasy, na których okno akceptacji się NIE pokazuje: same dokumenty prawne
 * (okno odsyła do nich, więc nie może ich zasłaniać) i przepływy logowania.
 */
const AUTH_PATH_PREFIXES = ["/auth", "/login", "/logowanie", "/reset-password", "/register"];
const LEGAL_PATHS = new Set<string>([...LEGAL_DOC_INDEX.map((e) => e.path), "/cookies"]);

export function isLegalTermsExemptPath(pathname: string): boolean {
  const bare = pathname.replace(/^\/en(?=\/|$)/, "") || "/";
  const normalized = bare.length > 1 ? bare.replace(/\/+$/, "") : bare;
  if (LEGAL_PATHS.has(normalized)) return true;
  return AUTH_PATH_PREFIXES.some((p) => normalized === p || normalized.startsWith(`${p}/`));
}
