// Słowa tekstu, na których można postawić link do innej treści: fraza główna
// tamtej treści albo początek jej tytułu, w dowolnej odmianie.
import { contentWords, sameWord } from "./contentAnalysis/keyphrase";
import { fold } from "./contentAnalysis/language";
import type { AnalysisLang } from "./contentAnalysis/types";

const WORD = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;
/** Tyle słów wtrąconych (przyimek, spójnik, przymiotnik) dopuszczamy w środku kotwicy. */
const EXTRA_WORDS = 2;
/** Dłuższy tytuł nie trafia się w cudzym zdaniu słowo w słowo. */
const TITLE_WORDS_MAX = 4;
const CLAUSE_END = /[.!?;:()„”"\n]/;

/** Najkrótszy ciąg słów, który zawiera całą frazę, w jednym członie zdania. */
export function anchorIn(text: string, phrase: string, lang: AnalysisLang): string | null {
  const wanted = contentWords(phrase, lang);
  // Jedno krótkie słowo („plan") trafia wszędzie i nic nie mówi o celu linku.
  if (
    wanted.length === 0 ||
    (wanted.length === 1 && wanted[0].length < 4 && !/\p{Lu}{2}/u.test(phrase))
  )
    return null;
  const tokens = [...text.matchAll(WORD)].map((match) => ({
    word: fold(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));
  const hits = (token: string) => wanted.filter((word) => sameWord(token, word, lang));
  for (let i = 0; i < tokens.length; i++) {
    const missing = new Set(wanted);
    for (let j = i; j < Math.min(tokens.length, i + wanted.length + EXTRA_WORDS); j++) {
      const found = hits(tokens[j].word);
      if (j === i && found.length === 0) break;
      for (const word of found) missing.delete(word);
      const anchor = text.slice(tokens[i].start, tokens[j].end);
      if (CLAUSE_END.test(anchor)) break;
      if (missing.size === 0) return anchor;
    }
  }
  return null;
}

/**
 * Szuka wielu fraz w jednym dokumencie. Pyta najpierw o jego słownik: przy
 * tysiącach treści prawie każda fraza odpada na pierwszym nieobecnym słowie.
 */
export function anchorFinder(
  texts: readonly string[],
  lang: AnalysisLang,
): (phrase: string) => string | null {
  const vocabulary = [
    ...new Set(texts.flatMap((text) => [...text.matchAll(WORD)].map((m) => fold(m[0])))),
  ];
  const known = new Map<string, boolean>();
  const present = (word: string): boolean => {
    const cached = known.get(word);
    if (cached !== undefined) return cached;
    const found = vocabulary.some((token) => sameWord(token, word, lang));
    known.set(word, found);
    return found;
  };
  return (phrase) => {
    if (!contentWords(phrase, lang).every(present)) return null;
    for (const text of texts) {
      const anchor = anchorIn(text, phrase, lang);
      if (anchor) return anchor;
    }
    return null;
  };
}

/** Frazy, po których rozpoznajemy treść: fraza główna, a bez niej początek tytułu. */
export function anchorPhrases(
  target: { keyphrase: string | null; title: string },
  lang: AnalysisLang,
): string[] {
  const head = target.title.split(/[:–—|?.]|\s-\s/)[0].trim();
  const phrases = [target.keyphrase?.trim() ?? ""];
  if (contentWords(head, lang).length <= TITLE_WORDS_MAX) phrases.push(head);
  return phrases.filter(Boolean);
}
