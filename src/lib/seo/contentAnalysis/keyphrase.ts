// Dopasowanie frazy kluczowej z odmianą. Fraza „bezpieczeństwo energetyczne"
// ma być znaleziona w „bezpieczeństwa energetycznego" - polska fleksja
// sprawia, że porównanie dosłowne zaniżałoby wynik i zmuszało redaktora do
// upychania mianownika, czyli do dokładnie tego, przed czym ostrzega reguła
// o upychaniu słów.
//
// Zamiast słownika odmiany - reguły: dwa słowa pasują, gdy po zdjęciu końcówek
// i cofnięciu wymiany spółgłosek zostaje ten sam rdzeń. „Polska"/„Polsce" pasuje,
// „energia"/„energetyczny" nie, a „traktat"/„traktor" już się nie mylą, choć
// dzielą cztery litery.
import { fold, words } from "./language";
import type { AnalysisLang } from "./types";

const STOPWORDS: Record<AnalysisLang, ReadonlySet<string>> = {
  pl: new Set(
    (
      "a aby ale albo bez bo być by ci co czy dla do gdy i ich im jak jako je jego jej jest już lub ma na " +
      "nad nie niż o od oraz po pod przez przy są się ta tak te tego tej ten to tu tym u w we więc z za ze że"
    )
      .split(" ")
      .map(fold),
  ),
  en: new Set(
    (
      "a an and are as at be by for from has have in into is it its of on or that the their this to was " +
      "were will with"
    ).split(" "),
  ),
};

/** Do której odmiany należy końcówka; `any` - do obu. */
type Declension = "noun" | "adjective" | "any";

/** Końcówki odmiany bez znaków diakrytycznych. */
const PL_ENDINGS: ReadonlyArray<readonly [ending: string, declension: Declension]> = [
  ...split("a e i o u y ie", "any"),
  ...split("em ia iu ii iem om am ow ami iami ach iach ech owi owie mi", "noun"),
  ...split("ej iej ego iego emu iemu ych ich ym im ymi imi", "adjective"),
];

function split(list: string, declension: Declension): Array<readonly [string, Declension]> {
  return list.split(" ").map((ending) => [ending, declension] as const);
}

/**
 * Wymiana spółgłoski zależy od końcówki: przed `i` „c" pochodzi od „t"
 * (traktat/traktacie), a przed `e` i `y` od „k" (Polska/Polsce, polityk/politycy).
 */
const SOFT_BEFORE_I: ReadonlyArray<readonly [soft: string, hard: string]> = [
  ["zdz", "zd"],
  ["dz", "d"],
  ["sc", "st"],
  ["c", "t"],
];
const SOFT_BEFORE_E: ReadonlyArray<readonly [soft: string, hard: string]> = [
  ["sc", "sk"],
  ["cz", "c"],
  ["rz", "r"],
  ["sz", "ch"],
  ["dz", "g"],
  ["c", "k"],
];

/** Odmiana przez zmianę całego wyrazu - żadna reguła końcówek jej nie znajdzie. */
const PL_IRREGULAR: ReadonlyMap<string, string> = new Map(
  (
    "ludzie:czlowiek ludzi:czlowiek ludziom:czlowiek ludzmi:czlowiek ludziach:czlowiek " +
    "lata:rok lat:rok latach:rok latami:rok latom:rok dzien:dni dziecko:dzieci dziecka:dzieci " +
    "dziecku:dzieci tydzien:tygodnie miescie:miasto swiecie:swiat"
  )
    .split(" ")
    .map((pair) => pair.split(":") as [string, string]),
);

const STEM_MIN = 3;

interface Stem {
  readonly text: string;
  readonly declension: Declension;
}

function stemsPl(word: string): readonly Stem[] {
  const base = PL_IRREGULAR.get(word) ?? word;
  const stems: Stem[] = [];
  const add = (text: string, declension: Declension) => {
    if (text.length >= STEM_MIN) stems.push({ text, declension });
  };
  add(base, "any");
  // Ruchome „e": rynek/rynku, wojen/wojna, chłopiec/chłopca.
  if (/i?e[kcn]$/.test(base)) add(base.replace(/i?e([kcn])$/, "$1"), "noun");
  for (const [ending, declension] of PL_ENDINGS) {
    if (!base.endsWith(ending)) continue;
    const stem = base.slice(0, -ending.length);
    add(stem, declension);
    const softened = ending.startsWith("i")
      ? SOFT_BEFORE_I
      : /^[ey]/.test(ending)
        ? SOFT_BEFORE_E
        : [];
    const change = softened.find(([soft]) => stem.endsWith(soft));
    if (change) add(stem.slice(0, -change[0].length) + change[1], declension);
  }
  return stems;
}

function stemsEn(word: string): readonly Stem[] {
  // Pisownia brytyjska i amerykańska: organisation/organization, defence/defense.
  const base = word.replace(/['’]s?$/, "").replace(/is(?=ation|e|ing)/, "iz");
  const stems = new Set<string>([base.replace(/ce$/, "se")]);
  if (base.endsWith("ies")) stems.add(`${base.slice(0, -3)}y`);
  for (const ending of ["ing", "es", "ed", "s", "e", "d"]) {
    const stem = base.slice(0, -ending.length);
    if (!base.endsWith(ending) || stem.length < STEM_MIN) continue;
    stems.add(stem);
    // running/run, planned/plan
    if (/([bdgmnprt])\1$/.test(stem)) stems.add(stem.slice(0, -1));
  }
  return [...stems].map((text) => ({ text, declension: "any" }));
}

/** Te same słowa wracają w każdym zdaniu, a analiza liczy się przy każdej zmianie tekstu. */
const STEM_CACHE_MAX = 20_000;
const stemCache: Record<AnalysisLang, Map<string, readonly Stem[]>> = {
  pl: new Map(),
  en: new Map(),
};

function stemsOf(word: string, lang: AnalysisLang): readonly Stem[] {
  const cache = stemCache[lang];
  const known = cache.get(word);
  if (known) return known;
  if (cache.size >= STEM_CACHE_MAX) cache.clear();
  const stems = lang === "pl" ? stemsPl(word) : stemsEn(word);
  cache.set(word, stems);
  return stems;
}

/** Czy to formy jednego wyrazu. Słowa mają być już złożone (`fold`). */
export function sameWord(a: string, b: string, lang: AnalysisLang): boolean {
  if (a === b) return true;
  // Różny początek wyklucza odmianę regularną, a oszczędza większość porównań.
  if (a[0] !== b[0] && !(lang === "pl" && (PL_IRREGULAR.has(a) || PL_IRREGULAR.has(b))))
    return false;
  const right = stemsOf(b, lang);
  return stemsOf(a, lang).some((left) =>
    right.some(
      (r) =>
        r.text === left.text &&
        (r.declension === left.declension || r.declension === "any" || left.declension === "any"),
    ),
  );
}

const LOCATIVE_LEAD: ReadonlySet<string> = new Set("w o na po przy".split(" "));

/**
 * Słowa tekstu w postaci do porównań. „Prawie" po przyimku to „prawo"
 * w miejscowniku, a bez niego przysłówek, który udawałby tę frazę.
 */
function tokensOf(text: string, lang: AnalysisLang): string[] {
  const all = words(text).map(fold);
  if (lang !== "pl") return all;
  return all.filter((word, i) => word !== "prawie" || LOCATIVE_LEAD.has(all[i - 1] ?? ""));
}

/** Słowa znaczące frazy (bez spójników i przyimków), złożone do porównań. */
export function contentWords(phrase: string, lang: AnalysisLang): string[] {
  const all = tokensOf(phrase, lang);
  const significant = all.filter((w) => !STOPWORDS[lang].has(w));
  // Fraza z samych słów funkcyjnych („to be or not to be") - nie wycinamy nic.
  return significant.length > 0 ? significant : all;
}

export interface KeyphraseMatcher {
  /** Fraza główna i synonimy jako listy słów znaczących. */
  readonly variants: ReadonlyArray<readonly string[]>;
  readonly lang: AnalysisLang;
}

export function buildMatcher(
  lang: AnalysisLang,
  phrases: readonly (string | null | undefined)[],
): KeyphraseMatcher | null {
  const variants = phrases
    .map((p) => contentWords((p ?? "").trim(), lang))
    .filter((v) => v.length > 0);
  return variants.length > 0 ? { variants, lang } : null;
}

function countWordHits(tokens: readonly string[], target: string, lang: AnalysisLang): number {
  let hits = 0;
  for (const token of tokens) if (sameWord(token, target, lang)) hits++;
  return hits;
}

/** Największy udział (0-1) słów frazy obecnych w tekście, po wszystkich wariantach. */
export function coverage(matcher: KeyphraseMatcher, text: string): number {
  const tokens = tokensOf(text, matcher.lang);
  let best = 0;
  for (const variant of matcher.variants) {
    const found = variant.filter((w) => tokens.some((t) => sameWord(t, w, matcher.lang))).length;
    best = Math.max(best, found / variant.length);
  }
  return best;
}

export const matches = (matcher: KeyphraseMatcher, text: string): boolean =>
  coverage(matcher, text) === 1;

/**
 * Wystąpienia frazy w zdaniu: tyle, ile razy da się złożyć KOMPLET jej słów.
 * Zdanie z samym „energetyczny" nie jest wystąpieniem „bezpieczeństwa
 * energetycznego".
 */
export function occurrences(matcher: KeyphraseMatcher, sentence: string): number {
  const tokens = tokensOf(sentence, matcher.lang);
  return matcher.variants.reduce(
    (best, variant) =>
      Math.max(best, Math.min(...variant.map((w) => countWordHits(tokens, w, matcher.lang)))),
    0,
  );
}

/** Pozycja (0 = pierwsze słowo znaczące) pierwszego słowa frazy; -1 = brak. */
export function firstPosition(matcher: KeyphraseMatcher, text: string): number {
  const tokens = contentWords(text, matcher.lang);
  let best = -1;
  for (const variant of matcher.variants) {
    const at = tokens.findIndex((t) => variant.some((w) => sameWord(t, w, matcher.lang)));
    if (at >= 0 && (best < 0 || at < best)) best = at;
  }
  return best;
}

/** Udział słów znaczących `a` obecnych w `b` (0-1); 1 dla pustego `a`. */
export function overlap(a: string, b: string, lang: AnalysisLang): number {
  const left = contentWords(a, lang);
  const right = contentWords(b, lang);
  if (left.length === 0) return 1;
  return left.filter((w) => right.some((r) => sameWord(w, r, lang))).length / left.length;
}
