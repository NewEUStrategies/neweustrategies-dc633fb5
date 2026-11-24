import { describe, expect, it } from "vitest";

import { isGa4MirroredEvent } from "../track";

describe("GA4 - wykluczone zdarzenia wewnetrzne", () => {
  it("nie wysyla zdarzen panelu Ad Pixels do GA4", () => {
    expect(isGa4MirroredEvent("ad_pixel_visit")).toBe(false);
    expect(isGa4MirroredEvent("ad_pixel_conversion")).toBe(false);
  });
  it("nadal wysyla zdarzenia biznesowe", () => {
    expect(isGa4MirroredEvent("newsletter_signup")).toBe(true);
  });
});
