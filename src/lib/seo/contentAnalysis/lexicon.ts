// Zwroty obniżające wiarygodność. Listy są własne (nie pochodzą z filtrów
// antyspamowych ani z wtyczek SEO) i celowo wąskie: fałszywy alarm przy zwykłym
// zdaniu uczy redaktora ignorować panel.
//
// Podział ma znaczenie redakcyjne - każda kategoria ma inną poprawkę:
//   - `pressure`  presja czasu i niedoboru,
//   - `promise`   obietnica bez dowodu,
//   - `money`     język „łatwych pieniędzy",
//   - `superlative` przechwałka zamiast porównania,
//   - `clickbait` tytuł, który ukrywa informację, żeby wymusić kliknięcie,
//   - `generic`   zdania-wypełniacze bez informacji (typowe dla tekstu generowanego).
import { phraseRegex } from "./language";
import type { AnalysisLang } from "./types";

export type SpamCategory = "pressure" | "promise" | "money" | "superlative";

const SPAM: Record<SpamCategory, Record<AnalysisLang, readonly string[]>> = {
  pressure: {
    pl: [
      "tylko dziś",
      "tylko dzisiaj",
      "tylko teraz",
      "ostatnia szansa",
      "ostatnie sztuki",
      "nie zwlekaj",
      "nie przegap",
      "działaj teraz",
      "kup teraz",
      "zamów teraz",
      "kliknij tutaj",
      "kliknij teraz",
      "pospiesz się",
      "oferta ograniczona",
      "oferta kończy się",
      "zanim będzie za późno",
      "liczba miejsc ograniczona",
    ],
    en: [
      "act now",
      "buy now",
      "order now",
      "click here",
      "click now",
      "last chance",
      "limited time",
      "limited offer",
      "only today",
      "today only",
      "don't miss",
      "don’t miss",
      "hurry up",
      "while supplies last",
      "before it's too late",
      "before it’s too late",
      "offer expires",
    ],
  },
  promise: {
    pl: [
      "gwarancja sukcesu",
      "gwarantujemy sukces",
      "gwarantowane efekty",
      "gwarantowany zysk",
      "100% gwarancji",
      "100% skuteczności",
      "stuprocentowa skuteczność",
      "bez ryzyka",
      "bez wysiłku",
      "natychmiastowe efekty",
      "cudowny sposób",
      "rozwiąże wszystkie twoje problemy",
      "raz na zawsze",
      "sprawdzony sposób na sukces",
    ],
    en: [
      "guaranteed results",
      "guaranteed success",
      "100% guaranteed",
      "risk-free",
      "risk free",
      "no risk",
      "effortless",
      "instant results",
      "miracle",
      "once and for all",
      "solve all your problems",
      "proven formula",
      "satisfaction guaranteed",
    ],
  },
  money: {
    pl: [
      "zarób",
      "szybki zysk",
      "łatwe pieniądze",
      "darmowe pieniądze",
      "zarabiaj w domu",
      "zarabiaj bez wychodzenia",
      "wolność finansowa",
      "niezależność finansowa w",
      "całkowicie za darmo",
      "zupełnie za darmo",
      "super okazja",
      "mega promocja",
      "najniższa cena",
    ],
    en: [
      "earn money",
      "easy money",
      "extra cash",
      "free money",
      "make money fast",
      "get rich",
      "financial freedom",
      "work from home and earn",
      "absolutely free",
      "100% free",
      "lowest price",
      "best price",
      "double your",
    ],
  },
  superlative: {
    pl: [
      "najlepszy na rynku",
      "najlepsza na rynku",
      "najlepsze na rynku",
      "numer 1",
      "nr 1 na rynku",
      "lider rynku",
      "bezkonkurencyjny",
      "bezkonkurencyjna",
      "bezkonkurencyjne",
      "jedyny taki",
      "jedyna taka",
      "światowej klasy",
      "rewolucyjny",
      "rewolucyjna",
      "rewolucyjne",
      "przełomowy produkt",
      "niesamowity",
      "niesamowita",
      "niesamowite",
      "niezrównany",
      "niezrównana",
    ],
    en: [
      "best in class",
      "best-in-class",
      "number one",
      "#1",
      "market-leading",
      "world-class",
      "unbeatable",
      "unparalleled",
      "unrivalled",
      "unrivaled",
      "revolutionary",
      "game-changing",
      "game changer",
      "cutting-edge",
      "amazing",
      "incredible",
      "once in a lifetime",
    ],
  },
};

const CLICKBAIT: Record<AnalysisLang, readonly string[]> = {
  pl: [
    "nie uwierzysz",
    "nie uwierzycie",
    "szok",
    "szokujące",
    "szokująca",
    "szokujący",
    "tego nie wiedziałeś",
    "tego nie wiesz",
    "ten jeden trik",
    "prosty trik",
    "lekarze nienawidzą",
    "musisz to zobaczyć",
    "musisz to wiedzieć",
    "nikt ci o tym nie powie",
    "oto co się stało",
    "co stało się potem",
    "prawda wyszła na jaw",
    "internet oszalał",
    "zaniemówisz",
    "wbije cię w fotel",
    "tajemnica ujawniona",
  ],
  en: [
    "you won't believe",
    "you won’t believe",
    "shocking",
    "this one trick",
    "one weird trick",
    "doctors hate",
    "what happened next",
    "nobody tells you",
    "no one tells you",
    "the truth about",
    "will blow your mind",
    "mind-blowing",
    "secret revealed",
    "they don't want you to know",
    "must see",
    "jaw-dropping",
    "broke the internet",
  ],
};

const GENERIC: Record<AnalysisLang, readonly string[]> = {
  pl: [
    "w dzisiejszych czasach",
    "w dzisiejszym świecie",
    "w dzisiejszym dynamicznym",
    "w dynamicznie zmieniającym się",
    "w erze cyfrowej",
    "w dobie",
    "nie od dziś wiadomo",
    "warto zauważyć, że",
    "warto podkreślić, że",
    "warto pamiętać, że",
    "warto wspomnieć, że",
    "należy pamiętać, że",
    "nie da się ukryć",
    "nie ulega wątpliwości",
    "odgrywa kluczową rolę",
    "odgrywają kluczową rolę",
    "odgrywa istotną rolę",
    "szeroki wachlarz",
    "kompleksowe rozwiązanie",
    "kompleksowe rozwiązania",
    "krajobraz biznesowy",
    "zanurzmy się",
    "w tym artykule omówimy",
    "w niniejszym artykule omówimy",
    "podsumowując, można stwierdzić",
    "przenieść na wyższy poziom",
  ],
  en: [
    "in today's world",
    "in today’s world",
    "in today's fast-paced",
    "in today’s fast-paced",
    "in the digital age",
    "in the ever-evolving",
    "ever-changing landscape",
    "ever-evolving landscape",
    "it is important to note",
    "it's important to note",
    "it’s important to note",
    "it is worth noting",
    "it's worth noting",
    "it’s worth noting",
    "needless to say",
    "at the end of the day",
    "plays a crucial role",
    "play a crucial role",
    "plays a vital role",
    "a wide range of",
    "delve into",
    "let's dive in",
    "let’s dive in",
    "in this article, we will",
    "take it to the next level",
    "unlock the potential",
    "unlock the power",
    "navigate the complexities",
    "a testament to",
    "seamlessly",
  ],
};

export interface PhraseHit {
  phrase: string;
  /** Zdanie, w którym zwrot stoi. */
  sentence: string;
}

const compile = (map: Record<AnalysisLang, readonly string[]>): Record<AnalysisLang, RegExp> => ({
  pl: phraseRegex(map.pl, "giu"),
  en: phraseRegex(map.en, "giu"),
});

const SPAM_RE: ReadonlyArray<readonly [SpamCategory, Record<AnalysisLang, RegExp>]> = (
  Object.keys(SPAM) as SpamCategory[]
).map((category) => [category, compile(SPAM[category])] as const);
const CLICKBAIT_RE = compile(CLICKBAIT);
const GENERIC_RE = compile(GENERIC);

function hits(re: RegExp, sentences: readonly string[]): PhraseHit[] {
  return sentences.flatMap((sentence) =>
    [...sentence.matchAll(re)].map((m) => ({ phrase: m[0].trim(), sentence })),
  );
}

export function spamHits(
  sentences: readonly string[],
  lang: AnalysisLang,
): Array<PhraseHit & { category: SpamCategory }> {
  return SPAM_RE.flatMap(([category, re]) =>
    hits(re[lang], sentences).map((hit) => ({ ...hit, category })),
  );
}

export const clickbaitHits = (sentences: readonly string[], lang: AnalysisLang): PhraseHit[] =>
  hits(CLICKBAIT_RE[lang], sentences);

export const genericHits = (sentences: readonly string[], lang: AnalysisLang): PhraseHit[] =>
  hits(GENERIC_RE[lang], sentences);

/** Teksty linków, które nie mówią, dokąd prowadzą (Google: „Click here", „Read more"). */
const GENERIC_ANCHORS: Record<AnalysisLang, RegExp> = {
  pl: /^(?:tu|tutaj|kliknij|kliknij tutaj|kliknij tu|link|więcej|czytaj więcej|czytaj dalej|zobacz|zobacz więcej|sprawdź|sprawdź tutaj|dowiedz się więcej|strona|artykuł|źródło)$/iu,
  en: /^(?:here|click|click here|link|this link|more|read more|see more|learn more|find out more|this page|website|article|source)$/iu,
};

export function isGenericAnchor(text: string, lang: AnalysisLang): boolean {
  const clean = text
    .replace(/[›»→↗.…:]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean !== "" && GENERIC_ANCHORS[lang].test(clean);
}

/** Zaimki, które na początku sekcji odsyłają do tekstu, którego wycięty fragment nie ma. */
const DANGLING: Record<AnalysisLang, RegExp> = {
  pl: /^(?:to|ten|ta|te|ci|tego|tej|tych|tym|tę|on|ona|ono|oni|one|jego|jej|ich)(?![\p{L}\p{N}])/iu,
  en: /^(?:this|that|these|those|it|its|they|their|he|she|his|her|such)(?![\p{L}\p{N}])/iu,
};

export const startsWithDanglingReference = (text: string, lang: AnalysisLang): boolean =>
  DANGLING[lang].test(text.replace(/^[„“"«(]+/, ""));
