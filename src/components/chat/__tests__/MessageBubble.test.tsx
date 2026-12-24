// Dymek jednej wiadomości: co widać i co da się kliknąć w każdym jej stanie
// (moja i cudza, wysyłana, nieudana, edytowana, usunięta, przekazana, z cytatem,
// z załącznikiem, z samych emotek) oraz z jaką wiadomością wychodzi handler.
//
// Załączniki mają własne testy, tu są atrapą pokazującą otrzymane dane.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { smallTouchTargets } from "@/test/touchTargets";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BASE_ISO, CHAT_IDS, chatMessage, isoOffset, reactionRow } from "@/test/chat/fixtures";
import { QUICK_REACTIONS } from "@/lib/chat/emojiQuick";
import type { ReceiptState } from "@/lib/chat/receipts";
import { clockTime } from "@/lib/chat/time";

vi.mock("../MessageAttachments", () => ({
  MessageAttachments: ({ message, mine }: { message: ChatMessage; mine: boolean }) => (
    <div data-testid="attachments" data-message={message.id} data-mine={String(mine)} />
  ),
}));

import type { ReactorProfile } from "@/lib/chat/thread";
import type { ChatMessage } from "@/lib/chat/types";
import { MessageBubble, type MessageBubbleProps } from "../MessageBubble";

const t = chatPl.chat;
const BODY = "Zdanie testowe o niczym";

function bubbleProps(overrides: Partial<MessageBubbleProps> = {}): MessageBubbleProps {
  return {
    message: chatMessage({ body: BODY }),
    mine: false,
    lang: "pl",
    groupStart: true,
    groupEnd: true,
    reactions: [],
    myUserId: CHAT_IDS.me,
    editable: false,
    onReact: vi.fn(),
    onReply: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onDiscardFailed: vi.fn(),
    ...overrides,
  };
}

/** Render w `TooltipProvider` - bez niego tooltipy reakcji wywracają render. */
function renderBubble(overrides: Partial<MessageBubbleProps> = {}) {
  const props = bubbleProps(overrides);
  const view = render(
    <TooltipProvider delayDuration={0}>
      <MessageBubble {...props} />
    </TooltipProvider>,
  );
  return { ...view, props };
}

/** Powierzchnia dymka: kolor, promień i marker, od którego rusza lot wiadomości. */
function surface(container: HTMLElement): HTMLElement {
  const found = container.querySelector<HTMLElement>("[data-chat-bubble]");
  if (!found) throw new Error("test: brak dymka");
  return found;
}

/** Prawy przycisk myszy na treści dymka - zdarzenie bąbelkuje do wyzwalacza. */
function openContextMenu(target: Element): HTMLElement {
  fireEvent.contextMenu(target);
  return screen.getByRole("menu");
}

function menuItem(name: string): HTMLElement {
  return screen.getByRole("menuitem", { name });
}

/** Nazwa cytatu to polecenie, autor i treść; szukamy po samym poleceniu. */
function quote(): HTMLElement {
  return screen.getByRole("button", { name: new RegExp(`^${t.jumpToReplied}`) });
}

/** Etykieta chipa reakcji składa się z tytułu, listy osób i podpowiedzi. */
function reactorsTitle(emoji: string): string {
  return t.reactions.reactorsTitle.replace("{{emoji}}", emoji);
}

/** Inicjał w kółku reagującego - ta sama reguła, co w komponencie. */
function initialOf(label: string): string {
  return label.trim().charAt(0).toUpperCase();
}

function chip(emoji: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`button[data-emoji="${emoji}"]`);
  if (!found) throw new Error(`test: brak chipa reakcji ${emoji}`);
  return found;
}

const clipboardWrite = vi.fn();
let originalClipboard: PropertyDescriptor | undefined;

beforeEach(() => {
  clipboardWrite.mockReset();
  originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: clipboardWrite },
  });
});

afterEach(() => {
  cleanup();
  if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

describe("kierunek dymka i własność wiadomości", () => {
  it("własna wiadomość stoi po prawej w kolorze motywu i daje się usunąć", () => {
    const { container, props } = renderBubble({ mine: true });
    expect(container.firstElementChild).toHaveClass("items-end");
    expect(surface(container).className).toContain("--chat-user-from");
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.deleteMessage));
    expect(props.onDelete).toHaveBeenCalledWith(props.message);
  });

  it("cudza wiadomość stoi po lewej na neutralnej powierzchni i NIE ma czym jej usunąć", () => {
    const { container } = renderBubble({ mine: false });
    expect(container.firstElementChild).toHaveClass("items-start");
    expect(surface(container).className).toContain("--chat-peer-surface");
    openContextMenu(screen.getByText(BODY));
    expect(screen.queryByRole("menuitem", { name: t.deleteMessage })).toBeNull();
  });

  it("dymek w środku serii zwęża wspólne narożniki po SWOJEJ stronie", () => {
    const middle = { groupStart: false, groupEnd: false };
    const own = renderBubble({ mine: true, ...middle });
    expect(surface(own.container)).toHaveClass("rounded-[16px]", "rounded-tr-[5px]");
    expect(surface(own.container)).toHaveClass("rounded-br-[5px]");
    expect(surface(own.container).className).not.toMatch(/rounded-[tb]l-/);
    own.unmount();

    const theirs = renderBubble({ mine: false, ...middle });
    expect(surface(theirs.container)).toHaveClass("rounded-tl-[5px]", "rounded-bl-[5px]");
    expect(surface(theirs.container).className).not.toMatch(/rounded-[tb]r-/);
  });

  it("pojedyncza wiadomość ma wszystkie narożniki pełne", () => {
    const { container } = renderBubble({ mine: true });
    expect(surface(container).className).not.toContain("[5px]");
  });
});

describe("potwierdzenia odbioru", () => {
  const cases: ReadonlyArray<{ state: ReceiptState; over: Partial<MessageBubbleProps> }> = [
    { state: "pending", over: { message: chatMessage({ body: BODY, pending: true }) } },
    { state: "sent", over: {} },
    { state: "delivered", over: { peerLastDeliveredAt: isoOffset(1) } },
    { state: "read", over: { peerLastReadAt: isoOffset(1) } },
  ];

  it.each(cases)("stan $state ma własną etykietę w stopce", ({ state, over }) => {
    renderBubble({ mine: true, ...over });
    expect(screen.getByLabelText(t.receipt[state])).toBeTruthy();
  });

  it("potwierdzenie to opisany obraz, a kolejne stany nie zmieniają jego miejsca", () => {
    const drawings = new Map<ReceiptState, string>();
    const boxes = new Set<string>();
    for (const { state, over } of cases) {
      const view = renderBubble({ mine: true, ...over });
      const mark = screen.getByRole("img", { name: t.receipt[state] });
      drawings.set(state, mark.innerHTML);
      boxes.add(mark.className);
      expect((mark.getAttribute("style") ?? "").includes("--chat-user-tick-read")).toBe(
        state === "read",
      );
      view.unmount();
    }
    // Ta sama szerokość w każdym stanie: przejście zegar -> fajka nie rusza tekstu.
    expect(boxes.size).toBe(1);
    // Stan widać z samego rysunku, nie tylko z koloru.
    expect(new Set(drawings.values()).size).toBe(4);
  });

  it("godzina i „przekazano” na własnym dymku biorą kolor jego tekstu, nie szarość strony", () => {
    // Motyw witryny koloruje `p` wprost, więc na dymku nie może stać żaden akapit.
    const { container } = renderBubble({
      mine: true,
      message: chatMessage({ body: BODY, forwarded: true }),
    });
    const bubble = surface(container);
    expect(bubble.className).toContain("--chat-user-foreground");
    expect(bubble.querySelector("p, .text-muted-foreground")).toBeNull();
    expect(within(bubble).getByText(clockTime(BASE_ISO, "pl"))).toBeTruthy();
    expect(within(bubble).getByText(t.forward.tag)).toBeTruthy();
  });

  it("godzina samych emotek stoi na neutralnej powierzchni i stamtąd bierze kolory", () => {
    renderBubble({
      mine: true,
      message: chatMessage({ body: "👍" }),
      peerLastReadAt: isoOffset(1),
    });
    const mark = screen.getByRole("img", { name: t.receipt.read });
    expect(mark.getAttribute("style")).toContain("--chat-tick-read-surface");
    expect(mark.parentElement).toHaveClass("text-muted-foreground");
  });

  it("cudza wiadomość NIE pokazuje potwierdzeń (to stan mojego odczytu)", () => {
    renderBubble({ mine: false, peerLastReadAt: isoOffset(1), peerLastDeliveredAt: isoOffset(1) });
    for (const state of ["pending", "sent", "delivered", "read"] as const) {
      expect(screen.queryByLabelText(t.receipt[state])).toBeNull();
    }
  });

  it("własna wiadomość COFNIĘTA nie potwierdza już niczego", () => {
    renderBubble({
      mine: true,
      peerLastReadAt: isoOffset(1),
      message: chatMessage({ body: BODY, deleted_at: isoOffset(2) }),
    });
    expect(screen.queryByLabelText(t.receipt.read)).toBeNull();
    expect(screen.queryByLabelText(t.receipt.sent)).toBeNull();
  });

  it("nieudana wysyłka nie udaje ani wysłanej, ani wysyłanej", () => {
    renderBubble({ mine: true, message: chatMessage({ body: BODY, failed: true }) });
    for (const state of ["pending", "sent"] as const) {
      expect(screen.queryByLabelText(t.receipt[state])).toBeNull();
    }
    expect(screen.getByText(t.sendFailed)).toBeTruthy();
  });
});

describe("znaczniki w stopce", () => {
  it("edytowana wiadomość mówi o tym w stopce", () => {
    renderBubble({ message: chatMessage({ body: BODY, edited_at: isoOffset(3) }) });
    expect(screen.getByText(t.edited)).toBeTruthy();
  });

  it("nieedytowana wiadomość NIE dokłada znacznika ani kropki", () => {
    renderBubble();
    expect(screen.queryByText(t.edited)).toBeNull();
    expect(screen.queryByText("·")).toBeNull();
  });

  it("stopka niesie godzinę wiadomości w formacie języka rozmowy", () => {
    renderBubble({ lang: "pl" });
    expect(screen.getByText(clockTime(BASE_ISO, "pl"))).toBeTruthy();
  });

  it("gwiazdka w stopce jest opisana, nie tylko żółta", () => {
    renderBubble({ starred: true, onToggleStar: vi.fn() });
    expect(screen.getByLabelText(t.star.starred)).toBeTruthy();
  });

  it("przekazana wiadomość ujawnia, że nie jest oryginałem", () => {
    renderBubble({ message: chatMessage({ body: BODY, forwarded: true }) });
    expect(screen.getByText(t.forward.tag)).toBeTruthy();
  });

  it("zwykła wiadomość nie udaje przekazanej", () => {
    renderBubble();
    expect(screen.queryByText(t.forward.tag)).toBeNull();
  });
});

describe("wiadomość cofnięta (nagrobek)", () => {
  const deleted = chatMessage({ body: BODY, deleted_at: isoOffset(2) });

  it("pokazuje nagrobek i NIE zostawia oryginalnej treści w DOM", () => {
    renderBubble({ mine: true, message: deleted });
    expect(screen.getByText(t.deletedMessage)).toBeTruthy();
    expect(screen.queryByText(BODY)).toBeNull();
  });

  it("nie da się już odpowiedzieć, zareagować, edytować ani usunąć", () => {
    renderBubble({ mine: true, editable: true, message: deleted, onToggleStar: vi.fn() });
    for (const label of [t.reply, t.react, t.editMessage, t.deleteMessage, t.star.add]) {
      expect(screen.queryByRole("button", { name: label })).toBeNull();
    }
  });

  it("prawy przycisk myszy NIE otwiera menu nad nagrobkiem", () => {
    renderBubble({ mine: true, message: deleted });
    fireEvent.contextMenu(screen.getByText(t.deletedMessage));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("cofnięcie wygrywa z regułą samego emoji - żadnego powiększenia", () => {
    renderBubble({ message: chatMessage({ body: "🎉", deleted_at: isoOffset(2) }) });
    expect(screen.getByText(t.deletedMessage)).toBeTruthy();
    expect(screen.queryByText("🎉")).toBeNull();
  });
});

it("cytat, reakcje i ponowienie wysyłki mają pod palcem 44 px", () => {
  const { container } = renderBubble({
    mine: true,
    message: chatMessage({ body: BODY, failed: true }),
    repliedMessage: chatMessage({ id: "msg-oryginal", body: "Pytanie o termin" }),
    repliedAuthorName: "Zofia Testowa",
    onRetryFailed: vi.fn(),
    onDiscardFailed: vi.fn(),
  });
  expect(quote()).toBeInTheDocument();
  expect(smallTouchTargets(container)).toEqual([]);
  cleanup();

  const rated = renderBubble({ reactions: [reactionRow()] });
  expect(rated.container.querySelector("[data-emoji]")).not.toBeNull();
  expect(smallTouchTargets(rated.container)).toEqual([]);
});

describe("cytat odpowiedzi", () => {
  it("skok do oryginału woła handler z identyfikatorem CYTOWANEJ wiadomości", () => {
    const onJumpToReply = vi.fn();
    const repliedMessage = chatMessage({ id: "msg-oryginal", body: "Pytanie o termin" });
    renderBubble({ repliedMessage, repliedAuthorName: "Zofia Testowa", onJumpToReply });

    fireEvent.click(quote());
    expect(onJumpToReply).toHaveBeenCalledWith("msg-oryginal");
  });

  it("nazwa cytatu mówi, dokąd prowadzi: autor i treść oryginału", () => {
    renderBubble({
      repliedMessage: chatMessage({ id: "msg-oryginal", body: "Pytanie o termin" }),
      repliedAuthorName: "Zofia Testowa",
    });
    expect(quote()).toHaveAccessibleName(`${t.jumpToReplied}: Zofia Testowa, Pytanie o termin`);
  });

  it("cytat pokazuje autora i treść oryginału", () => {
    renderBubble({
      repliedMessage: chatMessage({ id: "msg-oryginal", body: "Pytanie o termin" }),
      repliedAuthorName: "Zofia Testowa",
    });
    expect(screen.getByText(/Zofia Testowa/)).toBeTruthy();
    expect(screen.getByText("Pytanie o termin")).toBeTruthy();
  });

  it("cytat wiadomości cofniętej pokazuje nagrobek, nie odzyskaną treść", () => {
    renderBubble({
      repliedMessage: chatMessage({
        id: "msg-oryginal",
        body: "Treść do ukrycia",
        deleted_at: isoOffset(1),
      }),
      repliedAuthorName: "Zofia Testowa",
    });
    expect(screen.getByText(t.deletedMessage)).toBeTruthy();
    expect(screen.queryByText("Treść do ukrycia")).toBeNull();
  });

  it("cytat zdjęcia bez podpisu nazywa rodzaj, a nie pustkę", () => {
    renderBubble({
      repliedMessage: chatMessage({ id: "msg-foto", kind: "image", body: null }),
      repliedAuthorName: "Zofia Testowa",
    });
    expect(screen.getByText(t.photo)).toBeTruthy();
  });

  it("cytat głosówki nazywa ją wiadomością głosową, a nie plikiem", () => {
    renderBubble({
      repliedMessage: chatMessage({
        id: "msg-glos",
        kind: "audio",
        body: null,
        attachment_name: "nagranie.webm",
      }),
      repliedAuthorName: "Zofia Testowa",
    });
    expect(screen.getByText(t.voice.message)).toBeTruthy();
    expect(screen.queryByText("nagranie.webm")).toBeNull();
  });

  it("cytat pliku bez podpisu nazywa rodzaj", () => {
    renderBubble({
      repliedMessage: chatMessage({ id: "msg-plik", kind: "file", body: null }),
      repliedAuthorName: "Zofia Testowa",
    });
    expect(screen.getByText(t.file)).toBeTruthy();
  });

  it("bez handlera skoku przycisk nie wybucha (okno mogło już przewinąć wątek)", () => {
    renderBubble({
      repliedMessage: chatMessage({ id: "msg-oryginal", body: "Pytanie o termin" }),
      repliedAuthorName: undefined,
    });
    expect(() => fireEvent.click(quote())).not.toThrow();
  });

  it("wiadomość bez odpowiedzi nie dokłada przycisku skoku", () => {
    renderBubble();
    expect(screen.queryByRole("button", { name: new RegExp(t.jumpToReplied) })).toBeNull();
  });
});

describe("załączniki", () => {
  it.each(["image", "audio", "file"])("%s stoi w dymku razem z godziną", (kind) => {
    const { container } = renderBubble({
      mine: true,
      message: chatMessage({ id: "msg-plik", kind, body: null }),
    });
    const atom = within(surface(container)).getByTestId("attachments");
    expect(atom.dataset).toMatchObject({ message: "msg-plik", mine: "true" });
    expect(within(surface(container)).getByText(clockTime(BASE_ISO, "pl"))).toBeTruthy();
  });

  it("wiadomość tekstowa nie montuje załączników", () => {
    renderBubble();
    expect(screen.queryByTestId("attachments")).toBeNull();
  });

  it("podpis stoi w tym samym dymku co zdjęcie, z jedną godziną", () => {
    const { container } = renderBubble({
      message: chatMessage({ kind: "image", body: "Podpis pod zdjęciem" }),
    });
    expect(within(surface(container)).getByText("Podpis pod zdjęciem")).toBeTruthy();
    expect(screen.getAllByText(clockTime(BASE_ISO, "pl"))).toHaveLength(1);
  });

  it("podpis i cytat łamią się do szerokości zdjęcia, zamiast rozpychać dymek", () => {
    const { container } = renderBubble({
      message: chatMessage({ kind: "image", body: "Długi podpis pod zdjęciem" }),
      repliedMessage: chatMessage({ id: "cytowana", body: "Długi cytat" }),
    });
    expect(container.querySelector("[data-bubble-text]")).toHaveClass("w-0", "min-w-full");
    expect(quote()).toHaveClass("w-0", "min-w-full");
    cleanup();

    const text = renderBubble();
    expect(text.container.querySelector("[data-bubble-text]")).not.toHaveClass("w-0");
  });

  it("podpis z samych spacji nie zostawia pustej linii", () => {
    const { container } = renderBubble({ message: chatMessage({ kind: "image", body: "   " }) });
    expect(container.querySelector("[data-bubble-text]")).toBeNull();
  });

  it("przekazany załącznik też nosi znacznik przekazania", () => {
    renderBubble({ message: chatMessage({ kind: "file", body: null, forwarded: true }) });
    expect(screen.getByText(t.forward.tag)).toBeTruthy();
  });
});

describe("adresy w treści", () => {
  const URL_BODY = "Zobacz https://example.org/raport";

  it("treść i podpis zdjęcia dają prawdziwy link", () => {
    const view = renderBubble({ message: chatMessage({ body: URL_BODY }) });
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.org/raport");
    view.unmount();

    renderBubble({
      message: chatMessage({
        kind: "image",
        body: URL_BODY,
        attachment_path: `${CHAT_IDS.tenant}/foto.png`,
      }),
    });
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.org/raport");
  });

  it("cytat jest przyciskiem skoku, więc link w nim nie powstaje", () => {
    const { container } = renderBubble({
      message: chatMessage({ body: BODY, reply_to_id: "msg-0" }),
      repliedMessage: chatMessage({ id: "msg-0", body: URL_BODY }),
    });
    expect(container.textContent).toContain(URL_BODY);
    expect(container.querySelector("a")).toBeNull();
  });
});

describe("wiadomość z samych emotek", () => {
  const sizeOf = (body: string): string => {
    const view = renderBubble({ message: chatMessage({ body }) });
    const size = /text-\[([\d.]+)rem\]/.exec(screen.getByText(body).className)?.[1] ?? "";
    view.unmount();
    return size;
  };

  it("stoi bez dymka, tym większa, im mniej emotek", () => {
    const { container, unmount } = renderBubble({ message: chatMessage({ body: "🎉" }) });
    expect(surface(container).className).not.toMatch(/--chat-(user|peer)-/);
    unmount();
    const [one, five, eight] = ["🎉", "🎉🎉🎉🎉🎉", "🎉🎉🎉🎉🎉🎉🎉🎉"].map(
      (body) => +sizeOf(body),
    );
    expect(one).toBeGreaterThan(five);
    expect(five).toBeGreaterThan(eight);
  });

  it("emotka z tekstem zostaje zwykłą wiadomością w dymku", () => {
    const { container } = renderBubble({ message: chatMessage({ body: "🎉 gratulacje" }) });
    expect(surface(container).className).toContain("--chat-peer-surface");
    expect(screen.getByText("🎉 gratulacje").className).not.toContain("rem]");
  });

  it("przekazana albo z cytatem wraca do dymka, bo znacznik potrzebuje powierzchni", () => {
    for (const over of [
      { message: chatMessage({ body: "🎉", forwarded: true }) },
      { message: chatMessage({ body: "🎉" }), repliedMessage: chatMessage({ id: "m-0" }) },
    ]) {
      const { container, unmount } = renderBubble(over);
      expect(surface(container).className).toContain("--chat-peer-surface");
      unmount();
    }
  });
});

describe("reakcje", () => {
  const profiles: ReadonlyMap<string, ReactorProfile> = new Map([
    [CHAT_IDS.peer, { display_name: "Zofia Testowa", avatar_url: null }],
    [
      CHAT_IDS.peerTwo,
      { display_name: "Jan Przykładowy", avatar_url: "https://example.org/jan.png" },
    ],
  ]);

  const mixed = [
    reactionRow({ id: "rx-1", user_id: CHAT_IDS.peer, emoji: "👍" }),
    reactionRow({ id: "rx-2", user_id: CHAT_IDS.peerTwo, emoji: "👍" }),
    reactionRow({ id: "rx-3", user_id: CHAT_IDS.me, emoji: "❤️" }),
  ];

  it("brak reakcji nie zostawia pustego paska", () => {
    const { container } = renderBubble({ reactions: [] });
    expect(container.querySelector("[data-emoji]")).toBeNull();
  });

  it("chipy grupują po emotce, a liczba pojawia się od dwóch osób", () => {
    const { container } = renderBubble({ reactions: mixed, reactorProfiles: profiles });
    expect(container.querySelectorAll("[data-emoji]")).toHaveLength(2);
    expect(chip("👍").textContent).toContain("2");
    expect(chip("❤️").textContent).toBe("❤️");
  });

  it("własna reakcja jest ogłoszona jako wciśnięta, cudza nie", () => {
    renderBubble({ reactions: mixed, reactorProfiles: profiles });
    expect(chip("❤️").getAttribute("aria-pressed")).toBe("true");
    expect(chip("👍").getAttribute("aria-pressed")).toBe("false");
  });

  it("REGRESJA: pole dotyku chipa rośnie w dół, w odstęp rzędu, a nie na dymek", () => {
    renderBubble({ reactions: [reactionRow({ emoji: "👍" })] });
    const target = chip("👍");
    // 32 px przycisku i 12 px odstępu pod nim; w górę i w bok nic nie wystaje.
    expect(target).toHaveClass("pointer-coarse:min-h-8", "pointer-coarse:min-w-11");
    expect(target).toHaveClass("after:top-0", "after:inset-x-0", "pointer-coarse:after:-bottom-3");
    expect(target.className).not.toMatch(/after:-(inset|top)/);
    expect(target.parentElement).toHaveClass("pointer-coarse:gap-y-3", "pointer-coarse:pb-3");
  });

  it("klik chipa niesie AKTUALNĄ własną reakcję, żeby dało się ją przełączyć", () => {
    const { props } = renderBubble({ reactions: mixed, reactorProfiles: profiles });
    fireEvent.click(chip("👍"));
    expect(props.onReact).toHaveBeenCalledWith(props.message, "👍", "❤️");
  });

  it("etykieta chipa wymienia reagujących i podpowiada kierunek przełączenia", () => {
    renderBubble({ reactions: mixed, reactorProfiles: profiles });
    const foreign = chip("👍").getAttribute("aria-label") ?? "";
    expect(foreign).toContain(reactorsTitle("👍"));
    expect(foreign).toContain("Zofia Testowa");
    expect(foreign).toContain("Jan Przykładowy");
    expect(foreign).toContain(t.reactions.addHint);

    const own = chip("❤️").getAttribute("aria-label") ?? "";
    expect(own).toContain(t.reactions.you);
    expect(own).toContain(t.reactions.removeHint);
  });

  it("tooltip wymienia reagujących z nazwy, a inicjał jest dekoracją", () => {
    renderBubble({
      reactions: [
        reactionRow({ id: "rx-1", user_id: CHAT_IDS.peer, emoji: "👍" }),
        reactionRow({ id: "rx-2", user_id: CHAT_IDS.me, emoji: "👍" }),
      ],
      reactorProfiles: profiles,
    });
    fireEvent.focus(chip("👍"));

    const tip = screen.getByRole("tooltip");
    expect(within(tip).getByText(t.reactions.tooltip)).toBeTruthy();
    for (const name of ["Zofia Testowa", t.reactions.you]) {
      expect(within(tip).getByText(name)).toBeTruthy();
      expect(within(tip).getByText(initialOf(name)).closest('[aria-hidden="true"]')).toBeTruthy();
    }
  });

  it("reagujący bez profilu albo z pustą nazwą jest „Ktoś”", () => {
    renderBubble({
      reactions: [
        reactionRow({ id: "rx-1", user_id: CHAT_IDS.peer, emoji: "👍" }),
        reactionRow({ id: "rx-2", user_id: CHAT_IDS.stranger, emoji: "👍" }),
      ],
      reactorProfiles: new Map([[CHAT_IDS.peer, { display_name: "", avatar_url: null }]]),
    });
    // Nikt z tej dwójki nie ma nazwy - etykieta chipa nie może skleić przecinków
    // z pustych łańcuchów.
    const label = chip("👍").getAttribute("aria-label") ?? "";
    expect(label).toBe(`${reactorsTitle("👍")} • ${t.reactions.addHint}`);

    fireEvent.focus(chip("👍"));
    const tip = screen.getByRole("tooltip");
    expect(within(tip).getAllByText(t.reactions.someone)).toHaveLength(2);
  });
});

describe("wysyłka w toku i nieudana", () => {
  it("potwierdzenie wysyłki nie wymienia dymka, więc lot nie urywa się w połowie", () => {
    const props = bubbleProps({
      mine: true,
      message: chatMessage({ body: BODY, pending: true }),
    });
    const view = render(<MessageBubble {...props} />, { wrapper: TooltipProvider });
    const before = surface(view.container);
    view.rerender(<MessageBubble {...props} message={{ ...props.message, pending: false }} />);
    expect(surface(view.container)).toBe(before);
  });

  it("wiadomość w locie wygląda jak wysłana, ale nie daje akcji ani menu", () => {
    const { container, unmount } = renderBubble({
      mine: true,
      message: chatMessage({ body: BODY, pending: true }),
    });
    const inFlight = surface(container).className;
    unmount();
    // Przygaszenie dawało błysk przy każdym „Wyślij"; stan mówi zegar w stopce.
    const sent = renderBubble({ mine: true });
    expect(surface(sent.container).className).toBe(inFlight);
    sent.unmount();

    renderBubble({ mine: true, message: chatMessage({ body: BODY, pending: true }) });
    expect(screen.queryByRole("button", { name: t.reply })).toBeNull();
    expect(screen.queryByRole("button", { name: t.react })).toBeNull();

    fireEvent.contextMenu(screen.getByText(BODY));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("nieudana wysyłka nazywa awarię i daje dwa wyjścia, gdy jest czym ponowić", () => {
    const onRetryFailed = vi.fn();
    const message = chatMessage({ body: BODY, failed: true });
    const { props } = renderBubble({ mine: true, message, onRetryFailed });

    expect(screen.getByText(t.sendFailed)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.retry }));
    expect(onRetryFailed).toHaveBeenCalledWith(message);

    fireEvent.click(screen.getByRole("button", { name: t.discard }));
    expect(props.onDiscardFailed).toHaveBeenCalledWith(message);
  });

  it("bez handlera ponowienia zostaje samo odrzucenie - żadnego martwego przycisku", () => {
    renderBubble({ mine: true, message: chatMessage({ body: BODY, failed: true }) });
    expect(screen.queryByRole("button", { name: t.retry })).toBeNull();
    expect(screen.getByRole("button", { name: t.discard })).toBeTruthy();
  });

  it("nieudana wysyłka nie daje odpowiadania ani menu kontekstowego", () => {
    renderBubble({ mine: true, message: chatMessage({ body: BODY, failed: true }) });
    expect(screen.queryByRole("button", { name: t.reply })).toBeNull();
    fireEvent.contextMenu(screen.getByText(BODY));
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("rząd akcji przy dymku", () => {
  it("odpowiedź woła handler z wiadomością", () => {
    const { props } = renderBubble();
    fireEvent.click(screen.getByRole("button", { name: t.reply }));
    expect(props.onReply).toHaveBeenCalledWith(props.message);
  });

  it("reszta działań jest w menu: „Działania wiadomości” otwiera to samo, co prawy przycisk", () => {
    renderBubble({ mine: true, editable: true, onToggleStar: vi.fn(), onForward: vi.fn() });
    const more = screen.getByRole("button", { name: t.messageActions });
    expect(more).toHaveAttribute("aria-haspopup", "menu");
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      t.react,
      t.reply,
      t.copyMessage,
      t.star.add,
      t.forward.action,
      t.editMessage,
      t.deleteMessage,
    ]);
  });

  it("w zablokowanej rozmowie nie ma na co odpowiedzieć", () => {
    renderBubble({ onReply: undefined });
    expect(screen.queryByRole("button", { name: t.reply })).toBeNull();
    openContextMenu(screen.getByText(BODY));
    expect(screen.queryByRole("menuitem", { name: t.reply })).toBeNull();
  });

  it("pasek szybkich reakcji wysyła emoji i zamyka się po wyborze", () => {
    const { props } = renderBubble({
      reactions: [reactionRow({ id: "rx-1", user_id: CHAT_IDS.me, emoji: "❤️" })],
    });
    fireEvent.click(screen.getByRole("button", { name: t.react }));

    for (const emoji of QUICK_REACTIONS) {
      expect(screen.getByRole("button", { name: emoji })).toBeTruthy();
    }
    // Aktualna własna reakcja jest zaznaczona w pasku.
    expect(screen.getByRole("button", { name: "❤️" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "👍" }).getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "👍" }));
    expect(props.onReact).toHaveBeenCalledWith(props.message, "👍", "❤️");
    expect(screen.queryByRole("button", { name: "😂" })).toBeNull();
  });
});

describe("menu kontekstowe", () => {
  it("prawy przycisk myszy otwiera menu z odpowiedzią i kopiowaniem", () => {
    const { props } = renderBubble();
    openContextMenu(screen.getByText(BODY));

    fireEvent.click(menuItem(t.reply));
    expect(props.onReply).toHaveBeenCalledWith(props.message);
  });

  it("edycja z menu zostawia ognisko w polu wiadomości, a nie na przycisku menu", async () => {
    const field = document.body.appendChild(document.createElement("textarea"));
    // Pole bierze ognisko klatkę później, jak w kompozytorze.
    renderBubble({
      mine: true,
      editable: true,
      onEdit: () => requestAnimationFrame(() => field.focus()),
    });
    screen.getAllByRole("button")[0]!.focus();
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.editMessage));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(field).toHaveFocus();
    field.remove();
  });

  it("kopiowanie wkłada treść do schowka", () => {
    renderBubble();
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.copyMessage));
    expect(clipboardWrite).toHaveBeenCalledWith(BODY);
  });

  it("wiadomość bez treści nie proponuje kopiowania", () => {
    renderBubble({ message: chatMessage({ kind: "image", body: null }) });
    openContextMenu(screen.getByTestId("attachments"));
    expect(screen.queryByRole("menuitem", { name: t.copyMessage })).toBeNull();
  });

  it.each([
    { starred: false, label: t.star.add },
    { starred: true, label: t.star.remove },
  ])("gwiazdka (jest: $starred) woła handler z aktualnym stanem", ({ starred, label }) => {
    const onToggleStar = vi.fn();
    const { props } = renderBubble({ onToggleStar, starred });
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(label));
    expect(onToggleStar).toHaveBeenCalledWith(props.message, starred);
  });

  it("przekazanie w menu jest tylko dla tekstu", () => {
    const onForward = vi.fn();
    const view = renderBubble({ onForward });
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.forward.action));
    expect(onForward).toHaveBeenCalledTimes(1);
    view.unmount();

    renderBubble({
      onForward,
      message: chatMessage({ kind: "file", body: null }),
    });
    openContextMenu(screen.getByTestId("attachments"));
    expect(screen.queryByRole("menuitem", { name: t.forward.action })).toBeNull();
  });

  // Strażnik jednej kopii `@radix-ui/react-focus-scope`: przy kilku kopiach pułapka
  // menu odrzucała świeżo otwarty pasek reakcji i pozycja była martwa.
  it("pozycja „reaguj” otwiera pasek szybkich reakcji", () => {
    renderBubble();
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.react));
    expect(screen.getByRole("button", { name: "👍" })).toBeTruthy();
  });

  // Okienko reakcji kotwiczy się w bocznym rzędzie, a ten na dotyku jest ukryty.
  it.each([
    { pointer: "palcem", coarse: true },
    { pointer: "myszą", coarse: false },
  ])("„reaguj” wybrane $pointer trafia we właściwe miejsce", ({ coarse }) => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: coarse,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const onRequestReactions = vi.fn();
    const { props } = renderBubble({ onRequestReactions });
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.react));
    if (coarse) {
      expect(onRequestReactions).toHaveBeenCalledWith(props.message);
      expect(screen.queryByRole("button", { name: "👍" })).toBeNull();
    } else {
      expect(onRequestReactions).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "👍" })).toBeTruthy();
    }
    vi.unstubAllGlobals();
  });

  it("edycja i usuwanie pojawiają się w menu tylko wtedy, gdy wolno", () => {
    const view = renderBubble({ mine: false, editable: false });
    openContextMenu(screen.getByText(BODY));
    expect(screen.queryByRole("menuitem", { name: t.editMessage })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: t.deleteMessage })).toBeNull();
    view.unmount();

    const own = renderBubble({ mine: true, editable: true });
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.editMessage));
    expect(own.props.onEdit).toHaveBeenCalledWith(own.props.message);
  });

  it("usunięcie z menu woła handler z tą samą wiadomością", () => {
    const { props } = renderBubble({ mine: true });
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.deleteMessage));
    expect(props.onDelete).toHaveBeenCalledWith(props.message);
  });

  it("bez handlera gwiazdki menu nie pokazuje pozycji gwiazdki", () => {
    renderBubble();
    openContextMenu(screen.getByText(BODY));
    expect(screen.queryByRole("menuitem", { name: t.star.add })).toBeNull();
  });
});

describe("zgłoszenie wiadomości", () => {
  it("na cudzej wiadomości stoi w menu i oddaje TĘ wiadomość", () => {
    const message = chatMessage({ id: "msg-zla", body: BODY });
    const onReport = vi.fn();
    renderBubble({ message, onReport });
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.reportMessage));
    expect(onReport).toHaveBeenCalledWith(message);
  });

  it.each<[string, Partial<MessageBubbleProps>]>([
    ["własna", { mine: true }],
    ["cofnięta", { message: chatMessage({ body: null, deleted_at: BASE_ISO }) }],
    ["nieudana", { message: chatMessage({ body: BODY, failed: true }) }],
    ["bez handlera", { onReport: undefined }],
  ])("%s wiadomość nie ma czym się zgłosić", (_label, over) => {
    const { container } = renderBubble({ onReport: vi.fn(), ...over });
    fireEvent.contextMenu(surface(container));
    expect(screen.queryByRole("menuitem", { name: t.reportMessage })).toBeNull();
  });
});

describe("wzmianki członków kręgu", () => {
  const mentionNames = new Map([["anna-testowa", "Anna Testowa"]]);
  const mark = () => document.querySelector("[data-mention]");
  const RAW = "Pytanie do @anna-testowa";

  it("treść i podpis zdjęcia pokazują nazwę", () => {
    renderBubble({ message: chatMessage({ body: RAW }), mentionNames });
    expect(mark()?.textContent).toBe("@Anna Testowa");
    cleanup();
    renderBubble({
      message: chatMessage({ kind: "image", body: RAW }),
      mentionNames,
    });
    expect(mark()?.textContent).toBe("@Anna Testowa");
  });

  it("tło wzmianki ma tylko neutralny dymek, geometria jest wspólna", () => {
    renderBubble({ message: chatMessage({ body: RAW }), mentionNames });
    const theirs = mark()?.className.split(" ") ?? [];
    cleanup();
    renderBubble({ message: chatMessage({ body: RAW }), mentionNames, mine: true });
    const mine = mark()?.className.split(" ") ?? [];
    expect(theirs.filter((name) => !mine.includes(name))).toEqual(["bg-foreground/10"]);
    expect(mine.filter((name) => !theirs.includes(name))).toEqual([]);
  });

  it("kopiowanie oddaje treść tak, jak ją widać: z nazwą zamiast sluga", () => {
    renderBubble({ message: chatMessage({ body: RAW }), mentionNames });
    openContextMenu(mark() as Element);
    fireEvent.click(menuItem(t.copyMessage));
    expect(clipboardWrite).toHaveBeenCalledWith("Pytanie do @Anna Testowa");
  });

  it("cytat pokazuje nazwę jako zwykły tekst", () => {
    renderBubble({ repliedMessage: chatMessage({ id: "cytat", body: RAW }), mentionNames });
    expect(screen.getByText("Pytanie do @Anna Testowa")).toBeTruthy();
    expect(mark()).toBeNull();
  });
});
