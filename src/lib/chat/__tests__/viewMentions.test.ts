// Kogo lista rozmów prosi o nazwę - jedno zapytanie na całą listę.
import { describe, expect, it } from "vitest";
import { listPeerIds, viewMentionNames } from "@/lib/chat/viewMentions";
import {
  CHAT_IDS,
  conversationView,
  groupConversationView,
  peerProfile,
  peerProfileMap,
} from "@/test/chat/fixtures";

describe("listPeerIds", () => {
  it("czytelnika dolicza tylko wtedy, gdy na liście jest krąg", () => {
    expect(listPeerIds([conversationView()], CHAT_IDS.me)).toEqual([CHAT_IDS.peer]);
    expect(listPeerIds([], CHAT_IDS.me)).toEqual([]);
    const ids = listPeerIds([conversationView(), groupConversationView()], CHAT_IDS.me);
    expect(ids).toContain(CHAT_IDS.me);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("viewMentionNames", () => {
  const profiles = peerProfileMap([peerProfile({ slug: "Anna-Nowak" })]);

  it("krąg: slug małymi literami, pseudonim wygrywa z nazwą", () => {
    const view = groupConversationView();
    expect(viewMentionNames(view, profiles, undefined, CHAT_IDS.me)?.get("anna-nowak")).toBe(
      "Anna Nowak",
    );
    const nicknames = new Map([[CHAT_IDS.peer, "Ania"]]);
    expect(viewMentionNames(view, profiles, nicknames, CHAT_IDS.me)?.get("anna-nowak")).toBe(
      "Ania",
    );
  });

  it("rozmowa dwóch osób nie ma wzmianek", () => {
    expect(viewMentionNames(conversationView(), profiles, undefined, CHAT_IDS.me)).toBeUndefined();
  });
});
