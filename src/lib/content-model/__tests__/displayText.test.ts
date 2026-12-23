import { describe, expect, it } from "vitest";
import { displayText, hasContent } from "@/lib/content-model/displayText";

describe("displayText", () => {
  it.each([
    ["tekst", "tekst"],
    [12.5, "12.5"],
    [0, "0"],
    [true, "true"],
  ])("pokazuje %j", (value, text) => {
    expect(displayText(value)).toBe(text);
  });

  it.each([undefined, null, { pl: "Tekst" }, ["a"], NaN, Infinity])(
    "%j daje pustkę, a nie „[object Object]” ani „undefined”",
    (value) => {
      expect(displayText(value)).toBe("");
    },
  );
});

describe("hasContent", () => {
  it.each([{ title: "Etap" }, { title: "", value: 5 }, { features: ["Wsparcie"] }])(
    "%j ma co pokazać",
    (item) => {
      expect(hasContent(item)).toBe(true);
    },
  );

  it.each([{}, { title: "", body: "  " }, { value: 0, featured: true }, { features: [] }])(
    "%j jest pusty: przełącznik i zero to ustawienia, nie treść",
    (item) => {
      expect(hasContent(item)).toBe(false);
    },
  );
});
