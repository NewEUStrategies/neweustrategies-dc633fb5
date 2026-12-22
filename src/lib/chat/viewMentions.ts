// Nazwy wzmianek poza oknem rozmowy: podgląd na liście i trafienia wyszukiwania.
// Wszystko z profili, które lista i tak już wczytała - żaden wiersz nie pyta bazy.
import type { MentionCandidate } from "@/lib/mentions/memberCandidates";
import { isGroupView } from "./display";
import type { MentionNames } from "./messageMentions";
import type { ConversationView, PeerProfile } from "./types";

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

/**
 * Osoby do nazwania na liście rozmów. Przy kręgach także czytelnik: w podglądzie
 * najczęściej wspomniany jest właśnie on.
 */
export function listPeerIds(views: readonly ConversationView[], myUserId: string): string[] {
  const ids = new Set(views.flatMap((view) => view.peers.map((peer) => peer.user_id)));
  if (views.some(isGroupView)) ids.add(myUserId);
  return [...ids];
}

/** Slug -> nazwa członka; `undefined` w rozmowie dwóch osób, bo wzmianek tam nie ma. */
export function viewMentionNames(
  view: ConversationView,
  profiles: ReadonlyMap<string, PeerProfile> | undefined,
  nicknames: ReadonlyMap<string, string> | undefined,
  myUserId: string,
): MentionNames | undefined {
  if (!isGroupView(view)) return undefined;
  const ids = [...view.peers.map((peer) => peer.user_id), myUserId];
  return mentionNameMap(memberMentionCandidates(ids, profiles, nicknames));
}
