import { describe, expect, it } from "vitest";
import {
  CHAT_IDS,
  conversationView,
  groupConversationView,
  peerProfile,
  peerProfileMap,
} from "@/test/chat/fixtures";
import {
  inboxState,
  matchesInboxFilter,
  searchConversations,
  type InboxNames,
} from "@/lib/chat/inbox";

const direct = conversationView();
const circle = groupConversationView();
const names = (overrides: Partial<InboxNames> = {}): InboxNames => ({
  profiles: peerProfileMap([peerProfile({ display_name: "Łukasz Śliwiński" })]),
  nicknames: undefined,
  circleName: "Krąg",
  ...overrides,
});
const found = (phrase: string, overrides?: Partial<InboxNames>) =>
  searchConversations([direct, circle], phrase, names(overrides)).map(
    (view) => view.conversation.id,
  );

describe("szukanie rozmów", () => {
  it("pusta fraza i same spacje zostawiają całą listę", () => {
    expect(found("")).toEqual([CHAT_IDS.conversation, CHAT_IDS.group]);
    expect(found("   ")).toEqual([CHAT_IDS.conversation, CHAT_IDS.group]);
  });

  it("znaki diakrytyczne, wielkość liter i kolejność słów nie mają znaczenia", () => {
    for (const phrase of ["lukasz", "ŚLIW", "sliwinski luk"]) {
      expect(found(phrase)).toEqual([CHAT_IDS.conversation]);
    }
  });

  it("krąg znajduje się po tytule, a bez tytułu po nazwie z listy", () => {
    expect(found("energetyczny")).toEqual([CHAT_IDS.group]);
    const untitled = groupConversationView({ conversation: { title: null } });
    expect(searchConversations([untitled], "krąg", names())).toHaveLength(1);
  });

  it("pseudonim nie chowa prawdziwego nazwiska - pasuje jedno i drugie", () => {
    const nicknames = new Map([[CHAT_IDS.conversation, new Map([[CHAT_IDS.peer, "Szef"]])]]);
    expect(found("szef", { nicknames })).toEqual([CHAT_IDS.conversation]);
    expect(found("łukasz", { nicknames })).toEqual([CHAT_IDS.conversation]);
  });

  it("każde słowo frazy musi pasować", () => {
    expect(found("łukasz kowalski")).toEqual([]);
  });
});

describe("filtry listy", () => {
  it("nieprzeczytane i kręgi to niezależne pytania", () => {
    const unread = conversationView({ me: { unread_count: 1 } });
    const read = conversationView({ me: { unread_count: 0 } });
    expect(matchesInboxFilter(unread, "unread")).toBe(true);
    expect(matchesInboxFilter(read, "unread")).toBe(false);
    expect(matchesInboxFilter(circle, "circles")).toBe(true);
    expect(matchesInboxFilter(unread, "circles")).toBe(false);
    expect(matchesInboxFilter(read, "all")).toBe(true);
  });
});

describe("stan listy", () => {
  const base = { loaded: true, failed: false, phrase: "", matching: 0, shown: 0 };

  it("wczytywanie, błąd i pusta skrzynka to trzy różne stany", () => {
    expect(inboxState({ ...base, loaded: false })).toBe("loading");
    expect(inboxState({ ...base, loaded: false, failed: true })).toBe("error");
    expect(inboxState(base)).toBe("empty");
  });

  it("nieudane odświeżenie zostawia listę, którą już widać", () => {
    expect(inboxState({ ...base, failed: true, matching: 2, shown: 2 })).toBe("list");
  });

  it("brak trafień szukania różni się od pustego filtra", () => {
    expect(inboxState({ ...base, phrase: "xyz" })).toBe("noMatch");
    expect(inboxState({ ...base, phrase: "an", matching: 3 })).toBe("filterEmpty");
  });
});
