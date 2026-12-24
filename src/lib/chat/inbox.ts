// Reguły listy rozmów wspólne dla strony /messages i szuflady doku: co pasuje
// do szukanej frazy i który z pustych stanów pokazać.
import { foldQuery } from "@/lib/search/fuzzy";
import { conversationDisplay, isGroupView } from "./display";
import type { NicknameIndex } from "./nicknames";
import type { ConversationView, PeerProfile } from "./types";

export type InboxFilter = "all" | "unread" | "circles";

export interface InboxNames {
  profiles: ReadonlyMap<string, PeerProfile> | undefined;
  nicknames: NicknameIndex | undefined;
  /** Nazwa kręgu bez tytułu - taka, jaką widać na liście. */
  circleName: string;
}

const words = (text: string): string[] =>
  foldQuery(text.toLowerCase()).split(/\s+/).filter(Boolean);

/** Rozmowa z nadanym pseudonimem daje się znaleźć także po prawdziwej nazwie. */
function searchableName(view: ConversationView, names: InboxNames): string {
  const nicknames = names.nicknames?.get(view.conversation.id);
  const shown = conversationDisplay(view, names.profiles, names.circleName, nicknames);
  const real = shown.peerId ? names.profiles?.get(shown.peerId)?.display_name : undefined;
  return words(`${shown.name} ${real ?? ""}`).join(" ");
}

/** Kolejność słów frazy nie ma znaczenia, znaki diakrytyczne też nie. */
export function searchConversations(
  views: readonly ConversationView[],
  phrase: string,
  names: InboxNames,
): ConversationView[] {
  const needles = words(phrase);
  if (needles.length === 0) return [...views];
  return views.filter((view) => {
    const name = searchableName(view, names);
    return needles.every((needle) => name.includes(needle));
  });
}

export function matchesInboxFilter(view: ConversationView, filter: InboxFilter): boolean {
  if (filter === "unread") return view.me.unread_count > 0;
  return filter === "all" || isGroupView(view);
}

export type InboxState = "loading" | "error" | "empty" | "noMatch" | "filterEmpty" | "list";

/**
 * Pusta skrzynka, brak trafień i pusty filtr to trzy różne zdania, a błąd
 * odczytu nie jest żadnym z nich. Nieudane odświeżenie zostawia na ekranie
 * poprzednią listę, więc błąd liczy się tylko bez danych.
 */
export function inboxState(input: {
  loaded: boolean;
  failed: boolean;
  phrase: string;
  /** Rozmowy pasujące do frazy, przed filtrem. */
  matching: number;
  shown: number;
}): InboxState {
  if (!input.loaded) return input.failed ? "error" : "loading";
  if (input.shown > 0) return "list";
  if (input.matching > 0) return "filterEmpty";
  return input.phrase.trim() === "" ? "empty" : "noMatch";
}
