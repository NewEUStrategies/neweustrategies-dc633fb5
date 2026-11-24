// Serwerowy odczyt decyzji o zgodzie z ciasteczka-lustra `nes_cookie_consent`
// (zapisuje je `@/lib/ads/consent` obok localStorage). Czysty moduł, bez
// zależności od przeglądarki i bazy: czytają go kopie serwerowe (Meta CAPI,
// zakup GA4 przez Measurement Protocol), które muszą sprawdzić zgodę same, bo
// ładunku klienta nie wolno brać za dowód zgody.
//
// REGUŁA GPC taka sama jak `hasCategoryConsent` w przeglądarce: aktywny sygnał
// (nagłówek `Sec-GPC: 1` albo ciasteczko `nes_gpc`) wygrywa, chyba że zgoda
// została udzielona świadomie przy widocznej nocie o GPC (`gpcOverrideAt`).

const CONSENT_COOKIE = "nes_cookie_consent";
const CONSENT_VERSION = 2;

/** Kategorie, o które pytają kopie serwerowe. */
export type ServerConsentCategory = "analytics" | "marketing";

function readCookie(cookieHeader: string, name: string): string | null {
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Czy ciasteczko decyzji niesie zgodę na `category`. Brak ciasteczka, inna
 * wersja zapisu albo nieczytelny JSON = brak zgody (domyślnie odmowa).
 */
export function hasConsentCookieCategory(
  cookieHeader: string | null | undefined,
  category: ServerConsentCategory,
  gpcActive: boolean,
): boolean {
  if (!cookieHeader) return false;
  const raw = readCookie(cookieHeader, CONSENT_COOKIE);
  if (!raw) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return false;
    const record = parsed as {
      version?: unknown;
      categories?: Partial<Record<ServerConsentCategory, unknown>> | null;
      gpcOverrideAt?: unknown;
    };
    if (record.version !== CONSENT_VERSION) return false;
    if (record.categories?.[category] !== true) return false;
    if (gpcActive) {
      const at = record.gpcOverrideAt;
      return typeof at === "number" && Number.isFinite(at) && at > 0;
    }
    return true;
  } catch {
    return false;
  }
}
