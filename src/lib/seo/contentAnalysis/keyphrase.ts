// Dopasowanie frazy kluczowej z odmianą. Fraza „bezpieczeństwo energetyczne"
// ma być znaleziona w „bezpieczeństwa energetycznego" - polska fleksja
// sprawia, że porównanie dosłowne zaniżałoby wynik i zmuszało redaktora do
// upychania mianownika, czyli do dokładnie tego, przed czym ostrzega reguła
// o upychaniu słów.
//
// Zamiast słownika odmiany - wspólny rdzeń: dwa słowa pasują, gdy dzielą
// odpowiednio długi początek. To przybliżenie (świadome): „Polska"/„Polsce"
// pasuje, „energia"/„energetyczny" nie.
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

/** Udział wspólnego początku w dłuższym słowie, od którego uznajemy ten sam wyraz. */
const PREFIX_RATIO: Record<AnalysisLang, number> = { pl: 0.55, en: 0.6 };
const PREFIX_MIN = 4;

/** Ruchome „e": rynek/rynku, chłopiec/chłopca - bez tego rdzeń kończy się za wcześnie. */
function dropFleetingE(word: string): string {
  return word.length > 4 ? word.replace(/i?e([kc])$/, "$1") : word;
}

export function sameWord(a: string, b: string, lang: AnalysisLang): boolean {
  if (a === b) return true;
  const x = lang === "pl" ? dropFleetingE(a) : a;
  const y = lang === "pl" ? dropFleetingE(b) : b;
  const shorter = Math.min(x.length, y.length);
  const longer = Math.max(x.length, y.length);
  let common = 0;
  while (common < shorter && x[common] === y[common]) common++;
  if (common >= Math.max(PREFIX_MIN, Math.ceil(PREFIX_RATIO[lang] * longer))) return true;
  // Krótkie rzeczowniki: rok/roku, bank/banku.
  return shorter >= 3 && common === shorter && longer - shorter <= 2;
}

/** Słowa znaczące frazy (bez spójników i przyimków), złożone do porównań. */
export function contentWords(phrase: string, lang: AnalysisLang): string[] {
  const all = words(phrase).map(fold);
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
  const tokens = words(text).map(fold);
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
  const tokens = words(sentence).map(fold);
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
