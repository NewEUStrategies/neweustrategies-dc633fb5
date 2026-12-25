import { describe, expect, it } from "vitest";
import { softHyphens } from "../softHyphens";

const shown = (text: string) => softHyphens(text).replaceAll("\u00AD", "·");

describe("softHyphens", () => {
  it.each([
    ["Bezpieczeństwo energetyczne", "Bez·pie·czeń·stwo ener·ge·tyczne"],
    ["Przedsiębiorstwa", "Przed·się·bior·stwa"],
    ["Międzynarodowe", "Mię·dzy·na·ro·dowe"],
    ["Technology", "Tech·no·logy"],
  ])("%s", (text, expected) => {
    expect(shown(text)).toBe(expected);
  });

  it("krótkie słowa zostają bez łączników", () => {
    expect(softHyphens("Energia i klimat")).toBe("Energia i klimat");
  });
});
