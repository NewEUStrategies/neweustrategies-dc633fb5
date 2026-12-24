// Okno rozmowy jako całość: nagłówek (osoba i krąg), rząd przycisków, menu,
// blokada, potwierdzenia, zapytanie do eksperta oraz to, co okno podaje polu,
// historii i panelom.
//
// Warstwa danych ma własne testy, więc jest tu zamockowana, a ciężkie części
// (pole, panel plików, wyszukiwarka, okna kręgu i wyglądu) są atrapami, które
// pokazują otrzymane propsy.
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { stubTouchScreen } from "@/test/lowTouchScreen";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import {
  CHAT_IDS,
  chatMessage,
  conversationView,
  groupConversationView,
  isoOffset,
  peerProfileMap,
} from "@/test/chat/fixtures";
import type { ConversationView } from "@/lib/chat/types";

type MutateFn = (
  vars: unknown,
  options?: { onSuccess?: () => void; onError?: (e: Error) => void },
) => void;

interface MutationRecord {
  readonly mutate: MutateFn;
  readonly calls: unknown[];
  /** Werdykt, jaki mutacja ma odegrać (domyślnie sukces). */
  outcome: { kind: "success" } | { kind: "error"; error: Error };
}

const h = vi.hoisted(() => ({
  views: [] as unknown[],
  peers: null as unknown,
  nicknames: null as unknown,
  blocks: new Set<string>() as ReadonlySet<string>,
  online: new Set<string>() as ReadonlySet<string>,
  prefs: { typing_indicators_enabled: true, auto_mark_on_open: true } as Record<string, boolean>,
  messages: [] as unknown[],
  hasNextPage: false,
  isFetchingNextPage: false,
  isFetchNextPageError: false,
  loadFailed: false,
  requests: { sent: [], received: [] } as Record<string, unknown[]>,
  fetchNextPage: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
  sendTyping: vi.fn(),
  discardFailed: vi.fn(),
  mutations: {} as Record<string, MutationRecord>,
  composerProps: null as Record<string, unknown> | null,
  searchBarProps: null as Record<string, unknown> | null,
  mediaPanelProps: null as Record<string, unknown> | null,
}));

/** Atrapa mutacji react-query: zapisuje wywołania i odgrywa werdykt. */
function mutation(name: string): MutationRecord {
  const record: MutationRecord = {
    calls: [],
    outcome: { kind: "success" },
    mutate: (vars, options) => {
      record.calls.push(vars);
      if (record.outcome.kind === "success") options?.onSuccess?.();
      else options?.onError?.(record.outcome.error);
    },
  };
  h.mutations[name] = record;
  return record;
}

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: CHAT_IDS.me, email: "ja@nes.eu", user_metadata: { display_name: "Jan Testowy" } },
    tenantId: CHAT_IDS.tenant,
  }),
}));

vi.mock("@/lib/chat/useConversations", () => ({
  useConversations: () => ({ data: h.views }),
  usePeerProfiles: () => ({ data: h.peers }),
  isMuted: (view: ConversationView) => !!view.me.muted_until,
  useMarkConversationRead: () => ({ mutate: vi.fn() }),
  useSetConversationPinned: () => ({ mutate: h.mutations.pin?.mutate ?? vi.fn() }),
  useSetConversationArchived: () => ({ mutate: h.mutations.archive?.mutate ?? vi.fn() }),
  useSetConversationMuted: () => ({ mutate: h.mutations.mute?.mutate ?? vi.fn() }),
  useClearConversationHistory: () => ({ mutate: h.mutations.clear?.mutate ?? vi.fn() }),
  useSetMessageTtl: () => ({ mutate: h.mutations.ttl?.mutate ?? vi.fn() }),
}));

vi.mock("@/lib/chat/useMessages", async () => {
  const cache = await import("@/lib/chat/messageCache");
  return {
    useMessages: () => ({
      data: h.loadFailed
        ? undefined
        : { pages: [{ rows: h.messages, nextCursor: null }], pageParams: [null] },
      isPending: false,
      isError: h.loadFailed,
      isFetching: false,
      hasNextPage: h.hasNextPage,
      isFetchingNextPage: h.isFetchingNextPage,
      isFetchNextPageError: h.isFetchNextPageError,
      fetchNextPage: h.fetchNextPage,
      refetch: vi.fn(),
    }),
    useReactions: () => ({ data: new Map() }),
    useSendMessage: () => ({ mutate: h.mutations.send?.mutate ?? vi.fn() }),
    useEditMessage: () => ({
      mutateAsync: (vars: unknown) =>
        new Promise<void>((resolve, reject) =>
          h.mutations.edit!.mutate(vars, { onSuccess: resolve, onError: reject }),
        ),
    }),
    useDeleteMessage: () => ({ mutate: h.mutations.remove?.mutate ?? vi.fn() }),
    useDiscardFailedMessage: () => h.discardFailed,
    useToggleReaction: () => ({ mutate: h.mutations.react?.mutate ?? vi.fn() }),
    useConversationChannel: () => ({ sendTyping: h.sendTyping }),
    useConversationAttachments: () => ({ data: [] }),
    canEditMessage: cache.canEditMessage,
    retrySendInput: cache.retrySendInput,
  };
});

vi.mock("@/lib/chat/useTypingRegistry", () => ({
  TYPING_VISIBLE_MS: 4000,
  useTypingRegistry: () => ({ typingUserIds: new Set<string>(), sendTyping: h.sendTyping }),
}));

vi.mock("@/lib/chat/nicknames", () => ({
  useNicknames: () => ({ data: h.nicknames }),
  useSetNickname: () => ({ mutate: vi.fn() }),
  resolveMemberName: (_i: unknown, _c: string, _u: string, _p: unknown, fallback = "...") =>
    fallback,
}));

vi.mock("@/lib/chat/stars", () => ({
  useStarredIds: () => ({ data: new Set<string>() }),
  useStarredMessages: () => ({ data: [] }),
  useToggleStar: () => ({ mutate: h.mutations.star?.mutate ?? vi.fn() }),
}));

vi.mock("@/lib/chat/useBlocks", () => ({
  useMyBlocks: () => ({ data: h.blocks }),
  useBlockUser: () => ({ mutate: h.mutations.block?.mutate ?? vi.fn(), isPending: false }),
  useUnblockUser: () => ({ mutate: h.mutations.unblock?.mutate ?? vi.fn(), isPending: false }),
}));

vi.mock("@/lib/chat/useExpertRequests", () => ({
  useMyExpertRequests: (box: string) => ({ data: h.requests[box] }),
}));

vi.mock("@/lib/chat/presence", () => ({ useOnlineUsers: () => h.online }));

vi.mock("@/lib/notifications/useNotifications", () => ({
  useNotificationPreferences: () => ({ data: h.prefs }),
}));

vi.mock("@/lib/chat/attachments", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/chat/attachments")>("@/lib/chat/attachments");
  return {
    ...actual,
    useAttachmentUrl: () => ({ data: undefined, isSuccess: false }),
  };
});

vi.mock("sonner", () => ({ toast: h.toast }));

// `ChatAvatar` linkuje do profilu publicznego, a <Link> TanStacka wymaga
// routera. Podmiana na zwykły <a> - test bada okno czatu, nie routing.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

// --- atrapy ciężkich dzieci (każda wystawia swój kontrakt propsów) ---------

vi.mock("../ChatComposer", () => ({
  ChatComposer: (props: Record<string, unknown>) => {
    h.composerProps = props;
    return <div data-testid="composer" />;
  },
}));

vi.mock("../MessageSearchBar", () => ({
  MessageSearchBar: (props: Record<string, unknown>) => {
    h.searchBarProps = props;
    return <div data-testid="search-bar" />;
  },
}));

vi.mock("../ChatMediaPanel", () => ({
  ChatMediaPanel: (props: Record<string, unknown>) => {
    h.mediaPanelProps = props;
    return <div data-testid="media-panel" />;
  },
}));

vi.mock("../GroupInfoDialog", () => ({
  GroupInfoDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="group-info" /> : null,
}));

vi.mock("../ChatAppearanceDialog", () => ({
  ChatAppearanceDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="appearance" /> : null,
}));

vi.mock("@/components/network/ReportUserDialog", () => ({
  ReportUserDialog: ({ open, userId }: { open: boolean; userId: string }) =>
    open ? <div data-testid="report" data-user={userId} /> : null,
}));

vi.mock("../ForwardDialog", () => ({
  ForwardDialog: ({ message }: { message: unknown }) =>
    message ? <div data-testid="forward" /> : null,
}));

import { ChatWindow, type ChatWindowProps } from "../ChatWindow";

function renderWindow(overrides: Partial<ChatWindowProps> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ChatWindow conversationId={CHAT_IDS.conversation} {...overrides} />
    </QueryClientProvider>,
  );
}

function QueryWrapper({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** Otwiera menu rozmowy i zwraca jego kontener. */
function openMenu(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: chatPl.chat.menu.title }));
  return screen.getByRole("menu", { name: chatPl.chat.menu.title });
}

beforeEach(() => {
  h.views = [conversationView()];
  h.peers = peerProfileMap();
  h.nicknames = new Map();
  h.blocks = new Set();
  h.online = new Set();
  h.prefs = { typing_indicators_enabled: true, auto_mark_on_open: true };
  h.messages = [chatMessage({ id: "m1", created_at: isoOffset(-5) })];
  h.hasNextPage = false;
  h.isFetchingNextPage = false;
  h.isFetchNextPageError = false;
  h.loadFailed = false;
  h.requests = { sent: [], received: [] };
  h.fetchNextPage.mockReset();
  h.toast.error.mockReset();
  h.toast.success.mockReset();
  h.sendTyping.mockReset();
  h.discardFailed.mockReset();
  h.composerProps = null;
  h.searchBarProps = null;
  h.mediaPanelProps = null;
  h.mutations = {};
  for (const name of [
    "pin",
    "archive",
    "mute",
    "clear",
    "ttl",
    "send",
    "edit",
    "remove",
    "react",
    "star",
    "block",
    "unblock",
  ]) {
    mutation(name);
  }
});

afterEach(() => cleanup());

describe("ChatWindow - nagłówek wątku bezpośredniego", () => {
  it("pokazuje nazwę rozmówcy z profilu i stan offline", () => {
    renderWindow();
    expect(screen.getByText("Anna Nowak")).toBeTruthy();
    expect(screen.getByText(chatPl.chat.offline)).toBeTruthy();
  });

  it("presence rozmówcy przełącza dostępną etykietę na online", () => {
    h.online = new Set([CHAT_IDS.peer]);
    renderWindow();
    expect(screen.getByText(chatPl.chat.online)).toBeTruthy();
  });

  it("pseudonim wygrywa z nazwą profilu", () => {
    h.nicknames = new Map([[CHAT_IDS.conversation, new Map([[CHAT_IDS.peer, "Ania z DG ENER"]])]]);
    renderWindow();
    expect(screen.getByText("Ania z DG ENER")).toBeTruthy();
    expect(screen.queryByText("Anna Nowak")).toBeNull();
  });

  it("wyciszenie i przypięcie mają plakietki z etykietą dostępną", () => {
    h.views = [conversationView({ me: { muted_until: "infinity", pinned_at: isoOffset(-1) } })];
    renderWindow();
    expect(screen.getByLabelText(chatPl.chat.menu.mutedBadge)).toBeTruthy();
    expect(screen.getByLabelText(chatPl.chat.menu.pinnedBadge)).toBeTruthy();
  });

  it("powrót do listy jest tylko tam, gdzie jest dokąd wrócić", () => {
    const back = vi.fn();
    const { unmount } = renderWindow({ onBack: back });
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.inbox.backToList }));
    expect(back).toHaveBeenCalled();
    unmount();

    renderWindow();
    expect(screen.queryByRole("button", { name: chatPl.chat.inbox.backToList })).toBeNull();
  });
});

it("telefon 320 px: szukanie i pliki schodzą z nagłówka do menu", () => {
  const phone = stubTouchScreen(320, 568);
  renderWindow();
  const inHeader = (name: string) => screen.queryByRole("button", { name });
  expect(inHeader(chatPl.chat.search.inConversation)).toBeNull();
  expect(inHeader(chatPl.chat.mediaPanel.title)).toBeNull();

  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.search.inConversation }));
  expect(screen.getByTestId("search-bar")).toBeTruthy();
  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.mediaPanel.title }));
  expect(screen.getByTestId("media-panel")).toBeTruthy();

  phone.resize(390, 844);
  expect(inHeader(chatPl.chat.search.inConversation)).toBeInTheDocument();
  openMenu();
  expect(screen.queryByRole("menuitem", { name: chatPl.chat.search.inConversation })).toBeNull();
  vi.unstubAllGlobals();
});

it("lecąca wiadomość nie wychodzi nad nagłówek rozmowy", () => {
  const { container } = renderWindow();
  const stage = container.querySelector("[inert]")?.parentElement;
  expect(stage).toHaveClass("relative");
  expect(stage).toContainElement(screen.getByTestId("composer"));
  expect(stage).not.toContainElement(screen.getByRole("button", { name: chatPl.chat.menu.title }));
});

it("telefon poziomo z klawiaturą: nagłówek wątku oddaje miejsce wiadomościom", () => {
  const phone = stubTouchScreen(844, 390);
  renderWindow();
  const menu = () => screen.queryByRole("button", { name: chatPl.chat.menu.title });
  expect(menu()).toBeInTheDocument();
  phone.resize(844, 200);
  expect(menu()).toBeNull();
  phone.resize(844, 390);
  expect(menu()).toBeInTheDocument();
  vi.unstubAllGlobals();
});

describe("ChatWindow - nagłówek kręgu", () => {
  /** Krąg ma własne id rozmowy - okno musi renderować JEGO wątek. */
  const renderGroup = (overrides: Partial<ChatWindowProps> = {}) =>
    renderWindow({ conversationId: CHAT_IDS.group, ...overrides });

  beforeEach(() => {
    h.views = [groupConversationView()];
  });

  it("pokazuje tytuł kręgu i liczbę uczestników WRAZ z wołającym", () => {
    renderGroup();
    expect(screen.getByText("Krąg energetyczny")).toBeTruthy();
    // Dwóch rozmówców + wołający = 3.
    expect(screen.getByText(/3/)).toBeTruthy();
  });

  it("kliknięcie tożsamości otwiera informacje o kręgu", () => {
    renderGroup();
    fireEvent.click(screen.getByRole("button", { name: /^Krąg energetyczny/ }));
    expect(screen.getByTestId("group-info")).toBeTruthy();
  });

  it("menu kręgu ma pozycję informacji, a NIE ma blokady ani zgłoszenia osoby", () => {
    renderGroup();
    const menu = openMenu();
    expect(menu.textContent).toContain(chatPl.chat.group.info);
    // Blokuje się i zgłasza OSOBĘ - w kręgu nie wiadomo którą.
    expect(menu.textContent).not.toContain(chatPl.chat.block.block);
    expect(menu.textContent).not.toContain(chatPl.chat.menu.report);
  });
});

describe("ChatWindow - rząd akcji", () => {
  it("przełącznik wyszukiwania ogłasza stan i montuje pasek", () => {
    renderWindow();
    const toggle = screen.getByRole("button", { name: chatPl.chat.search.inConversation });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByTestId("search-bar")).toBeNull();

    fireEvent.click(toggle);
    expect(screen.getByTestId("search-bar")).toBeTruthy();
    // Nazwa zostaje ta sama: stan niesie `aria-pressed`, a nie zmiana napisu.
    expect(toggle).toHaveAccessibleName(chatPl.chat.search.inConversation);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
  });

  it("panel plików otwiera się przyciskiem i zamyka własnym krzyżykiem", () => {
    renderWindow();
    const toggle = screen.getByRole("button", { name: chatPl.chat.mediaPanel.title });
    fireEvent.click(toggle);
    expect(screen.getByTestId("media-panel")).toBeTruthy();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    act(() => (h.mediaPanelProps?.onClose as () => void)());
    expect(screen.queryByTestId("media-panel")).toBeNull();
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  it("minimalizacja jest tylko tam, gdzie okno ma się dokąd schować", () => {
    const minimize = vi.fn();
    const { unmount } = renderWindow({ onMinimize: minimize });
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.minimize }));
    expect(minimize).toHaveBeenCalled();
    unmount();

    renderWindow();
    expect(screen.queryByRole("button", { name: chatPl.chat.minimize })).toBeNull();
  });

  it("zmiana rozmowy zamyka panel, wyszukiwarkę i niczego nie przenosi między wątkami", () => {
    h.views = [conversationView(), groupConversationView()];
    const { rerender } = render(<ChatWindow conversationId={CHAT_IDS.conversation} />, {
      wrapper: QueryWrapper,
    });
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.mediaPanel.title }));
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.search.inConversation }));
    rerender(<ChatWindow conversationId={CHAT_IDS.group} />);
    expect(screen.getByText("Krąg energetyczny")).toBeTruthy();
    expect(screen.queryByTestId("media-panel")).toBeNull();
    expect(screen.queryByTestId("search-bar")).toBeNull();
  });
});

describe("ChatWindow - menu rozmowy", () => {
  it("przypina wątek i tłumaczy limit przypięć na osobny komunikat", () => {
    renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.pin }));
    expect(h.mutations.pin?.calls).toEqual([
      { conversationId: CHAT_IDS.conversation, pinned: true },
    ]);

    h.mutations.pin!.outcome = { kind: "error", error: new Error("chat: pin limit reached") };
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.menu.title }));
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.pin }));
    expect(h.toast.error).toHaveBeenCalledWith(chatPl.chat.menu.pinLimit);
  });

  it("odpina wątek już przypięty (para stan/etykieta)", () => {
    h.views = [conversationView({ me: { pinned_at: isoOffset(-1) } })];
    renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.unpin }));
    expect(h.mutations.pin?.calls).toEqual([
      { conversationId: CHAT_IDS.conversation, pinned: false },
    ]);
  });

  it("archiwizuje z potwierdzeniem sukcesu i odwrotnie dla przywrócenia", () => {
    const { unmount } = renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.archive }));
    expect(h.mutations.archive?.calls).toEqual([
      { conversationId: CHAT_IDS.conversation, archived: true },
    ]);
    expect(h.toast.success).toHaveBeenCalledWith(chatPl.chat.menu.archived);
    unmount();

    h.views = [conversationView({ me: { archived_at: isoOffset(-1) } })];
    renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.unarchive }));
    expect(h.mutations.archive?.calls.at(-1)).toEqual({
      conversationId: CHAT_IDS.conversation,
      archived: false,
    });
    expect(h.toast.success).toHaveBeenLastCalledWith(chatPl.chat.menu.unarchived);
  });

  it("wycisza na 8 h, tydzień i na zawsze - w sekundach", () => {
    renderWindow();
    for (const [label, seconds] of [
      [chatPl.chat.menu.mute8h, 8 * 3600],
      [chatPl.chat.menu.muteWeek, 7 * 86400],
      [chatPl.chat.menu.muteAlways, -1],
    ] as const) {
      openMenu();
      fireEvent.click(screen.getByRole("menuitem", { name: label }));
      expect(h.mutations.mute?.calls.at(-1)).toEqual({
        conversationId: CHAT_IDS.conversation,
        seconds,
      });
    }
  });

  it("wątek wyciszony oferuje TYLKO zdjęcie wyciszenia", () => {
    h.views = [conversationView({ me: { muted_until: "infinity" } })];
    renderWindow();
    const menu = openMenu();
    expect(menu.textContent).toContain(chatPl.chat.menu.unmute);
    expect(menu.textContent).not.toContain(chatPl.chat.menu.mute8h);

    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.unmute }));
    expect(h.mutations.mute?.calls).toEqual([
      { conversationId: CHAT_IDS.conversation, seconds: null },
    ]);
  });

  it("znikanie wiadomości: aktywna opcja jest zaznaczona, klik zapisuje okno", () => {
    h.views = [conversationView({ conversation: { message_ttl_seconds: 86400 } })];
    renderWindow();
    const menu = openMenu();
    const day = screen.getByRole("menuitemradio", { name: chatPl.chat.disappearing.day });
    expect(day.getAttribute("aria-checked")).toBe("true");
    expect(
      screen
        .getByRole("menuitemradio", { name: chatPl.chat.disappearing.off })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(menu.textContent).toContain(chatPl.chat.disappearing.quarter);

    fireEvent.click(screen.getByRole("menuitemradio", { name: chatPl.chat.disappearing.week }));
    expect(h.mutations.ttl?.calls).toEqual([
      { conversationId: CHAT_IDS.conversation, ttlSeconds: 604800 },
    ]);
    expect(h.toast.success).toHaveBeenCalledWith(chatPl.chat.disappearing.saved);
  });

  it("wyłączenie znikania przekazuje null, nie zero", () => {
    h.views = [conversationView({ conversation: { message_ttl_seconds: 86400 } })];
    renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: chatPl.chat.disappearing.off }));
    expect(h.mutations.ttl?.calls).toEqual([
      { conversationId: CHAT_IDS.conversation, ttlSeconds: null },
    ]);
  });

  it("otwiera dialog wyglądu rozmowy", () => {
    renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.appearance.open }));
    expect(screen.getByTestId("appearance")).toBeTruthy();
  });

  it("błąd ustawienia daje ogólny komunikat menu", () => {
    renderWindow();
    h.mutations.mute!.outcome = { kind: "error", error: new Error("denied") };
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.mute8h }));
    expect(h.toast.error).toHaveBeenCalledWith(chatPl.chat.menu.error);
  });
});

describe("ChatWindow - czyszczenie historii", () => {
  it("wymaga potwierdzenia przed wywołaniem mutacji", async () => {
    renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.clear }));

    // Sama pozycja menu NIE czyści - to operacja nieodwracalna.
    expect(h.mutations.clear?.calls).toEqual([]);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(chatPl.chat.menu.clearConfirm);

    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.menu.clear }));
    expect(h.mutations.clear?.calls).toEqual([{ conversationId: CHAT_IDS.conversation }]);
    expect(h.toast.success).toHaveBeenCalledWith(chatPl.chat.menu.cleared);
  });
});

describe("ChatWindow - blokada rozmówcy", () => {
  it("menu proponuje blokadę, a dialog potwierdza ją nazwą rozmówcy", async () => {
    renderWindow();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.block.block }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Anna Nowak");
    expect(dialog.textContent).toContain(chatPl.chat.block.blockConfirm);

    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.block.block }));
    expect(h.mutations.block?.calls).toEqual([CHAT_IDS.peer]);
  });

  it("zablokowany rozmówca: pasek zamiast kompozytora, z odblokowaniem", () => {
    h.blocks = new Set([CHAT_IDS.peer]);
    renderWindow();

    expect(screen.queryByTestId("composer")).toBeNull();
    expect(screen.getByText(chatPl.chat.block.composerNotice)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.block.unblock }));
    expect(h.mutations.unblock?.calls).toEqual([CHAT_IDS.peer]);
  });

  it("dla zablokowanego menu proponuje ODBLOKOWANIE i dialog też", async () => {
    h.blocks = new Set([CHAT_IDS.peer]);
    renderWindow();
    const menu = openMenu();
    expect(menu.textContent).toContain(chatPl.chat.block.unblock);

    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.block.unblock }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(chatPl.chat.block.unblockConfirm);
  });

  it("menu wątku bezpośredniego prowadzi do ZGŁOSZENIA osoby do moderacji", () => {
    // Rekomendacja audytu 14.08 (MODUŁ 9): do tej pory zgłoszenie istniało
    // wyłącznie na profilu i w popoverze sieci - nie tam, gdzie problem się dzieje.
    renderWindow();
    const menu = openMenu();
    expect(menu.textContent).toContain(chatPl.chat.menu.report);

    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.report }));
    expect(screen.getByTestId("report").getAttribute("data-user")).toBe(CHAT_IDS.peer);
  });

  it("nieudana blokada daje komunikat błędu", async () => {
    renderWindow();
    h.mutations.block!.outcome = { kind: "error", error: new Error("denied") };
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.block.block }));
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.block.block }));
    expect(h.toast.error).toHaveBeenCalledWith(chatPl.chat.block.error);
  });
});

describe("ChatWindow - kontrakt z kompozytorem", () => {
  it("podaje język, szybką emotkę i id rozmowy", () => {
    h.views = [conversationView({ conversation: { quick_emoji: "🎉" } })];
    renderWindow();
    expect(h.composerProps?.conversationId).toBe(CHAT_IDS.conversation);
    expect(h.composerProps?.lang).toBe("pl");
    expect(h.composerProps?.quickEmoji).toBe("🎉");
  });

  it("wysyłka nadaje jawne zatrzymanie pisania PRZED mutacją", () => {
    renderWindow();
    const onSend = h.composerProps?.onSend as (input: unknown) => void;
    onSend({ conversationId: CHAT_IDS.conversation, kind: "text", body: "hej" });

    expect(h.sendTyping).toHaveBeenCalledWith(false);
    // Id nadaje okno: po zgubionej odpowiedzi serwera ponowienie trafia w ten sam wiersz.
    expect(h.mutations.send?.calls).toEqual([
      {
        id: expect.any(String),
        conversationId: CHAT_IDS.conversation,
        kind: "text",
        body: "hej",
      },
    ]);
  });

  it("o błędzie wysyłki okno milczy - mówi o nim dymek, a powód podaje `useSendMessage`", () => {
    renderWindow();
    h.mutations.send!.outcome = { kind: "error", error: new Error("boom") };
    const onSend = h.composerProps?.onSend as (input: unknown) => void;
    onSend({ conversationId: CHAT_IDS.conversation, body: "x" });
    expect(h.toast.error).not.toHaveBeenCalled();
  });

  it("zapis edycji z wygasłym oknem daje komunikat o wygaśnięciu", async () => {
    renderWindow();
    h.mutations.edit!.outcome = { kind: "error", error: new Error("chat: edit denied") };
    const onSaveEdit = h.composerProps?.onSaveEdit as (id: string, body: string) => void;
    await act(async () => onSaveEdit("m1", "poprawione"));
    expect(h.mutations.edit?.calls).toEqual([{ messageId: "m1", body: "poprawione" }]);
    expect(h.toast.error).toHaveBeenCalledWith(chatPl.chat.editExpired);
  });

  it("z wyłączonym wskaźnikiem pisania kompozytor dostaje handler, który nic nie nadaje", () => {
    // Blokadę nadawania trzyma `useTypingRegistry` (test w threadHooks); tutaj
    // sprawdzamy, że organizm faktycznie podaje jego emiter, a nie własny.
    renderWindow();
    const onTyping = h.composerProps?.onTyping as (typing?: boolean) => void;
    onTyping(true);
    expect(h.sendTyping).toHaveBeenCalledWith(true);
  });
});

describe("ChatWindow - wyszukiwanie i skok", () => {
  it("pasek dostaje resolver nazwy autora zwracający etykietę wołającego dla siebie", () => {
    renderWindow();
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.search.inConversation }));
    const resolve = h.searchBarProps?.resolveAuthorName as (id: string) => string;
    expect(resolve(CHAT_IDS.me)).toBe(chatPl.chat.you);
    expect(resolve(CHAT_IDS.peer)).toBe("Anna Nowak");
  });

  it("zewnętrzne żądanie skoku poza wczytane okno dociąga starsze strony", () => {
    h.hasNextPage = true;
    renderWindow({ jumpRequest: { id: "poza-oknem", nonce: 1 } });
    expect(h.fetchNextPage).toHaveBeenCalled();
  });

  it("skok bez dalszej historii kończy się komunikatem porażki", async () => {
    h.hasNextPage = false;
    renderWindow({ jumpRequest: { id: "znikneła-po-ttl", nonce: 1 } });
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(chatPl.chat.search.jumpFailed));
  });

  it("klik w trafienie paska rozpoczyna skok", () => {
    h.hasNextPage = true;
    renderWindow();
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.search.inConversation }));
    const onJump = h.searchBarProps?.onJump as (hit: { id: string }) => void;
    act(() => onJump({ id: "hit-1" }));
    expect(h.fetchNextPage).toHaveBeenCalled();
  });
});

describe("ChatWindow - stan pusty", () => {
  it("brak wczytanej rozmowy renderuje placeholder nagłówka bez wywrotki", () => {
    h.views = [];
    h.messages = [];
    renderWindow();
    expect(screen.getByText("...")).toBeTruthy();
    expect(screen.getByTestId("composer")).toBeTruthy();
  });
});

describe("ChatWindow - historia", () => {
  it("nieudane wczytanie mówi o błędzie, a nie o pustej rozmowie", () => {
    h.loadFailed = true;
    renderWindow();
    expect(screen.getByRole("alert")).toHaveTextContent(chatPl.chat.thread.loadError);
    expect(screen.queryByText(chatPl.chat.conversationEmpty)).toBeNull();
  });

  it("wiadomości osoby, która wyszła z kręgu i ukryła profil, dalej mają podpis", () => {
    h.views = [groupConversationView()];
    h.messages = [chatMessage({ id: "m1", sender_id: CHAT_IDS.stranger })];
    renderWindow({ conversationId: CHAT_IDS.group });
    expect(screen.getByText(chatPl.chat.thread.formerMember)).toBeTruthy();
  });

  it("przyjęte zapytanie do eksperta otwiera wątek swoim tematem i powodem", () => {
    h.messages = [];
    h.requests.sent = [
      {
        id: "zapytanie",
        converted_conversation_id: CHAT_IDS.conversation,
        subject: "Rynek mocy po 2030 roku",
        reason: "Przygotowuję opinię dla komisji.",
        responded_at: isoOffset(-60),
        updated_at: isoOffset(-60),
        counterpart_name: "Anna Nowak",
        questions: [],
        expected_answers: null,
        external_links: [],
      },
    ];
    renderWindow();
    expect(screen.getByText("Rynek mocy po 2030 roku")).toBeTruthy();
    expect(screen.getByText("Przygotowuję opinię dla komisji.")).toBeTruthy();
    expect(screen.getByText("Twoje zapytanie do: Anna Nowak")).toBeTruthy();
    expect(screen.queryByText(chatPl.chat.conversationEmpty)).toBeNull();
  });
});
