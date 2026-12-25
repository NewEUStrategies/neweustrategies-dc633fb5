// Każde miejsce, które tworzy ankietę, zapisuje odpowiedzi inaczej.
import { describe, expect, it } from "vitest";
import { parsePollOptions } from "../pollOptions";

describe("parsePollOptions", () => {
  it.each([
    [
      "panel administratora",
      { id: "a", label_pl: "Tak", label_en: "Yes" },
      { pl: "Tak", en: "Yes" },
    ],
    ["wątek klubu", "Tak", { pl: "Tak", en: "Tak" }],
    ["starsza ankieta", { pl: "Tak", en: "Yes" }, { pl: "Tak", en: "Yes" }],
  ])("%s", (_, stored, option) => {
    expect(parsePollOptions([stored])).toEqual([option]);
  });

  it("nieczytelna odpowiedź zostaje na swoim miejscu, bo głos to jej numer", () => {
    expect(parsePollOptions([null, "Nie"])).toEqual([
      { pl: "", en: "" },
      { pl: "Nie", en: "Nie" },
    ]);
  });

  it.each([null, undefined, { pl: "Tak" }, "Tak"])("%j to nie lista", (raw) => {
    expect(parsePollOptions(raw)).toEqual([]);
  });
});
