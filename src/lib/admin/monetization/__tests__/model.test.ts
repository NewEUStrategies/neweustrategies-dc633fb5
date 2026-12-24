import { describe, expect, it } from "vitest";

import {
  ENVIRONMENT_FILTERS,
  MONETIZATION_SECTIONS,
  giftLinkStatus,
  grantStatus,
  maskEmail,
  maskGiftCode,
  normalizeEnvironment,
  type GiftLinkLedgerRow,
  type GrantLedgerRow,
} from "@/lib/admin/monetization/model";

const NOW = new Date("2026-09-01T12:00:00.000Z");

function grant(over: Partial<GrantLedgerRow> = {}): GrantLedgerRow {
  return {
    id: "g1",
    userId: "u1",
    tierKey: "pro",
    source: "donation",
    note: null,
    environment: "live",
    startsAt: "2026-08-01T10:00:00.000Z",
    expiresAt: null,
    revokedAt: null,
    createdAt: "2026-08-01T10:00:00.000Z",
    ...over,
  };
}

function link(over: Partial<GiftLinkLedgerRow> = {}): GiftLinkLedgerRow {
  return {
    id: "l1",
    code: "abcdef123456",
    postId: "p1",
    createdAt: "2026-08-01T10:00:00.000Z",
    expiresAt: null,
    revokedAt: null,
    redemptionCount: 0,
    maxRedemptions: 5,
    ...over,
  };
}

describe("normalizeEnvironment", () => {
  it.each([
    ["live", "live"],
    ["production", "live"],
    ["  LIVE ", "live"],
    ["sandbox", "sandbox"],
    ["test", "sandbox"],
    ["", "unknown"],
    ["staging", "unknown"],
  ])("mapuje %s", (raw, expected) => {
    expect(normalizeEnvironment(raw)).toBe(expected);
  });

  it("null i undefined dają unknown", () => {
    expect(normalizeEnvironment(null)).toBe("unknown");
    expect(normalizeEnvironment(undefined)).toBe("unknown");
  });
});

describe("grantStatus", () => {
  it("cofnięcie ma pierwszeństwo", () => {
    expect(grantStatus(grant({ revokedAt: "2026-08-10T00:00:00.000Z" }), NOW)).toBe("revoked");
  });
  it("zaplanowany, wygasły, aktywny", () => {
    expect(grantStatus(grant({ startsAt: "2026-10-01T00:00:00.000Z" }), NOW)).toBe("scheduled");
    expect(grantStatus(grant({ expiresAt: "2026-08-15T00:00:00.000Z" }), NOW)).toBe("expired");
    expect(grantStatus(grant({ expiresAt: "2026-10-15T00:00:00.000Z" }), NOW)).toBe("active");
    expect(grantStatus(grant(), NOW)).toBe("active");
  });
});

describe("giftLinkStatus", () => {
  it("unieważnienie > wygaśnięcie > wyczerpanie", () => {
    expect(giftLinkStatus(link({ revokedAt: "2026-08-02T00:00:00.000Z" }), NOW)).toBe("revoked");
    expect(giftLinkStatus(link({ expiresAt: "2026-08-02T00:00:00.000Z" }), NOW)).toBe("expired");
    expect(giftLinkStatus(link({ redemptionCount: 5, maxRedemptions: 5 }), NOW)).toBe("exhausted");
  });
  it("cap 0 oznacza brak limitu", () => {
    expect(giftLinkStatus(link({ redemptionCount: 99, maxRedemptions: 0 }), NOW)).toBe("active");
  });
  it("link w budżecie jest aktywny", () => {
    expect(giftLinkStatus(link({ redemptionCount: 1 }), NOW)).toBe("active");
  });
});

describe("maskowanie danych", () => {
  it("skraca adres e-mail", () => {
    expect(maskEmail("anna.kowalska@example.com")).toBe("an***@example.com");
    expect(maskEmail("ab@example.com")).toBe("ab@example.com");
    expect(maskEmail("@example.com")).toBe("***");
    expect(maskEmail(null)).toBeNull();
  });
  it("skraca kod prezentowy", () => {
    expect(maskGiftCode("abcdef123456")).toBe("abcdef...");
    expect(maskGiftCode("abc")).toBe("abc");
  });
});

describe("stałe kolejności", () => {
  it("filtry i sekcje mają stabilną kolejność", () => {
    expect(ENVIRONMENT_FILTERS).toEqual(["all", "live", "sandbox"]);
    expect(MONETIZATION_SECTIONS).toEqual(["donations", "grants", "giftLinks"]);
  });
});
