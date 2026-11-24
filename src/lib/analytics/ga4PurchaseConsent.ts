// Zgoda analityczna kupującego dla kopii zakupu w GA4 (Measurement Protocol).
//
// PO CO. Webhook operatora płatności wysyła zakup do GA4 z serwera
// (`ga4Mp.server.ts`), więc nie widzi przeglądarki ani jej decyzji o zgodzie.
// Od 2026-11-24 (decyzja właściciela; EDPB 2/2023, art. 399 PKE) GA4 dostaje
// dane wyłącznie po zgodzie analitycznej - także tę kopię. Stan zgody
// zapisujemy więc w metadanych sesji checkoutu W CHWILI JEJ TWORZENIA, po
// stronie serwera, z ciasteczka decyzji i sygnału GPC żądania - nigdy
// z ładunku klienta. Webhook czyta go z `custom_data` (= metadane sesji).
//
// DOMYŚLNIE ODMOWA. Flaga trafia do metadanych TYLKO przy zgodzie (`"1"`).
// Brak flagi - sesja bez zgody, sesja sprzed tej zmiany, sesja założona poza
// żądaniem przeglądarki - oznacza brak wysyłki.
import { readGpcCookie, readGpcFromHeaders, type HeaderReader } from "@/lib/consent/gpc";
import { hasConsentCookieCategory } from "@/lib/consent/consentCookie";

/** Klucz metadanych sesji checkoutu ze zgodą analityczną kupującego. */
export const GA4_CONSENT_METADATA_KEY = "ga4Consent";

/**
 * Metadane zgody dla nowej sesji checkoutu: `{ ga4Consent: "1" }` przy zgodzie
 * analitycznej bez GPC (albo ze świadomym przełamaniem GPC), inaczej `{}`.
 */
export function ga4PurchaseConsentMetadata(
  headers: HeaderReader | null | undefined,
): Record<string, string> {
  if (!headers) return {};
  const cookie = headers.get("cookie");
  const gpcActive = readGpcFromHeaders(headers).active || readGpcCookie(cookie);
  return hasConsentCookieCategory(cookie, "analytics", gpcActive)
    ? { [GA4_CONSENT_METADATA_KEY]: "1" }
    : {};
}

/** Czy zakup wolno skopiować do GA4: wyłącznie przy fladze `"1"` w metadanych. */
export function hasGa4PurchaseConsent(
  customData: Record<string, unknown> | null | undefined,
): boolean {
  return customData?.[GA4_CONSENT_METADATA_KEY] === "1";
}
