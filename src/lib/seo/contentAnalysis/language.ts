// Narzędzia językowe silnika: podział na zdania i słowa, sylaby, wskaźniki
// czytelności, strona bierna, wyrazy łączące. PL i EN mają osobne reguły, bo
// ten sam wzór daje w polszczyźnie inny wynik (fleksja wydłuża słowa) - patrz
// docs/CONTENT_ANALYSIS.md, część o czytelności.
//
// Wszystkie wyrażenia są liniowe: analiza działa w edytorze podczas pisania.
import type { AnalysisLang } from "./types";

const WORD_RE = /[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu;

export function words(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

const DIACRITICS = /\p{M}/gu;

/** Małe litery bez znaków diakrytycznych - `ł` nie rozkłada się w NFD, więc osobno. */
export function fold(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(DIACRITICS, "").replace(/ł/g, "l");
}

/* ── Zdania ──────────────────────────────────────────────────────────────── */

const ABBREVIATIONS: Record<AnalysisLang, ReadonlySet<string>> = {
  pl: new Set(
    (
      "al art dr doc dyr gen godz hab im inż itd itp jw kard kpt ks lic lp m.in mec mgr min mjr mld mln " +
      "np nr n.e o ok op os p pl pkt płk por poz pow prof przyp pt r red rok rozdz s sp st str św sygn " +
      "t tab tel tj tys tzn tzw ul ur ust w wg wł woj ws ww wyd zał zob zm zł"
    ).split(" "),
  ),
  en: new Set(
    (
      "a.m al art approx co corp dept dr e.g ed eds est etc fig gen gov i.e inc jr lt ltd mr mrs ms mt " +
      "no nos p.m para ph.d pp prof rep rev sen sr st u.k u.n u.s vol vs"
    ).split(" "),
  ),
};

/** Skróty, po których wielka litera zwykle otwiera nowe zdanie. */
const FINAL_ABBREVIATIONS: ReadonlySet<string> = new Set(["itd", "itp", "etc"]);
/** „W 2025 r. Polska…" to jedno zdanie, a „…wzrosło o 3% w 2025 r. Rząd…" - dwa. */
const YEAR_MARK_LEAD_WORDS = 6;

/** Kończący znak zdania, opcjonalne zamknięcie cudzysłowu/nawiasu, potem odstęp. */
const SENTENCE_BREAK = /[.!?…]+[”"»’)\]]*\s+/gu;
const STARTS_SENTENCE = /^[„“"«‘([]*[\p{Lu}\p{N}]/u;
const LAST_TOKEN = /([\p{L}\p{N}.]+)[.!?…]+[”"»’)\]]*\s+$/u;

export function sentences(text: string, lang: AnalysisLang): string[] {
  const out: string[] = [];
  let start = 0;
  SENTENCE_BREAK.lastIndex = 0;
  for (let m = SENTENCE_BREAK.exec(text); m !== null; m = SENTENCE_BREAK.exec(text)) {
    const end = m.index + m[0].length;
    if (!STARTS_SENTENCE.test(text.slice(end, end + 4))) continue;
    if (m[0].startsWith(".") && !m[0].startsWith("..")) {
      // Tylko ogon zdania - pełny fragment dawałby koszt kwadratowy.
      const tail = LAST_TOKEN.exec(text.slice(Math.max(start, end - 40), end));
      const token = tail?.[1]?.toLowerCase().replace(/\.$/, "") ?? "";
      const isInitial = /^\p{L}$/u.test(token);
      const isOrdinal = /^\d{1,2}$/.test(token);
      const endsHere =
        FINAL_ABBREVIATIONS.has(token) ||
        (lang === "pl" &&
          token === "r" &&
          words(text.slice(start, end)).length > YEAR_MARK_LEAD_WORDS);
      if (!endsHere && (isInitial || isOrdinal || ABBREVIATIONS[lang].has(token))) continue;
    }
    const sentence = text.slice(start, end).trim();
    if (sentence) out.push(sentence);
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/* ── Sylaby ──────────────────────────────────────────────────────────────── */

const PL_VOWELS = "aąeęioóuy";

/**
 * Sylaby = samogłoski, z dwoma wyjątkami: `i` przed samogłoską tylko zmiękcza
 * („siła" ma 2, „ziemia" 2+1), a `au`/`eu` na początku wyrazu to jedna sylaba.
 */
function syllablesPl(word: string): number {
  const w = word.toLowerCase();
  let count = 0;
  for (let i = 0; i < w.length; i++) {
    if (!PL_VOWELS.includes(w[i])) continue;
    const next = w[i + 1] ?? "";
    if (w[i] === "i" && next !== "" && PL_VOWELS.includes(next)) continue;
    if (i === 0 && (w[i] === "a" || w[i] === "e") && next === "u") i++;
    count++;
  }
  return Math.max(1, count);
}

function syllablesEn(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  const trimmed = w.replace(/(?:[^laeiouy]es|[^laeiouy]e|(?<![td])ed)$/, "").replace(/^y/, "");
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

export function syllables(word: string, lang: AnalysisLang): number {
  return lang === "pl" ? syllablesPl(word) : syllablesEn(word);
}

/* ── Wskaźniki czytelności ───────────────────────────────────────────────── */

const round1 = (n: number) => Math.round(n * 10) / 10;

const CAPITALIZED = /^\p{Lu}/u;

/**
 * Słowa zdania bez nazw własnych. Pierwsze słowo ma wielką literę zawsze, więc
 * należy do nazwy dopiero wtedy, gdy następne też ją ma („Komisja Europejska").
 */
const commonWords = (list: readonly string[]): string[] =>
  list.filter(
    (word, i) => !CAPITALIZED.test(word) || (i === 0 && !CAPITALIZED.test(list[1] ?? "")),
  );

/**
 * FOG w adaptacji dla polszczyzny (Broda i in., LREC 2014): trudne słowo ma co
 * najmniej 4 sylaby. Wynik ≈ liczba lat nauki potrzebna do zrozumienia tekstu
 * przy pierwszym czytaniu. Jak u Gunninga, nazwy własne nie są trudne: „Komisja
 * Europejska" to nie decyzja autora, a w tekście o polityce stoi co zdanie.
 */
export function fogPl(sentenceList: readonly string[]): number {
  const lists = sentenceList.map(words);
  const total = lists.reduce((sum, list) => sum + list.length, 0);
  if (total === 0) return 0;
  const complex = lists.reduce(
    (sum, list) =>
      sum + commonWords(list).filter((w) => /^\p{L}/u.test(w) && syllablesPl(w) >= 4).length,
    0,
  );
  return round1(0.4 * (total / sentenceList.length + (100 * complex) / total));
}

/** Flesch Reading Ease (EN): 206,835 − 1,015·ASL − 84,6·ASW; wyżej = łatwiej. */
export function fleschEn(sentenceList: readonly string[]): number {
  const all = sentenceList.flatMap(words);
  if (all.length === 0) return 0;
  const syl = all.reduce((sum, w) => sum + syllablesEn(w), 0);
  const value = 206.835 - 1.015 * (all.length / sentenceList.length) - 84.6 * (syl / all.length);
  return round1(Math.max(0, Math.min(100, value)));
}

/* ── Strona bierna ───────────────────────────────────────────────────────── */

/** Te formy tworzą stronę bierną zawsze: „umowa została podpisana". */
const PL_EVENT_AUX = new Set(
  (
    "został została zostało zostali zostały zostanie zostaną zostać zostałby zostałaby zostałoby " +
    "zostałyby zostaliby bywa bywają bywał bywała bywało bywały"
  ).split(" "),
);
const PL_PRESENT_BE = new Set(["jest", "są"]);
const PL_OTHER_BE = new Set(
  "był była było byli były będzie będą być byłby byłaby byłoby".split(" "),
);

/** Imiesłowy bierne; przymiotniki na `-ny` bez `-an/-on/-en` („ważny") nie pasują. */
const PL_PARTICIPLE = /^\p{L}{2,}(?:an|on|en|ięt|ęt|yt|ut|art)(?:y|a|e|i|ych|ym|ymi|ą|ej)$/u;
/** Imiesłów czynności powtarzalnej: „jest finansowany" mówi, że ktoś to robi. */
const PL_ONGOING = /(?:ow|yw|iw)an(?:y|a|e|i)$/u;
/**
 * Imiesłowy, które stały się przymiotnikami: opisują stan albo cechę, więc
 * „granica jest zamknięta" i „minister był zadowolony" nie ukrywają sprawcy.
 */
const PL_ADJECTIVAL = new RegExp(
  "^(?:nie)?(?:" +
    "zielon|czerwon|szalon|słon|zadowolon|przekonan|zainteresowan|" +
    "zdecydowan|zaawansowan|skomplikowan|zróżnicowan|zrównoważon|ograniczon|umiarkowan|wyrafinowan|" +
    "zamknięt|otwart|złożon|zadłużon|znan|uznan|zobowiązan|uprawnion|opart|" +
    "związan|powiązan|położon|oddalon|zaniepokojon|zaskoczon|rozczarowan|zmęczon|przeznaczon|" +
    "podzielon|zbliżon|doświadczon|wykształcon|uzależnion|narażon|uprzywilejowan" +
    ")",
  "u",
);

/** Formy bezosobowe: „podpisano", „przyjęto". Sprawcy nie ma tak samo jak w stronie biernej. */
const PL_IMPERSONAL = /^\p{L}{2,}(?:ano|ono|ęto|yto|uto|arto)$/u;
const PL_NOT_IMPERSONAL = new Set(
  "rano siano wiano kolano piano grono łono strono święto koryto".split(" "),
);

function isPassivePl(tokens: readonly string[]): boolean {
  if (tokens.some((t) => PL_IMPERSONAL.test(t) && !PL_NOT_IMPERSONAL.has(t))) return true;
  for (let i = 0; i < tokens.length; i++) {
    const event = PL_EVENT_AUX.has(tokens[i]);
    const present = PL_PRESENT_BE.has(tokens[i]);
    if (!event && !present && !PL_OTHER_BE.has(tokens[i])) continue;
    const at = tokens.findIndex((t, j) => j > i && j <= i + 3 && PL_PARTICIPLE.test(t));
    if (at < 0) continue;
    const participle = tokens[at];
    // Wskazany sprawca („przez Radę") przesądza sprawę nawet przy „jest zamknięta".
    if (event || tokens.slice(at + 1, at + 4).includes("przez")) return true;
    if (PL_ADJECTIVAL.test(participle)) continue;
    if (!present || PL_ONGOING.test(participle)) return true;
  }
  return false;
}

const EN_AUX = new Set("is are was were be been being gets got".split(" "));
const EN_IRREGULAR = new Set(
  (
    "born borne brought built bought caught chosen done drawn driven eaten fallen felt found given " +
    "gone grown held hidden kept known laid led left lent lost made meant met paid put read said " +
    "seen sent set shown shut sold spent split spoken struck sung taken taught thought told " +
    "understood won worn written"
  ).split(" "),
);
const EN_NOT_PASSIVE = new Set("need speed indeed hundred red bed interested excited".split(" "));

function isPassiveEn(tokens: readonly string[]): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (!EN_AUX.has(tokens[i])) continue;
    for (const next of tokens.slice(i + 1, i + 4)) {
      if (EN_IRREGULAR.has(next)) return true;
      if (next.length > 4 && next.endsWith("ed") && !EN_NOT_PASSIVE.has(next)) return true;
    }
  }
  return false;
}

export function passiveSentences(list: readonly string[], lang: AnalysisLang): string[] {
  const isPassive = lang === "pl" ? isPassivePl : isPassiveEn;
  return list.filter((s) => isPassive(words(s).map((w) => w.toLowerCase())));
}

/* ── Wyrazy łączące ──────────────────────────────────────────────────────── */

/** Własna lista spójników i wyrażeń, które mówią czytelnikowi, jak zdania się łączą. */
const TRANSITIONS: Record<AnalysisLang, readonly string[]> = {
  pl: [
    "ponieważ",
    "dlatego",
    "zatem",
    "więc",
    "jednak",
    "jednakże",
    "natomiast",
    "tymczasem",
    "choć",
    "chociaż",
    "mimo że",
    "mimo to",
    "pomimo",
    "ponadto",
    "oprócz tego",
    "poza tym",
    "co więcej",
    "również",
    "także",
    "przede wszystkim",
    "po pierwsze",
    "po drugie",
    "po trzecie",
    "następnie",
    "potem",
    "wreszcie",
    "na koniec",
    "podsumowując",
    "w rezultacie",
    "w efekcie",
    "wskutek",
    "na przykład",
    "między innymi",
    "czyli",
    "innymi słowy",
    "to znaczy",
    "z kolei",
    "z jednej strony",
    "z drugiej strony",
    "w przeciwieństwie",
    "w porównaniu",
    "podobnie",
    "o ile",
    "jeżeli",
    "jeśli",
    "gdy",
    "kiedy",
    "zanim",
    "dopiero",
    "obecnie",
    "wcześniej",
    "później",
    "w szczególności",
    "zwłaszcza",
    "z tego powodu",
    "w związku z tym",
    "w konsekwencji",
    "aby",
    "żeby",
    "podczas gdy",
    "lecz",
    "ale",
    "bowiem",
    "gdyż",
    "skoro",
    "wobec tego",
    "oznacza to",
  ],
  en: [
    "because",
    "therefore",
    "thus",
    "hence",
    "however",
    "although",
    "though",
    "while",
    "whereas",
    "despite",
    "in spite of",
    "nevertheless",
    "moreover",
    "furthermore",
    "in addition",
    "also",
    "besides",
    "first",
    "second",
    "third",
    "firstly",
    "secondly",
    "then",
    "next",
    "finally",
    "in conclusion",
    "to sum up",
    "as a result",
    "consequently",
    "for example",
    "for instance",
    "such as",
    "in other words",
    "that is",
    "on the one hand",
    "on the other hand",
    "in contrast",
    "by contrast",
    "compared with",
    "similarly",
    "likewise",
    "if",
    "unless",
    "when",
    "before",
    "after",
    "since",
    "until",
    "meanwhile",
    "currently",
    "previously",
    "later",
    "in particular",
    "especially",
    "so that",
    "in order to",
    "but",
    "yet",
    "instead",
    "this means",
    "given that",
  ],
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Granica słowa działająca dla polskich liter - `\b` zna tylko ASCII. */
export function phraseRegex(phrases: readonly string[], flags = "iu"): RegExp {
  const body = [...phrases]
    .sort((a, b) => b.length - a.length)
    .map((p) => escapeRe(p).replace(/\s+/g, "\\s+"))
    .join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])`, flags);
}

const TRANSITION_RE: Record<AnalysisLang, RegExp> = {
  pl: phraseRegex(TRANSITIONS.pl),
  en: phraseRegex(TRANSITIONS.en),
};

export function transitionSentences(list: readonly string[], lang: AnalysisLang): string[] {
  return list.filter((s) => TRANSITION_RE[lang].test(s));
}

/** Najdłuższy ciąg kolejnych zdań zaczynających się tym samym słowem. */
export function longestSameOpening(list: readonly string[]): { run: number; opening: string } {
  let best = { run: list.length > 0 ? 1 : 0, opening: "" };
  let run = 0;
  let previous = "";
  for (const sentence of list) {
    const first = words(sentence)[0]?.toLowerCase() ?? "";
    run = first !== "" && first === previous ? run + 1 : 1;
    previous = first;
    if (run > best.run) best = { run, opening: first };
  }
  return best;
}
