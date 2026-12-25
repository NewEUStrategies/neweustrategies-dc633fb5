// Lista rozmów NA ŻYWO, z prawdziwym hubem kanałów i serwerem w pamięci.
// Pytania, na które odpowiada ten plik: ile kosztuje jedna wiadomość w dużym
// kręgu, czy odznaka działa bez otwartej listy i czy zmiana z innej karty albo
// z czasu przerwy w połączeniu w ogóle dociera.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  CHAT_IDS,
  conversationMember,
  conversationRow,
  isoOffset,
  participantRow,
  type RealtimeStub,
  type SupabaseFromStub,
  type SupabaseResult,
} from "@/test/chat/fixtures";
import type {
  ConversationMember,
  ConversationRow,
  ConversationView,
  ParticipantRow,
} from "../types";

interface Server {
  mine: Array<ParticipantRow & { conversation: ConversationRow }>;
  members: ConversationMember[];
}

const h = vi.hoisted(() => ({
  auth: { uid: "" as string | null },
  /** Nazwy funkcji, których zapytanie NAPRAWDĘ poszło do serwera. */
  sent: [] as string[],
}));
const stubs = vi.hoisted(() => ({ from: null as unknown, realtime: null as unknown }));
let server: Server;

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.auth.uid ? { id: h.auth.uid } : null }),
}));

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
      // Leniwe jak w supabase-js: bez `then` zapytanie nie opuszcza przeglądarki.
      rpc: (fn: string, args?: { p_conversation_ids?: string[] }) => ({
        then: (resolve: (result: SupabaseResult) => unknown, reject?: (e: unknown) => unknown) => {
          h.sent.push(fn);
          const data =
            fn === "my_conversation_members"
              ? args?.p_conversation_ids?.map((id) => ({
                  conversation_id: id,
                  members: [conversationMember({ user_id: CHAT_IDS.me }), ...server.members],
                }))
              : null;
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      }),
    },
  };
});

import { chatKeys } from "../keys";
import { useChatListRealtime, useChatUnreadTotal } from "../useConversations";

const db = () => stubs.from as SupabaseFromStub;
const rt = () => stubs.realtime as RealtimeStub;

const listFetches = () => db().chainsFor("conversation_participants").length;
const memberFetches = () => h.sent.filter((fn) => fn === "my_conversation_members").length;
const deliveries = () => h.sent.filter((fn) => fn === "mark_conversations_delivered").length;

const ownChannel = () => rt().liveChannels("hub:public|conversation_participants|*")[0];
const removedChannel = () => rt().liveChannels("hub:public|conversation_participants|DELETE")[0];
const receiptsChannel = () => rt().liveChannels("hub:public|conversations|UPDATE")[0];

/** Czas i mikrozadania: pobranie kończy się dopiero po kilku krokach obietnic. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function serverRow(
  conversation: Partial<ConversationRow> = {},
  me: Partial<ParticipantRow> = {},
): Server["mine"][number] {
  const row = conversationRow(conversation);
  return { ...participantRow({ conversation_id: row.id, ...me }), conversation: row };
}

/** Serwer przyjmuje wiadomość: najpierw stan w bazie, potem zdarzenie. */
function receive(minutes: number, unread: number): void {
  const row = server.mine[0]!;
  row.unread_count = unread;
  row.updated_at = isoOffset(minutes);
  row.conversation = {
    ...row.conversation,
    last_message_at: isoOffset(minutes),
    updated_at: isoOffset(minutes),
  };
  emitOwn();
}

function emitOwn(): void {
  const { conversation: _conversation, ...row } = server.mine[0]!;
  ownChannel()?.emitPostgres("conversation_participants", { eventType: "UPDATE", new: { ...row } });
}

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const views = () =>
  client.getQueryData<ConversationView[]>(chatKeys.conversations(CHAT_IDS.me)) ?? [];

/** Dok: hook odświeżania i odznaka, bez otwartej szuflady z listą. */
async function mountDock() {
  const view = renderHook(
    () => {
      useChatListRealtime();
      return useChatUnreadTotal();
    },
    { wrapper },
  );
  await pass(1000);
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  h.auth.uid = CHAT_IDS.me;
  h.sent.length = 0;
  db().reset();
  rt().reset();
  server = { mine: [serverRow()], members: [conversationMember()] };
  db().setResponse("conversation_participants", () => ({
    data: structuredClone(server.mine),
    error: null,
  }));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
  await pass(1000);
  vi.useRealTimers();
});

describe("useChatListRealtime - nowa wiadomość", () => {
  it("odznaka rośnie bez otwartej listy", async () => {
    const { result } = await mountDock();
    expect(result.current).toBe(0);
    act(() => receive(1, 1));
    await pass(50);
    expect(result.current).toBe(1);
  });

  it("jedna wiadomość to jedno pobranie listy, także przy dwóch montażach hooka", async () => {
    renderHook(() => useChatListRealtime(), { wrapper });
    await mountDock();
    const before = listFetches();
    act(() => receive(1, 1));
    await pass(3000);
    expect(listFetches() - before).toBe(1);
  });

  it("seria wiadomości: pierwsza od razu, reszta jednym pobraniem po przerwie", async () => {
    const { result } = await mountDock();
    const before = listFetches();
    act(() => receive(1, 1));
    await pass(10);
    expect(listFetches() - before).toBe(1);
    for (let i = 2; i <= 20; i += 1) act(() => receive(i, i));
    await pass(3000);
    expect(listFetches() - before).toBe(2);
    expect(result.current).toBe(20);
  });

  it("potwierdzenie dostarczenia naprawdę wychodzi i nie pobiera listy drugi raz", async () => {
    await mountDock();
    expect(deliveries()).toBe(1);
    act(() => receive(1, 1));
    await pass(900);
    expect(deliveries()).toBe(2);

    const before = listFetches();
    server.mine[0]!.last_delivered_at = isoOffset(1);
    server.mine[0]!.updated_at = isoOffset(2);
    act(() => emitOwn());
    await pass(3000);
    expect(listFetches()).toBe(before);
    expect(views()[0]?.me.last_delivered_at).toBe(isoOffset(1));
    // Echo potwierdzenia nie wywołuje następnego potwierdzenia.
    expect(deliveries()).toBe(2);
  });

  it("zmiana nazwy kręgu (sam znacznik czasu) odświeża listę", async () => {
    await mountDock();
    server.mine[0]!.conversation.title = "Nowa nazwa";
    server.mine[0]!.updated_at = isoOffset(3);
    act(() => emitOwn());
    await pass(50);
    expect(views()[0]?.conversation.title).toBe("Nowa nazwa");
  });
});

describe("useChatListRealtime - znaczniki odczytu", () => {
  beforeEach(() => {
    server.mine = [serverRow({ last_message_sender: CHAT_IDS.me, last_message_at: isoOffset(1) })];
  });

  const bump = (minutes: number, sender: string) =>
    receiptsChannel()?.emitPostgres("conversations", {
      eventType: "UPDATE",
      new: {
        id: CHAT_IDS.conversation,
        last_message_sender: sender,
        updated_at: isoOffset(minutes),
      },
    });

  it("50 osób czyta moją wiadomość: jeden odczyt członków, zero pobrań listy", async () => {
    await mountDock();
    const lists = listFetches();
    const members = memberFetches();
    server.members = [conversationMember({ last_read_at: isoOffset(5) })];
    act(() => {
      for (let i = 0; i < 50; i += 1) bump(5, CHAT_IDS.me);
    });
    await pass(3000);
    expect(listFetches()).toBe(lists);
    expect(memberFetches() - members).toBe(1);
    expect(views()[0]?.peers[0]?.last_read_at).toBe(isoOffset(5));
  });

  it("cudza ostatnia wiadomość nie ma ptaszków, więc nie kosztuje odczytu", async () => {
    await mountDock();
    const members = memberFetches();
    act(() => bump(5, CHAT_IDS.peer));
    await pass(3000);
    expect(memberFetches()).toBe(members);
  });
});

describe("useChatListRealtime - wyjście z kręgu i przerwa w połączeniu", () => {
  it("usunięcie mojego wiersza zdejmuje rozmowę z listy, cudze nic nie robi", async () => {
    await mountDock();
    const mine = server.mine[0]!.id;
    const before = listFetches();
    const removed = (id: string) =>
      removedChannel()?.emitPostgres("conversation_participants", {
        eventType: "DELETE",
        old: { id },
      });

    act(() => removed("cudzy-wiersz"));
    await pass(1000);
    expect(listFetches()).toBe(before);

    server.mine = [];
    act(() => removed(mine));
    await pass(50);
    expect(views()).toEqual([]);
  });

  it("pierwsze połączenie kanału dociąga to, co przyszło po wczytaniu listy", async () => {
    const { result } = await mountDock();
    server.mine[0]!.unread_count = 3;
    act(() => ownChannel()?.emitStatus("SUBSCRIBED"));
    await pass(50);
    expect(result.current).toBe(3);
  });

  it("po powrocie kanału dociąga to, co przyszło w trakcie przerwy", async () => {
    const { result } = await mountDock();
    act(() => ownChannel()?.emitStatus("CHANNEL_ERROR"));
    server.mine[0]!.unread_count = 7;
    await pass(1000);
    expect(result.current).toBe(0);
    act(() => ownChannel()?.emitStatus("SUBSCRIBED"));
    await pass(50);
    expect(result.current).toBe(7);
  });

  it("zwalnia wszystkie kanały przy odmontowaniu", async () => {
    const { unmount } = await mountDock();
    expect(rt().liveChannels()).toHaveLength(3);
    unmount();
    expect(rt().liveChannels()).toHaveLength(0);
  });

  it("bez sesji i przy wyłączonym czacie niczego nie subskrybuje", async () => {
    renderHook(() => useChatListRealtime(false), { wrapper });
    h.auth.uid = null;
    renderHook(() => useChatListRealtime(), { wrapper });
    await pass(1000);
    expect(rt().channels).toHaveLength(0);
    expect(h.sent).toEqual([]);
  });
});
