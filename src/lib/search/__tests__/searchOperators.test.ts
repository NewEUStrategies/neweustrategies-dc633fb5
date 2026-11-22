import { describe, expect, it } from "vitest";
import { SEARCH_OPERATORS } from "../searchOperators";

describe("podpowiedzi zawężania wyszukiwania", () => {
  it("pokazują ludzkie nazwy zamiast składni AND/OR/NOT", () => {
    for (const op of SEARCH_OPERATORS) {
      for (const lang of ["pl", "en"] as const) {
        expect(op.label[lang]).not.toMatch(/^(AND|OR|NOT)$|\.|"/);
        expect(op.hint[lang].length).toBeGreaterThan(0);
      }
    }
  });

  it("wstawiają składnię, którą rozumie wyszukiwarka", () => {
    const byId = Object.fromEntries(SEARCH_OPERATORS.map((o) => [o.id, o.insert]));
    expect(byId).toEqual({ phrase: '"" ', all: " AND ", any: " OR ", exclude: " -" });
  });
});
