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

/** Pola profilu rozmówcy, z których powstaje podpowiedź. */
interface MemberProfile {
  display_name: string | null;
  slug: string | null;
  avatar_url: string | null;
  job_title: string | null;
}

/**
 * Członkowie kręgu, których można wspomnieć. Bez sluga nie ma wzmianki (baza
 * rozpoznaje osobę po `@slug`), więc taka osoba jest pomijana. Przy pseudonimie
 * podpisem jest prawdziwa nazwa.
 */
export function memberMentionCandidates(
  memberIds: readonly string[],
  profiles: ReadonlyMap<string, MemberProfile> | undefined,
  nicknames: ReadonlyMap<string, string> | undefined,
): MentionCandidate[] {
  const out: MentionCandidate[] = [];
  for (const id of memberIds) {
    const profile = profiles?.get(id);
    if (!profile?.slug) continue;
    const nickname = nicknames?.get(id);
    const name = profile.display_name?.trim() || profile.slug;
    out.push({
      kind: "person",
      slug: profile.slug,
      name: nickname ?? name,
      avatarUrl: profile.avatar_url || null,
      logoUrl: null,
      website: null,
      subtitle: nickname ? name : profile.job_title || null,
      verified: false,
      ...(nickname ? { aliases: [name] } : {}),
    });
  }
  return out;
}

/** Slug (małymi literami, jak w bazie) -> nazwa pokazywana w dymku. */
export function mentionNameMap(
  candidates: readonly MentionCandidate[],
): ReadonlyMap<string, string> {
  return new Map(candidates.map((c) => [c.slug.toLowerCase(), c.name]));
}
