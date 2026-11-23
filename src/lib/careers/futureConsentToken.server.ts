// Token linku decyzji kandydata o zgodzie na przyszłe rekrutacje
// (wiadomości E0-E4, docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.6).
//
// WZORZEC `src/lib/privacy/newsletterKeepToken.server.ts`: HMAC-SHA256
// sekretem serwera (`SESSION_SECRET`, awaryjnie klucz roli serwisowej - nigdy
// klucz publiczny ani stała), podpis 32 hex, porównanie w stałym czasie,
// WŁASNY prefiks domeny HMAC `rc:` - żaden inny token platformy nie przejdzie
// jako ten i odwrotnie.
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
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const DOMAIN = "rc:";
const SIG_HEX_LEN = 32;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_RE = /^r([a-f0-9]{32})([a-f0-9]{32})([a-f0-9]{8})([a-f0-9]{32})$/i;

function getSecret(): string {
  return process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

function sign(applicationId: string, nonce: string, expiresHex: string): string {
  return bytesToHex(
    hmac(
      sha256,
      utf8ToBytes(getSecret()),
      utf8ToBytes(`${DOMAIN}${applicationId}:${nonce}:${expiresHex}`),
    ),
  ).slice(0, SIG_HEX_LEN);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

function compact(uuid: string): string {
  return uuid.replace(/-/g, "").toLowerCase();
}

function expand(hex: string): string {
  const h = hex.toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface CareerConsentTokenInput {
  applicationId: string;
  nonce: string;
  /** Koniec ważności linku. */
  expiresAt: Date;
}

/** Podpisany token linku albo wyjątek przy złych danych (błąd wywołującego). */
export function signCareerConsentToken(input: CareerConsentTokenInput): string {
  if (!getSecret()) throw new Error("career consent token: brak sekretu serwera");
  if (!UUID_RE.test(input.applicationId) || !UUID_RE.test(input.nonce)) {
    throw new Error("career consent token: applicationId i nonce muszą być UUID");
  }
  const seconds = Math.floor(input.expiresAt.getTime() / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 0xffffffff) {
    throw new Error("career consent token: termin poza zakresem");
  }
  const expiresHex = seconds.toString(16).padStart(8, "0");
  const signature = sign(input.applicationId.toLowerCase(), input.nonce.toLowerCase(), expiresHex);
  return `r${compact(input.applicationId)}${compact(input.nonce)}${expiresHex}${signature}`;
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
  if (!getSecret()) return { ok: false, reason: "invalid" };
  const match = token ? TOKEN_RE.exec(token) : null;
  if (!match) return { ok: false, reason: "invalid" };
  const applicationId = expand(match[1]);
  const nonce = expand(match[2]);
  const expiresHex = match[3].toLowerCase();
  if (!constantTimeEqual(match[4].toLowerCase(), sign(applicationId, nonce, expiresHex))) {
    return { ok: false, reason: "invalid" };
  }
  const expiresAt = new Date(Number.parseInt(expiresHex, 16) * 1000);
  if (expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, applicationId, nonce, expiresAt };
}
