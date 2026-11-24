// Model wersji list dostawców (`vendorVersions.ts`): zgoda obejmuje tylko
// dostawców znanych w chwili decyzji, ponowne pytanie dotyczy wyłącznie
// zgody (nigdy odmowy), a rejestr cookies i loader czytają to samo źródło.
import { describe, expect, it } from "vitest";
import {
  CONSENT_BASELINE_VERSION,
  CONSENT_CATEGORY_VERSIONS,
  CONSENT_LIST_VERSION,
  CONSENT_VENDORS,
  categoryVersionOf,
  consentListChangeNotice,
  consentListChanges,
  coveredVendors,
  currentConsentVersions,
  isVendorCovered,
  normalizeCookieConsentVersion,
  parseConsentVersions,
  staleGrantedCategories,
  vendorsAddedAfter,
} from "@/lib/consent/vendorVersions";
import { DATA_ELEMENT_REGISTRY } from "@/lib/cookieBanner/registry";
import { CONSENT_BANNER_VERSION } from "@/lib/consent/registryBridge";

const ALL = { functional: true, analytics: true, marketing: true };

describe("wersje kategorii", () => {
  it("TikTok jest jedynym dostawcą po wersji bazowej (marketing 2026-11-24)", () => {
    const newer = CONSENT_VENDORS.filter((v) => v.since > CONSENT_BASELINE_VERSION);
    expect(newer.map((v) => v.id)).toEqual(["tiktok"]);
    expect(CONSENT_CATEGORY_VERSIONS).toEqual({
      functional: CONSENT_BASELINE_VERSION,
      analytics: CONSENT_BASELINE_VERSION,
      marketing: "2026-11-24",
    });
    expect(CONSENT_LIST_VERSION).toBe("2026-11-24");
  });

  it("wersja kategorii to najnowsze `since` jej dostawców", () => {
    for (const [cat, version] of Object.entries(CONSENT_CATEGORY_VERSIONS)) {
      const sinces = CONSENT_VENDORS.filter((v) => v.category === cat).map((v) => v.since);
      expect(version, cat).toBe([CONSENT_BASELINE_VERSION, ...sinces].sort().at(-1));
    }
  });

  it("wersja banera w audycie mieści się w kolumnie (32 znaki) i niesie wersję listy", () => {
    expect(CONSENT_BANNER_VERSION).toBe(`cmp-v2-${CONSENT_LIST_VERSION}`);
    expect(CONSENT_BANNER_VERSION.length).toBeLessThanOrEqual(32);
  });
});

describe("zgodność wstecz i pokrycie dostawców", () => {
  it("zapis bez wersji = wersja bazowa: obejmuje wszystkich poza TikTokiem", () => {
    const covered = coveredVendors(ALL, undefined);
    for (const vendor of CONSENT_VENDORS) {
      expect(covered[vendor.id], vendor.id).toBe(vendor.id !== "tiktok");
    }
  });

  it("decyzja wobec bieżącej listy obejmuje wszystkich dostawców", () => {
    const covered = coveredVendors(ALL, currentConsentVersions());
    expect(Object.values(covered).every(Boolean)).toBe(true);
  });

  it("bez zgody w kategorii żaden dostawca nie jest objęty, niezależnie od wersji", () => {
    expect(
      isVendorCovered("tiktok", { marketing: false }, { marketing: CONSENT_LIST_VERSION }),
    ).toBe(false);
    expect(isVendorCovered("ga4", { analytics: false }, undefined)).toBe(false);
  });

  it("odczyt wersji odrzuca wartości spoza formatu daty", () => {
    expect(
      parseConsentVersions({ marketing: "2026-11-24", analytics: "x", functional: 3 }),
    ).toEqual({ marketing: "2026-11-24" });
    expect(parseConsentVersions(null)).toBeUndefined();
    expect(parseConsentVersions(["2026-11-24"])).toBeUndefined();
    expect(categoryVersionOf({ marketing: "nie-data" }, "marketing")).toBe(
      CONSENT_BASELINE_VERSION,
    );
  });

  it("wpis rejestru RODO sprzed wersjonowania („2.0”) liczy się jako wersja bazowa", () => {
    expect(normalizeCookieConsentVersion("2.0")).toBe(CONSENT_BASELINE_VERSION);
    expect(normalizeCookieConsentVersion(null)).toBe(CONSENT_BASELINE_VERSION);
    expect(normalizeCookieConsentVersion("2026-11-24")).toBe("2026-11-24");
  });
});

describe("ponowne pytanie", () => {
  it("dotyczy wyłącznie kategorii ze ZGODĄ starszą niż lista - odmowy nie ponawiamy", () => {
    expect(staleGrantedCategories(ALL, undefined)).toEqual(["marketing"]);
    expect(staleGrantedCategories({ ...ALL, marketing: false }, undefined)).toEqual([]);
    expect(staleGrantedCategories(ALL, currentConsentVersions())).toEqual([]);
  });

  it("wymienia nowych dostawców kategorii z nazwą kategorii podaną przez baner", () => {
    const changes = consentListChanges(ALL, undefined);
    expect(changes).toEqual([
      { category: "marketing", vendors: vendorsAddedAfter("marketing", CONSENT_BASELINE_VERSION) },
    ]);
    const pl = consentListChangeNotice("pl", changes, () => "Marketingowe");
    expect(pl).toContain("„Marketingowe”: TikTok");
    const en = consentListChangeNotice("en", changes, () => "Marketing");
    expect(en).toContain("“Marketing”: TikTok");
  });
});

describe("rejestr cookies czyta to samo źródło", () => {
  it("każdy wpis rejestru z dostawcą ma kategorię dostawcy", () => {
    const tagged = DATA_ELEMENT_REGISTRY.filter((entry) => entry.vendor);
    expect(tagged.length).toBeGreaterThan(0);
    for (const entry of tagged) {
      const vendor = CONSENT_VENDORS.find((v) => v.id === entry.vendor);
      expect(vendor, entry.name).toBeDefined();
      expect(entry.category, entry.name).toBe(vendor?.category);
    }
  });

  it("dostawcy zapisujący pliki cookie mają wpis w rejestrze", () => {
    const tagged = new Set(DATA_ELEMENT_REGISTRY.map((entry) => entry.vendor).filter(Boolean));
    for (const id of ["ga4", "clarity", "google_ads", "meta", "linkedin", "x", "tiktok"] as const) {
      expect(tagged.has(id), id).toBe(true);
    }
  });
});
