// Limit popupów z buildera: zamknięcie przez odwiedzającego to zapis wyboru
// (`cms_popup_last:<id>`, zawsze); zakończenie automatyczne
// (`cms_popup_shown:<id>`) na urządzeniu tylko przy zgodzie marketingowej,
// bez niej w pamięci karty - decyzja właściciela 2026-11-24.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  __resetPopupFrequencyMemory,
  isPopupFrequencyOk,
  markPopupClosedAutomatically,
  markPopupDismissed,
} from "@/lib/builder/popups";
import { grantStoredConsent } from "@/test/consentStorage";

const NOW = Date.UTC(2026, 10, 24, 12);
const DAY = 86_400_000;
const ID = "popup-1";

beforeEach(() => {
  window.localStorage.clear();
  __resetPopupFrequencyMemory();
});
afterEach(() => {
  window.localStorage.clear();
  __resetPopupFrequencyMemory();
});

describe("popupy z buildera - limit a zgoda", () => {
  it("zamknięcie przez odwiedzającego zapisuje wybór także bez zgody", () => {
    markPopupDismissed(ID, NOW);
    expect(window.localStorage.getItem(`cms_popup_last:${ID}`)).toBe(String(NOW));
    expect(isPopupFrequencyOk(ID, 7, NOW + DAY)).toBe(false);
    expect(isPopupFrequencyOk(ID, 7, NOW + 8 * DAY)).toBe(true);
  });

  it("zakończenie automatyczne bez zgody: nic na urządzeniu, limit tylko w tej karcie", () => {
    markPopupClosedAutomatically(ID, NOW);
    expect(window.localStorage.getItem(`cms_popup_shown:${ID}`)).toBeNull();
    expect(window.localStorage.getItem(`cms_popup_last:${ID}`)).toBeNull();
    expect(isPopupFrequencyOk(ID, 7, NOW + DAY)).toBe(false);
    __resetPopupFrequencyMemory();
    expect(isPopupFrequencyOk(ID, 7, NOW + DAY)).toBe(true);
  });

  it("zakończenie automatyczne przy zgodzie marketingowej zapisuje osobny klucz", () => {
    grantStoredConsent({ marketing: true });
    markPopupClosedAutomatically(ID, NOW);
    expect(window.localStorage.getItem(`cms_popup_shown:${ID}`)).toBe(String(NOW));
    __resetPopupFrequencyMemory();
    expect(isPopupFrequencyOk(ID, 7, NOW + DAY)).toBe(false);
  });

  it("zapis automatyczny z wcześniejszej zgody NIE jest czytany bez zgody", () => {
    window.localStorage.setItem(`cms_popup_shown:${ID}`, String(NOW));
    expect(isPopupFrequencyOk(ID, 7, NOW + DAY)).toBe(true);
  });

  it("częstotliwość 0 znaczy „za każdym razem” niezależnie od zapisów", () => {
    markPopupDismissed(ID, NOW);
    expect(isPopupFrequencyOk(ID, 0, NOW + 1)).toBe(true);
  });
});
