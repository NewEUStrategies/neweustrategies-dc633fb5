// Panel administracyjny jest poza pomiarem: ani odsłon, ani zdarzeń, ani celów.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  beacons: [] as Array<{ endpoint: string; payload: unknown }>,
}));

vi.mock("@/lib/observability/report", () => ({
  sendBeaconPayload: (endpoint: string, payload: unknown) => {
    h.beacons.push({ endpoint, payload });
    return true;
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));

vi.mock("@/lib/ads/consent", () => ({
  hasAnalyticsConsent: () => true,
  hasCategoryConsent: () => true,
}));

import { isUnmeasuredPath } from "../measurementScope";

function goTo(path: string): void {
  window.history.replaceState({}, "", path);
}

describe("zakres pomiaru - panel administracyjny", () => {
  it("wyklucza /admin i wszystko pod nim", () => {
    expect(isUnmeasuredPath("/admin")).toBe(true);
    expect(isUnmeasuredPath("/admin/settings/marketing")).toBe(true);
    expect(isUnmeasuredPath("/admin?tab=pixels")).toBe(true);
    expect(isUnmeasuredPath("/Admin/analytics")).toBe(true);
  });

  it("mierzy strony publiczne, także o podobnej nazwie", () => {
    expect(isUnmeasuredPath("/")).toBe(false);
    expect(isUnmeasuredPath("/en")).toBe(false);
    expect(isUnmeasuredPath("/administracja")).toBe(false);
    expect(isUnmeasuredPath("/people/admin")).toBe(false);
  });
});

describe("zakres pomiaru - wysyłka", () => {
  beforeEach(() => {
    vi.resetModules();
    h.beacons.length = 0;
  });
  afterEach(() => {
    goTo("/");
    Reflect.deleteProperty(window, "fbq");
    Reflect.deleteProperty(window, "dataLayer");
    Reflect.deleteProperty(window, "gtag");
  });

  it("track() z panelu nie wysyła nic do własnej tabeli zdarzeń", async () => {
    goTo("/admin/settings/marketing");
    const { track, trackPageView, flush } = await import("../track");
    trackPageView();
    track({ name: "newsletter_signup" });
    flush(true);
    expect(h.beacons).toHaveLength(0);
  });

  it("track() ze strony publicznej wysyła zdarzenie", async () => {
    goTo("/kontakt");
    const { track, flush } = await import("../track");
    track({ name: "newsletter_signup" });
    flush(true);
    expect(h.beacons).toHaveLength(1);
  });

  it("piksel Meta nie dostaje odsłony ani zdarzenia z panelu", async () => {
    const fbq = vi.fn();
    Reflect.set(window, "fbq", fbq);
    goTo("/admin");
    const meta = await import("../metaPixelEvents");
    expect(meta.trackMetaPageView()).toBe(false);
    expect(meta.trackMetaEvent("Lead")).toBe(false);
    expect(fbq).not.toHaveBeenCalled();
  });

  it("cele Google Ads, LinkedIn i X nie liczą się z panelu", async () => {
    goTo("/admin/settings/marketing");
    const { trackAdsGoal } = await import("../adsNativeGoals");
    const { trackAdsPurchase } = await import("../adsPurchase");
    const { trackLinkedInGoal } = await import("../linkedinInsightEvents");
    const { trackXGoal } = await import("../xPixelEvents");
    expect(trackAdsGoal("contact_form")).toBe(false);
    expect(trackAdsPurchase({ transactionId: "tx_1", value: 49, currency: "PLN" })).toBe(false);
    expect(trackLinkedInGoal("contact_form")).toBe(false);
    expect(trackXGoal("contact_form")).toBe(false);
  });

  it("GA4 nie dostaje odsłony ani zdarzenia z panelu", async () => {
    goTo("/admin/analytics");
    const ga4 = await import("../ga4Client");
    ga4.ga4PageView("/admin/analytics");
    ga4.ga4Event("form_submit");
    ga4.ga4FlushPending();
    const layer: unknown = Reflect.get(window, "dataLayer");
    const events = Array.isArray(layer)
      ? layer.filter((entry) => Array.from(entry as ArrayLike<unknown>)[0] === "event")
      : [];
    expect(events).toHaveLength(0);
    expect(ga4.ga4SyncPathScope()).toBe(false);
  });
});
