// Sprzątanie kluczy trzymanych wyłącznie za zgodą (decyzja właściciela
// 2026-11-24): identyfikator testów A/B (zgoda analityczna) oraz historia
// wyszukiwania i pozycje odtwarzania (zgoda funkcjonalna). Moduły-właściciele
// bramkują zapis same, ale wycofanie zgody może zapaść na stronie, na której
// ich nie ma - dlatego dowodzimy też drogi przez PRAWDZIWY zapis decyzji
// w `consent.ts`. Atrapujemy wyłącznie granice: klienta Supabase i rejestr
// zgód na serwerze.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    rpc: async () => ({ data: [], error: null }),
    from: () => ({ update: () => ({ eq: async () => ({ data: null, error: null }) }) }),
  },
}));

vi.mock("@/lib/consents.functions", () => ({
  setMyConsentsBulk: async () => ({ ok: true }),
}));

import { applyShellDecision } from "@/lib/ads/consent";
import {
  ANALYTICS_ANON_STORAGE_KEY,
  ANALYTICS_SESSION_STORAGE_KEY,
  AUDIO_POSITION_KEY_PREFIX,
  BUILDER_POPUP_SHOWN_KEY_PREFIX,
  EXPERIMENT_VISITOR_STORAGE_KEY,
  NEWSLETTER_POPUP_SESSION_STORAGE_KEY,
  NEWSLETTER_POPUP_SHOWN_STORAGE_KEY,
  OVERLAY_BUDGET_STORAGE_KEY,
  RECENT_SEARCHES_STORAGE_KEY,
  pruneConsentScopedStorage,
} from "@/lib/consent/consentScopedStorage";
import { CONSENT_STORAGE_KEY, grantStoredConsent } from "@/test/consentStorage";

const POZYCJA_PL = `${AUDIO_POSITION_KEY_PREFIX}post-1:pl`;
const POZYCJA_PODCAST = `${AUDIO_POSITION_KEY_PREFIX}https://cdn.example/odcinek.mp3`;

function zasiej(): void {
  window.localStorage.setItem(EXPERIMENT_VISITOR_STORAGE_KEY, "odwiedzajacy-1");
  window.localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(["gaz"]));
  window.localStorage.setItem(POZYCJA_PL, "120");
  window.localStorage.setItem(POZYCJA_PODCAST, "45");
  window.localStorage.setItem(ANALYTICS_ANON_STORAGE_KEY, "anon-1");
  window.sessionStorage.setItem(ANALYTICS_SESSION_STORAGE_KEY, '{"id":"s-1","ts":1}');
  window.sessionStorage.setItem(NEWSLETTER_POPUP_SESSION_STORAGE_KEY, "popup-1");
  window.localStorage.setItem(
    OVERLAY_BUDGET_STORAGE_KEY,
    '{"day":"2026-11-24","count":1,"lastTs":1}',
  );
  window.localStorage.setItem(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY, "1");
  window.localStorage.setItem(`${BUILDER_POPUP_SHOWN_KEY_PREFIX}popup-1`, "1");
  // Zamknięcia przez odwiedzającego - zapis wyboru, zawsze zostaje.
  window.localStorage.setItem("nl_popup_last", "1");
  window.localStorage.setItem("cms_popup_last:popup-1", "1");
  // Wybór czytelnika (tempo odtwarzania) - zwolniony ze zgody, ma przetrwać.
  window.localStorage.setItem("audio-rate", "1.5");
}

const maSesja = (key: string) => window.sessionStorage.getItem(key) !== null;

const ma = (key: string) => window.localStorage.getItem(key) !== null;

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  zasiej();
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("pruneConsentScopedStorage", () => {
  it("pełna zgoda niczego nie usuwa", () => {
    pruneConsentScopedStorage({ analytics: true, functional: true, marketing: true });
    expect(
      [EXPERIMENT_VISITOR_STORAGE_KEY, RECENT_SEARCHES_STORAGE_KEY, POZYCJA_PL].every(ma),
    ).toBe(true);
  });

  it("bez zgody analitycznej znika WYŁĄCZNIE identyfikator testów A/B", () => {
    pruneConsentScopedStorage({ analytics: false, functional: true, marketing: true });
    expect(ma(EXPERIMENT_VISITOR_STORAGE_KEY)).toBe(false);
    expect(ma(RECENT_SEARCHES_STORAGE_KEY)).toBe(true);
    expect(ma(POZYCJA_PL)).toBe(true);
  });

  it("bez zgody funkcjonalnej znika historia i KAŻDA pozycja odtwarzania, a wybory czytelnika zostają", () => {
    pruneConsentScopedStorage({ analytics: true, functional: false, marketing: true });
    expect(ma(RECENT_SEARCHES_STORAGE_KEY)).toBe(false);
    expect(ma(POZYCJA_PL)).toBe(false);
    expect(ma(POZYCJA_PODCAST)).toBe(false);
    expect(ma(EXPERIMENT_VISITOR_STORAGE_KEY)).toBe(true);
    expect(window.localStorage.getItem("audio-rate")).toBe("1.5");
  });

  it("zablokowany magazyn nie wywraca zapisu decyzji", () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    expect(() =>
      pruneConsentScopedStorage({ analytics: false, functional: false, marketing: false }),
    ).not.toThrow();
    vi.restoreAllMocks();
  });
});

describe("pomiar własny, telemetria popupu i budżet nakładek", () => {
  it("bez zgody analitycznej znikają identyfikatory pomiaru własnego i sesja telemetrii popupu", () => {
    pruneConsentScopedStorage({ analytics: false, functional: true, marketing: true });
    expect(ma(ANALYTICS_ANON_STORAGE_KEY)).toBe(false);
    expect(maSesja(ANALYTICS_SESSION_STORAGE_KEY)).toBe(false);
    expect(maSesja(NEWSLETTER_POPUP_SESSION_STORAGE_KEY)).toBe(false);
    expect(ma(OVERLAY_BUDGET_STORAGE_KEY)).toBe(true);
  });

  it("bez zgody marketingowej znikają automatyczne limity popupów, a zamknięcia kliknięciem zostają", () => {
    pruneConsentScopedStorage({ analytics: true, functional: true, marketing: false });
    expect(ma(NEWSLETTER_POPUP_SHOWN_STORAGE_KEY)).toBe(false);
    expect(ma(`${BUILDER_POPUP_SHOWN_KEY_PREFIX}popup-1`)).toBe(false);
    expect(ma("nl_popup_last")).toBe(true);
    expect(ma("cms_popup_last:popup-1")).toBe(true);
  });

  it("bez zgody marketingowej znika WYŁĄCZNIE budżet przerw nakładek", () => {
    pruneConsentScopedStorage({ analytics: true, functional: true, marketing: false });
    expect(ma(OVERLAY_BUDGET_STORAGE_KEY)).toBe(false);
    expect(ma(ANALYTICS_ANON_STORAGE_KEY)).toBe(true);
    expect(maSesja(NEWSLETTER_POPUP_SESSION_STORAGE_KEY)).toBe(true);
  });
});

describe("zapis decyzji w consent.ts sprząta klucze bez czekania na ich moduły", () => {
  it("„tylko niezbędne” kasuje identyfikator A/B, historię i pozycje odtwarzania", () => {
    grantStoredConsent({ analytics: true, functional: true });
    applyShellDecision("reject");
    expect(ma(EXPERIMENT_VISITOR_STORAGE_KEY)).toBe(false);
    expect(ma(RECENT_SEARCHES_STORAGE_KEY)).toBe(false);
    expect(ma(POZYCJA_PL)).toBe(false);
    expect(ma(ANALYTICS_ANON_STORAGE_KEY)).toBe(false);
    expect(ma(OVERLAY_BUDGET_STORAGE_KEY)).toBe(false);
    expect(window.localStorage.getItem("audio-rate")).toBe("1.5");
    expect(ma(CONSENT_STORAGE_KEY)).toBe(true);
  });

  it("„akceptuj wszystkie” zostawia klucze objęte zgodą", () => {
    applyShellDecision("accept");
    expect(ma(EXPERIMENT_VISITOR_STORAGE_KEY)).toBe(true);
    expect(ma(RECENT_SEARCHES_STORAGE_KEY)).toBe(true);
    expect(ma(POZYCJA_PL)).toBe(true);
  });
});
