// Limit popupu rejestracji: zamknięcie kliknięciem (zapis wyboru, zawsze)
// kontra zakończenie automatyczne (na urządzeniu tylko przy zgodzie
// marketingowej, bez niej w pamięci karty) - decyzja właściciela 2026-11-24.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  NEWSLETTER_POPUP_DISMISSED_STORAGE_KEY,
  __resetNewsletterPopupFrequency,
  markNewsletterPopupClosedAutomatically,
  markNewsletterPopupDismissed,
  shouldShowNewsletterPopup,
} from "@/lib/newsletter/popupFrequency";
import { NEWSLETTER_POPUP_SHOWN_STORAGE_KEY } from "@/lib/consent/consentScopedStorage";
import { grantStoredConsent } from "@/test/consentStorage";

const NOW = Date.UTC(2026, 10, 24, 12);
const DAY = 86_400_000;

beforeEach(() => {
  window.localStorage.clear();
  __resetNewsletterPopupFrequency();
});
afterEach(() => {
  window.localStorage.clear();
  __resetNewsletterPopupFrequency();
});

describe("zamknięcie przez odwiedzającego", () => {
  it("zapisuje wybór na urządzeniu także bez zgody i blokuje popup na okres częstotliwości", () => {
    markNewsletterPopupDismissed(NOW);
    expect(window.localStorage.getItem(NEWSLETTER_POPUP_DISMISSED_STORAGE_KEY)).toBe(String(NOW));
    expect(shouldShowNewsletterPopup(7, NOW + DAY)).toBe(false);
    expect(shouldShowNewsletterPopup(7, NOW + 8 * DAY)).toBe(true);
  });
});

describe("zakończenie automatyczne", () => {
  it("bez zgody NIE zapisuje niczego na urządzeniu, ale blokuje popup w tej karcie", () => {
    markNewsletterPopupClosedAutomatically(NOW);
    expect(window.localStorage.getItem(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(NEWSLETTER_POPUP_DISMISSED_STORAGE_KEY)).toBeNull();
    expect(shouldShowNewsletterPopup(7, NOW + DAY)).toBe(false);

    // Nowa karta (pamięć modułu wyzerowana) - bez zgody limit nie przetrwał.
    __resetNewsletterPopupFrequency();
    expect(shouldShowNewsletterPopup(7, NOW + DAY)).toBe(true);
  });

  it("przy zgodzie marketingowej zapisuje osobny klucz i limit przeżywa nową kartę", () => {
    grantStoredConsent({ marketing: true });
    markNewsletterPopupClosedAutomatically(NOW);
    expect(window.localStorage.getItem(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY)).toBe(String(NOW));
    __resetNewsletterPopupFrequency();
    expect(shouldShowNewsletterPopup(7, NOW + DAY)).toBe(false);
  });

  it("zapis automatyczny z wcześniejszej zgody NIE jest czytany bez zgody", () => {
    window.localStorage.setItem(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY, String(NOW));
    expect(shouldShowNewsletterPopup(7, NOW + DAY)).toBe(true);
  });
});
