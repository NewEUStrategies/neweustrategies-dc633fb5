import { describe, expect, it } from "vitest";
import { BRAND, BRAND_INK, inkOn } from "@/lib/a11y/contrast";

describe("inkOn - napis na tle wybranym bez koloru napisu", () => {
  it.each([
    ["#ffffff", BRAND_INK, undefined],
    ["#101010", BRAND_INK, "#ffffff"],
    ["#101010", BRAND, undefined],
    ["#ffffff", BRAND, "#000000"],
    ["#ffffff", "", "#000000"],
    // Tła, którego jasności nie da się policzyć, nie zgadujemy.
    ["var(--card)", BRAND_INK, undefined],
    ["", "", undefined],
  ])("tło %s przy domyślnym %s daje %s", (background, variantInk, expected) => {
    expect(inkOn(background, variantInk)).toBe(expected);
  });
});
