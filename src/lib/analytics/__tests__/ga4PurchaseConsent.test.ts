// Zgoda analityczna kupującego dla kopii zakupu w GA4 (decyzja właściciela
// 2026-11-24; EDPB 2/2023, art. 399 PKE): serwer czyta ją z ciasteczka decyzji
// i sygnału GPC żądania, nigdy z ładunku klienta, a brak zgody to brak flagi.
import { describe, expect, it, vi } from "vitest";

import { hasConsentCookieCategory } from "@/lib/consent/consentCookie";
import {
  GA4_CONSENT_METADATA_KEY,
  ga4PurchaseConsentMetadata,
  hasGa4PurchaseConsent,
} from "@/lib/analytics/ga4PurchaseConsent";

const request = vi.hoisted(() => ({ headers: null as Headers | null, throws: false }));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => {
    if (request.throws) throw new Error("poza kontekstem żądania");
    return request.headers ? { headers: request.headers } : undefined;
  },
}));

const { ga4PurchaseConsentForRequest } = await import("@/lib/analytics/ga4PurchaseConsent.server");

function cookie(record: unknown): string {
  return `inne=1; nes_cookie_consent=${encodeURIComponent(JSON.stringify(record))}; _ga=x`;
}

const ANALITYKA = { version: 2, categories: { analytics: true, marketing: false } };
const MARKETING = { version: 2, categories: { analytics: false, marketing: true } };

describe("hasConsentCookieCategory - wspólny odczyt dla kopii serwerowych", () => {
  it("czyta kategorię z ciasteczka decyzji", () => {
    expect(hasConsentCookieCategory(cookie(ANALITYKA), "analytics", false)).toBe(true);
    expect(hasConsentCookieCategory(cookie(ANALITYKA), "marketing", false)).toBe(false);
    expect(hasConsentCookieCategory(cookie(MARKETING), "marketing", false)).toBe(true);
  });

  it("domyślnie odmowa: brak ciasteczka, inna wersja, nieczytelny JSON, nie-`true`", () => {
    expect(hasConsentCookieCategory(null, "analytics", false)).toBe(false);
    expect(hasConsentCookieCategory("inne=1", "analytics", false)).toBe(false);
    expect(hasConsentCookieCategory(cookie({ ...ANALITYKA, version: 1 }), "analytics", false)).toBe(
      false,
    );
    expect(hasConsentCookieCategory("nes_cookie_consent=%7Bzepsute", "analytics", false)).toBe(
      false,
    );
    expect(
      hasConsentCookieCategory(
        cookie({ version: 2, categories: { analytics: "true" } }),
        "analytics",
        false,
      ),
    ).toBe(false);
  });

  it("GPC wygrywa, chyba że zgodę udzielono świadomie przy nocie o GPC", () => {
    expect(hasConsentCookieCategory(cookie(ANALITYKA), "analytics", true)).toBe(false);
    expect(
      hasConsentCookieCategory(
        cookie({ ...ANALITYKA, gpcOverrideAt: 1_700_000_000_000 }),
        "analytics",
        true,
      ),
    ).toBe(true);
  });

  it("podszycie pod nazwę ciasteczka sufiksem nie przechodzi", () => {
    const podszyte = `x_nes_cookie_consent=${encodeURIComponent(JSON.stringify(ANALITYKA))}`;
    expect(hasConsentCookieCategory(podszyte, "analytics", false)).toBe(false);
  });
});

describe("ga4PurchaseConsentMetadata - flaga dla metadanych sesji checkoutu", () => {
  it('zgoda analityczna bez GPC = flaga `"1"`', () => {
    const headers = new Headers({ cookie: cookie(ANALITYKA) });
    expect(ga4PurchaseConsentMetadata(headers)).toEqual({ [GA4_CONSENT_METADATA_KEY]: "1" });
  });

  it("brak zgody, sama zgoda marketingowa albo brak nagłówków = brak flagi", () => {
    expect(ga4PurchaseConsentMetadata(new Headers())).toEqual({});
    expect(ga4PurchaseConsentMetadata(new Headers({ cookie: cookie(MARKETING) }))).toEqual({});
    expect(ga4PurchaseConsentMetadata(null)).toEqual({});
  });

  it("GPC z nagłówka albo ciasteczka transportowego zdejmuje flagę; świadome przełamanie ją zostawia", () => {
    expect(
      ga4PurchaseConsentMetadata(new Headers({ cookie: cookie(ANALITYKA), "sec-gpc": "1" })),
    ).toEqual({});
    expect(
      ga4PurchaseConsentMetadata(new Headers({ cookie: `${cookie(ANALITYKA)}; nes_gpc=1` })),
    ).toEqual({});
    expect(
      ga4PurchaseConsentMetadata(
        new Headers({
          cookie: cookie({ ...ANALITYKA, gpcOverrideAt: 1_700_000_000_000 }),
          "sec-gpc": "1",
        }),
      ),
    ).toEqual({ [GA4_CONSENT_METADATA_KEY]: "1" });
  });

  it('webhook przepuszcza wyłącznie napis `"1"`', () => {
    expect(hasGa4PurchaseConsent({ ga4Consent: "1" })).toBe(true);
    for (const value of ["0", "true", 1, true, null, undefined]) {
      expect(hasGa4PurchaseConsent({ ga4Consent: value })).toBe(false);
    }
    expect(hasGa4PurchaseConsent({})).toBe(false);
    expect(hasGa4PurchaseConsent(null)).toBe(false);
  });
});

describe("ga4PurchaseConsentForRequest - bieżące żądanie", () => {
  it("czyta nagłówki bieżącego żądania", () => {
    request.headers = new Headers({ cookie: cookie(ANALITYKA) });
    request.throws = false;
    expect(ga4PurchaseConsentForRequest()).toEqual({ ga4Consent: "1" });
  });

  it("poza kontekstem żądania (zadanie w tle, webhook) - brak flagi, bez wyjątku", () => {
    request.headers = null;
    request.throws = true;
    expect(ga4PurchaseConsentForRequest()).toEqual({});
    request.throws = false;
    expect(ga4PurchaseConsentForRequest()).toEqual({});
  });
});
