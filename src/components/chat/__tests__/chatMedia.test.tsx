// Pliki rozmowy w dwóch miejscach: panel boczny (`ChatMediaPanel`) i okno historii
// (`MediaHistoryDialog`). Sprawdzamy to, co widzi użytkownik: paczki rozłożone na
// pojedyncze pliki, pliki po terminie, dokładanie starszych stron i galerię przez
// całą rozmowę. Pobieranie stron ma `useConversationFiles.test.tsx`, wiersz pliku
// i wnętrze podglądu `attachmentSurfaces.test.tsx`.
//
// RODO: żadnych prawdziwych osób ani plików - identyfikatory z `CHAT_IDS`,
// nazwy plików zmyślone, adresy w domenie `example.org`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { smallTouchTargets } from "@/test/touchTargets";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { axeViolations, summarize } from "@/test/axe";
import {
  BASE_ISO,
  CHAT_IDS,
  chatAttachment,
  chatMessage,
  isoOffset,
  messageRow,
} from "@/test/chat/fixtures";
import type { ChatAttachment } from "@/lib/chat/messageAttachments";
import type { ChatMessage } from "@/lib/chat/types";
import type { StarredEntry } from "@/lib/chat/stars";
import type { ConversationFiles } from "@/lib/chat/useConversationFiles";

const h = vi.hoisted(() => ({
  files: {} as Partial<ConversationFiles>,
  filesEnabled: [] as boolean[],
  starred: { data: undefined as ReadonlyArray<StarredEntry> | undefined, isLoading: false },
  starredEnabled: [] as boolean[],
}));

vi.mock("@/lib/chat/useConversationFiles", () => ({
  useConversationFiles: (_conversationId: string, enabled: boolean): ConversationFiles => {
    h.filesEnabled.push(enabled);
    return {
      messages: [],
      loading: false,
      failed: false,
      hasMore: false,
      loadingMore: false,
      loadMore: () => undefined,
      ...h.files,
    };
  },
}));

vi.mock("@/lib/chat/stars", () => ({
  useStarredMessages: (_conversationId: string, enabled: boolean) => {
    h.starredEnabled.push(enabled);
    return h.starred;
  },
}));

vi.mock("@/lib/chat/attachments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/attachments")>()),
  useAttachmentUrl: (path: string | null) => ({
    data: path ? `https://storage.example.org/podpisane/${path}` : undefined,
    isError: false,
  }),
}));

import { clockTime } from "@/lib/chat/time";
import { ChatMediaPanel } from "../ChatMediaPanel";
import { MediaHistoryDialog, type MediaHistoryDialogProps } from "../MediaHistoryDialog";

const t = chatPl.chat;
const photo = (name: string): ChatAttachment =>
  chatAttachment({ path: `t/c/u/${name}`, name, mime: "image/jpeg" });
const pdf = (name: string): ChatAttachment => chatAttachment({ path: `t/c/u/${name}`, name });

/** Wiadomość z paczką plików, wysłana `minute` minut po `BASE_ISO`. */
function batch(
  minute: number,
  attachments: ChatAttachment[],
  overrides: Partial<ChatMessage> = {},
) {
  return chatMessage({
    id: `msg-${minute}`,
    kind: "file",
    body: null,
    created_at: isoOffset(minute),
    attachments: attachments as unknown as ChatMessage["attachments"],
    ...overrides,
  });
}

/** Radix przełącza zakładkę na `mousedown`, a nie na `click`. */
function openTab(label: string): void {
  fireEvent.mouseDown(screen.getByRole("tab", { name: new RegExp(label) }), { button: 0 });
}
const photoButtons = () => screen.queryAllByRole("button", { name: /^Otwórz zdjęcie/ });
const shownPhoto = () => screen.getByRole("dialog", { name: /\.jpg$/ });

beforeEach(() => {
  h.files = {};
  h.filesEnabled = [];
  h.starred = { data: undefined, isLoading: false };
  h.starredEnabled = [];
});
afterEach(() => cleanup());

// --- ChatMediaPanel ---------------------------------------------------------

function renderPanel(overrides: Partial<React.ComponentProps<typeof ChatMediaPanel>> = {}) {
  const props = {
    conversationId: CHAT_IDS.conversation,
    enabled: true,
    onClose: vi.fn(),
    ...overrides,
  };
  return { ...render(<ChatMediaPanel {...props} />), props };
}

describe("ChatMediaPanel", () => {
  it("jest opisany dla czytnika ekranu, a wszystko trafia się palcem", () => {
    h.files = { messages: [batch(1, [pdf("a.pdf")])], hasMore: true };
    renderPanel();
    openTab(t.mediaPanel.tabFiles);
    expect(screen.getByRole("complementary", { name: t.mediaPanel.title })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: t.mediaPanel.title })).toBeInTheDocument();
    expect(smallTouchTargets(document.body)).toEqual([]);
  });

  it("obie zakładki z plikami nie mają naruszeń axe", async () => {
    h.files = { messages: [batch(1, [photo("a.jpg"), pdf("umowa.pdf")])] };
    const { container } = renderPanel();
    expect(summarize(await axeViolations(container))).toBe("");
    openTab("Pliki");
    expect(summarize(await axeViolations(container))).toBe("");
  });

  it("w wąskim oknie nakrywa wątek, a obok niego staje dopiero w szerokim", () => {
    renderPanel();
    const panel = screen.getByRole("complementary");
    expect(panel).toHaveClass("absolute", "w-full", "@min-[42rem]:static");
  });

  it("paczka rozkłada się na zdjęcia i dokumenty, a liczniki mówią o plikach", () => {
    h.files = {
      messages: [
        batch(2, [photo("a.jpg"), pdf("raport.pdf"), photo("b.jpg")]),
        batch(1, [pdf("umowa.pdf")]),
      ],
    };
    renderPanel();
    expect(screen.getByRole("tab", { name: "Zdjęcia (2)" })).toBeInTheDocument();
    expect(photoButtons()).toHaveLength(2);

    openTab(t.mediaPanel.tabFiles);
    expect(screen.getByRole("tab", { name: "Pliki (2)" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("raport.pdf")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pobierz: umowa.pdf" })).toBeInTheDocument();
    expect(photoButtons()).toHaveLength(0);
  });

  it("plik po terminie zostaje na liście z nazwą, ale bez przycisków", () => {
    const expired = { attachment_expires_at: "2026-01-01T00:00:00Z" };
    h.files = { messages: [batch(1, [photo("stare.jpg"), pdf("stary.pdf")], expired)] };
    renderPanel();
    expect(screen.getByText("stare.jpg")).toBeInTheDocument();
    expect(screen.getByText(t.files.expiredPhoto)).toBeInTheDocument();
    expect(photoButtons()).toHaveLength(0);

    openTab(t.mediaPanel.tabFiles);
    expect(screen.getByText("stary.pdf")).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`^${t.files.expired}`))).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("starsze pliki dochodzą na życzenie; do tego czasu licznik mówi, że to nie wszystko", () => {
    const loadMore = vi.fn();
    h.files = { messages: [batch(1, [photo("a.jpg")])], hasMore: true, loadMore };
    renderPanel();
    expect(screen.getByRole("tab", { name: "Zdjęcia (1+)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.files.loadMore }));
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it("„Brak zdjęć” mówi dopiero po ostatniej stronie", () => {
    h.files = { messages: [batch(1, [pdf("a.pdf")])], hasMore: true };
    const { rerender, props } = renderPanel();
    expect(screen.queryByText(t.mediaPanel.emptyPhotos)).toBeNull();
    h.files = { messages: [batch(1, [pdf("a.pdf")])] };
    rerender(<ChatMediaPanel {...props} className="zmiana" />);
    expect(screen.getByText(t.mediaPanel.emptyPhotos)).toBeInTheDocument();
  });

  it("ładowanie i błąd mówią, co się dzieje, a błąd da się ponowić", () => {
    h.files = { loading: true };
    const { unmount } = renderPanel();
    expect(screen.getByText(t.mediaPanel.loading)).toBeInTheDocument();
    expect(screen.queryByText(t.mediaPanel.emptyPhotos)).toBeNull();
    unmount();

    const loadMore = vi.fn();
    h.files = { failed: true, loadMore };
    renderPanel();
    expect(screen.getByText(t.files.loadError)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.files.loadAgain }));
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it("zdjęcie otwiera galerię całej rozmowy, a nie tylko swojej wiadomości", () => {
    h.files = {
      messages: [batch(2, [photo("c.jpg")]), batch(1, [photo("a.jpg"), photo("b.jpg")])],
    };
    renderPanel();
    fireEvent.click(photoButtons()[1]!);
    expect(shownPhoto()).toHaveAccessibleName("a.jpg");
    expect(screen.getByText("2 z 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.preview.next }));
    expect(shownPhoto()).toHaveAccessibleName("b.jpg");
    fireEvent.click(screen.getByRole("button", { name: t.preview.next }));
    expect(shownPhoto()).toHaveAccessibleName("c.jpg");
  });

  it("oglądane zdjęcie usunięte przez nadawcę zamyka galerię", () => {
    h.files = { messages: [batch(1, [photo("a.jpg")])] };
    const { rerender, props } = renderPanel();
    fireEvent.click(photoButtons()[0]!);
    expect(shownPhoto()).toBeInTheDocument();
    h.files = { messages: [] };
    rerender(<ChatMediaPanel {...props} className="zmiana" />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Escape zamyka sam panel, a nie okno rozmowy, i oddaje fokus przyciskowi", () => {
    const outer = vi.fn();
    const onClose = vi.fn();
    const view = (open: boolean) => (
      <div onKeyDown={outer}>
        <button type="button">otwórz</button>
        {open && <ChatMediaPanel conversationId="c" enabled onClose={onClose} />}
      </div>
    );
    const { rerender } = render(view(false));
    screen.getByRole("button", { name: "otwórz" }).focus();
    rerender(view(true));
    const panel = screen.getByRole("complementary");
    expect(panel).toHaveFocus();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    rerender(view(false));
    expect(screen.getByRole("button", { name: "otwórz" })).toHaveFocus();
  });

  it("wyłączony panel nie odpytuje bazy", () => {
    renderPanel({ enabled: false });
    expect(h.filesEnabled).toEqual([false]);
  });
});

describe("ChatMediaPanel - gwiazdki", () => {
  const starred = (message: StarredEntry["message"]): StarredEntry => ({
    message_id: message?.id ?? "msg-usunieta",
    created_at: BASE_ISO,
    message,
  });
  const openStarred = (overrides = {}) => {
    const utils = renderPanel(overrides);
    openTab(t.mediaPanel.tabStarred);
    return utils;
  };

  it("są dociągane dopiero po wejściu w zakładkę", () => {
    h.starred.data = [];
    renderPanel();
    expect(h.starredEnabled).not.toContain(true);
    openTab(t.mediaPanel.tabStarred);
    expect(h.starredEnabled).toContain(true);
    expect(screen.getByText(t.mediaPanel.emptyStarred)).toBeInTheDocument();
  });

  it("ładowanie ma własny komunikat, nie pustą listę", () => {
    h.starred.isLoading = true;
    openStarred();
    expect(screen.getByText(t.mediaPanel.loading)).toBeInTheDocument();
    expect(screen.queryByText(t.mediaPanel.emptyStarred)).toBeNull();
  });

  it("wiadomość pokazuje treść, nazwy członków kręgu oraz dzień i godzinę", () => {
    h.starred.data = [starred(messageRow({ body: "@anna-nowak i @nieznana" }))];
    openStarred({ mentionNames: new Map([["anna-nowak", "Anna Nowak"]]) });
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("@Anna Nowak i @nieznana");
    expect(row).toHaveTextContent(new RegExp(`, ${clockTime(BASE_ISO, "pl")}$`));
  });

  it("wiadomość bez tekstu mówi, co w niej jest", () => {
    h.starred.data = [
      starred(messageRow({ id: "a", kind: "audio", body: null })),
      starred(messageRow({ id: "b", kind: "image", body: null })),
      starred(messageRow({ id: "c", kind: "file", body: null })),
      starred(batch(4, [photo("a.jpg"), pdf("raport.pdf")])),
    ];
    openStarred();
    const rows = screen.getAllByRole("listitem").map((row) => row.firstElementChild?.textContent);
    expect(rows).toEqual([t.voice.message, t.photo, t.file, "a.jpg, raport.pdf"]);
  });

  it("wpis bez dostępnej wiadomości nie zostawia pustego kafelka", () => {
    // Wiadomość mogła wygasnąć albo zostać wyczyszczona „tylko u mnie".
    h.starred.data = [starred(null)];
    openStarred();
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});

// --- MediaHistoryDialog -----------------------------------------------------

function renderHistory(overrides: Partial<MediaHistoryDialogProps> = {}) {
  const props: MediaHistoryDialogProps = {
    open: true,
    onOpenChange: vi.fn(),
    messages: [],
    lang: "pl",
    ...overrides,
  };
  return { ...render(<MediaHistoryDialog {...props} />), props };
}

describe("MediaHistoryDialog", () => {
  it("zamknięte okno nie zostawia po sobie DOM-u, a otwarte mówi, po co jest", () => {
    const { unmount } = renderHistory({ open: false });
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();
    renderHistory();
    const dialog = screen.getByRole("dialog", { name: t.mediaHistory.title });
    expect(dialog).toHaveAccessibleDescription(t.mediaHistory.subtitle);
  });

  it("pusta rozmowa mówi to wprost w obu zakładkach", () => {
    renderHistory();
    expect(screen.getByText(t.mediaHistory.emptyMedia)).toBeInTheDocument();
    openTab(t.mediaHistory.tabFiles);
    expect(screen.getByText(t.mediaHistory.emptyFiles)).toBeInTheDocument();
  });

  it("dzieli paczki na zdjęcia i pliki, od najnowszych", () => {
    renderHistory({
      messages: [
        batch(1, [photo("a.jpg"), pdf("stary.pdf")]),
        batch(2, [photo("b.jpg"), pdf("nowy.pdf")]),
      ],
    });
    expect(screen.getByRole("tab", { name: /Multimedia\s*2/ })).toBeInTheDocument();
    expect(photoButtons().map((button) => button.getAttribute("title"))).toEqual([
      expect.stringMatching(/^b\.jpg · /),
      expect.stringMatching(/^a\.jpg · /),
    ]);
    openTab(t.mediaHistory.tabFiles);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("download"))).toEqual([
      "nowy.pdf",
      "stary.pdf",
    ]);
  });

  it("wiadomość usunięta i głosówka nie trafiają do historii", () => {
    renderHistory({
      messages: [
        batch(1, [photo("a.jpg")], { deleted_at: isoOffset(5) }),
        chatMessage({ id: "glos", kind: "audio", attachment_path: "t/c/u/glos.webm" }),
      ],
    });
    expect(photoButtons()).toHaveLength(0);
    openTab(t.mediaHistory.tabFiles);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("podgląd przechodzi przez wszystkie zdjęcia, a pobiera to, które widać", async () => {
    renderHistory({ messages: [1, 2, 3].map((n) => batch(n, [photo(`${n}.jpg`)])) });
    fireEvent.click(photoButtons()[1]!);
    const preview = shownPhoto();
    expect(preview).toHaveAccessibleName("2.jpg");
    expect(within(preview).getByText("2 z 3")).toBeInTheDocument();
    fireEvent.click(within(preview).getByRole("button", { name: t.preview.next }));
    expect(within(preview).getByRole("link", { name: t.preview.download })).toHaveAttribute(
      "download",
      "1.jpg",
    );
    fireEvent.click(
      within(preview)
        .getAllByRole("button", { name: t.preview.close })
        .find((button) => button.parentElement !== preview)!,
    );
    // Zamknięcie zdjęcia wraca do historii, a nie do wątku.
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /\.jpg$/ })).toBeNull());
    expect(screen.getByRole("dialog", { name: t.mediaHistory.title })).toBeInTheDocument();
  });

  it("zamknięcie zgłasza się do okna rozmowy", () => {
    const { props } = renderHistory();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });
});
