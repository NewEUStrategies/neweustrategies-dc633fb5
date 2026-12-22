// Nazwy wzmianek poza oknem rozmowy: podgląd na liście i trafienia wyszukiwania.
// Wszystko z profili, które lista i tak już wczytała - żaden wiersz nie pyta bazy.
import { memberMentionCandidates, mentionNameMap } from "@/lib/mentions/memberCandidates";
import { isGroupView } from "./display";
import type { MentionNames } from "./messageMentions";
import type { ConversationView, PeerProfile } from "./types";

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
