import { describe, expect, it } from "vitest";
import { analyzeContent, NORMS, SEARCH_INTENTS, suggestName, type CheckId } from "..";

const NOW = new Date("2026-12-25T12:00:00Z");
const base = {
  lang: "pl" as const,
  kind: "post" as const,
  stage: "awareness" as const,
  intent: null,
  keyphrase: "budżet obronny UE",
  slug: "",
  suffix: "New European Strategies",
  now: NOW,
};
const titles = (over: Partial<Parameters<typeof suggestName>[0]>) =>
  suggestName({ ...base, ...over }).titles.map((t) => t.title);

describe("propozycja tytułu", () => {
  it("stawia frazę na początku, w niezmienionej formie, i nie powtarza wzoru", () => {
    expect(titles({})).toEqual([
      "Budżet obronny UE: przyczyny, skutki i dane",
      "Budżet obronny UE: najważniejsze fakty i liczby",
      "Budżet obronny UE: [główny wniosek tekstu]",
    ]);
  });

  it("zależy od zamiaru i rodzaju treści", () => {
    const seen = SEARCH_INTENTS.flatMap((intent) =>
      (["post", "page"] as const).map((kind) => titles({ intent, kind }).join("|")),
    );
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("pomija zakończenie, które powtarza słowo z frazy albo drugi rok", () => {
    expect(titles({ intent: "transactional", kind: "page", keyphrase: "cena szkoleń" })).toEqual([
      "Cena szkoleń: oferta i warunki",
      "Cena szkoleń: [co klient dostaje]",
    ]);
    expect(titles({ intent: "commercial" }).join()).toContain("porównanie 2026");
    expect(titles({ intent: "commercial", keyphrase: "samochody 2025" }).join()).not.toContain(
      "2026",
    );
  });

  it("pytanie zostaje pytaniem, a instrukcja instrukcją", () => {
    expect(titles({ keyphrase: "ile kosztuje obrona Europy?" })).toEqual([
      "Ile kosztuje obrona Europy?",
      "Ile kosztuje obrona Europy? [odpowiedź w kilku słowach]",
    ]);
    expect(titles({ keyphrase: "jak napisać wniosek" })[0]).toBe(
      "Jak napisać wniosek: krok po kroku",
    );
    expect(titles({ lang: "en", keyphrase: "how to apply for a grant" })[0]).toBe(
      "How to apply for a grant: step by step",
    );
  });

  it("bez frazy pokazuje wzór w języku treści, ale nie wymyśla adresu", () => {
    expect(titles({ keyphrase: " ", lang: "en" })[0]).toMatch(/^\[focus keyphrase\]: /);
    expect(suggestName({ ...base, keyphrase: " " })).toMatchObject({
      slug: null,
      slugIsGood: false,
    });
  });

  it("pokazuje tytuł z nazwą serwisu, a ostrzega tylko o ucięciu samego tytułu", () => {
    const [short] = suggestName({ ...base, suffix: "NES" }).titles;
    expect(short.serpTitle).toBe(`${short.title} - NES`);
    const [cut] = suggestName({ ...base, suffix: "New European Strategies and Partners" }).titles;
    expect(cut.serpTitle).toMatch(/^Budżet obronny UE: przyczyny, skutki i dane - New.*…$/);
    expect(cut.fits).toBe(true);
    const long = "wspólna polityka bezpieczeństwa i obrony Unii Europejskiej";
    expect(suggestName({ ...base, keyphrase: long }).titles[0].fits).toBe(false);
  });
});

describe("propozycja adresu", () => {
  it("bierze słowa znaczące bez polskich znaków", () => {
    expect(suggestName({ ...base, keyphrase: "współpraca Polski i Łotwy w NATO" }).slug).toBe(
      "wspolpraca-polski-lotwy-nato",
    );
    const long = "jeden dwa trzy cztery pięć sześć siedem";
    expect(suggestName({ ...base, keyphrase: long }).slug?.split("-")).toHaveLength(
      NORMS.slugWordsSuggested,
    );
  });

  it("nie każe zmieniać adresu, który już zawiera frazę", () => {
    expect(suggestName({ ...base, slug: "budzet-obronny-ue-2026" }).slugIsGood).toBe(true);
    expect(suggestName({ ...base, slug: "wpis-12" }).slugIsGood).toBe(false);
  });
});

/** Rada nie może przeczyć ocenie: propozycja przechodzi reguły tytułu i adresu. */
const RULES: readonly CheckId[] = [
  "keyphraseInTitle",
  "keyphraseInH1",
  "keyphraseInSlug",
  "slugQuality",
  "titleYear",
  "clickbait",
];

describe("zgodność z regułami oceny", () => {
  const PHRASES = {
    pl: ["budżet obronny UE", "sankcje wobec Rosji", "ile kosztuje obrona Europy"],
    en: ["EU defence budget", "sanctions on Russia", "how to apply for a grant"],
  };
  for (const lang of ["pl", "en"] as const)
    for (const kind of ["post", "page"] as const)
      for (const intent of SEARCH_INTENTS)
        it(`${lang}, ${kind}, ${intent}`, () => {
          for (const keyphrase of PHRASES[lang]) {
            const name = suggestName({ ...base, lang, kind, intent, keyphrase });
            for (const { title } of name.titles) {
              const { checks } = analyzeContent({
                lang,
                kind,
                title,
                serpTitle: title,
                slug: name.slug ?? "",
                targets: { keyphrase, intent },
                now: NOW,
              });
              const failed = checks.filter(
                (c) => RULES.includes(c.id) && c.status !== "ok" && c.status !== "na",
              );
              expect(failed, title).toEqual([]);
            }
          }
        });
});
