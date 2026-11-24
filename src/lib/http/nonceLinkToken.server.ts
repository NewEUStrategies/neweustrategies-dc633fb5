// Podpisany, jednorazowy link z wiadomości e-mail (identyfikator + nonce
// z bazy + termin) - JEDNA implementacja dla wszystkich takich linków.
//
// HMAC-SHA256 sekretem serwera (`SESSION_SECRET`, awaryjnie klucz roli
// serwisowej - nigdy klucz publiczny ani stała), podpis 32 hex, porównanie
// w stałym czasie, WŁASNY prefiks domeny HMAC na rodzaj linku - token jednego
// rodzaju nie przejdzie jako inny. Bez sekretu podpis i weryfikacja odmawiają
// (fail-closed): pusty klucz HMAC dawałby podpis, który każdy umie policzyć.
//
// CO PODPISUJE. Trójkę (identyfikator, nonce, termin ważności):
//   * nonce wydaje baza i rotuje albo kasuje przy decyzji - link jest
//     jednorazowy, a link ze starszej wiadomości po decyzji nic nie zmienia;
//   * termin daje WYGAŚNIĘCIE bez zapytania do bazy - GET trasy publicznej
//     sprawdza podpis i termin, niczego nie czytając ani nie zmieniając.
// Podpis nie zawiera adresu e-mail: token jedzie w linku maila (logi bramek
// pocztowych, przekazana wiadomość), więc nie może ujawniać odbiorcy.
//
// KSZTAŁT: litera rodzaju + identyfikator (32 hex) + nonce (32 hex) + termin
// (8 hex, sekundy epoki) + podpis (32 hex) = 105 znaków [0-9a-f], bezpieczny
// w adresie.
//
// Używają: `lib/privacy/newsletterKeepToken.server.ts` (`k`, `nk:`),
// `lib/careers/futureConsentToken.server.ts` (`r`, `rc:`).
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const SIG_HEX_LEN = 32; // 16 bajtów - jak tokeny trackingu.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sekret HMAC - ta sama reguła co tokeny trackingu (serwer, nigdy klient). */
function getSecret(): string {
  return process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

/** Porównanie w stałym czasie (długość podpisu jest stała i jawna). */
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

export interface NonceLinkTokenInput {
  id: string;
  nonce: string;
  /** Koniec ważności linku. */
  expiresAt: Date;
}

export type NonceLinkTokenCheck =
  | { ok: true; id: string; nonce: string; expiresAt: Date }
  | { ok: false; reason: "invalid" | "expired" };

export interface NonceLinkToken {
  /** Podpisany token albo wyjątek przy złych danych lub braku sekretu. */
  sign(input: NonceLinkTokenInput): string;
  /**
   * Weryfikacja bez dostępu do bazy. Najpierw podpis, potem termin -
   * `expired` ujawnia się tylko posiadaczowi PRAWDZIWEGO linku (podrobiony
   * token z przeszłą datą to `invalid`, nie wskazówka o formacie).
   */
  verify(token: string | null | undefined, now?: Date): NonceLinkTokenCheck;
  /** Czy napis ma kształt tokenu tego rodzaju (bez weryfikacji podpisu). */
  isToken(token: string | null | undefined): boolean;
}

/**
 * Rodzaj linku: `letter` - pierwsza litera tokenu (jedna litera a-z spoza
 * hex), `domain` - prefiks domeny HMAC (np. `rc:`), `label` - nazwa w
 * komunikatach błędów.
 */
export function createNonceLinkToken(kind: {
  letter: string;
  domain: string;
  label: string;
}): NonceLinkToken {
  if (!/^[g-z]$/.test(kind.letter)) {
    throw new Error("nonce link token: litera rodzaju musi być spoza zakresu hex (g-z)");
  }
  const tokenRe = new RegExp(
    `^${kind.letter}([a-f0-9]{32})([a-f0-9]{32})([a-f0-9]{8})([a-f0-9]{32})$`,
    "i",
  );
  const signature = (id: string, nonce: string, expiresHex: string) =>
    bytesToHex(
      hmac(
        sha256,
        utf8ToBytes(getSecret()),
        utf8ToBytes(`${kind.domain}${id}:${nonce}:${expiresHex}`),
      ),
    ).slice(0, SIG_HEX_LEN);

  return {
    sign(input) {
      if (!getSecret()) throw new Error(`${kind.label}: brak sekretu serwera`);
      if (!UUID_RE.test(input.id) || !UUID_RE.test(input.nonce)) {
        throw new Error(`${kind.label}: identyfikator i nonce muszą być UUID`);
      }
      const seconds = Math.floor(input.expiresAt.getTime() / 1000);
      if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 0xffffffff) {
        throw new Error(`${kind.label}: termin poza zakresem`);
      }
      const expiresHex = seconds.toString(16).padStart(8, "0");
      return `${kind.letter}${compact(input.id)}${compact(input.nonce)}${expiresHex}${signature(
        input.id.toLowerCase(),
        input.nonce.toLowerCase(),
        expiresHex,
      )}`;
    },
    verify(token, now = new Date()) {
      if (!getSecret()) return { ok: false, reason: "invalid" };
      const match = token ? tokenRe.exec(token) : null;
      if (!match) return { ok: false, reason: "invalid" };
      const id = expand(match[1]);
      const nonce = expand(match[2]);
      const expiresHex = match[3].toLowerCase();
      if (!constantTimeEqual(match[4].toLowerCase(), signature(id, nonce, expiresHex))) {
        return { ok: false, reason: "invalid" };
      }
      const expiresAt = new Date(Number.parseInt(expiresHex, 16) * 1000);
      if (expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "expired" };
      return { ok: true, id, nonce, expiresAt };
    },
    isToken(token) {
      return Boolean(token && tokenRe.test(token));
    },
  };
}
