// Stan miesięcznej puli zapytań i dzień jej odnowienia (czas warszawski).
import { describe, expect, it } from "vitest";
import {
  expertRequestQuotaRenewal,
  expertRequestQuotaState,
  isExpertRequestQuotaLimited,
} from "../expertRequestQuota";
import type { ExpertRequestQuota } from "../useExpertRequests";

const quota = (overrides: Partial<ExpertRequestQuota>): ExpertRequestQuota => ({
  quota: 0,
  used: 0,
  remaining: 0,
  unlimited: false,
  direct: false,
  ...overrides,
});

describe("expertRequestQuotaState", () => {
  it.each([
    ["direct", quota({ direct: true })],
    ["direct", quota({ quota: 100000, remaining: 100000, unlimited: true })],
    ["none", quota({})],
    ["exhausted", quota({ quota: 3, used: 3 })],
    ["available", quota({ quota: 3, used: 1, remaining: 2 })],
  ])("%s", (state, value) => {
    expect(expertRequestQuotaState(value)).toBe(state);
    expect(isExpertRequestQuotaLimited(value)).toBe(state === "exhausted" || state === "available");
  });
});

describe("expertRequestQuotaRenewal", () => {
  it.each([
    ["środek miesiąca", "2026-08-15T12:00:00Z", "1 września", "1 September"],
    ["grudzień przechodzi na styczeń", "2026-12-23T12:00:00Z", "1 stycznia", "1 January"],
    // 22:30 UTC 31 sierpnia to w Warszawie już 1 września - nowa pula już jest.
    ["granica liczona w Warszawie", "2026-08-31T22:30:00Z", "1 października", "1 October"],
    ["tuż przed północą w Warszawie", "2026-08-31T21:30:00Z", "1 września", "1 September"],
  ])("%s", (_label, now, polish, english) => {
    expect(expertRequestQuotaRenewal("pl", new Date(now))).toBe(polish);
    expect(expertRequestQuotaRenewal("en", new Date(now))).toBe(english);
  });
});
