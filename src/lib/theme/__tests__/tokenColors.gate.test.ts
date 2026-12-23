// Kolory motywu są pełnymi kolorami, a nie trójkami liczb.
//
// `hsl(var(--primary))` pochodzi z wzorca, w którym zmienna trzyma „25 95% 63%”. Tutaj taki zapis
// unieważnia całą deklarację bez śladu w konsoli: karta zbiórki nie miała poświaty, a strona quizu
// mgiełki pod tekstem. Przezroczystość daje `color-mix()`.
import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const WRAPPED = /(?:hsl|rgb)a?\(\s*var\(--/;
/** Rozpoznaje stare wartości zapisane w bazie i sam je rozwija. */
const READS_OLD_VALUES = "src/lib/theme/themeDesign.ts";

const files = globSync("src/**/*.{ts,tsx,css}").filter(
  (file) => !file.includes("__tests__") && !/\.test\.tsx?$/.test(file),
);

describe("zapis kolorów motywu", () => {
  it("skan widzi arkusz i rozpoznaje zły zapis", () => {
    expect(files).toContain("src/styles.css");
    expect(WRAPPED.test("accent-[hsl(var(--primary))]")).toBe(true);
    expect(WRAPPED.test("color-mix(in oklab, var(--primary) 12%, transparent)")).toBe(false);
  });

  it("żaden kolor motywu nie jest owinięty w `hsl()` ani `rgb()`", () => {
    const wrapped = files.filter((file) => WRAPPED.test(readFileSync(file, "utf8")));
    expect(wrapped).toEqual([READS_OLD_VALUES]);
  });
});
