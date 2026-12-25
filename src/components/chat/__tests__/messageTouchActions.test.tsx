// Działania na wiadomości POD PALCEM: stuknięcie w dymek otwiera rząd celów 44 px.
//
// Osobny plik, bo `MessageList.test.tsx` podstawia atrapę dymka, a tutaj dowodem
// jest sklejenie PRAWDZIWEGO dymka z listą: który węzeł zbiera stuknięcie, co je
// pochłania (link, zdjęcie, głosówka) i czy otwarcie rzędu nie renderuje całej
// historii od nowa.
//
// happy-dom nie ładuje arkusza, więc elementy z `pointer-coarse:hidden` są tu
// osiągalne. Dlatego każda asercja szuka przycisku W RZĘDZIE, nigdy w całym oknie.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createPortal } from "react-dom";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { QUICK_REACTIONS } from "@/lib/chat/emojiQuick";
import type { ChatMessage } from "@/lib/chat/types";
import { CHAT_IDS, chatMessage, reactionRow } from "@/test/chat/fixtures";

const h = vi.hoisted(() => ({
  textRenders: new Map<string, number>(),
  toast: { success: vi.fn(), error: vi.fn() },
  portalTarget: null as HTMLElement | null,
}));

vi.mock("sonner", () => ({ toast: h.toast }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

// Licznik renderów treści na PRAWDZIWYM komponencie - strażnik memoizacji dymka.
vi.mock("../ChatMessageText", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../ChatMessageText")>();
  return {
    ChatMessageText: ({ text }: { text: string }) => {
      h.textRenders.set(text, (h.textRenders.get(text) ?? 0) + 1);
      return <actual.ChatMessageText text={text} />;
    },
  };
});

// Załączniki ciągną podpisane adresy ze storage. Atrapa zachowuje to, co liczy
// się dla stuknięcia: zdjęcie jest PRZYCISKIEM z podglądem w portalu, a głosówka
// ma własne sterowanie.
vi.mock("../MessageAttachments", () => ({
  MessageAttachments: ({ message }: { message: ChatMessage }) =>
    message.kind === "audio" ? (
      <audio data-testid="audio" />
    ) : (
      <>
        <button type="button">Zdjęcie testowe</button>
        {h.portalTarget && createPortal(<div>Podgląd w portalu</div>, h.portalTarget)}
      </>
    ),
}));

import { MessageList, type MessageListProps } from "../MessageList";

const L = chatPl.chat;
const MINE = "Moja wiadomość testowa";
const THEIRS = "Cudza wiadomość testowa";

const mineMessage = chatMessage({ id: "m-mine", sender_id: CHAT_IDS.me, body: MINE });
const theirMessage = chatMessage({ id: "m-their", sender_id: CHAT_IDS.peer, body: THEIRS });

let coarse = true;
const clipboardWrite = vi.fn<(text: string) => Promise<void>>();

function listProps(overrides: Partial<MessageListProps> = {}): MessageListProps {
  return {
    lang: "pl",
    myUserId: CHAT_IDS.me,
    messages: [theirMessage, mineMessage],
    reactions: new Map(),
    peerName: "Zofia Testowa",
    peerAvatarUrl: null,
    peerLastReadAt: null,
    peerTyping: false,
    hasOlder: false,
    loadingOlder: false,
    onLoadOlder: vi.fn(),
    onReact: vi.fn(),
    onReply: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onDiscardFailed: vi.fn(),
    onRetryFailed: vi.fn(),
    onToggleStar: vi.fn(),
    onForward: vi.fn(),
    canEdit: (message) => message.sender_id === CHAT_IDS.me,
    ...overrides,
  };
}

function renderList(overrides: Partial<MessageListProps> = {}) {
  const props = listProps(overrides);
  const view = render(
    <>
      <MessageList {...props} />
      <textarea data-chat-composer-input="" aria-label="Pole testowe" />
    </>,
  );
  return { ...view, props };
}

const actions = () => screen.queryByRole("group", { name: L.messageActions });
const openActions = () => screen.getByRole("group", { name: L.messageActions });
const action = (name: string) => within(openActions()).getByRole("button", { name });
const actionNames = () =>
  within(openActions())
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label"));
/** Wiadomość, pod którą stoi rząd. */
const openFor = () =>
  actions()?.closest<HTMLElement>("[data-message-id]")?.dataset.messageId ?? null;

beforeEach(() => {
  coarse = true;
  h.textRenders.clear();
  h.toast.success.mockReset();
  h.toast.error.mockReset();
  h.portalTarget = null;
  clipboardWrite.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === "(pointer: coarse)" && coarse,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: () => false,
    })),
  );
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: clipboardWrite },
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("stuknięcie w dymek", () => {
  it("otwiera rząd tej jednej wiadomości, a drugie stuknięcie go zamyka", () => {
    renderList();
    expect(actions()).toBeNull();

    fireEvent.click(screen.getByText(THEIRS));
    expect(openFor()).toBe("m-their");

    fireEvent.click(screen.getByText(THEIRS));
    expect(actions()).toBeNull();
  });

  it("w innym dymku przenosi rząd, a w pustym miejscu go zamyka", () => {
    renderList();
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.click(screen.getByText(MINE));
    expect(screen.getAllByRole("group")).toHaveLength(1);
    expect(openFor()).toBe("m-mine");

    fireEvent.click(screen.getByRole("log"));
    expect(actions()).toBeNull();
  });

  it("w link, zdjęcie albo głosówkę należy do nich, nie do rzędu", () => {
    renderList({
      messages: [
        chatMessage({ id: "m-link", body: "Zobacz https://example.org/raport" }),
        chatMessage({ id: "m-img", kind: "image", body: null, attachment_path: "t/foto.png" }),
        chatMessage({
          id: "m-audio",
          kind: "audio",
          body: null,
          attachment_path: "t/nagranie.webm",
          attachment_mime: "audio/webm",
        }),
      ],
    });
    // Emulator naprawdę poszedłby pod adres linku, a test nie rusza sieci.
    document.addEventListener("click", (event) => event.preventDefault(), {
      capture: true,
      once: true,
    });
    fireEvent.click(screen.getByRole("link"));
    expect(actions()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Zdjęcie testowe" }));
    expect(actions()).toBeNull();
    fireEvent.click(screen.getByTestId("audio"));
    expect(actions()).toBeNull();
  });

  it("w podgląd zdjęcia narysowany w portalu nie rusza rzędu", () => {
    h.portalTarget = document.body.appendChild(document.createElement("div"));
    renderList({
      messages: [
        theirMessage,
        chatMessage({ id: "m-img", kind: "image", body: null, attachment_path: "t/foto.png" }),
      ],
    });
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.click(screen.getByText("Podgląd w portalu"));
    expect(openFor()).toBe("m-their");
    h.portalTarget.remove();
  });

  it("kończące zaznaczanie tekstu niczego nie otwiera", () => {
    renderList();
    const selection = window.getSelection();
    if (!selection) throw new Error("test: brak zaznaczenia w emulatorze");
    vi.spyOn(selection, "isCollapsed", "get").mockReturnValue(false);
    vi.spyOn(window, "getSelection").mockReturnValue(selection);
    fireEvent.click(screen.getByText(THEIRS));
    expect(actions()).toBeNull();
  });

  it("myszą nie otwiera niczego - tam działa rząd po najechaniu", () => {
    coarse = false;
    renderList();
    fireEvent.click(screen.getByText(THEIRS));
    expect(actions()).toBeNull();
  });

  it("wysyłana, nieudana i cofnięta wiadomość nie mają rzędu ani przełącznika", () => {
    renderList({
      messages: [
        chatMessage({ id: "m-pending", sender_id: CHAT_IDS.me, body: "W locie", pending: true }),
        chatMessage({ id: "m-failed", sender_id: CHAT_IDS.me, body: "Nieudana", failed: true }),
        chatMessage({ id: "m-deleted", deleted_at: new Date().toISOString() }),
      ],
    });
    for (const text of ["W locie", "Nieudana", L.deletedMessage]) {
      fireEvent.click(screen.getByText(text));
      expect(actions()).toBeNull();
    }
    expect(screen.queryByRole("button", { name: L.messageActions })).toBeNull();
  });

  it("nie renderuje dymków od nowa", () => {
    renderList();
    const before = new Map(h.textRenders);
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.click(screen.getByText(MINE));
    expect(actions()).not.toBeNull();
    expect(h.textRenders).toEqual(before);
  });
});

describe("zawartość rzędu", () => {
  it("cudza wiadomość: bez edycji i usuwania", () => {
    renderList();
    fireEvent.click(screen.getByText(THEIRS));
    expect(actionNames()).toEqual([L.react, L.reply, L.copyMessage, L.star.add, L.forward.action]);
  });

  it("cudzą wiadomość da się zgłosić, własnej nie", () => {
    const onReport = vi.fn();
    renderList({ onReport });
    fireEvent.click(screen.getByText(MINE));
    expect(actionNames()).not.toContain(L.reportMessage);

    fireEvent.click(screen.getByText(THEIRS));
    expect(actionNames().at(-1)).toBe(L.reportMessage);
    expect(actionNames()).toHaveLength(6);
    fireEvent.click(action(L.reportMessage));
    expect(onReport).toHaveBeenCalledWith(theirMessage);
    expect(actions()).toBeNull();
  });

  it("własna wiadomość dokłada edycję (tylko w oknie edycji) i usuwanie", () => {
    const view = renderList();
    fireEvent.click(screen.getByText(MINE));
    expect(actionNames().slice(-2)).toEqual([L.editMessage, L.deleteMessage]);
    view.unmount();

    renderList({ canEdit: () => false });
    fireEvent.click(screen.getByText(MINE));
    expect(actionNames()).not.toContain(L.editMessage);
    expect(actionNames()).toContain(L.deleteMessage);
  });

  it("bez prawa pisania nie ma „odpowiedz” ani w rzędzie, ani w menu przytrzymania", () => {
    renderList({ onReply: undefined });
    expect(screen.queryByRole("button", { name: L.reply })).toBeNull();
    fireEvent.click(screen.getByText(THEIRS));
    expect(actionNames()).toEqual([L.react, L.copyMessage, L.star.add, L.forward.action]);
    fireEvent.contextMenu(screen.getByText(THEIRS));
    expect(screen.getByRole("menuitem", { name: L.copyMessage })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: L.reply })).toBeNull();
  });

  it("załącznika nie da się przekazać, a bez podpisu także skopiować", () => {
    renderList({
      messages: [
        chatMessage({ id: "m-img", kind: "image", body: "Podpis", attachment_path: "t/foto.png" }),
      ],
    });
    fireEvent.click(screen.getByText("Podpis"));
    expect(actionNames()).toEqual([L.react, L.reply, L.copyMessage, L.star.add]);
  });

  it("każdy przycisk ma cel 44 px", () => {
    renderList();
    fireEvent.click(screen.getByText(MINE));
    for (const button of within(openActions()).getAllByRole("button")) {
      expect(button).toHaveClass("h-11", "w-11", "min-w-9", "rounded-[6px]");
    }
    // Siedem przycisków przy 320 px zwęża się do jednego rzędu, zamiast łamać do dwóch.
    expect(openActions()).not.toHaveClass("flex-wrap");
  });
});

describe("działania", () => {
  const cases = [
    { name: L.reply, handler: "onReply", args: [mineMessage] },
    { name: L.star.add, handler: "onToggleStar", args: [mineMessage, false] },
    { name: L.forward.action, handler: "onForward", args: [mineMessage] },
    { name: L.editMessage, handler: "onEdit", args: [mineMessage] },
    { name: L.deleteMessage, handler: "onDelete", args: [mineMessage] },
  ] as const;

  it.each(cases)("„$name” woła $handler raz i zamyka rząd", ({ name, handler, args }) => {
    const { props } = renderList();
    fireEvent.click(screen.getByText(MINE));
    fireEvent.click(action(name));
    expect(props[handler]).toHaveBeenCalledTimes(1);
    expect(props[handler]).toHaveBeenCalledWith(...args);
    expect(actions()).toBeNull();
  });

  it("kopiowanie potwierdza skutek, a przy odmowie przeglądarki mówi o niej", async () => {
    renderList();
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.click(action(L.copyMessage));
    expect(clipboardWrite).toHaveBeenCalledWith(THEIRS);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith(L.messageCopied));
    expect(actions()).toBeNull();

    clipboardWrite.mockRejectedValueOnce(new Error("odmowa"));
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.click(action(L.copyMessage));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(L.messageCopyFailed));
  });

  it("w kręgu kopiuje nazwy zamiast slugów", () => {
    renderList({
      messages: [chatMessage({ id: "m-at", sender_id: CHAT_IDS.peer, body: "Do @anna-testowa" })],
      mentionNames: new Map([["anna-testowa", "Anna Testowa"]]),
    });
    fireEvent.click(screen.getByText("Do @anna-testowa"));
    fireEvent.click(action(L.copyMessage));
    expect(clipboardWrite).toHaveBeenCalledWith("Do @Anna Testowa");
  });

  it("reakcja podmienia rząd na sześć emotek i niesie własną dotychczasową", () => {
    const { props } = renderList({
      reactions: new Map([
        ["m-their", [reactionRow({ message_id: "m-their", user_id: CHAT_IDS.me, emoji: "👍" })]],
      ]),
    });
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.click(action(L.react));
    expect(actionNames()).toEqual([L.react, ...QUICK_REACTIONS]);
    expect(action("👍").getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(action("❤️"));
    expect(props.onReact).toHaveBeenCalledTimes(1);
    expect(props.onReact).toHaveBeenCalledWith(theirMessage, "❤️", "👍");
    expect(actions()).toBeNull();
  });

  it("z emotek da się wrócić do działań bez wybierania", () => {
    const { props } = renderList();
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.click(action(L.react));
    fireEvent.click(action(L.react));
    expect(actionNames()).toContain(L.reply);
    expect(props.onReact).not.toHaveBeenCalled();
  });

  it("„reaguj” z menu przytrzymania otwiera emotki w rzędzie, nie niewidoczne okienko", async () => {
    renderList();
    fireEvent.contextMenu(screen.getByText(THEIRS));
    fireEvent.click(screen.getByRole("menuitem", { name: L.react }));
    await waitFor(() => expect(openFor()).toBe("m-their"));
    expect(actionNames()).toEqual([L.react, ...QUICK_REACTIONS]);
  });
});

describe("przycisk powrotu na dół", () => {
  it("znika, dopóki otwarty rząd jest w kadrze - stoi nad jego ostatnim działaniem", () => {
    let rowTop = 250;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.getAttribute("role") === "log"
        ? new DOMRect(0, 0, 360, 300)
        : new DOMRect(0, rowTop, 264, 44);
    });
    renderList();
    const log = screen.getByRole("log");
    for (const [name, value] of [
      ["scrollHeight", 1000],
      ["clientHeight", 300],
    ] as const) {
      Object.defineProperty(log, name, { value, configurable: true });
    }
    fireEvent.scroll(log);
    const down = () => screen.queryByRole("button", { name: L.scrollToBottom });
    expect(down()).toBeInTheDocument();
    fireEvent.click(screen.getByText(MINE));
    expect(action(L.deleteMessage)).toBeInTheDocument();
    expect(down()).toBeNull();
    // Rząd odjechał za krawędź listy: bez przycisku nie byłoby widać nowych wiadomości.
    rowTop = 700;
    fireEvent.scroll(log);
    expect(actions()).toBeInTheDocument();
    expect(down()).toBeInTheDocument();
    rowTop = 250;
    fireEvent.scroll(log);
    expect(down()).toBeNull();
    fireEvent.click(screen.getByText(MINE));
    expect(actions()).toBeNull();
    expect(down()).toBeInTheDocument();
  });
});

describe("przytrzymanie palca", () => {
  const hold = (element: HTMLElement) => {
    vi.useFakeTimers();
    try {
      fireEvent.pointerDown(element, { pointerType: "touch" });
      act(() => vi.advanceTimersByTime(1000));
    } finally {
      vi.useRealTimers();
    }
  };

  it("na treści otwiera menu wiadomości, a na linku zostawia menu przeglądarki", () => {
    renderList({
      messages: [chatMessage({ id: "m-link", body: "Zobacz https://example.org/raport" })],
    });
    hold(screen.getByRole("link"));
    expect(screen.queryByRole("menu")).toBeNull();
    hold(screen.getByText(/^Zobacz/));
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
});

describe("zamykanie bez wyboru", () => {
  it("fokus w polu wiadomości chowa rząd", () => {
    renderList();
    fireEvent.click(screen.getByText(THEIRS));
    fireEvent.focusIn(screen.getByLabelText("Pole testowe"));
    expect(actions()).toBeNull();
  });

  it("Escape chowa rząd, oddaje fokus przełącznikowi i nie zamyka okna rozmowy", () => {
    const onKeyDown = vi.fn();
    const props = listProps();
    render(
      <div onKeyDown={onKeyDown}>
        <MessageList {...props} />
      </div>,
    );
    const [toggle] = screen.getAllByText(L.messageActions);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-controls")).toBe(openActions().id);

    const reply = action(L.reply);
    reply.focus();
    // Szuflada doku słucha na dokumencie, czyli tam gdzie React, i ustępuje tylko
    // `defaultPrevented` - samo zatrzymanie propagacji jej nie powstrzyma.
    expect(fireEvent.keyDown(reply, { key: "Escape" })).toBe(false);
    expect(actions()).toBeNull();
    expect(document.activeElement).toBe(toggle);
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it("zniknięcie wiadomości zabiera jej rząd", () => {
    const { rerender } = render(<MessageList {...listProps()} />);
    fireEvent.click(screen.getByText(THEIRS));
    rerender(<MessageList {...listProps({ messages: [mineMessage] })} />);
    expect(actions()).toBeNull();
  });
});
