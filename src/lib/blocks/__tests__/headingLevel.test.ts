import { describe, expect, it } from "vitest";
import { HEADING_LEVELS, headingLevel } from "@/lib/blocks/headingLevel";

describe("headingLevel", () => {
  it.each(HEADING_LEVELS)("zostawia poziom %i", (level) => {
    expect(headingLevel(level)).toBe(level);
    expect(headingLevel(String(level))).toBe(level);
  });

  it.each([
    [undefined, 2],
    [null, 2],
    ["tekst", 2],
    [1, 2],
    [0, 2],
    [2.6, 3],
    [6, 5],
  ])("%j z importu sprowadza do poziomu, który jest na stronie", (stored, level) => {
    expect(headingLevel(stored)).toBe(level);
  });
});
