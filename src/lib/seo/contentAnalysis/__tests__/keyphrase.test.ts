import { describe, expect, it } from "vitest";
import { buildMatcher, matches, sameWord } from "../keyphrase";
import { fold } from "../language";
import type { AnalysisLang } from "../types";

const same = (pair: string, lang: AnalysisLang): boolean => {
  const [a, b] = pair.split(" ").map(fold);
  return sameWord(a, b, lang);
};

describe("sameWord - odmiana, a nie wspólny początek", () => {
  it.each([
    "polityka politykę",
    "Polska Polsce",
    "Rada Radzie",
    "traktat traktacie",
    "wojna wojen",
    "rynek rynku",
    "droga drodze",
    "przemysł przemyśle",
    "Niemcy Niemczech",
    "miasto mieście",
    "ustawa ustaw",
    "człowiek ludzi",
    "unijne unijnych",
    "bezpieczeństwo bezpieczeństwem",
  ])("PL, ten sam wyraz: %s", (pair) => expect(same(pair, "pl")).toBe(true));

  it.each([
    "traktat traktor",
    "Polska politologia",
    "rada radio",
    "granica granit",
    "wojna wojewoda",
    "komisja komiks",
    "praca pracownik",
    "energia energetyczny",
    "demokracja demograf",
    "minister ministrant",
  ])("PL, różne wyrazy: %s", (pair) => expect(same(pair, "pl")).toBe(false));

  it.each(["policy policies", "defence defense", "run running", "organisation organizations"])(
    "EN, ten sam wyraz: %s",
    (pair) => expect(same(pair, "en")).toBe(true),
  );

  it.each(["policy police", "market marker", "nation national", "Europe European"])(
    "EN, różne wyrazy: %s",
    (pair) => expect(same(pair, "en")).toBe(false),
  );
});

describe("buildMatcher", () => {
  it("przysłówek „prawie” nie udaje frazy „prawo UE”", () => {
    const matcher = buildMatcher("pl", ["prawo UE"]);
    expect(matcher && matches(matcher, "Prawie każdy kraj UE")).toBe(false);
    expect(matcher && matches(matcher, "Zmiany w prawie UE")).toBe(true);
  });
});
