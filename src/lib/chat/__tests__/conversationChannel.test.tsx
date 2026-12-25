// Otwarta rozmowa NA ŻYWO w chwilach, w których zdarzenie łatwo zgubić: trwa
// pobranie, połączenie wraca po przerwie, wątek otwiera się drugi raz.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  CHAT_IDS,
  conversationMember,
  conversationRow,
  conversationView,
  isoOffset,
  messageRow,
  ok,
  reactionRow,
  type RealtimeStub,
  type SupabaseFromStub,
  type SupabaseResult,
} from "@/test/chat/fixtures";
import type { ConversationMember, ConversationView, MessageRow } from "../types";

const h = vi.hoisted(() => ({
  auth: { uid: "" as string | null },
  members: [] as ConversationMember[],
  memberCalls: 0,
}));
const stubs = vi.hoisted(() => ({ from: null as unknown, realtime: null as unknown }));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.auth.uid ? { id: h.auth.uid } : null, tenantId: "tenant-alfa" }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({ default: { t: (key: string) => key } }));
vi.mock("@/integrations/supabase/client", async () => {
  const fixtures = await import("@/test/chat/fixtures");
  const from = fixtures.supabaseFromStub();
  const realtime = fixtures.realtimeStub();
  stubs.from = from;
  stubs.realtime = realtime;
  return {
    supabase: {
      from: from.from,
      channel: realtime.channel,
      removeChannel: realtime.removeChannel,
      rpc: async (_fn: string, args: { p_conversation_ids: string[] }): Promise<SupabaseResult> => {
        h.memberCalls += 1;
        return {
          data: args.p_conversation_ids.map((id) => ({
            conversation_id: id,
            members: h.members,
          })),
          error: null,
        };
      },
    },
  };
});

import { chatKeys } from "../keys";
import type { MessagesData } from "../messageCache";
import { useConversationChannel, useMessages, useReactions, useSendMessage } from "../useMessages";

const db = () => stubs.from as SupabaseFromStub;
const channel = () => (stubs.realtime as RealtimeStub).liveChannels("chat-conv-db:")[0];

const messagesKey = chatKeys.messages(CHAT_IDS.me, CHAT_IDS.conversation);
const listKey = chatKeys.conversations(CHAT_IDS.me);

let client: QueryClient;
let history: MessageRow[];
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const ids = () =>
  client.getQueryData<MessagesData>(messagesKey)?.pages.flatMap((p) => p.rows.map((m) => m.id));
const reads = (table: string) => db().chainsFor(table).length;

const message = (id: string, minutes: number, over: Partial<MessageRow> = {}) =>
  messageRow({ id, created_at: isoOffset(minutes), ...over });
const emitMessage = (eventType: "INSERT" | "UPDATE", row: MessageRow) =>
  channel()?.emitPostgres("messages", { eventType, new: { ...row } });

/** Otwiera wątek tak jak okno rozmowy i czeka, aż opadnie ruch po wejściu. */
async function openThread() {
  const rendered: Array<string[] | undefined> = [];
  const view = renderHook(
    () => {
      const messages = useMessages(CHAT_IDS.conversation, true);
      useReactions(CHAT_IDS.conversation, true);
      useConversationChannel(CHAT_IDS.conversation, true, () => {});
      rendered.push(messages.data?.pages.flatMap((page) => page.rows.map((m) => m.id)));
      return { messages, send: useSendMessage() };
    },
    { wrapper },
  );
  await pass(1000);
  return { ...view, rendered };
}

/** Następne pobranie historii: stan z tej chwili, odpowiedź dopiero na `answer`. */
function holdNextFetch(): { answer: () => Promise<void> } {
  let answer = () => {};
  const snapshot = ok([...history]);
  db().setResponse("messages", () => {
    db().setResponse("messages", () => ok([...history]));
    return new Promise<SupabaseResult>((resolve) => {
      answer = () => resolve(snapshot);
    });
  });
  return {
    answer: async () => {
      answer();
      await pass(10);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  h.auth.uid = CHAT_IDS.me;
  h.members = [];
  h.memberCalls = 0;
  localStorage.clear();
  db().reset();
  (stubs.realtime as RealtimeStub).reset();
  history = [message("m1", 1)];
  db().setResponse("messages", () => ok([...history]));
  db().setResponse("message_reactions", ok([]));
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

afterEach(async () => {
  await pass(1000);
  vi.useRealTimers();
});

describe("zdarzenie w trakcie pobierania historii", () => {
  it("nowa wiadomość zostaje na ekranie, choć pobranie jej nie zna", async () => {
    const { rendered } = await openThread();
    const held = holdNextFetch();
    act(() => void client.invalidateQueries({ queryKey: messagesKey }));
    await pass(10);
    act(() => emitMessage("INSERT", message("m2", 2)));
    await pass(10);
    expect(ids()).toEqual(["m2", "m1"]);

    const before = rendered.length;
    await held.answer();
    expect(ids()).toEqual(["m2", "m1"]);
    // Ani jednego renderu bez niej: inaczej dymek mrugnąłby i zagrał wejście drugi raz.
    expect(rendered.slice(before).every((rows) => rows?.includes("m2"))).toBe(true);
  });

  it("edycja i usunięcie też nie cofają się do stanu sprzed zdarzenia", async () => {
    await openThread();
    const held = holdNextFetch();
    act(() => void client.invalidateQueries({ queryKey: messagesKey }));
    await pass(10);
    act(() => emitMessage("UPDATE", message("m1", 1, { body: "po poprawce" })));
    await held.answer();
    expect(client.getQueryData<MessagesData>(messagesKey)?.pages[0]?.rows[0]?.body).toBe(
      "po poprawce",
    );
  });

  it("łatka z poprzedniego pobrania nie wraca przy następnym", async () => {
    await openThread();
    const held = holdNextFetch();
    act(() => void client.invalidateQueries({ queryKey: messagesKey }));
    await pass(10);
    act(() => emitMessage("UPDATE", message("m1", 1, { body: "pierwsza" })));
    await held.answer();
    history = [message("m1", 1, { body: "druga" })];
    await act(() => client.invalidateQueries({ queryKey: messagesKey }));
    expect(client.getQueryData<MessagesData>(messagesKey)?.pages[0]?.rows[0]?.body).toBe("druga");
  });
});

describe("powrót do rozmowy", () => {
  it("otwarta ponownie pokazuje to, co przyszło, gdy była zamknięta", async () => {
    const first = await openThread();
    first.unmount();
    history = [message("m2", 2), message("m1", 1)];
    await openThread();
    expect(ids()).toEqual(["m2", "m1"]);
  });

  it("po przerwie w połączeniu dociąga wiadomości, reakcje i listę", async () => {
    await openThread();
    client.setQueryData<ConversationView[]>(listKey, [conversationView()]);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const reactions = reads("message_reactions");
    history = [message("m2", 2), message("m1", 1)];
    act(() => channel()?.emitStatus("CHANNEL_ERROR"));
    await pass(1000);
    expect(ids()).toEqual(["m1"]);

    act(() => channel()?.emitStatus("SUBSCRIBED"));
    await pass(1000);
    expect(ids()).toEqual(["m2", "m1"]);
    expect(reads("message_reactions")).toBe(reactions + 1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: listKey });
  });
});

describe("znaczniki odczytu i reakcje", () => {
  it("odczyt rozmówcy dociera do otwartej rozmowy bez pobierania listy", async () => {
    await openThread();
    client.setQueryData<ConversationView[]>(listKey, [conversationView()]);
    h.members = [conversationMember({ last_read_at: isoOffset(5) })];
    const lists = reads("conversation_participants");
    act(
      () =>
        void channel()?.emitPostgres("conversations", {
          eventType: "UPDATE",
          new: conversationRow({ updated_at: isoOffset(5) }),
        }),
    );
    await pass(1000);
    expect(
      client.getQueryData<ConversationView[]>(listKey)?.[0]?.peers.map((p) => p.last_read_at),
    ).toEqual([isoOffset(5)]);
    expect(h.memberCalls).toBe(1);
    expect(reads("conversation_participants")).toBe(lists);
  });

  it("reakcja z czasu pobierania reakcji pobiera je jeszcze raz", async () => {
    await openThread();
    let answer = () => {};
    db().setResponse(
      "message_reactions",
      () => new Promise<SupabaseResult>((resolve) => (answer = () => resolve(ok([])))),
    );
    const key = chatKeys.reactions(CHAT_IDS.me, CHAT_IDS.conversation);
    act(() => void client.invalidateQueries({ queryKey: key }));
    await pass(10);
    const row = reactionRow({ id: "r1", message_id: "m1" });
    act(
      () =>
        void channel()?.emitPostgres("message_reactions", {
          eventType: "INSERT",
          new: { ...row },
        }),
    );
    db().setResponse("message_reactions", ok([row]));
    answer();
    await pass(1000);
    expect(client.getQueryData<ReadonlyMap<string, unknown[]>>(key)?.get("m1")).toHaveLength(1);
  });

  it("nowe zdjęcie odświeża panel plików, a tekst nie", async () => {
    await openThread();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const files = { queryKey: chatKeys.attachments(CHAT_IDS.me, CHAT_IDS.conversation) };
    act(() => emitMessage("INSERT", message("m2", 2)));
    expect(invalidate).not.toHaveBeenCalledWith(files);
    act(() => emitMessage("INSERT", message("m3", 3, { kind: "image" })));
    expect(invalidate).toHaveBeenCalledWith(files);
  });
});

describe("własna wiadomość", () => {
  it("przy spóźnionym zegarze urządzenia i tak staje na końcu wątku", async () => {
    vi.setSystemTime(new Date(isoOffset(-60)));
    const { result } = await openThread();
    db().setResponse("messages", () => new Promise<SupabaseResult>(() => {}));
    await act(async () => {
      result.current.send.mutate({
        id: "mine",
        conversationId: CHAT_IDS.conversation,
        kind: "text",
        body: "Cześć",
      });
      await vi.advanceTimersByTimeAsync(10);
    });
    const rows = client.getQueryData<MessagesData>(messagesKey)?.pages[0]?.rows ?? [];
    expect(rows.map((m) => m.id)).toEqual(["mine", "m1"]);
    expect(Date.parse(rows[0]!.created_at)).toBeGreaterThan(Date.parse(isoOffset(1)));
  });
});
