import { describe, expect, it } from "vitest";
import {
  fleschEn,
  fogPl,
  longestSameOpening,
  passiveSentences,
  sentences,
  syllables,
} from "../language";
import { buildMatcher, coverage, matches, occurrences, overlap } from "../keyphrase";
import { clickbaitHits, genericHits, isGenericAnchor, spamHits } from "../lexicon";

describe("language", () => {
  it("nie dzieli zdania na skrótach i liczbach", () => {
    expect(
      sentences("Według prof. Kowalskiego wzrost wyniósł 3.5 proc. w 2025 r. To dużo.", "pl"),
    ).toHaveLength(2);
    expect(sentences("Dr. Smith met the U.S. delegation. It went well.", "en")).toHaveLength(2);
  });

  it("liczy sylaby po polsku, traktując „i” przed samogłoską jako zmiękczenie", () => {
    expect(syllables("bezpieczeństwo", "pl")).toBe(4);
    expect(syllables("miasto", "pl")).toBe(2);
  });

  it("trudniejszy tekst ma wyższy FOG i niższy Flesch", () => {
    const easy = ["Kot śpi na dachu.", "Pies je kość."];
    const hard = [
      "Instytucjonalizacja transatlantyckiej współpracy wojskowo-przemysłowej wymaga skoordynowanego finansowania infrastruktury krytycznej państw członkowskich.",
    ];
    expect(fogPl(hard)).toBeGreaterThan(fogPl(easy));
    expect(fleschEn(["The cat sat on the mat."])).toBeGreaterThan(
      fleschEn([
        "Institutional interoperability necessitates comprehensive organisational transformation.",
      ]),
    );
  });

  it("wykrywa stronę bierną i powtarzane początki zdań", () => {
    expect(
      passiveSentences(["Ustawa została przyjęta przez Sejm.", "Sejm przyjął ustawę."], "pl"),
    ).toEqual(["Ustawa została przyjęta przez Sejm."]);
    expect(
      passiveSentences(["The bill was adopted by parliament.", "Parliament adopted it."], "en"),
    ).toHaveLength(1);
    expect(
      longestSameOpening(["Unia rośnie.", "Unia słabnie.", "Unia trwa.", "Polska też."]).run,
    ).toBe(3);
  });
});

describe("keyphrase", () => {
  const energy = buildMatcher("pl", ["bezpieczeństwo energetyczne"]);

  it("rozpoznaje polską odmianę frazy", () => {
    expect(energy).not.toBeNull();
    expect(matches(energy!, "Filary bezpieczeństwa energetycznego Polski")).toBe(true);
    expect(matches(energy!, "Bezpieczeństwo żywnościowe Polski")).toBe(false);
    expect(coverage(energy!, "bezpieczeństwo Polski")).toBeCloseTo(0.5);
  });

  it("nie skleja słów o wspólnym początku i różnym znaczeniu", () => {
    const m = buildMatcher("pl", ["państwo"])!;
    expect(matches(m, "Pan Kowalski mówi")).toBe(false);
  });

  it("liczy wystąpienia i podobieństwo tytułów", () => {
    expect(
      occurrences(
        energy!,
        "Bezpieczeństwo energetyczne to temat. O bezpieczeństwie energetycznym mówi rząd.",
      ),
    ).toBe(2);
    expect(
      overlap("Bezpieczeństwo energetyczne UE", "Bezpieczeństwo energetyczne UE po 2025", "pl"),
    ).toBe(1);
  });

  it("pusta fraza nie tworzy matchera", () => {
    expect(buildMatcher("pl", ["  ", null, undefined])).toBeNull();
  });
});

describe("lexicon", () => {
  it("wychwytuje presję i clickbait, a nie zwykłe słowa", () => {
    expect(spamHits(["Zarabiaj bez ryzyka już dziś"], "pl").length).toBeGreaterThan(0);
    expect(spamHits(["Rada przyjęła konkluzje w sprawie budżetu"], "pl")).toEqual([]);
    expect(clickbaitHits(["Nie uwierzysz, co zrobił minister"], "pl").length).toBeGreaterThan(0);
    expect(clickbaitHits(["You won't believe what happened"], "en").length).toBeGreaterThan(0);
  });

  it("rozpoznaje puste kotwice i frazesy", () => {
    expect(isGenericAnchor("Kliknij tutaj", "pl")).toBe(true);
    expect(isGenericAnchor("raport o cenach energii", "pl")).toBe(false);
    expect(isGenericAnchor("read more", "en")).toBe(true);
    expect(
      genericHits(["W dzisiejszych czasach wszystko się zmienia."], "pl").length,
    ).toBeGreaterThan(0);
  });
});

describe("FOG a nazwy własne", () => {
  it("nazwa instytucji nie podnosi trudności, także na początku zdania", () => {
    const named =
      "Komisja Europejska przedstawiła projekt. Rząd pyta Parlament Europejski o zdanie.";
    const plain = "Bruksela dziś przedstawiła projekt. Rząd pyta wielką izbę o zdanie.";
    expect(fogPl(sentences(named, "pl"))).toBe(fogPl(sentences(plain, "pl")));
  });

  it("trudne słowo pospolite na początku zdania dalej się liczy", () => {
    expect(fogPl(["Konkurencyjność spada."])).toBeGreaterThan(fogPl(["Wielkość spada."]));
  });
});

describe("strona bierna i formy bezosobowe", () => {
  it.each([
    "Ustawa została przyjęta przez Sejm.",
    "Projekt jest finansowany przez Komisję.",
    "Wyniki są publikowane co kwartał.",
    "Granica jest zamknięta przez policję.",
    "Wniosek będzie rozpatrzony jutro.",
    "Traktat podpisano w Lizbonie.",
    "Przyjęto nowe zasady.",
  ])("ukryty sprawca: %s", (text) => expect(passiveSentences([text], "pl")).toHaveLength(1));

  it.each([
    "Granica jest zamknięta od wtorku.",
    "Minister był zadowolony z wyniku.",
    "Rada jest złożona z szefów rządów.",
    "Kraje są zamożne i zadłużone.",
    "Rano minister odwołał spotkanie.",
    "Święto przypada w maju.",
  ])("stan albo cecha: %s", (text) => expect(passiveSentences([text], "pl")).toHaveLength(0));
});
