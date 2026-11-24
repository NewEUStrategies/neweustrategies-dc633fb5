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
  AUDIO_POSITION_KEY_PREFIX,
  EXPERIMENT_VISITOR_STORAGE_KEY,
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
  // Wybór czytelnika (tempo odtwarzania) - zwolniony ze zgody, ma przetrwać.
  window.localStorage.setItem("audio-rate", "1.5");
}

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
    pruneConsentScopedStorage({ analytics: true, functional: true });
    expect(
      [EXPERIMENT_VISITOR_STORAGE_KEY, RECENT_SEARCHES_STORAGE_KEY, POZYCJA_PL].every(ma),
    ).toBe(true);
  });

  it("bez zgody analitycznej znika WYŁĄCZNIE identyfikator testów A/B", () => {
    pruneConsentScopedStorage({ analytics: false, functional: true });
    expect(ma(EXPERIMENT_VISITOR_STORAGE_KEY)).toBe(false);
    expect(ma(RECENT_SEARCHES_STORAGE_KEY)).toBe(true);
    expect(ma(POZYCJA_PL)).toBe(true);
  });

  it("bez zgody funkcjonalnej znika historia i KAŻDA pozycja odtwarzania, a wybory czytelnika zostają", () => {
    pruneConsentScopedStorage({ analytics: true, functional: false });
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
    expect(() => pruneConsentScopedStorage({ analytics: false, functional: false })).not.toThrow();
    vi.restoreAllMocks();
  });
});

describe("zapis decyzji w consent.ts sprząta klucze bez czekania na ich moduły", () => {
  it("„tylko niezbędne” kasuje identyfikator A/B, historię i pozycje odtwarzania", () => {
    grantStoredConsent({ analytics: true, functional: true });
    applyShellDecision("reject");
    expect(ma(EXPERIMENT_VISITOR_STORAGE_KEY)).toBe(false);
    expect(ma(RECENT_SEARCHES_STORAGE_KEY)).toBe(false);
    expect(ma(POZYCJA_PL)).toBe(false);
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
