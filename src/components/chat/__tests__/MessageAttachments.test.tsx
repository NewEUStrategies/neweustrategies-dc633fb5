// Pliki wewnątrz dymka: jedno zdjęcie w swoich proporcjach, album, dokumenty,
// wysyłka w toku i termin przechowywania. Miniaturę, wiersz pliku i podgląd na cały
// ekran osobno sprawdza `attachmentSurfaces.test.tsx`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { axeViolations, summarize } from "@/test/axe";
import { chatAttachment, chatMessage } from "@/test/chat/fixtures";
import type { ChatAttachment } from "@/lib/chat/messageAttachments";
import type { ChatMessage } from "@/lib/chat/types";

const h = vi.hoisted(() => ({ progress: null as number | null, cancel: vi.fn() }));

vi.mock("@/lib/chat/attachments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/attachments")>()),
  useAttachmentUrl: (path: string | null) => ({ data: path ?? undefined, isError: false }),
}));
vi.mock("@/lib/chat/outbox", () => ({
  useOutgoingProgress: () => h.progress,
  cancelOutgoing: h.cancel,
}));

import { MessageAttachments, type MessageAttachmentsProps } from "../MessageAttachments";

const t = chatPl.chat;
const DAY = 24 * 3600 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const photo = (n: number, size: Partial<ChatAttachment> = {}): ChatAttachment =>
  chatAttachment({ path: `t/c/u/${n}.jpg`, name: `${n}.jpg`, mime: "image/jpeg", ...size });
const photos = (count: number) => Array.from({ length: count }, (_, i) => photo(i + 1));
const pdf = (n: number) => chatAttachment({ path: `t/c/u/${n}.pdf`, name: `${n}.pdf` });

const messageWith = (attachments: ChatAttachment[], overrides: Partial<ChatMessage> = {}) =>
  chatMessage({
    kind: "file",
    body: null,
    attachments: attachments as unknown as ChatMessage["attachments"],
    ...overrides,
  });

function show(message: ChatMessage, props: Partial<MessageAttachmentsProps> = {}) {
  return render(<MessageAttachments message={message} mine={false} {...props} />);
}
const tiles = () => screen.getAllByRole("button", { name: /zdjęci/ });

beforeEach(() => {
  h.progress = null;
  h.cancel.mockClear();
});
afterEach(() => cleanup());

describe("zdjęcia", () => {
  it("jedno zdjęcie ma swoje miejsce, zanim się wczyta", () => {
    const { container } = show(messageWith([photo(1, { width: 2048, height: 1536 })]));
    const spacer = container.querySelector("svg[viewBox='0 0 256 192']");
    expect(spacer).toHaveAttribute("width", "256");
    expect(spacer).toHaveAttribute("height", "192");
    expect(tiles()).toHaveLength(1);
  });

  it.each([
    [2, 2, null],
    [3, 3, null],
    [4, 4, null],
    [5, 4, "+1"],
    [30, 4, "+26"],
  ])("%i zdjęć to %i kafelki", (count, shown, more) => {
    const { container } = show(messageWith(photos(count)));
    expect(tiles()).toHaveLength(shown);
    expect(container.querySelectorAll("img")).toHaveLength(shown);
    expect(screen.queryByText(/^\+\d+$/)?.textContent ?? null).toBe(more);
  });

  it("przyciski mówią, które to zdjęcie i ile jest dalszych", () => {
    show(messageWith(photos(6)));
    expect(tiles().map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "Otwórz zdjęcie 1 z 6",
      "Otwórz zdjęcie 2 z 6",
      "Otwórz zdjęcie 3 z 6",
      "Pokaż pozostałe zdjęcia (2)",
    ]);
  });

  it("otwiera galerię rozmowy od klikniętego zdjęcia; dokument nie przesuwa numeru", () => {
    const onOpen = vi.fn();
    show(messageWith([pdf(1), photo(1), photo(2)], { id: "m7" }), { onOpen });
    fireEvent.click(screen.getByRole("button", { name: "Otwórz zdjęcie 2 z 2" }));
    expect(onOpen).toHaveBeenCalledWith({ messageId: "m7", index: 1 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("poza oknem rozmowy pokazuje własną galerię, z całą paczką", () => {
    show(messageWith(photos(6)));
    fireEvent.click(screen.getByRole("button", { name: "Pokaż pozostałe zdjęcia (2)" }));
    const preview = screen.getByRole("dialog", { name: "4.jpg" });
    expect(within(preview).getByText("4 z 6")).toBeInTheDocument();
    fireEvent.click(within(preview).getByRole("button", { name: t.preview.next }));
    expect(screen.getByRole("dialog", { name: "5.jpg" })).toBeInTheDocument();
  });

  it("po wysłaniu ten sam kafelek dostaje adres z magazynu, bez budowania od nowa", () => {
    const sending = messageWith([photo(1, { path: "blob:1" }), photo(2, { path: "blob:2" })]);
    const { rerender } = show(sending);
    const [before] = tiles();
    rerender(<MessageAttachments message={messageWith(photos(2))} mine={false} />);
    expect(tiles()[0]).toBe(before);
  });
});

describe("dokumenty", () => {
  it("stoją pod zdjęciami, w kolejności wysłania", () => {
    const { container } = show(messageWith([pdf(1), photo(1), pdf(2)]));
    const group = screen.getByRole("group", { name: t.files.group });
    expect(group.firstElementChild).toContainElement(container.querySelector("img"));
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("download"))).toEqual([
      "1.pdf",
      "2.pdf",
    ]);
  });

  it("długa lista rozwija się na życzenie, a jeden plik więcej nie chowa się za przyciskiem", () => {
    const { unmount } = show(messageWith([1, 2, 3, 4, 5].map(pdf)));
    expect(screen.getAllByRole("link")).toHaveLength(5);
    unmount();

    show(messageWith([1, 2, 3, 4, 5, 6, 7].map(pdf)));
    expect(screen.getAllByRole("link")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Pokaż wszystkie pliki (7)" }));
    expect(screen.getAllByRole("link")).toHaveLength(7);
  });
});

it.each([
  ["odebrana paczka", null, {}],
  ["paczka w drodze", 42, { pending: true }],
  ["paczka po terminie", null, { attachment_purged_at: inDays(-1) }],
] as const)("axe: %s", async (_name, progress, overrides) => {
  h.progress = progress;
  const files = [...photos(6), pdf(1), pdf(2)];
  const { container } = show(
    messageWith(files, { attachment_expires_at: inDays(3), ...overrides }),
  );
  expect(summarize(await axeViolations(container))).toBe("");
});

describe("wysyłanie", () => {
  it("postęp stoi na zdjęciach i da się go przerwać", () => {
    h.progress = 42;
    show(messageWith([photo(1), pdf(1)], { id: "m1", pending: true }));
    expect(screen.getAllByRole("progressbar", { name: t.files.uploading })).toHaveLength(1);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "42");
    fireEvent.click(screen.getByRole("button", { name: t.files.cancelUpload }));
    expect(h.cancel).toHaveBeenCalledWith("m1");
  });

  it("same dokumenty mają postęp przy pierwszym z nich", () => {
    h.progress = 10;
    show(
      messageWith([chatAttachment({ path: null }), chatAttachment({ path: null })], {
        pending: true,
      }),
    );
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    // Plik w drodze to nie plik wygasły.
    expect(screen.queryByText(t.files.expired)).toBeNull();
  });

  it("po ostatnim bajcie przerwać się nie da, a po wysłaniu postęp znika", () => {
    h.progress = 100;
    const { rerender } = show(messageWith([photo(1)], { pending: true }));
    expect(screen.queryByRole("button", { name: t.files.cancelUpload })).toBeNull();
    h.progress = null;
    rerender(<MessageAttachments message={messageWith([photo(1)])} mine />);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("termin przechowywania", () => {
  it("odległy termin jest dyskretny, a w ostatnim tygodniu wyróżniony także ikoną", () => {
    const { container, unmount } = show(
      messageWith([pdf(1)], { attachment_expires_at: inDays(60) }),
    );
    const quiet = screen.getByText(/^Wygasa \d/);
    expect(quiet).not.toHaveClass("font-semibold");
    expect(container.querySelector(".lucide-hourglass")).toBeNull();
    unmount();

    show(messageWith([pdf(1)], { attachment_expires_at: inDays(3) }));
    expect(screen.getByText(/^Wygasa \d/)).toHaveClass("font-semibold");
    expect(document.querySelector(".lucide-hourglass")).not.toBeNull();
  });

  it("po terminie zostają nazwy z powodem, bez podglądu i pobierania", () => {
    show(messageWith([photo(1), pdf(1)], { attachment_expires_at: inDays(-1) }));
    expect(screen.getByText("1.jpg")).toBeInTheDocument();
    expect(screen.getByText(t.files.expiredPhoto)).toBeInTheDocument();
    expect(screen.getByText("1.pdf")).toBeInTheDocument();
    expect(screen.getByText(t.files.expired)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("głosówka gra do terminu, a potem mówi, że wygasła", () => {
    const voice = (at: string) =>
      chatMessage({
        kind: "audio",
        attachment_path: "t/c/u/glos.webm",
        attachment_duration: 7,
        attachment_expires_at: at,
      });
    const { unmount } = show(voice(inDays(60)));
    expect(screen.getByRole("button", { name: t.voice.play })).toBeEnabled();
    unmount();
    show(voice(inDays(-1)));
    expect(screen.getByText(t.files.expiredVoice)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

it("zwykły tekst nie zostawia pustego miejsca na pliki", () => {
  const { container } = show(chatMessage({ kind: "text", body: "Cześć" }));
  expect(container).toBeEmptyDOMElement();
});
