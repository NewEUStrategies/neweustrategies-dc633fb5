// Limit częstotliwości popupu rejestracji konta (`NewsletterPopup.tsx`).
//
// DWA RODZAJE ZAKOŃCZENIA, DWA KLUCZE (decyzja właściciela 2026-11-24).
//  - ZAMKNIĘCIE PRZEZ ODWIEDZAJĄCEGO (X, tło, Escape, udany zapis) to jego
//    wybór „nie pokazuj mi tego przez N dni" - zapis wyboru użytkownika jest
//    zwolniony ze zgody (art. 399 ust. 3 Prawa komunikacji elektronicznej),
//    więc trafia na urządzenie zawsze, pod historyczny klucz `nl_popup_last`.
//  - ZAKOŃCZENIE AUTOMATYCZNE (zmiana trasy albo ustawień przy otwartym
//    popupie) dzieje się bez działania odwiedzającego i służy wyłącznie
//    ograniczaniu nakładek marketingowych - na urządzeniu (`nl_popup_shown`)
//    tylko przy zgodzie marketingowej, bez niej w pamięci karty. Wycofanie
//    zgody kasuje klucz (`pruneConsentScopedStorage` w `consent.ts`).
//
// ZAPROSZENIE DO KONTA (P17) nie zależy od zgody marketingowej i nadal się
// pokazuje bez niej - zmienia się wyłącznie NOŚNIK limitu po zakończeniu
// automatycznym, a nie to, komu popup wolno pokazać.
import { hasCategoryConsent } from "@/lib/ads/consent";
import { NEWSLETTER_POPUP_SHOWN_STORAGE_KEY } from "@/lib/consent/consentScopedStorage";

/** Zamknięcie przez odwiedzającego - klucz historyczny, zapis wyboru użytkownika. */
export const NEWSLETTER_POPUP_DISMISSED_STORAGE_KEY = "nl_popup_last";

const DAY_MS = 86_400_000;

// Zakończenie automatyczne bez zgody marketingowej - wyłącznie ta karta.
let memoryClosedAt = 0;

function readTimestamp(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return 0;
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 ? ts : 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(key: string, ts: number): void {
  try {
    window.localStorage.setItem(key, String(ts));
  } catch {
    /* noop - limit działa wtedy w pamięci karty */
  }
}

/** Czy popup może się pokazać - po upływie `freqDays` od ostatniego zakończenia. */
export function shouldShowNewsletterPopup(freqDays: number, now = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  const automatic = hasCategoryConsent("marketing")
    ? readTimestamp(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY)
    : 0;
  const last = Math.max(
    readTimestamp(NEWSLETTER_POPUP_DISMISSED_STORAGE_KEY),
    automatic,
    memoryClosedAt,
  );
  if (last === 0) return true;
  return now - last > Math.max(1, freqDays) * DAY_MS;
}

/** Zamknięcie przez odwiedzającego (X, tło, Escape) albo udany zapis. */
export function markNewsletterPopupDismissed(now = Date.now()): void {
  if (typeof window === "undefined") return;
  memoryClosedAt = Math.max(memoryClosedAt, now);
  writeTimestamp(NEWSLETTER_POPUP_DISMISSED_STORAGE_KEY, now);
}

/** Zakończenie bez działania odwiedzającego (zmiana trasy lub ustawień). */
export function markNewsletterPopupClosedAutomatically(now = Date.now()): void {
  if (typeof window === "undefined") return;
  memoryClosedAt = Math.max(memoryClosedAt, now);
  if (hasCategoryConsent("marketing")) writeTimestamp(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY, now);
}

/** Test-only: czysta pamięć karty między przypadkami. */
export function __resetNewsletterPopupFrequency(): void {
  memoryClosedAt = 0;
}
