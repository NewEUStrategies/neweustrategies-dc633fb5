// Podpowiedzi @wzmianek z zamkniętej listy osób - członków kręgu czatu.
//
// Lista jest już w pamięci okna rozmowy, więc nie ma zapytania do bazy ani
// wglądu w katalog organizacji. Dopasowanie idzie po początku słowa: "no"
// znajduje "Anna Nowak", ale "wak" już nie.
import { foldDiacritics } from "@/lib/search/fuzzy";
import { MENTION_SUGGESTION_LIMIT, type MentionSuggestion } from "./useMentionSuggestions";

/** Osoba do wzmiankowania; `aliases` to jej pozostałe nazwy, też przeszukiwane. */
export interface MentionCandidate extends MentionSuggestion {
  aliases?: readonly string[];
}

/** Małe litery bez znaków diakrytycznych: "Łukasz" i "lukasz" dają to samo. */
export function foldForMatch(text: string): string {
  return foldDiacritics(text.normalize("NFC")).toLowerCase();
}

function matches(candidate: MentionCandidate, needle: string): boolean {
  if (candidate.slug.toLowerCase().startsWith(needle)) return true;
  return [candidate.name, ...(candidate.aliases ?? [])].some((name) => {
    const folded = foldForMatch(name);
    // Od początku słowa do końca nazwy, nie do końca słowa: "nowak-k" ma nadal
    // pasować do "Nowak-Kowalska".
    return [...folded.matchAll(/[\p{L}\p{N}]+/gu)].some((word) =>
      folded.startsWith(needle, word.index),
    );
  });
}

/** Osoby pasujące do tekstu po "@"; pusty tekst oddaje początek listy. */
export function filterMentionCandidates(
  candidates: readonly MentionCandidate[],
  query: string,
  limit: number = MENTION_SUGGESTION_LIMIT,
): MentionCandidate[] {
  const needle = foldForMatch(query);
  const hits = needle ? candidates.filter((c) => matches(c, needle)) : candidates;
  return hits.slice(0, limit);
}
