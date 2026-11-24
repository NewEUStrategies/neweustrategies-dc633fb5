// Token linku decyzji kandydata o zgodzie na przyszłe rekrutacje
// (wiadomości E0-E4, docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.6).
//
// Implementacja: wspólna fabryka `src/lib/http/nonceLinkToken.server.ts`
// (HMAC-SHA256 sekretem serwera, podpis 32 hex, porównanie w stałym czasie,
// fail-closed bez sekretu) z WŁASNYM prefiksem domeny HMAC `rc:` i literą `r` -
// żaden inny token platformy nie przejdzie jako ten i odwrotnie.
//
// CO PODPISUJE. Trójkę (zgłoszenie, nonce, termin ważności):
//   * nonce wydaje baza (`career_applications.consent_nonce`) i rotuje przy
//     każdej decyzji (`career_future_consent_decide`) - link jest jednorazowy,
//     a link ze starszej wiadomości po decyzji daje `stale`;
//   * termin daje WYGAŚNIĘCIE bez zapytania do bazy - GET trasy publicznej
//     sprawdza podpis i termin, niczego nie czytając ani nie zmieniając.
// Podpis nie zawiera adresu e-mail: token jedzie w linku maila (logi bramek
// pocztowych, przekazana wiadomość), więc nie może ujawniać odbiorcy.
//
// KSZTAŁT: `r` + zgłoszenie (32 hex) + nonce (32 hex) + termin (8 hex, sekundy
// epoki) + podpis (32 hex) = 105 znaków [0-9a-f], bezpieczny w adresie.
import { createNonceLinkToken } from "@/lib/http/nonceLinkToken.server";

const TOKEN = createNonceLinkToken({ letter: "r", domain: "rc:", label: "career consent token" });

export interface CareerConsentTokenInput {
  applicationId: string;
  nonce: string;
  /** Koniec ważności linku. */
  expiresAt: Date;
}

/** Podpisany token linku albo wyjątek przy złych danych (błąd wywołującego). */
export function signCareerConsentToken(input: CareerConsentTokenInput): string {
  return TOKEN.sign({ id: input.applicationId, nonce: input.nonce, expiresAt: input.expiresAt });
}

export type CareerConsentTokenCheck =
  | { ok: true; applicationId: string; nonce: string; expiresAt: Date }
  | { ok: false; reason: "invalid" | "expired" };

/**
 * Weryfikacja bez dostępu do bazy. Najpierw podpis, potem termin - `expired`
 * ujawnia się tylko posiadaczowi PRAWDZIWEGO linku.
 */
export function verifyCareerConsentToken(
  token: string | null | undefined,
  now: Date = new Date(),
): CareerConsentTokenCheck {
  const check = TOKEN.verify(token, now);
  if (!check.ok) return check;
  return { ok: true, applicationId: check.id, nonce: check.nonce, expiresAt: check.expiresAt };
}
