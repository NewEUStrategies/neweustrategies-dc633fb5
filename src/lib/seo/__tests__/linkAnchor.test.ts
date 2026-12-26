import { describe, expect, it } from "vitest";
import { anchorIn, anchorPhrases } from "../linkAnchor";

describe("anchorIn", () => {
  it.each([
    ["Rada omówiła budżetu obronnego skutki.", "budżet obronny", "budżetu obronnego"],
    [
      "Mowa o bezpieczeństwie energetycznym regionu.",
      "bezpieczeństwo energetyczne",
      "bezpieczeństwie energetycznym",
    ],
    // Wtrącone słowo zostaje w kotwicy, bo inaczej link przeciąłby wyrażenie.
    ["Nowy budżet unijny obronny rośnie.", "budżet obronny", "budżet unijny obronny"],
    ["Szczyt NATO w Hadze.", "NATO", "NATO"],
  ])("%s", (text, phrase, anchor) => {
    expect(anchorIn(text, phrase, "pl")).toBe(anchor);
  });

  it.each([
    ["Sam budżet to za mało.", "budżet obronny"],
    ["Przyjęto budżet. Obronny charakter Unii rośnie.", "budżet obronny"],
    ["To jest plan.", "to"],
  ])("nie zmyśla: %s", (text, phrase) => {
    expect(anchorIn(text, phrase, "pl")).toBeNull();
  });
});

it("anchorPhrases: fraza główna, potem początek krótkiego tytułu", () => {
  expect(
    anchorPhrases({ keyphrase: "budżet obronny", title: "Budżet UE: kto płaci?" }, "pl"),
  ).toEqual(["budżet obronny", "Budżet UE"]);
  expect(
    anchorPhrases(
      { keyphrase: null, title: "Jak państwa regionu budują wspólną obronę powietrzną" },
      "pl",
    ),
  ).toEqual([]);
});
