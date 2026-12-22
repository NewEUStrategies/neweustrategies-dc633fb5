// Dwie powierzchnie czatu, które stały na zerze, a obie mają realną logikę
// produktową (nie tylko układ):
//
//   MessageSearchBar - próg znaków, debounce, cztery stany wyniku (ładowanie /
//                      błąd / brak trafień / lista), Escape zamykający TYLKO
//                      pasek, oraz snippet renderowany komponentem, NIGDY
//                      przez innerHTML (trafienie wraca w konwencji [[[ ]]]).
//   ForwardDialog    - przekazanie WYŁĄCZNIE tekstu (ścieżka załącznika niesie
//                      id rozmowy ŹRÓDŁOWEJ, więc storage RLS nie wpuściłby
//                      odbiorcy), wykluczenie rozmowy źródłowej i archiwum
//                      z listy celów, obcięcie długiego ciała.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { smallTouchTargets } from "@/test/touchTargets";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import {
  CHAT_IDS,
  chatMessage,
  conversationRow,
  conversationView,
  groupConversationView,
  messageSearchHit,
  peerProfile,
  peerProfileMap,
} from "@/test/chat/fixtures";
import type { ConversationView } from "@/lib/chat/types";
import type { MessageSearchHit } from "@/lib/chat/useMessageSearch";

const h = vi.hoisted(() => ({
  hits: [] as MessageSearchHit[],
  searchLoading: false,
  searchError: false,
  searchCalls: [] as Array<{ q: string; conversationId: string | null }>,
  views: [] as ConversationView[],
  peers: null as unknown,
  sendCalls: [] as unknown[],
  /** Odmowa w kształcie klienta Supabase: obiekt, nie `Error`. */
  sendError: null as null | { message: string },
  sendGate: null as null | Promise<void>,
  conversationsState: {} as Record<string, unknown>,
  peersState: {} as Record<string, unknown>,
  peerCalls: [] as string[][],
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/chat/useMessageSearch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chat/useMessageSearch")>();
  return {
    ...actual,
    useMessageSearch: (q: string, conversationId: string | null) => {
      const query = q.trim();
      const enabled = query.length >= actual.MESSAGE_SEARCH_MIN_CHARS;
      if (enabled) h.searchCalls.push({ q: query, conversationId });
      return {
        data: enabled ? h.hits : undefined,
        isLoading: enabled && h.searchLoading,
        isError: enabled && h.searchError,
        isSuccess: enabled && !h.searchLoading && !h.searchError,
      };
    },
  };
});

vi.mock("@/lib/chat/useConversations", () => ({
  useConversations: () => ({ data: h.views, ...h.conversationsState }),
  usePeerProfiles: (ids: string[]) => {
    h.peerCalls.push(ids);
    return { data: h.peers, ...h.peersState };
  },
  isMuted: () => false,
}));

vi.mock("@/lib/chat/useMessages", async () => {
  const { useMutation } = await import("@tanstack/react-query");
  return {
    useSendMessage: () =>
      useMutation({
        mutationFn: async (vars: unknown) => {
          h.sendCalls.push(vars);
          await h.sendGate;
          if (h.sendError) throw h.sendError;
        },
      }),
  };
});

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user-me" } }) }));

vi.mock("sonner", () => ({ toast: h.toast }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import { ForwardDialog } from "../ForwardDialog";
import { MessageSearchBar } from "../MessageSearchBar";

function withClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/** Debounce paska to 200 ms - trzeba go przewinąć, żeby zapytanie ruszyło. */
async function typeAndSettle(value: string): Promise<void> {
  const input = screen.getByLabelText(chatPl.chat.search.inConversation);
  fireEvent.change(input, { target: { value } });
  await act(async () => {
    vi.advanceTimersByTime(250);
  });
}

beforeEach(() => {
  h.hits = [];
  h.searchLoading = false;
  h.searchError = false;
  h.searchCalls = [];
  h.views = [];
  h.peers = peerProfileMap();
  h.sendCalls = [];
  h.sendError = null;
  h.sendGate = null;
  h.conversationsState = {};
  h.peersState = {};
  h.peerCalls = [];
  h.toast.success.mockReset();
  h.toast.error.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("MessageSearchBar", () => {
  function renderBar(overrides: Partial<React.ComponentProps<typeof MessageSearchBar>> = {}) {
    return withClient(
      <MessageSearchBar
        conversationId={CHAT_IDS.conversation}
        lang="pl"
        resolveAuthorName={(id) => (id === CHAT_IDS.me ? chatPl.chat.you : "Anna Nowak")}
        onJump={() => {}}
        onClose={() => {}}
        {...overrides}
      />,
    );
  }

  it("startuje z pustym polem i BEZ zapytania (próg znaków)", () => {
    vi.useFakeTimers();
    renderBar();
    expect(screen.getByLabelText(chatPl.chat.search.inConversation)).toBeTruthy();
    expect(h.searchCalls).toEqual([]);
  });

  it("jedna litera nie uruchamia wyszukiwania", async () => {
    vi.useFakeTimers();
    renderBar();
    await typeAndSettle("p");
    expect(h.searchCalls).toEqual([]);
  });

  it("od dwóch znaków pyta o TĘ rozmowę, po debounce", async () => {
    vi.useFakeTimers();
    h.hits = [messageSearchHit()];
    renderBar();
    await typeAndSettle("polityka");
    expect(h.searchCalls.at(-1)).toEqual({
      q: "polityka",
      conversationId: CHAT_IDS.conversation,
    });
  });

  it("pokazuje stan ładowania zamiast pustej listy", async () => {
    vi.useFakeTimers();
    h.searchLoading = true;
    renderBar();
    await typeAndSettle("polityka");
    expect(screen.getByText(chatPl.chat.search.searching)).toBeTruthy();
  });

  it("błąd wyszukiwania mówi wprost, że się nie udało", async () => {
    vi.useFakeTimers();
    h.searchError = true;
    renderBar();
    await typeAndSettle("polityka");
    expect(screen.getByText(chatPl.chat.search.error)).toBeTruthy();
  });

  it("brak trafień cytuje szukaną frazę", async () => {
    vi.useFakeTimers();
    h.hits = [];
    renderBar();
    await typeAndSettle("kwantowa");
    expect(screen.getByText(/kwantowa/)).toBeTruthy();
  });

  it("lista trafień pokazuje autora i podświetlony fragment JAKO TEKST", async () => {
    vi.useFakeTimers();
    h.hits = [messageSearchHit({ snippet: "[[[polityka]]] energetyczna", total_count: 1 })];
    renderBar();
    await typeAndSettle("polityka");

    expect(screen.getByText("Anna Nowak")).toBeTruthy();
    // Konwencja [[[ ]]] jest renderowana komponentem, więc znaczniki NIE
    // pojawiają się w treści - i żaden HTML z bazy nie trafia do DOM-u.
    expect(screen.queryByText(/\[\[\[/)).toBeNull();
    expect(screen.getByText("polityka")).toBeTruthy();
    expect(screen.getByText("Wyniki: 1")).toBeInTheDocument();
  });

  it("wzmianka w trafieniu pokazuje nazwę członka kręgu zamiast sluga", async () => {
    vi.useFakeTimers();
    h.hits = [messageSearchHit({ snippet: "Pytanie do @[[[marek]]]-kowalski" })];
    renderBar({ mentionNames: new Map([["marek-kowalski", "Marek Kowalski"]]) });
    await typeAndSettle("marek");
    expect(screen.getByText("@Marek Kowalski").tagName).toBe("MARK");
  });

  it("klik w trafienie zgłasza skok z całym wierszem", async () => {
    vi.useFakeTimers();
    const hit = messageSearchHit();
    h.hits = [hit];
    const onJump = vi.fn();
    renderBar({ onJump });
    await typeAndSettle("polityka");

    fireEvent.click(screen.getByText("Anna Nowak").closest("button") as HTMLElement);
    expect(onJump).toHaveBeenCalledWith(hit);
  });

  it("Escape zamyka TYLKO pasek - okno dokowane zostaje otwarte", () => {
    // Okno dokowane nasłuchuje Escape NA SWOIM korzeniu (zamknięcie okna).
    // Pasek musi zatrzymać propagację, inaczej jedno Escape robi dwie rzeczy:
    // zwija wyszukiwanie I zamyka całą rozmowę.
    vi.useFakeTimers();
    const onClose = vi.fn();
    const windowEscape = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <div onKeyDown={windowEscape}>
          <MessageSearchBar
            conversationId={CHAT_IDS.conversation}
            lang="pl"
            resolveAuthorName={() => "Anna Nowak"}
            onJump={() => {}}
            onClose={onClose}
          />
        </div>
      </QueryClientProvider>,
    );

    fireEvent.keyDown(screen.getByLabelText(chatPl.chat.search.inConversation), {
      key: "Escape",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(windowEscape).not.toHaveBeenCalled();
  });

  it("przycisk zamknięcia zwija pasek", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    renderBar({ onClose });
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.search.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("ForwardDialog", () => {
  const source = CHAT_IDS.conversation;

  const forwardClient = new QueryClient();
  const forwardTree = (overrides: Partial<React.ComponentProps<typeof ForwardDialog>> = {}) => (
    <QueryClientProvider client={forwardClient}>
      <ForwardDialog
        message={chatMessage({ id: "m1", kind: "text", body: "Treść do przekazania" })}
        excludeConversationId={source}
        onClose={() => {}}
        {...overrides}
      />
    </QueryClientProvider>
  );
  const renderForward = (overrides: Partial<React.ComponentProps<typeof ForwardDialog>> = {}) =>
    render(forwardTree(overrides));

  const target = (name: string) =>
    screen.getByText(name).closest("button") ?? expect.unreachable(`brak wiersza ${name}`);

  it("zamknięty (brak wiadomości) nie renderuje dialogu", () => {
    renderForward({ message: null });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("staje na szukaniu, a po zamknięciu oddaje fokus przyciskowi, który je otworzył", async () => {
    function Opener() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Otwórz przekazanie
          </button>
          <ForwardDialog
            message={open ? chatMessage({ id: "m1", kind: "text", body: "Treść" }) : null}
            excludeConversationId={source}
            onClose={() => setOpen(false)}
          />
        </>
      );
    }
    withClient(<Opener />);
    const opener = screen.getByRole("button", { name: "Otwórz przekazanie" });
    opener.focus();
    fireEvent.click(opener);
    const search = screen.getByLabelText(chatPl.chat.searchConversations);
    await waitFor(() => expect(search).toHaveFocus());
    fireEvent.keyDown(search, { key: "Escape" });
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("pokazuje przekazywaną treść w opisie dialogu", () => {
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    renderForward();
    expect(screen.getByText("Treść do przekazania")).toBeTruthy();
    expect(smallTouchTargets(screen.getByRole("dialog"))).toEqual([]);
  });

  it("WYKLUCZA rozmowę źródłową i archiwum z listy celów", () => {
    h.views = [
      conversationView({ conversation: conversationRow({ id: source }) }),
      conversationView({
        conversation: conversationRow({ id: "conv-archived" }),
        me: { archived_at: "2026-08-01T00:00:00.000Z" },
      }),
    ];
    renderForward();
    expect(screen.getByText(chatPl.chat.forward.noTargets)).toBeTruthy();
  });

  it("przekazuje tekst z flagą `forwarded` i potwierdza sukces", async () => {
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    const onClose = vi.fn();
    const onForwarded = vi.fn();
    renderForward({ onClose, onForwarded });

    fireEvent.click(screen.getByText("Anna Nowak").closest("button") as HTMLElement);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith(chatPl.chat.forward.sent));

    expect(h.sendCalls).toEqual([
      {
        id: expect.any(String),
        conversationId: "conv-target",
        kind: "text",
        body: "Treść do przekazania",
        forwarded: true,
      },
    ]);
    expect(onForwarded).toHaveBeenCalledWith("conv-target");
    expect(onClose).toHaveBeenCalled();
  });

  it("obcina bardzo długie ciało do limitu wiadomości", async () => {
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    renderForward({
      message: chatMessage({ id: "m1", kind: "text", body: "x".repeat(9000) }),
    });

    fireEvent.click(screen.getByText("Anna Nowak").closest("button") as HTMLElement);
    await waitFor(() => expect(h.sendCalls).toHaveLength(1));
    const body = (h.sendCalls[0] as { body: string }).body;
    expect(body).toHaveLength(8000);
  });

  it("wiadomość bez treści (tombstone) nie da się przekazać", () => {
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    renderForward({ message: chatMessage({ id: "m1", kind: "text", body: null }) });

    fireEvent.click(screen.getByText("Anna Nowak").closest("button") as HTMLElement);
    expect(h.sendCalls).toEqual([]);
  });

  it("odmowa serwera daje komunikat błędu i NIE zamyka dialogu", async () => {
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    h.sendError = { message: "denied" };
    const onClose = vi.fn();
    renderForward({ onClose });

    fireEvent.click(screen.getByText("Anna Nowak").closest("button") as HTMLElement);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(chatPl.chat.forward.error));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("REGRESJA: ponowienie do tej samej rozmowy niesie to samo id, do innej - nowe", async () => {
    const circle = (id: string, title: string) =>
      conversationView({ conversation: conversationRow({ id, kind: "group", title }) });
    h.views = [circle("c-1", "Krąg pierwszy"), circle("c-2", "Krąg drugi")];
    // Wiadomość doszła, przepadła tylko odpowiedź serwera.
    h.sendError = { message: "Failed to fetch" };
    renderForward();
    for (const [index, name] of ["Krąg pierwszy", "Krąg pierwszy", "Krąg drugi"].entries()) {
      fireEvent.click(target(name));
      await waitFor(() => expect(h.toast.error).toHaveBeenCalledTimes(index + 1));
    }
    const [first, again, other] = h.sendCalls.map((call) => (call as { id?: string }).id);
    expect(first).toEqual(expect.any(String));
    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });

  it("REGRESJA: nowa wiadomość nie przestawia listy pod palcem", () => {
    const circle = (id: string, title: string) =>
      conversationView({ conversation: conversationRow({ id, kind: "group", title }) });
    const [first, second, third] = [
      circle("c-1", "Krąg pierwszy"),
      circle("c-2", "Krąg drugi"),
      circle("c-3", "Krąg trzeci"),
    ];
    h.views = [first, second];
    const { rerender } = renderForward();
    const names = () =>
      screen.getAllByText(/^Krąg (pierwszy|drugi|trzeci)$/).map((row) => row.textContent);
    expect(names()).toEqual(["Krąg pierwszy", "Krąg drugi"]);

    // Skrzynka stawia na górze rozmowę z najnowszą wiadomością.
    h.views = [third, second, first];
    rerender(forwardTree());
    expect(names()).toEqual(["Krąg pierwszy", "Krąg drugi", "Krąg trzeci"]);
  });

  it("limit tempa ogłasza sama wysyłka - okno nie dokłada drugiego komunikatu", async () => {
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    h.sendError = { message: "chat: rate limited" };
    renderForward();
    fireEvent.click(target("Anna Nowak"));
    await waitFor(() => expect(h.sendCalls).toHaveLength(1));
    await act(async () => {});
    expect(h.toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("podwójny klik wysyła raz, a fokus zostaje na wierszu także po odmowie", async () => {
    let release: () => void = () => undefined;
    h.sendGate = new Promise<void>((resolve) => (release = resolve));
    h.sendError = { message: "denied" };
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    renderForward();
    const row = target("Anna Nowak");
    row.focus();
    fireEvent.click(row);
    fireEvent.click(row);
    // `disabled` gubi fokus, więc wiersz jest tylko ogłoszony jako niedostępny.
    await waitFor(() => expect(row).toHaveAttribute("aria-disabled", "true"));
    expect(row).toBeEnabled();
    release();
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(row).toHaveAttribute("aria-disabled", "false"));
    expect(row).toHaveFocus();
    expect(h.sendCalls).toHaveLength(1);
  });

  it("rozmowa bez znanej nazwy nie ma wiersza - jedno dotknięcie wysłałoby w ciemno", () => {
    h.views = [
      conversationView({ conversation: conversationRow({ id: "conv-target" }) }),
      conversationView({
        conversation: conversationRow({ id: "conv-ghost" }),
        peers: [{ ...conversationView().peers[0]!, user_id: "user-nieznany" }],
      }),
    ];
    renderForward();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByText("...")).toBeNull();
  });

  it("o nazwy pyta tylko dla rozmów dwóch osób - krąg ma własny tytuł", () => {
    h.views = [
      conversationView({ conversation: conversationRow({ id: "conv-target" }) }),
      groupConversationView({ conversation: { id: "conv-krag", title: "Krąg budżetowy" } }),
    ];
    renderForward();
    expect(target("Krąg budżetowy")).toBeInTheDocument();
    expect(h.peerCalls.at(-1)).toEqual([CHAT_IDS.peer]);
  });

  it("lista staje w komplecie: przed nazwami nie ma nawet kręgów", () => {
    h.views = [
      groupConversationView({ conversation: { id: "conv-krag", title: "Krąg budżetowy" } }),
    ];
    h.peers = undefined;
    h.peersState = { isLoading: true };
    renderForward();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByText(chatPl.chat.forward.noTargets)).toBeNull();
  });

  it("awaria wczytania: jeden komunikat, a ponowienie pyta tylko o to, co zawiodło", () => {
    const refetchPeers = vi.fn();
    const refetchList = vi.fn();
    h.peers = undefined;
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    h.conversationsState = { refetch: refetchList };
    h.peersState = { isLoadingError: true, refetch: refetchPeers };
    renderForward();
    expect(screen.getByRole("status")).toHaveTextContent(chatPl.chat.threadShare.loadError);
    expect(screen.queryByText(chatPl.chat.forward.noTargets)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: chatPl.people.retry }));
    expect(refetchPeers).toHaveBeenCalledTimes(1);
    expect(refetchList).not.toHaveBeenCalled();
  });

  it("zamknięte okno nie pyta o rozmowy ani o nazwy", () => {
    renderForward({ message: null });
    expect(h.peerCalls).toHaveLength(0);
  });

  it("filtruje cele po nazwie rozstrzygniętej", () => {
    h.views = [
      conversationView({ conversation: conversationRow({ id: "conv-a" }) }),
      conversationView({
        conversation: conversationRow({ id: "conv-b" }),
        peers: [
          {
            ...conversationView().peers[0]!,
            user_id: CHAT_IDS.peerTwo,
            conversation_id: "conv-b",
          },
        ],
      }),
    ];
    h.peers = peerProfileMap([
      peerProfile(),
      peerProfile({ id: CHAT_IDS.peerTwo, display_name: "Marek Kowalski" }),
    ]);
    renderForward();

    fireEvent.change(screen.getByLabelText(chatPl.chat.searchConversations), {
      target: { value: "marek" },
    });
    expect(screen.getByText("Marek Kowalski")).toBeTruthy();
    expect(screen.queryByText("Anna Nowak")).toBeNull();
  });

  it("ma jeden krzyżyk, który zamyka dialog", () => {
    h.views = [conversationView({ conversation: conversationRow({ id: "conv-target" }) })];
    const onClose = vi.fn();
    renderForward({ onClose });
    expect(document.querySelectorAll("button svg.lucide-x")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.close }));
    expect(onClose).toHaveBeenCalled();
  });
});
