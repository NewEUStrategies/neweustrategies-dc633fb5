// Wiersze wątku i to, co stoi obok wiadomości: grupy, dni, zapytanie do eksperta
// oraz chwila dołączenia do kręgu.
import { describe, expect, it } from "vitest";
import {
  BASE_ISO,
  CHAT_IDS,
  chatMessage,
  conversationView,
  groupConversationView,
  isoOffset,
} from "@/test/chat/fixtures";
import { joinedLater, requestPlaces, threadRequests, type ThreadRequest } from "../threadContext";
import { threadRows } from "../threadRows";
import type { ExpertRequestRow } from "../useExpertRequests";

describe("threadRows", () => {
  const shape = (messages: Parameters<typeof threadRows>[0]) =>
    threadRows(messages).map(
      (row) =>
        `${row.newDay ? "dzień " : ""}${row.groupStart ? "[" : ""}${row.message.id}${row.groupEnd ? "]" : ""}`,
    );

  it("skleja kolejne wiadomości jednej osoby i rozdziela osoby", () => {
    expect(
      shape([
        chatMessage({ id: "a", created_at: isoOffset(0) }),
        chatMessage({ id: "b", created_at: isoOffset(1) }),
        chatMessage({ id: "c", created_at: isoOffset(2) }),
        chatMessage({ id: "d", created_at: isoOffset(2), sender_id: CHAT_IDS.me }),
      ]),
    ).toEqual(["dzień [a", "b", "c]", "[d]"]);
  });

  it("dłuższa przerwa i nowy dzień zaczynają nową grupę", () => {
    expect(
      shape([
        chatMessage({ id: "a", created_at: isoOffset(0) }),
        chatMessage({ id: "b", created_at: isoOffset(30) }),
        chatMessage({ id: "c", created_at: isoOffset(24 * 60) }),
      ]),
    ).toEqual(["dzień [a]", "[b]", "dzień [c]"]);
  });
});

describe("zapytania do eksperta w wątku", () => {
  const row = (id: string, respondedAt: string, conversation: string = CHAT_IDS.conversation) =>
    ({
      id,
      responded_at: respondedAt,
      updated_at: respondedAt,
      converted_conversation_id: conversation,
    }) as unknown as ExpertRequestRow;
  const ids = (requests: readonly ThreadRequest[] | undefined) => requests?.map((r) => r.row.id);

  it("bierze te, które otworzyły tę rozmowę, z obu skrzynek i od najstarszego", () => {
    const found = threadRequests(CHAT_IDS.conversation, {
      sent: [row("nowsze", isoOffset(10)), row("inne", isoOffset(1), CHAT_IDS.otherConversation)],
      received: [row("starsze", isoOffset(5))],
    });
    expect(found.map(({ row: { id }, box }) => [id, box])).toEqual([
      ["starsze", "received"],
      ["nowsze", "sent"],
    ]);
    expect(threadRequests(CHAT_IDS.conversation, { sent: undefined, received: [] })).toEqual([]);
  });

  it("stawia je przed pierwszą wiadomością po przyjęciu, a w pustym wątku na końcu", () => {
    const requests = threadRequests(CHAT_IDS.conversation, {
      sent: [row("r1", isoOffset(5)), row("r2", isoOffset(60))],
      received: [],
    });
    const messages = [
      chatMessage({ id: "przed", created_at: isoOffset(0) }),
      chatMessage({ id: "po", created_at: isoOffset(10) }),
    ];
    const places = requestPlaces(requests, messages, false);
    expect(ids(places.get("po"))).toEqual(["r1"]);
    expect(ids(places.get(null))).toEqual(["r2"]);
    expect(ids(requestPlaces(requests, [], false).get(null))).toEqual(["r1", "r2"]);
  });

  it("nie zgaduje miejsca, dopóki wcześniejsza historia nie jest wczytana", () => {
    const requests = threadRequests(CHAT_IDS.conversation, {
      sent: [row("r1", isoOffset(5))],
      received: [],
    });
    const messages = [chatMessage({ id: "po", created_at: isoOffset(10) })];
    expect(requestPlaces(requests, messages, true).size).toBe(0);
    expect(ids(requestPlaces(requests, messages, false).get("po"))).toEqual(["r1"]);
  });
});

describe("joinedLater", () => {
  const group = (joined: string, clearedBefore: string | null) =>
    groupConversationView({
      conversation: { created_at: BASE_ISO },
      me: { created_at: joined, cleared_before: clearedBefore },
    });

  it("rozpoznaje osobę dodaną do istniejącego kręgu", () => {
    expect(joinedLater(group(isoOffset(60), isoOffset(60)))).toBe(true);
  });

  it("milczy u założyciela, po własnym wyczyszczeniu historii i w rozmowie dwóch osób", () => {
    expect(joinedLater(group(BASE_ISO, BASE_ISO))).toBe(false);
    expect(joinedLater(group(isoOffset(60), null))).toBe(false);
    expect(joinedLater(group(isoOffset(60), isoOffset(500)))).toBe(false);
    expect(
      joinedLater(
        conversationView({ me: { created_at: isoOffset(60), cleared_before: isoOffset(60) } }),
      ),
    ).toBe(false);
  });
});
