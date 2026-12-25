// Droga z wątku klubu do czatu: „Wyślij w wiadomości” i „Utwórz krąg roboczy”.
//
// CO JEST PRZEDMIOTEM DOWODU:
//   - PRYWATNOŚĆ: z miejsca zamkniętego (albo nieznanego) wychodzi sam odnośnik,
//     tytuł nie trafia ani do wiadomości, ani do nazwy kręgu, a nic w oknach
//     nie podpowiada, kto w wątku pisał - osoby wybiera wyłącznie użytkownik,
//   - JEDNA wiadomość tekstowa na jedno wysłanie, także przy podwójnym kliku,
//   - WERDYKTY SERWERA: blokada brzmi tak samo jak niedostępność, bramka
//     eksperta milczy toastem, a limit tempa mówi raz,
//   - PO NIEUDANEJ WYSYŁCE odnośnik zostaje jako szkic i nie zjada tekstu,
//     który użytkownik już tam miał.
//
// Atrapą jest klient Supabase, nie hooki czatu: dopiero tu widać, co naprawdę
// wychodzi z przeglądarki.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RecordedChain, SupabaseResult } from "@/test/supabase/chain";
import type { ClubThreadChatActionsProps } from "../molecules/ClubThreadChatActions";

const h = vi.hoisted(() => ({
  rpc: null as ReturnType<typeof import("@/test/supabase/rpc").supabaseRpcStub> | null,
  from: null as ReturnType<typeof import("@/test/supabase/chain").supabaseFromStub> | null,
  user: { id: "user-me" } as { id: string } | null,
  chatEnabled: true,
  groups: [] as { id: string; visibility: string }[] | undefined,
  groupsClubId: null as string | null,
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, args?: Record<string, unknown>) => h.rpc?.rpc(name, args),
    from: (table: string) => h.from?.from(table),
  },
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.user, tenantId: "tenant-alfa" }),
}));
vi.mock("@/lib/community/useCommunityModules", () => ({
  useCommunityModules: () => ({ chat_enabled: h.chatEnabled }),
}));
vi.mock("@/lib/clubs/useClubs", () => ({
  useClubGroups: (clubId: string) => {
    h.groupsClubId = clubId;
    return { data: h.groups };
  },
}));
vi.mock("@/lib/chat/presence", () => ({ useOnlineUsers: () => new Set<string>() }));
vi.mock("sonner", () => ({ toast: { error: h.toastError, success: h.toastSuccess } }));

import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { clubPl } from "@/lib/i18n-club";
import { directMessagePl } from "@/lib/i18n-direct-message";
import { expertRequestPl } from "@/lib/i18n-expert-request";
import { onOpenChatWindow } from "@/lib/chat/chatDockBus";
import { __resetDraftsForTests, getDraft, setDraft } from "@/lib/chat/drafts";
import { subscribeExpertRequestDialog } from "@/lib/chat/expertRequestDialogBus";
import { chatKeys } from "@/lib/chat/keys";
import type { ConversationView } from "@/lib/chat/types";
import {
  chatContactHit,
  conversationView,
  groupConversationView,
  messageRow,
  ok,
  conversationMember,
  peerProfile,
} from "@/test/chat/fixtures";
import { supabaseFromStub } from "@/test/supabase/chain";
import { supabaseRpcStub } from "@/test/supabase/rpc";
import { ClubThreadChatActions } from "../molecules/ClubThreadChatActions";

const share = chatPl.chat.threadShare;
const startRefusal = directMessagePl.directMessage.refusal;
const SEND = clubPl.club.chatBridge.send;
const CIRCLE = clubPl.club.chatBridge.circle;
const ME = "user-me";
const TITLE = "Ceny energii w pakiecie zimowym";
const LINK = `${window.location.origin}/club/klub-energetyczny/t/ceny-energii`;

const ANNA = peerProfile({ id: "user-anna", display_name: "Anna Rozmówczyni" });
const EWA = peerProfile({ id: "user-ewa", display_name: "Ewa Archiwalna" });
const ZOFIA = chatContactHit({ id: "user-zofia", display_name: "Zofia Kontakt" });

/** Odmowa w kształcie, w jakim oddaje ją klient Supabase: obiekt, nie `Error`. */
function refusal(message: string): SupabaseResult<null> {
  return { data: null, error: { name: "", message, code: "P0001" } };
}

function direct(id: string, peerId: string, archived = false): ConversationView {
  return conversationView({
    conversation: { id, direct_key: `tenant-alfa:${ME}:${peerId}` },
    me: { archived_at: archived ? "2026-08-18T10:00:00.000Z" : null },
    peers: [conversationMember({ user_id: peerId })],
  });
}

function rpc() {
  if (h.rpc === null) throw new Error("test: brak atrapy RPC");
  return h.rpc;
}
function db() {
  if (h.from === null) throw new Error("test: brak atrapy tabel");
  return h.from;
}

/** Wiersze `insert` do `messages`, w kolejności wysłania. */
function sentMessages(): Record<string, unknown>[] {
  return db()
    .chainsFor("messages")
    .filter((chain) => chain.has("insert"))
    .map((chain) => ({ ...(chain.argsOf("insert")?.[0] as object) }));
}

function setMessages(
  responder: (chain: RecordedChain) => SupabaseResult | Promise<SupabaseResult>,
) {
  db().setResponse("messages", responder);
}

let client: QueryClient;
let opened: string[];
let stopListening: () => void;

function renderActions(overrides: Partial<ClubThreadChatActionsProps> = {}) {
  const props: ClubThreadChatActionsProps = {
    clubId: "club-1",
    clubSlug: "klub-energetyczny",
    clubVisibility: "public",
    groupId: null,
    threadSlug: "ceny-energii",
    threadTitle: TITLE,
    threadStatus: "open",
    attributionMode: "named",
    ...overrides,
  };
  return render(
    <QueryClientProvider client={client}>
      <ClubThreadChatActions {...props} />
    </QueryClientProvider>,
  );
}

async function openShare(overrides: Partial<ClubThreadChatActionsProps> = {}) {
  const view = renderActions(overrides);
  fireEvent.click(screen.getByRole("button", { name: SEND }));
  await screen.findByText("Zofia Kontakt", {}, { timeout: 5000 });
  return view;
}

function preview(): string {
  return screen.getByTestId("club-thread-share-preview").textContent ?? "";
}

function searchField(): HTMLElement {
  return screen.getByLabelText(share.searchPlaceholder);
}

beforeEach(() => {
  h.rpc = supabaseRpcStub();
  h.from = supabaseFromStub();
  h.user = { id: ME };
  h.chatEnabled = true;
  h.groups = [
    { id: "g-members", visibility: "members" },
    { id: "g-private", visibility: "private" },
  ];
  h.toastError.mockReset();
  h.toastSuccess.mockReset();
  rpc().setData("search_chat_contacts", [ZOFIA]);
  rpc().setData("get_chat_peers", [ANNA, EWA]);
  rpc().setData("get_or_create_direct_conversation", "conv-zofia");
  rpc().setData("create_group_conversation", "conv-krag");
  rpc().setData("my_chat_access", {
    module_enabled: true,
    can_start: true,
    can_reach_gated: true,
  });
  setMessages(() => ok(messageRow({ id: "msg-nowa", sender_id: ME })));
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  client.setQueryData(chatKeys.conversations(ME), [
    direct("conv-anna", ANNA.id),
    groupConversationView({ conversation: { id: "conv-grupa", title: "Krąg budżetowy" } }),
    direct("conv-ewa", EWA.id, true),
  ]);
  opened = [];
  stopListening = onOpenChatWindow((request) => opened.push(request.conversationId));
  localStorage.clear();
  __resetDraftsForTests();
});

afterEach(() => {
  stopListening();
  cleanup();
  document.body.innerHTML = "";
});

describe("kiedy akcje są widoczne", () => {
  it("zalogowany widzi obie, a okna i ich zapytania nie ruszają przed kliknięciem", () => {
    renderActions();
    for (const name of [SEND, CIRCLE]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-haspopup", "dialog");
      // Podpis widoczny bez najeżdżania - na telefonie najechania nie ma.
      expect(screen.getByText(name).className).not.toContain("sr-only");
    }
    expect(h.groupsClubId).toBe("club-1");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rpc().calls).toHaveLength(0);
    expect(db().chains).toHaveLength(0);
  });

  it.each([
    ["gość", () => (h.user = null)],
    ["czat wyłączony w ustawieniach", () => (h.chatEnabled = false)],
  ])("%s nie widzi żadnej", (_name, arrange) => {
    arrange();
    const { container } = renderActions();
    expect(container).toBeEmptyDOMElement();
  });

  it.each(["pending", "hidden", "deleted"])(
    "wątku w stanie `%s` się nie wysyła",
    (threadStatus) => {
      const { container } = renderActions({ threadStatus });
      expect(container).toBeEmptyDOMElement();
    },
  );
});

describe("wysłanie wątku do istniejącej rozmowy", () => {
  it("wychodzi JEDNA zwykła wiadomość tekstowa - dokładnie ta z podglądu", async () => {
    await openShare();
    const body = preview();
    expect(body).toBe(`${TITLE}\n${LINK}`);

    fireEvent.click(screen.getByRole("button", { name: /Anna Rozmówczyni/ }));
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledTimes(1));

    const sent = sentMessages();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      conversation_id: "conv-anna",
      kind: "text",
      body,
      forwarded: false,
      reply_to_id: null,
      attachment_path: null,
    });
    expect(rpc().callsFor("get_or_create_direct_conversation")).toHaveLength(0);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("potwierdzenie daje przejście do rozmowy, ale samo jej nie otwiera", async () => {
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: /Krąg budżetowy/ }));
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledTimes(1));
    expect(opened).toEqual([]);

    const [message, options] = h.toastSuccess.mock.calls[0];
    expect(message).toBe(share.sent);
    expect(options.action.label).toBe(share.openConversation);
    options.action.onClick();
    expect(opened).toEqual(["conv-grupa"]);
  });

  it("podwójny klik wysyła raz", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    setMessages(async () => {
      await gate;
      return ok(messageRow({ sender_id: ME }));
    });
    await openShare();
    const row = screen.getByRole("button", { name: /Anna Rozmówczyni/ });
    fireEvent.click(row);
    fireEvent.click(row);
    fireEvent.click(screen.getByRole("button", { name: /Krąg budżetowy/ }));
    await waitFor(() => expect(sentMessages()).toHaveLength(1));
    release();
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledTimes(1));
    expect(sentMessages()).toHaveLength(1);
  });

  it("historia rozmowy zostaje unieważniona - inaczej okno pokazałoby samą nową wiadomość", async () => {
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: /Anna Rozmówczyni/ }));
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: chatKeys.messages(ME, "conv-anna") }),
    );
  });
});

describe("lista odbiorców", () => {
  it("zarchiwizowanej rozmowy nie ma, a osoba z listy rozmów nie powtarza się niżej", async () => {
    rpc().setData("search_chat_contacts", [
      chatContactHit({ id: ANNA.id, display_name: ANNA.display_name }),
      ZOFIA,
    ]);
    await openShare();
    await screen.findByText("Anna Rozmówczyni");
    expect(screen.queryByText("Ewa Archiwalna")).toBeNull();
    expect(screen.getAllByText("Anna Rozmówczyni")).toHaveLength(1);
  });

  it("jedno pole zawęża rozmowy od razu, a osoby pyta serwer przyciętą frazą", async () => {
    await openShare();
    await screen.findByText("Anna Rozmówczyni");
    fireEvent.change(searchField(), { target: { value: "  budż " } });
    expect(screen.queryByText("Anna Rozmówczyni")).toBeNull();
    expect(screen.getByText("Krąg budżetowy")).toBeInTheDocument();
    await waitFor(() =>
      expect(rpc().lastCall("search_chat_contacts")?.args).toEqual({
        p_query: "budż",
        p_limit: 30,
      }),
    );
  });

  it("brak trafień i pusta sieć to dwa różne zdania", async () => {
    client.setQueryData(chatKeys.conversations(ME), []);
    rpc().setData("search_chat_contacts", []);
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: SEND }));
    expect(await screen.findByText(share.empty, {}, { timeout: 5000 })).toBeInTheDocument();
    fireEvent.change(searchField(), { target: { value: "nikt" } });
    expect(await screen.findByText(share.noMatches)).toBeInTheDocument();
  });

  it("awaria listy osób nie zabiera rozmów i daje ponowienie", async () => {
    rpc().setError("search_chat_contacts", "Failed to fetch");
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: SEND }));
    expect(await screen.findByText(share.loadError, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText("Krąg budżetowy")).toBeInTheDocument();
    rpc().setData("search_chat_contacts", [ZOFIA]);
    db().setResponse("conversation_participants", ok([]));
    fireEvent.click(screen.getByRole("button", { name: clubPl.club.error.retry }));
    expect(await screen.findByText("Zofia Kontakt")).toBeInTheDocument();
  });

  it("rozmowa bez znanej nazwy nie staje na liście - „...” to wysyłka w ciemno", async () => {
    rpc().setData("get_chat_peers", [EWA]);
    await openShare();
    expect(screen.getByText("Krąg budżetowy")).toBeInTheDocument();
    expect(screen.queryByText("...")).toBeNull();
    // Kręgi, kontakty i nic więcej: nieopisanej rozmowy z Anną nie da się wybrać.
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("duże kręgi nie zabierają nazw rozmowom: baza pyta o najwyżej 200 osób naraz", async () => {
    // Tak zachowuje się RPC: ponad 200 identyfikatorów to pusta odpowiedź.
    rpc().setResponse("get_chat_peers", (call) => {
      const ids = call.arg("p_user_ids");
      return ok(Array.isArray(ids) && ids.length > 200 ? [] : [ANNA]);
    });
    client.setQueryData(chatKeys.conversations(ME), [
      direct("conv-anna", ANNA.id),
      groupConversationView({
        conversation: { id: "conv-duzy", title: "Duży krąg" },
        peers: Array.from({ length: 250 }, (_, i) => conversationMember({ user_id: `user-${i}` })),
      }),
    ]);
    await openShare();
    expect(screen.getByText("Anna Rozmówczyni")).toBeInTheDocument();
    expect(rpc().lastCall("get_chat_peers")?.arg("p_user_ids")).toEqual([ANNA.id]);
  });

  it("lista staje w komplecie: osoby nie wyprzedzają rozmów, które dopiero dostają nazwy", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    rpc().setResponse("get_chat_peers", async () => {
      await gate;
      return ok([ANNA]);
    });
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: SEND }));
    await waitFor(() => expect(rpc().callsFor("search_chat_contacts")).toHaveLength(1), {
      timeout: 5000,
    });
    await waitFor(() => expect(client.isFetching({ queryKey: ["chat", "people"] })).toBe(0));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    release();
    await screen.findByText("Anna Rozmówczyni");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("awaria nazw: rozmowy z osobami znikają, a ponowienie je przywraca", async () => {
    rpc().setError("get_chat_peers", "Failed to fetch");
    await openShare();
    expect(screen.getByText(share.loadError)).toBeInTheDocument();
    expect(screen.queryByText("...")).toBeNull();
    rpc().setData("get_chat_peers", [ANNA]);
    fireEvent.click(screen.getByRole("button", { name: clubPl.club.error.retry }));
    expect(await screen.findByText("Anna Rozmówczyni")).toBeInTheDocument();
    expect(screen.queryByText(share.loadError)).toBeNull();
  });

  it("ponowne otwarcie zaczyna od pustego pola", async () => {
    await openShare();
    fireEvent.change(searchField(), { target: { value: "budż" } });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: SEND }));
    await screen.findByRole("dialog");
    expect(searchField()).toHaveValue("");
  });
});

describe("wysłanie do osoby bez rozmowy", () => {
  it("najpierw otwiera rozmowę, potem wysyła do niej", async () => {
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: /Zofia Kontakt/ }));
    await waitFor(() => expect(sentMessages()).toHaveLength(1));
    expect(rpc().lastCall("get_or_create_direct_conversation")?.args).toEqual({
      p_peer_id: ZOFIA.id,
    });
    expect(sentMessages()[0]).toMatchObject({ conversation_id: "conv-zofia" });
  });

  it("bramka eksperta: okno schodzi z drogi, żadnego toastu, żadnej wiadomości", async () => {
    rpc().setResponse("get_or_create_direct_conversation", refusal("chat: expert requires inmail"));
    const requested: unknown[] = [];
    const stop = subscribeExpertRequestDialog((prefill) => {
      if (prefill) requested.push(prefill);
    });
    try {
      await openShare();
      fireEvent.click(screen.getByRole("button", { name: /Zofia Kontakt/ }));
      await waitFor(() => expect(requested).toHaveLength(1));
      expect(requested[0]).toMatchObject({ recipientId: ZOFIA.id, recipientName: "Zofia Kontakt" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(h.toastError).not.toHaveBeenCalled();
      expect(sentMessages()).toHaveLength(0);
    } finally {
      stop();
    }
  });

  it("próg planu: zachęta z przejściem do cennika", async () => {
    rpc().setResponse("get_or_create_direct_conversation", refusal("chat: tier disabled"));
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: /Zofia Kontakt/ }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    const gate = expertRequestPl.expertRequest.chatGate;
    expect(h.toastError.mock.calls[0][0]).toBe(gate.tierDisabledToast);
    const options = h.toastError.mock.calls[0][1];
    expect(options.action.label).toBe(gate.openPricing);
    // Okno wyboru zostaje otwarte, a modal gasi klik poza sobą.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(options.className).toContain("pointer-events-auto");
    expect(sentMessages()).toHaveLength(0);
  });

  it.each([
    ["chat: recipient is not in your network", startRefusal.notInNetwork],
    ["chat: module disabled", startRefusal.moduleDisabled],
    ["Failed to fetch", startRefusal.generic],
  ])("„%s” ma własne zdanie, a okno zostaje do wyboru kogoś innego", async (text, shown) => {
    rpc().setResponse("get_or_create_direct_conversation", refusal(text));
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: /Zofia Kontakt/ }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(shown));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(sentMessages()).toHaveLength(0);
  });
});

describe("odmowa i awaria wysyłki", () => {
  it.each(["chat: blocked", "chat: recipient unavailable"])(
    "„%s” brzmi tak samo - komunikat nie zdradza blokady - i nie zostawia szkicu",
    async (text) => {
      setMessages(() => refusal(text));
      await openShare();
      fireEvent.click(screen.getByRole("button", { name: /Anna Rozmówczyni/ }));
      await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
      expect(h.toastError).toHaveBeenCalledWith(chatPl.chat.recipientUnavailable);
      expect(getDraft(ME, "conv-anna")).toBe("");
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    },
  );

  it("odmowa w kręgu mówi raz, a fokus zostaje na wybranym wierszu", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    setMessages(async () => {
      await gate;
      return refusal("chat: module disabled");
    });
    await openShare();
    const row = screen.getByRole("button", { name: /Krąg budżetowy/ });
    row.focus();
    fireEvent.click(row);
    // `disabled` gubi fokus, więc wiersz w trakcie wysyłki jest tylko ogłoszony
    // jako niedostępny.
    await waitFor(() => expect(row).toHaveAttribute("aria-disabled", "true"));
    expect(row).toBeEnabled();
    release();
    await waitFor(() => expect(h.toastError.mock.calls).toEqual([[chatPl.chat.moduleDisabled]]));
    await waitFor(() => expect(row).toHaveAttribute("aria-disabled", "false"));
    expect(row).toHaveFocus();
  });

  it("limit tempa mówi RAZ, zostawia okno i szkic", async () => {
    setMessages(() => refusal("chat: rate limited"));
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: /Anna Rozmówczyni/ }));
    await waitFor(() => expect(getDraft(ME, "conv-anna")).toBe(`${TITLE}\n${LINK}`));
    expect(h.toastError.mock.calls.map(([message]) => message)).toEqual([chatPl.chat.rateLimited]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Udana druga próba zabiera szkic - inaczej ktoś wyśle go jeszcze raz.
    setMessages(() => ok(messageRow({ sender_id: ME })));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Anna Rozmówczyni/ })).toHaveAttribute(
        "aria-disabled",
        "false",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /Anna Rozmówczyni/ }));
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledTimes(1));
    expect(getDraft(ME, "conv-anna")).toBe("");
  });

  it("awaria DOPISUJE odnośnik do szkicu, nie zjadając napisanego tekstu", async () => {
    setDraft(ME, "conv-anna", "Zaczęta myśl");
    setMessages(() => refusal("Failed to fetch"));
    await openShare();
    fireEvent.click(screen.getByRole("button", { name: /Anna Rozmówczyni/ }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledTimes(1));
    expect(getDraft(ME, "conv-anna")).toBe(`Zaczęta myśl\n${TITLE}\n${LINK}`);
    const [message, options] = h.toastError.mock.calls[0];
    expect(message).toBe(share.sendError);
    options.action.onClick();
    expect(opened).toEqual(["conv-anna"]);
  });
});

describe("prywatność miejsca zamkniętego", () => {
  it.each([
    ["klub prywatny", { clubVisibility: "private" }],
    ["dział prywatny w klubie jawnym", { groupId: "g-private" }],
    [
      "dział „dla zalogowanych” w klubie tajnym",
      { clubVisibility: "secret", groupId: "g-members" },
    ],
    ["dział, którego czytelnik nie zna", { groupId: "g-nieznany" }],
  ])("%s: wychodzi sam odnośnik i okno mówi to wprost", async (_name, overrides) => {
    await openShare(overrides);
    expect(preview()).toBe(LINK);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(share.descriptionClosed)).toBeInTheDocument();
    expect(dialog.getByText(share.closedNotice)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).not.toHaveTextContent(TITLE);
    // Fokus staje od razu w polu, więc ostrzeżenie musi być jego opisem.
    expect(searchField()).toHaveAccessibleDescription(share.closedNotice);

    fireEvent.click(screen.getByRole("button", { name: /Anna Rozmówczyni/ }));
    await waitFor(() => expect(sentMessages()).toHaveLength(1));
    expect(sentMessages()[0].body).toBe(LINK);
  });

  it("miejsce otwarte nie straszy ostrzeżeniem", async () => {
    await openShare({ groupId: "g-members" });
    expect(preview()).toBe(`${TITLE}\n${LINK}`);
    expect(screen.queryByText(share.closedNotice)).toBeNull();
    expect(searchField()).not.toHaveAttribute("aria-describedby");
  });
});

describe("krąg roboczy z wątku", () => {
  async function openCircle(overrides: Partial<ClubThreadChatActionsProps> = {}) {
    renderActions(overrides);
    fireEvent.click(screen.getByRole("button", { name: CIRCLE }));
    return screen.findByRole("checkbox", { name: /Zofia Kontakt/ }, { timeout: 5000 });
  }
  const titleField = () => screen.getByLabelText(chatPl.chat.group.titleLabel);
  const create = () => screen.getByRole("button", { name: chatPl.chat.group.create });

  it("nazwa z tytułu wątku, nikt nie wybrany, żadnego pytania o uczestników", async () => {
    const candidate = await openCircle();
    expect(titleField()).toHaveValue(TITLE);
    expect(candidate).not.toBeChecked();
    expect(create()).toBeDisabled();
    // Odnośnik wychodzi bez podglądu, więc okno zapowiada go przed utworzeniem kręgu.
    expect(titleField()).toHaveAccessibleDescription(
      `${share.circleHint}\n${share.circleFirstMessage}`,
    );
    expect(new Set(rpc().names())).toEqual(new Set(["my_chat_access", "search_chat_contacts"]));
  });

  it("wątek zamknięty proponuje nazwę neutralną, Chatham dokłada przypomnienie", async () => {
    await openCircle({ clubVisibility: "secret", attributionMode: "chatham" });
    expect(titleField()).toHaveValue(share.circleTitle);
    // Miejsce zamknięte: także tu trzeba wiedzieć, co zdradza sam adres.
    expect(titleField()).toHaveAccessibleDescription(
      [
        share.circleHint,
        share.circleFirstMessage,
        share.closedNotice,
        share.circleHintChatham,
      ].join("\n"),
    );
    expect(screen.getByRole("dialog")).not.toHaveTextContent(TITLE);
  });

  it("klub zamknięty w trakcie: raz otwarte okno nie trzyma tytułu z czasu, gdy był otwarty", async () => {
    h.groups = [{ id: "g-dzial", visibility: "members" }];
    await openCircle({ groupId: "g-dzial" });
    expect(titleField()).toHaveValue(TITLE);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    h.groups = [{ id: "g-dzial", visibility: "private" }];
    fireEvent.click(screen.getByRole("button", { name: CIRCLE }));
    await screen.findByRole("dialog");
    expect(titleField()).toHaveValue(share.circleTitle);
  });

  it("w kręgu są wyłącznie osoby wybrane ręcznie, odnośnik to pierwsza wiadomość", async () => {
    fireEvent.click(await openCircle());
    fireEvent.click(create());
    await waitFor(() => expect(opened).toEqual(["conv-krag"]));
    expect(rpc().lastCall("create_group_conversation")?.args).toEqual({
      p_title: TITLE,
      p_member_ids: [ZOFIA.id],
    });
    expect(sentMessages()).toHaveLength(1);
    expect(sentMessages()[0]).toMatchObject({
      conversation_id: "conv-krag",
      kind: "text",
      body: `${TITLE}\n${LINK}`,
    });
    expect(h.toastSuccess).toHaveBeenCalledWith(share.circleCreated);
  });

  it("nieudana pierwsza wiadomość: krąg i tak się otwiera, a odnośnik czeka jako szkic", async () => {
    setMessages(() => refusal("Failed to fetch"));
    fireEvent.click(await openCircle());
    fireEvent.click(create());
    await waitFor(() => expect(opened).toEqual(["conv-krag"]));
    expect(h.toastError).toHaveBeenCalledWith(share.circleSendError);
    expect(getDraft(ME, "conv-krag")).toBe(`${TITLE}\n${LINK}`);
  });

  it.each([
    // Limit tempa ogłasza wysyłka; szkic czeka w otwartym kręgu.
    ["limit tempa", "chat: rate limited", chatPl.chat.rateLimited, `${TITLE}\n${LINK}`],
    ["wyłączony czat", "chat: module disabled", chatPl.chat.moduleDisabled, `${TITLE}\n${LINK}`],
  ])("%s przy pierwszej wiadomości: jeden komunikat", async (_name, error, text, draft) => {
    setMessages(() => refusal(error));
    fireEvent.click(await openCircle());
    fireEvent.click(create());
    await waitFor(() => expect(opened).toEqual(["conv-krag"]));
    expect(h.toastError.mock.calls.map(([message]) => message)).toEqual([text]);
    expect(getDraft(ME, "conv-krag")).toBe(draft);
  });
});
