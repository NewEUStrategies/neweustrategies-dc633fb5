// Dymek pojedynczej wiadomości - MACIERZ STANÓW JEDNEJ WIADOMOŚCI.
//
// PO CO TEN PLIK. `MessageBubble` stał na 67,1% linii i 13/31 funkcji, a
// nietrafione gałęzie skupiały się dokładnie tam, gdzie użytkownik traci
// najwięcej: potwierdzenia odbioru, nagrobek po cofnięciu wiadomości, reakcje
// i menu kontekstowe. Ten sam JSX obsługuje kilkanaście stanów naraz (moja
// kontra cudza, wysyłana, nieudana, edytowana, cofnięta, przekazana, z cytatem,
// z załącznikiem, samo emoji), więc pojedynczy "renderuje się" niczego tu nie
// dowodzi - dowodem jest RÓŻNICA między stanami.
//
// PRZEDMIOT DOWODU: co użytkownik WIDZI i co MOŻE KLIKNĄĆ w danym stanie, oraz
// z jaką wiadomością wychodzi handler. Każdy blok pilnuje jednej reguły, której
// złamanie jest odczuwalne: cofnięta wiadomość nie może zostawić treści w DOM,
// cudza wiadomość nie może dać przycisku usuwania, potwierdzenia nie mogą
// pokazywać się przy cudzych dymkach (wyciek informacji o odczycie).
//
// POZA ZAKRESEM (świadomie): atomy załącznika (`AttachmentContent` ma własny
// plik testowy i ciąga podpisane URL-e ze storage - tutaj są atrapami
// wystawiającymi swój kontrakt propsów), czysta arytmetyka potwierdzeń
// (`src/lib/chat/__tests__/receipts...`), reguła `isEmojiOnly` i wariant
// załącznika (`attachmentPresentation`) - tu sprawdzamy tylko ICH SKLEJENIE
// z DOM-em.
//
// RODO: żadnych prawdziwych osób - nadawcy to identyfikatory z `CHAT_IDS`,
// nazwy zmyślone ("Zofia Testowa", "Jan Przykładowy"), treści zmyślone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { smallTouchTargets } from "@/test/touchTargets";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BASE_ISO, CHAT_IDS, chatMessage, isoOffset, reactionRow } from "@/test/chat/fixtures";
import { QUICK_REACTIONS } from "@/lib/chat/emojiQuick";
import type { ReceiptState } from "@/lib/chat/receipts";
import { clockTime } from "@/lib/chat/time";

// Atomy załącznika mają WŁASNY plik testowy i rozwiązują podpisane URL-e przez
// `useAttachmentUrl` (react-query + storage). Tutaj są atrapami, które wystawiają
// swój kontrakt propsów przez `data-*` - dymek ma dowieść, że podaje właściwą
// ścieżkę i właściwy wariant, a nie wyrenderować odtwarzacz po raz drugi.
vi.mock("../AttachmentContent", () => ({
  AttachmentImage: (props: { path: string; name: string | null; mine: boolean }) => (
    <div
      data-testid="attachment-image"
      data-path={props.path}
      data-name={props.name ?? ""}
      data-mine={String(props.mine)}
    />
  ),
  AttachmentAudio: (props: { path: string; duration: number | null; mine: boolean }) => (
    <div
      data-testid="attachment-audio"
      data-path={props.path}
      data-duration={String(props.duration)}
      data-mine={String(props.mine)}
    />
  ),
  AttachmentFile: (props: {
    path: string;
    name: string | null;
    mime: string | null;
    size: number | null;
    mine: boolean;
    lang: string;
  }) => (
    <div
      data-testid="attachment-file"
      data-path={props.path}
      data-name={props.name ?? ""}
      data-mime={props.mime ?? ""}
      data-size={String(props.size)}
      data-lang={props.lang}
    />
  ),
}));

import { MessageBubble, type MessageBubbleProps, type ReactorProfile } from "../MessageBubble";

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

/** Korzeń dymka - niesie kierunek (`flex-row-reverse`) i przygaszenie wysyłki. */
function rootOf(container: HTMLElement): Element {
  const root = container.firstElementChild;
  if (!root) throw new Error("test: dymek nie wyrenderował korzenia");
  return root;
}

/** Prawy przycisk myszy na treści dymka - zdarzenie bąbelkuje do wyzwalacza. */
function openContextMenu(target: Element): HTMLElement {
  fireEvent.contextMenu(target);
  return screen.getByRole("menu");
}

function menuItem(name: string): HTMLElement {
  return screen.getByRole("menuitem", { name });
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
  it("własna wiadomość idzie w prawo i daje usuwanie", () => {
    const { container } = renderBubble({ mine: true, message: chatMessage({ body: BODY }) });
    expect(rootOf(container).className).toContain("flex-row-reverse");
    expect(screen.getByRole("button", { name: t.deleteMessage })).toBeTruthy();
  });

  it("cudza wiadomość idzie w lewo i NIE ma czym usuwać cudzej treści", () => {
    const { container } = renderBubble({ mine: false });
    expect(rootOf(container).className).not.toContain("flex-row-reverse");
    expect(screen.queryByRole("button", { name: t.deleteMessage })).toBeNull();
  });

  it("usunięcie woła handler z TĄ wiadomością, nie z identyfikatorem", () => {
    const message = chatMessage({ id: "msg-do-usuniecia", body: BODY });
    const { props } = renderBubble({ mine: true, message });
    fireEvent.click(screen.getByRole("button", { name: t.deleteMessage }));
    expect(props.onDelete).toHaveBeenCalledWith(message);
  });

  it("dymek w środku serii tępi wspólną krawędź po SWOJEJ stronie", () => {
    // Zaokrąglenie 3px na sklejonej krawędzi to jedyny sygnał, że wiadomości
    // są jednym blokiem tej samej osoby.
    const mineView = renderBubble({
      mine: true,
      groupStart: false,
      groupEnd: false,
      message: chatMessage({ body: BODY }),
    });
    const mineBubble = screen.getByText(BODY).parentElement;
    expect(mineBubble?.className).toContain("rounded-tr-[3px]");
    expect(mineBubble?.className).toContain("rounded-br-[3px]");
    mineView.unmount();

    renderBubble({ mine: false, groupStart: false, groupEnd: false });
    const theirBubble = screen.getByText(BODY).parentElement;
    expect(theirBubble?.className).toContain("rounded-tl-[3px]");
    expect(theirBubble?.className).toContain("rounded-bl-[3px]");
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

  it("każdy stan ma INNĄ ikonę, a przeczytane dokłada kolor marki", () => {
    const iconClasses = new Map<ReceiptState, string>();
    for (const { state, over } of cases) {
      const view = renderBubble({ mine: true, ...over });
      const icon = screen.getByLabelText(t.receipt[state]).querySelector("svg");
      if (!icon) throw new Error(`test: potwierdzenie ${state} bez ikony`);
      iconClasses.set(state, icon.getAttribute("class") ?? "");
      const style = icon.getAttribute("style") ?? "";
      if (state === "read") expect(style).toContain("--chat-user-tick-read");
      else expect(style).not.toContain("--chat-user-tick-read");
      view.unmount();
    }
    // Dostarczone i przeczytane mają tę samą podwójną fajkę - różni je kolor,
    // sprawdzony wyżej. Wysyłanie, wysłane i dostarczone MUSZĄ się różnić.
    const distinct = new Set([
      iconClasses.get("pending"),
      iconClasses.get("sent"),
      iconClasses.get("delivered"),
    ]);
    expect(distinct.size).toBe(3);
  });

  it("godzina i „przekazano” na dymku biorą kolor tekstu dymka, nie szarość strony", () => {
    // Motyw witryny koloruje `p` wprost: bez własnego koloru godzina w ciemnym
    // motywie była jasnoszara na pomarańczowym tle.
    renderBubble({ mine: true, message: chatMessage({ body: BODY, forwarded: true }) });
    const time = screen.getByText(clockTime(BASE_ISO, "pl")).closest("p");
    const forwarded = screen.getByText(t.forward.tag);
    for (const line of [time, forwarded]) {
      expect(line?.getAttribute("style")).toContain("--chat-user-foreground");
      expect(line?.className).not.toContain("text-muted-foreground");
      expect(line?.className).not.toContain("opacity-90");
    }
  });

  it("poza pomarańczowym dymkiem fajka bierze kolor dla neutralnej powierzchni", () => {
    // Stopka zdjęcia bez podpisu i samych emoji leży wprost na tle rozmowy.
    for (const message of [
      chatMessage({ kind: "image", body: null, attachment_path: `${CHAT_IDS.tenant}/foto.png` }),
      chatMessage({ body: "👍" }),
    ]) {
      const view = renderBubble({ mine: true, message, peerLastReadAt: isoOffset(1) });
      const style = screen
        .getByLabelText(t.receipt.read)
        .querySelector("svg")
        ?.getAttribute("style");
      expect(style).toContain("--chat-tick-read-surface");
      view.unmount();
    }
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

  it("nieudana wysyłka nie udaje wysłanej - zostaje przy zegarku", () => {
    renderBubble({ mine: true, message: chatMessage({ body: BODY, failed: true }) });
    expect(screen.getByLabelText(t.receipt.pending)).toBeTruthy();
    expect(screen.queryByLabelText(t.receipt.sent)).toBeNull();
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
  expect(screen.getByRole("button", { name: t.jumpToReplied })).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("button", { name: t.jumpToReplied }));
    expect(onJumpToReply).toHaveBeenCalledWith("msg-oryginal");
  });

  it("REGRESJA: pole dotyku cytatu nie zabiera góry dymka", () => {
    renderBubble({
      repliedMessage: chatMessage({ id: "msg-oryginal", body: "Pytanie o termin" }),
      onJumpToReply: vi.fn(),
    });
    // 40 px przycisku i po 2 px zapasu: tyle ma odstęp nad dymkiem.
    expect(screen.getByRole("button", { name: t.jumpToReplied })).toHaveClass(
      "pointer-coarse:min-h-10",
      "pointer-coarse:after:-inset-y-0.5",
      "mb-0.5",
    );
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
    expect(() =>
      fireEvent.click(screen.getByRole("button", { name: t.jumpToReplied })),
    ).not.toThrow();
  });

  it("wiadomość bez odpowiedzi nie dokłada przycisku skoku", () => {
    renderBubble();
    expect(screen.queryByRole("button", { name: t.jumpToReplied })).toBeNull();
  });
});

describe("załączniki", () => {
  it("zdjęcie trafia do atomu obrazu ze ścieżką i nazwą", () => {
    renderBubble({
      mine: true,
      message: chatMessage({
        kind: "image",
        body: null,
        attachment_path: `${CHAT_IDS.tenant}/foto.png`,
        attachment_name: "foto.png",
      }),
    });
    const atom = screen.getByTestId("attachment-image");
    expect(atom.getAttribute("data-path")).toBe(`${CHAT_IDS.tenant}/foto.png`);
    expect(atom.getAttribute("data-name")).toBe("foto.png");
    expect(atom.getAttribute("data-mine")).toBe("true");
  });

  it("nagranie głosowe trafia do odtwarzacza z długością", () => {
    renderBubble({
      message: chatMessage({
        kind: "audio",
        body: null,
        attachment_path: `${CHAT_IDS.tenant}/nagranie.webm`,
        attachment_duration: 12,
      }),
    });
    expect(screen.getByTestId("attachment-audio").getAttribute("data-duration")).toBe("12");
  });

  it("dokument trafia do kafla pliku z MIME, rozmiarem i językiem formatowania", () => {
    renderBubble({
      lang: "en",
      message: chatMessage({
        kind: "file",
        body: null,
        attachment_path: `${CHAT_IDS.tenant}/raport.pdf`,
        attachment_name: "raport.pdf",
        attachment_mime: "application/pdf",
        attachment_size: 2048,
      }),
    });
    const atom = screen.getByTestId("attachment-file");
    expect(atom.getAttribute("data-mime")).toBe("application/pdf");
    expect(atom.getAttribute("data-size")).toBe("2048");
    expect(atom.getAttribute("data-lang")).toBe("en");
  });

  it("wiersz z rodzajem załącznika BEZ ścieżki pokazuje sam podpis", () => {
    // Nieudane przesyłanie zostawia `kind: image` bez `attachment_path`.
    // Połamany obrazek byłby gorszy niż sam tekst.
    renderBubble({
      message: chatMessage({ kind: "image", body: "Podpis pod zdjęciem", attachment_path: null }),
    });
    expect(screen.queryByTestId("attachment-image")).toBeNull();
    expect(screen.getByText("Podpis pod zdjęciem")).toBeTruthy();
  });

  it("załącznik bez podpisu ma samą stopkę, bez pustego dymka", () => {
    renderBubble({
      message: chatMessage({
        kind: "image",
        body: "   ",
        attachment_path: `${CHAT_IDS.tenant}/foto.png`,
      }),
    });
    expect(screen.getByTestId("attachment-image")).toBeTruthy();
    expect(screen.getByText(clockTime(BASE_ISO, "pl"))).toBeTruthy();
    expect(screen.queryByText("   ")).toBeNull();
  });

  it("przekazany załącznik też nosi znacznik przekazania", () => {
    renderBubble({
      message: chatMessage({
        kind: "file",
        body: null,
        forwarded: true,
        attachment_path: `${CHAT_IDS.tenant}/raport.pdf`,
      }),
    });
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

describe("wiadomość z samych emoji", () => {
  it("emoji renderuje się powiększone i BEZ dymka", () => {
    const { container } = renderBubble({ message: chatMessage({ body: "🎉" }) });
    const enlarged = screen.getByText("🎉");
    expect(enlarged.className).toContain("text-[2rem]");
    expect(enlarged.getAttribute("title")).toBe(clockTime(BASE_ISO, "pl"));
    // Brak tła dymka - to cały sens powiększenia.
    expect(container.querySelector(".bg-card")).toBeNull();
  });

  it("emoji z tekstem zostaje zwykłą wiadomością w dymku", () => {
    const { container } = renderBubble({ message: chatMessage({ body: "🎉 gratulacje" }) });
    expect(screen.getByText("🎉 gratulacje").className).not.toContain("text-[2rem]");
    expect(container.querySelector(".bg-card")).not.toBeNull();
  });

  it("emoji przekazane nadal nosi znacznik przekazania", () => {
    renderBubble({ message: chatMessage({ body: "🎉", forwarded: true }) });
    expect(screen.getByText(t.forward.tag)).toBeTruthy();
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

  it("chipy grupują po emoji i liczą osoby", () => {
    const { container } = renderBubble({ reactions: mixed, reactorProfiles: profiles });
    expect(container.querySelectorAll("[data-emoji]")).toHaveLength(2);
    expect(chip("👍").textContent).toContain("2");
    expect(chip("❤️").textContent).toContain("1");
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

  it("tooltip wymienia reagujących: avatar z URL, inicjał bez avatara, „Ty” dla siebie", () => {
    renderBubble({
      reactions: [
        reactionRow({ id: "rx-1", user_id: CHAT_IDS.peer, emoji: "👍" }),
        reactionRow({ id: "rx-2", user_id: CHAT_IDS.peerTwo, emoji: "👍" }),
        reactionRow({ id: "rx-3", user_id: CHAT_IDS.me, emoji: "👍" }),
      ],
      reactorProfiles: profiles,
    });
    fireEvent.focus(chip("👍"));

    const tip = screen.getByRole("tooltip");
    expect(within(tip).getByText(t.reactions.tooltip)).toBeTruthy();
    expect(within(tip).getByText("Zofia Testowa")).toBeTruthy();
    expect(within(tip).getByText(t.reactions.you)).toBeTruthy();
    // Jan ma avatar - obraz jest dekoracją, znaczenie niesie tekst obok.
    const avatar = tip.querySelector("img");
    expect(avatar?.getAttribute("src")).toBe("https://example.org/jan.png");
    expect(avatar?.getAttribute("aria-hidden")).toBe("true");
    // Zofia nie ma avatara - zostaje inicjał.
    expect(within(tip).getByText("Z")).toBeTruthy();
    // Ja też nie mam profilu w mapie - inicjał liczy się z etykiety „Ty".
    expect(within(tip).getByText(initialOf(t.reactions.you))).toBeTruthy();
  });

  it("reagujący bez profilu jest „Ktoś”, a profil z pustą nazwą daje znak zapytania", () => {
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
    // Profil z pustą nazwą: brak inicjału do pokazania.
    expect(within(tip).getByText("?")).toBeTruthy();
    // Brak profilu: inicjał liczy się z wyświetlanej etykiety („Ktoś").
    expect(within(tip).getByText(initialOf(t.reactions.someone))).toBeTruthy();
  });
});

describe("gwiazdka", () => {
  it("bez handlera gwiazdki nie ma czym oznaczać", () => {
    renderBubble();
    expect(screen.queryByRole("button", { name: t.star.add })).toBeNull();
    expect(screen.queryByRole("button", { name: t.star.remove })).toBeNull();
  });

  it("nieoznaczona wiadomość proponuje dodanie i ogłasza stan", () => {
    const onToggleStar = vi.fn();
    const { props } = renderBubble({ onToggleStar, starred: false });
    const button = screen.getByRole("button", { name: t.star.add });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button);
    expect(onToggleStar).toHaveBeenCalledWith(props.message, false);
  });

  it("oznaczona wiadomość proponuje zdjęcie gwiazdki", () => {
    const onToggleStar = vi.fn();
    const { props } = renderBubble({ onToggleStar, starred: true });
    const button = screen.getByRole("button", { name: t.star.remove });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button);
    expect(onToggleStar).toHaveBeenCalledWith(props.message, true);
  });
});

describe("wysyłka w toku i nieudana", () => {
  it("wiadomość w locie jest przygaszona i nie daje akcji ani menu", () => {
    const { container } = renderBubble({
      mine: true,
      message: chatMessage({ body: BODY, pending: true }),
    });
    expect(rootOf(container).className).toContain("opacity-60");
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

describe("powierzchnia stuknięcia", () => {
  it("znacznik `data-chat-bubble` nosi tylko dymek, na którym wolno działać", () => {
    const view = renderBubble();
    expect(screen.getByText(BODY).closest("[data-chat-bubble]")).not.toBeNull();
    view.unmount();

    for (const message of [
      chatMessage({ body: BODY, pending: true }),
      chatMessage({ body: BODY, failed: true }),
      chatMessage({ body: BODY, deleted_at: isoOffset(1) }),
    ]) {
      const { container, unmount } = renderBubble({ mine: true, message });
      expect(container.querySelector("[data-chat-bubble]")).toBeNull();
      unmount();
    }
  });
});

describe("rząd akcji przy dymku", () => {
  it("odpowiedź woła handler z wiadomością", () => {
    const { props } = renderBubble();
    fireEvent.click(screen.getByRole("button", { name: t.reply }));
    expect(props.onReply).toHaveBeenCalledWith(props.message);
  });

  it("edycja jest dostępna TYLKO w oknie edycji własnej wiadomości", () => {
    const view = renderBubble({ mine: true, editable: false });
    expect(screen.queryByRole("button", { name: t.editMessage })).toBeNull();
    view.unmount();

    const { props } = renderBubble({ mine: true, editable: true });
    fireEvent.click(screen.getByRole("button", { name: t.editMessage }));
    expect(props.onEdit).toHaveBeenCalledWith(props.message);
  });

  it("przekazywanie dotyczy tylko tekstu - załącznika nie da się przekazać", () => {
    const onForward = vi.fn();
    const view = renderBubble({ onForward });
    fireEvent.click(screen.getByRole("button", { name: t.forward.action }));
    expect(onForward).toHaveBeenCalledTimes(1);
    view.unmount();

    renderBubble({
      onForward,
      message: chatMessage({
        kind: "image",
        body: null,
        attachment_path: `${CHAT_IDS.tenant}/foto.png`,
      }),
    });
    expect(screen.queryByRole("button", { name: t.forward.action })).toBeNull();
  });

  it("bez handlera przekazywania nie ma przycisku przekazywania", () => {
    renderBubble();
    expect(screen.queryByRole("button", { name: t.forward.action })).toBeNull();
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

  it("kopiowanie wkłada treść do schowka", () => {
    renderBubble();
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.copyMessage));
    expect(clipboardWrite).toHaveBeenCalledWith(BODY);
  });

  it("kopiowanie jest WYŁĄCZONE dla wiadomości bez treści", () => {
    renderBubble({
      message: chatMessage({
        kind: "image",
        body: null,
        attachment_path: `${CHAT_IDS.tenant}/foto.png`,
      }),
    });
    openContextMenu(screen.getByTestId("attachment-image"));
    const copy = menuItem(t.copyMessage);
    expect(copy.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(copy);
    expect(clipboardWrite).not.toHaveBeenCalled();
  });

  it("gwiazdka w menu woła handler z aktualnym stanem", () => {
    const onToggleStar = vi.fn();
    const { props } = renderBubble({ onToggleStar, starred: true });
    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.star.remove));
    expect(onToggleStar).toHaveBeenCalledWith(props.message, true);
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
      message: chatMessage({
        kind: "file",
        body: null,
        attachment_path: `${CHAT_IDS.tenant}/raport.pdf`,
      }),
    });
    openContextMenu(screen.getByTestId("attachment-file"));
    expect(screen.queryByRole("menuitem", { name: t.forward.action })).toBeNull();
  });

  // STRAŻNIK ZAŁOŻENIA dla testu poniżej. Tamten sprawdza SKUTEK kliknięcia,
  // ten trzyma osobno samą OBECNOŚĆ pozycji: gdyby „Dodaj reakcję" zniknęła
  // albo została wyłączona, czerwieni się TU, a nie w teście paska - i wiadomo
  // od razu, czy pasek się nie otworzył, czy nie było w co kliknąć.
  it("pozycja „reaguj” JEST w menu i jest klikalna", () => {
    renderBubble();
    openContextMenu(screen.getByText(BODY));
    const item = menuItem(t.react);
    expect(item.getAttribute("aria-disabled")).not.toBe("true");
    expect(item.getAttribute("data-disabled")).toBeNull();
  });

  // DEFEKT NAPRAWIONY. Stał tu jako `it.fails` z adnotacją, że pasek montuje
  // się i znika w tej samej interakcji (węzeł DODANY i natychmiast USUNIĘTY,
  // `reactOpen` z powrotem na `false`), a naprawa należy do komponentu.
  // Naprawa przyszła skądinąd i komponentu nikt nie ruszył: przyczyną był
  // rozjazd drzewa zależności, nie kompozycja menu z popoverem.
  //
  // `@radix-ui/react-focus-scope` trzyma stos aktywnych pułapek fokusu w
  // zmiennej modułowej (`dist/index.mjs`, `var focusScopesStack = ...`). Drzewo
  // miało CZTERY kopie tego modułu, czyli cztery niezależne stosy. Menu i
  // pasek trafiały na różne kopie, więc pułapka menu nie dostawała `pause()`
  // i przy oddawaniu ogniska odrzucała świeżo otwarty pasek. Dla użytkownika
  // pozycja menu była MARTWA - klikał i nic się nie działo.
  //
  // `overrides` w `package.json` sprowadza `react-focus-scope` do JEDNEJ kopii,
  // czyli do jednego stosu. Zmierzone na tym samym pliku: przy czterech kopiach
  // pasek się nie otwierał, przy jednej otwiera się i ten test przechodzi
  // zwyczajnie.
  //
  // KONTRAKT: po wybraniu „Dodaj reakcję" pasek sześciu szybkich reakcji
  // zostaje OTWARTY - dokładnie tak, jak po kliknięciu ikony uśmiechu w
  // rzędzie akcji (test wyżej w „rząd akcji przy dymku"). Test jest teraz
  // strażnikiem warunku „jedna kopia `focus-scope`": zaczerwieni się, gdy
  // drzewo znów rozjedzie się na dwie.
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
  const reportButton = () => screen.queryByRole("button", { name: t.reportMessage });

  it("na cudzej wiadomości stoi w rzędzie i w menu, i oddaje TĘ wiadomość", () => {
    const message = chatMessage({ id: "msg-zla", body: BODY });
    const onReport = vi.fn();
    renderBubble({ message, onReport });

    fireEvent.click(reportButton() as HTMLElement);
    expect(onReport).toHaveBeenLastCalledWith(message);

    openContextMenu(screen.getByText(BODY));
    fireEvent.click(menuItem(t.reportMessage));
    expect(onReport).toHaveBeenCalledTimes(2);
  });

  it.each<[string, Partial<MessageBubbleProps>]>([
    ["własna", { mine: true }],
    ["cofnięta", { message: chatMessage({ body: null, deleted_at: BASE_ISO }) }],
    ["nieudana", { message: chatMessage({ body: BODY, failed: true }) }],
    ["bez handlera", { onReport: undefined }],
  ])("%s wiadomość nie ma czym się zgłosić", (_label, over) => {
    renderBubble({ onReport: vi.fn(), ...over });
    expect(reportButton()).toBeNull();
  });

  it("własna wiadomość nie ma tej pozycji także w menu", () => {
    renderBubble({ mine: true, onReport: vi.fn() });
    openContextMenu(screen.getByText(BODY));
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
      message: chatMessage({ kind: "image", body: RAW, attachment_path: "t/foto.png" }),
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
