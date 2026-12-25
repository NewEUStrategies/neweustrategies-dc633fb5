// Miękkie łączniki w długich słowach. Przeglądarka pokazuje je tylko wtedy, gdy
// słowo i tak trzeba złamać, więc „Bezpieczeństwo" w wąskim polu dzieli się na
// „Bezpie-" i „czeństwo" zamiast w przypadkowym miejscu. `hyphens: auto` tego nie
// zastąpi: Chrome nie ma polskiego słownika podziału na każdym systemie.

const VOWEL = "aąeęioóuy";
/** Spółgłoska albo dwuznak, którego polska pisownia nie pozwala rozdzielić. */
const CONSONANT =
  "(?:ch|cz|dz|dź|dż|rz|sz|c(?![hz])|d(?![zźż])|r(?!z)|s(?!z)|[bćfghjklłmnńpqśtvwxzźż])";

/** Koniec sylaby: po samogłosce albo po pierwszej z kilku spółgłosek. */
const SYLLABLE_END = new RegExp(
  `[${VOWEL}](?:${CONSONANT}(?=${CONSONANT}))?(?=${CONSONANT}+[${VOWEL}])`,
  "giu",
);

/** Najkrótsza część słowa przed łącznikiem i po nim. */
const MIN_PART = 3;

export function softHyphens(text: string): string {
  return text.replace(/\p{L}{10,}/gu, (word) =>
    word.replace(SYLLABLE_END, (syllable, start: number) => {
      const cut = start + syllable.length;
      return cut < MIN_PART || word.length - cut < MIN_PART ? syllable : `${syllable}\u00AD`;
    }),
  );
}
