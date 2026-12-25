// Pliki na ekranie: miniatura zdjęcia, wiersz dokumentu, głosówka, podgląd na cały
// ekran i podgląd PDF. Czyste reguły (ikony, proporcje, zoom) ma
// `src/lib/chat/__tests__/attachmentPresentation.test.ts`, gesty palców
// `attachmentLightboxPointer.test.tsx`, a album w dymku `MessageAttachments.test.tsx`.
// Tu dowodzimy sklejenia z DOM-em: brak adresu nie zostawia złamanego obrazka ani
// martwego przycisku, a skróty klawiszowe działają tylko przy otwartym podglądzie.
//
// RODO: żadnych prawdziwych osób ani plików - ścieżki składane z `CHAT_IDS`,
// nazwy plików i adresy zmyślone (domena `example.org`).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { smallTouchTargets } from "@/test/touchTargets";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { axeViolations, summarize } from "@/test/axe";
import { CHAT_IDS } from "@/test/chat/fixtures";
import { formatVoiceDuration } from "@/lib/chat/voice";
import type { ChatAttachment } from "@/lib/chat/messageAttachments";
import {
  LIGHTBOX_MAX_ZOOM,
  LIGHTBOX_MIN_ZOOM,
  LIGHTBOX_ZOOM_STEP,
} from "@/lib/chat/attachmentPresentation";

const h = vi.hoisted(() => ({
  url: { data: undefined as string | undefined, isError: false },
  requestedPaths: [] as Array<string | null>,
  refetch: vi.fn(),
}));

// Podpisany adres przychodzi z react-query i magazynu, a tu testujemy render.
// Zdjęcia galerii mają własne adresy (`data:`/`blob:`/`https:` wprost), więc
// atrapa oddaje je bez zmian. Reszta modułu jest prawdziwa.
vi.mock("@/lib/chat/attachments", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/chat/attachments")>();
  return {
    ...real,
    useAttachmentUrl: (path: string | null) => {
      h.requestedPaths.push(path);
      const direct = path?.startsWith("https:") ? path : undefined;
      return {
        data: path === null ? undefined : (direct ?? h.url.data),
        isError: h.url.isError,
        refetch: h.refetch,
      };
    },
  };
});

import { formatBytes } from "@/lib/chat/attachments";
import { AttachmentAudio } from "../AttachmentContent";
import { AttachmentDocument, type AttachmentDocumentProps } from "../AttachmentDocument";
import { AttachmentPhoto } from "../AttachmentPhoto";
import { PdfPreviewDialog, type PdfPreviewDialogProps } from "../AttachmentPreview";
import { ImageLightbox, type ImageLightboxProps } from "../ImageLightbox";

const t = chatPl.chat;

/** Jedyny widoczny krzyżyk podglądu: wbudowany w okno (jego dziecko) chowa klasa `[&>button]:hidden`. */
const previewClose = (dialog: HTMLElement) => {
  const own = within(dialog)
    .getAllByRole("button", { name: t.preview.close })
    .filter((button) => button.parentElement !== dialog);
  expect(own).toHaveLength(1);
  return own[0]!;
};

const IMAGE_PATH = `${CHAT_IDS.tenant}/${CHAT_IDS.conversation}/${CHAT_IDS.me}/zdjecie.png`;
const AUDIO_PATH = `${CHAT_IDS.tenant}/${CHAT_IDS.conversation}/${CHAT_IDS.me}/notatka.webm`;
const FILE_PATH = `${CHAT_IDS.tenant}/${CHAT_IDS.conversation}/${CHAT_IDS.me}/raport.pdf`;

const PHOTO_URL = "https://storage.example.org/podpisane/zdjecie.png";
const AUDIO_URL = "https://storage.example.org/podpisane/notatka.webm";
// PDF celowo jako `data:`, a NIE `https:` - podgląd montuje prawdziwy <iframe>,
// a happy-dom próbuje taki adres realnie pobrać (test wychodziłby do sieci).
const PDF_URL = "data:application/pdf;base64,JVBERi0xLjQK";

/** i18next podstawia `{{...}}`; test nie może wpisywać przetłumaczonego literału. */
function fill(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match: string, key: string) => String(vars[key]));
}

// happy-dom (tak samo jak jsdom) NIE implementuje odtwarzania mediów: bez tych
// atrap `el.play()` wysadza test, a `el.pause()` nie daje się zaobserwować.
const mediaPlay = vi.fn();
const mediaPause = vi.fn();

beforeEach(() => {
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    value: mediaPlay,
    configurable: true,
  });
  Object.defineProperty(HTMLMediaElement.prototype, "pause", {
    value: mediaPause,
    configurable: true,
  });
  mediaPlay.mockClear();
  mediaPause.mockClear();
  h.url.data = undefined;
  h.url.isError = false;
  h.refetch.mockClear();
  h.requestedPaths = [];
});

afterEach(() => cleanup());

function audioElement(container: HTMLElement): HTMLAudioElement {
  const el = container.querySelector("audio");
  if (!el) throw new Error("test: odtwarzacz nie wyrenderował elementu <audio>");
  return el;
}

/** Klasy ikony lucide jako tokeny - `lucide-file` NIE jest `lucide-file-text`. */
function iconTokens(container: HTMLElement): string[] {
  const svg = container.querySelector("svg");
  if (!svg) throw new Error("test: chip pliku nie renderuje ikony");
  return (svg.getAttribute("class") ?? "").split(/\s+/).filter((token) => token.length > 0);
}

describe("AttachmentPhoto - miniatura zdjęcia", () => {
  const renderPhoto = (onOpen = vi.fn()) => {
    const utils = render(
      <AttachmentPhoto
        path={IMAGE_PATH}
        name="wykres.png"
        label="Otwórz zdjęcie 2 z 5"
        onOpen={onOpen}
      />,
    );
    return { ...utils, onOpen };
  };

  it("przed adresem pokazuje szkielet, a nie złamany obrazek", () => {
    const { container } = renderPhoto();
    expect(container.querySelector("img")).toBeNull();
    expect(h.requestedPaths).toEqual([IMAGE_PATH]);
  });

  it("nazwę niesie przycisk, więc czytnik nie czyta jej dwa razy", () => {
    h.url.data = PHOTO_URL;
    const { container, onOpen } = renderPhoto();
    expect(container.querySelector("img")).toHaveAttribute("src", PHOTO_URL);
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
    fireEvent.click(screen.getByRole("button", { name: "Otwórz zdjęcie 2 z 5" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("bez adresu mówi, które zdjęcie się nie wczytało, i pozwala spróbować znowu", () => {
    h.url.isError = true;
    const { onOpen } = renderPhoto();
    fireEvent.click(screen.getByRole("button", { name: `${t.files.loadFailed}: wykres.png` }));
    expect(h.refetch).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("uszkodzony obrazek pod dobrym adresem też da się wczytać ponownie", () => {
    h.url.data = PHOTO_URL;
    const { container } = renderPhoto();
    fireEvent.error(container.querySelector("img")!);
    const reload = screen.getByRole("button", { name: `${t.files.loadFailed}: wykres.png` });
    fireEvent.click(reload);
    expect(container.querySelector("img")).toHaveAttribute("src", PHOTO_URL);
  });
});

describe("AttachmentAudio - notatka głosowa", () => {
  it("bez podpisanego URL-a przycisk odtwarzania jest WYŁĄCZONY i nie ma czego odtwarzać", () => {
    const { container } = render(<AttachmentAudio path={AUDIO_PATH} duration={30} mine={false} />);

    expect(screen.getByRole("button", { name: t.voice.play })).toBeDisabled();
    expect(container.querySelector("audio")).toBeNull();
  });

  it("gotowy odtwarzacz startuje na zerze i pokazuje długość nagrania", () => {
    h.url.data = AUDIO_URL;
    const { container } = render(<AttachmentAudio path={AUDIO_PATH} duration={65} mine={false} />);

    expect(screen.getByRole("button", { name: t.voice.play })).not.toBeDisabled();
    expect(audioElement(container).getAttribute("src")).toBe(AUDIO_URL);

    const bar = screen.getByRole("progressbar", { name: t.voice.message });
    expect(bar.getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByText(formatVoiceDuration(65))).toBeTruthy();
  });

  it("przycisk odtwarza, a po zdarzeniu `play` zmienia się we WSTRZYMANIE i pauzuje", () => {
    h.url.data = AUDIO_URL;
    const { container } = render(<AttachmentAudio path={AUDIO_PATH} duration={65} mine={false} />);
    const audio = audioElement(container);

    fireEvent.click(screen.getByRole("button", { name: t.voice.play }));
    expect(mediaPlay).toHaveBeenCalledTimes(1);

    // Przeglądarka potwierdza start dopiero zdarzeniem - dopiero ono przestawia UI.
    fireEvent.play(audio);
    expect(screen.queryByRole("button", { name: t.voice.play })).toBeNull();
    expect(screen.getByText(formatVoiceDuration(0))).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: t.voice.pause }));
    expect(mediaPause).toHaveBeenCalledTimes(1);

    fireEvent.pause(audio);
    expect(screen.getByRole("button", { name: t.voice.play })).toBeTruthy();
  });

  it("postęp odtwarzania jedzie z elementu, nie z zegara komponentu", () => {
    h.url.data = AUDIO_URL;
    const { container } = render(<AttachmentAudio path={AUDIO_PATH} duration={60} mine={false} />);
    const audio = audioElement(container);
    Object.defineProperty(audio, "currentTime", { value: 30, configurable: true });

    fireEvent.timeUpdate(audio);

    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText(formatVoiceDuration(30))).toBeTruthy();
  });

  it("koniec nagrania cofa pasek i licznik do stanu wyjściowego", () => {
    h.url.data = AUDIO_URL;
    const { container } = render(<AttachmentAudio path={AUDIO_PATH} duration={60} mine={false} />);
    const audio = audioElement(container);
    Object.defineProperty(audio, "currentTime", { value: 45, configurable: true });

    fireEvent.play(audio);
    fireEvent.timeUpdate(audio);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("75");

    fireEvent.ended(audio);

    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
    expect(screen.getByRole("button", { name: t.voice.play })).toBeTruthy();
    expect(screen.getByText(formatVoiceDuration(60))).toBeTruthy();
  });

  it("ODMONTOWANIE pauzuje nagranie - oderwany <audio> potrafi grać dalej", () => {
    h.url.data = AUDIO_URL;
    const { container, unmount } = render(
      <AttachmentAudio path={AUDIO_PATH} duration={60} mine={false} />,
    );
    fireEvent.play(audioElement(container));
    expect(mediaPause).not.toHaveBeenCalled();

    unmount();

    expect(mediaPause).toHaveBeenCalledTimes(1);
  });

  it("REGRESJA: odświeżony adres nie przerywa trwającego odtwarzania", () => {
    h.url.data = AUDIO_URL;
    const view = <AttachmentAudio path={AUDIO_PATH} duration={60} mine={false} />;
    const { container, rerender } = render(view);
    fireEvent.play(audioElement(container));
    h.url.data = `${AUDIO_URL}?token=nowy`;
    rerender(<AttachmentAudio path={AUDIO_PATH} duration={60} mine={false} />);
    expect(audioElement(container)).toHaveAttribute("src", AUDIO_URL);
    fireEvent.pause(audioElement(container));
    expect(audioElement(container)).toHaveAttribute("src", `${AUDIO_URL}?token=nowy`);
  });

  it("po terminie zostaje informacja i długość, bez martwego odtwarzania", () => {
    render(<AttachmentAudio path={null} duration={65} mine={false} />);
    expect(screen.getByText(t.files.expiredVoice)).toBeInTheDocument();
    expect(screen.getByText("1:05")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

const document_ = (overrides: Partial<ChatAttachment> = {}): ChatAttachment => ({
  path: FILE_PATH,
  name: "raport.pdf",
  mime: "application/pdf",
  size: 2048,
  ...overrides,
});

function renderDocument(
  file: Partial<ChatAttachment> = {},
  props: Partial<AttachmentDocumentProps> = {},
) {
  return render(<AttachmentDocument file={document_(file)} lang="pl" {...props} />);
}

it("odtwarzanie, pobieranie i podgląd mają pod palcem 44 px", () => {
  h.url.data = PDF_URL;
  const { container } = render(
    <>
      <AttachmentAudio path={AUDIO_PATH} duration={65} mine={false} />
      <AttachmentDocument file={document_()} lang="pl" />
    </>,
  );
  expect(container.querySelectorAll("button, a")).toHaveLength(3);
  expect(smallTouchTargets(container)).toEqual([]);

  render(<ImageLightbox {...lightboxProps({ photos: GALLERY, index: 1 })} />);
  expect(smallTouchTargets(screen.getByRole("dialog"))).toEqual([]);
});

describe("AttachmentDocument - wiersz pliku", () => {
  it.each([
    ["text/csv", "lucide-file-spreadsheet"],
    ["application/vnd.ms-powerpoint", "lucide-presentation"],
    ["application/pdf", "lucide-file-text"],
    ["", "lucide-file"],
  ])("typ %s dostaje swoją ikonę", (mime, icon) => {
    const { container } = renderDocument({ mime });
    expect(iconTokens(container)).toContain(icon);
  });

  it("rozmiar i dopisek stoją w jednej linii, w formacie języka rozmowy", () => {
    renderDocument({ size: 1536 }, { detail: "12 maja" });
    expect(screen.getByText("1,5 KB · 12 maja")).toBeInTheDocument();
  });

  it("nieznany rozmiar i brak nazwy nie zmyślają niczego", () => {
    renderDocument({ size: 0, name: "" });
    expect(screen.queryByText(new RegExp(formatBytes(0, "pl")))).toBeNull();
    expect(screen.getByText(t.file)).toBeInTheDocument();
  });

  it("podgląd istnieje wyłącznie dla PDF i otwiera go w oknie", () => {
    h.url.data = PDF_URL;
    const { unmount } = renderDocument({ mime: "text/plain", name: "notatka.txt" });
    expect(screen.queryByRole("button")).toBeNull();
    unmount();

    renderDocument();
    fireEvent.click(screen.getByRole("button", { name: "Podgląd: raport.pdf" }));
    expect(document.querySelector("iframe")).toHaveAttribute(
      "src",
      `${PDF_URL}#toolbar=1&navpanes=0`,
    );
  });

  it("pobieranie oddaje plik pod prawdziwą nazwą i nie wynosi adresu strony", () => {
    h.url.data = "https://storage.example.org/podpisane/a-Zolw.pdf?token=abc";
    renderDocument({ name: "Żółw.pdf" });
    const link = screen.getByRole("link", { name: "Pobierz: Żółw.pdf" });
    expect(new URL(link.getAttribute("href") ?? "").searchParams.get("download")).toBe("Żółw.pdf");
    expect(link).toHaveAttribute("download", "Żółw.pdf");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
  });

  it("bez adresu nie ma przycisków, które donikąd nie prowadzą", () => {
    renderDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("po terminie zostaje nazwa z powodem; pliku nikt już nie szuka", () => {
    h.url.data = PDF_URL;
    renderDocument({}, { expired: true });
    expect(screen.getByText("raport.pdf")).toBeInTheDocument();
    expect(screen.getByText(t.files.expired)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(h.requestedPaths).toEqual([null]);
  });
});

function lightboxProps(overrides: Partial<ImageLightboxProps> = {}): ImageLightboxProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    photos: [{ path: PHOTO_URL, name: "krajobraz.png" }],
    index: 0,
    onIndexChange: vi.fn(),
    ...overrides,
  };
}

const GALLERY: ImageLightboxProps["photos"] = [
  { path: `${PHOTO_URL}?i=1`, name: "pierwsze.png" },
  { path: `${PHOTO_URL}?i=2`, name: "drugie.png" },
  { path: `${PHOTO_URL}?i=3`, name: "trzecie.png" },
];

/** Ile kliknięć „powiększ" dzieli 100% od sufitu podglądu. */
const CLICKS_TO_CEILING = Math.ceil((LIGHTBOX_MAX_ZOOM - LIGHTBOX_MIN_ZOOM) / LIGHTBOX_ZOOM_STEP);

describe("ImageLightbox - pełnoekranowy podgląd", () => {
  it("zamknięty podgląd nie zostawia po sobie DOM-u", () => {
    render(<ImageLightbox {...lightboxProps({ open: false })} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("pojedyncze zdjęcie nie udaje galerii - bez licznika i bez strzałek", () => {
    render(<ImageLightbox {...lightboxProps()} />);

    expect(screen.queryByRole("button", { name: t.preview.prev })).toBeNull();
    expect(screen.queryByRole("button", { name: t.preview.next })).toBeNull();
    expect(screen.queryByText(fill(t.preview.counter, { index: 1, total: 1 }))).toBeNull();
  });

  it("REGRESJA: pasek zawija się na telefonie, a przyciski nie chowają się pod wbudowane „Zamknij”", () => {
    // 390 px mieści nazwę ALBO siedem przycisków po 44 px; układ sprawdza przeglądarka.
    render(<ImageLightbox {...lightboxProps()} />);
    const actions = screen.getByRole("button", { name: t.preview.zoomIn }).parentElement;
    expect(actions?.parentElement).toHaveClass("flex-wrap");
    expect(actions).toContainElement(screen.getByRole("link", { name: t.preview.download }));
    expect(screen.getByRole("dialog")).toHaveClass("[&>button]:hidden");
  });

  it("galeria pokazuje pozycję zdjęcia i obie strzałki", () => {
    render(<ImageLightbox {...lightboxProps({ photos: GALLERY, index: 1 })} />);

    expect(screen.getByText(fill(t.preview.counter, { index: 2, total: 3 }))).toBeTruthy();
    expect(screen.getByRole("button", { name: t.preview.prev })).toBeTruthy();
    expect(screen.getByRole("button", { name: t.preview.next })).toBeTruthy();
  });

  it("otwarcie stawia fokus na podglądzie, nie na przycisku, i nie ma naruszeń axe", async () => {
    render(<ImageLightbox {...lightboxProps({ photos: GALLERY })} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveFocus();
    expect(summarize(await axeViolations(dialog))).toBe("");
  });

  it("strzałki ZAWIJAJĄ galerię na obu końcach", () => {
    const onIndexChange = vi.fn();
    const { unmount } = render(
      <ImageLightbox {...lightboxProps({ photos: GALLERY, index: 0, onIndexChange })} />,
    );
    fireEvent.click(screen.getByRole("button", { name: t.preview.prev }));
    expect(onIndexChange).toHaveBeenLastCalledWith(GALLERY.length - 1);
    unmount();

    render(<ImageLightbox {...lightboxProps({ photos: GALLERY, index: 2, onIndexChange })} />);
    fireEvent.click(screen.getByRole("button", { name: t.preview.next }));
    expect(onIndexChange).toHaveBeenLastCalledWith(0);
  });

  it("„pomniejsz” i „dopasuj” są WYŁĄCZONE na 100% - nie ma czego cofać", () => {
    render(<ImageLightbox {...lightboxProps()} />);

    expect(screen.getByRole("button", { name: t.preview.zoomOut })).toBeDisabled();
    expect(screen.getByRole("button", { name: t.preview.reset })).toBeDisabled();
    expect(screen.getByRole("button", { name: t.preview.zoomIn })).not.toBeDisabled();
    expect(screen.getByText("100%")).toBeTruthy();
  });

  it("„powiększ” wyłącza się dopiero na suficie zoomu", () => {
    render(<ImageLightbox {...lightboxProps()} />);
    const zoomIn = screen.getByRole("button", { name: t.preview.zoomIn });

    for (let i = 0; i < CLICKS_TO_CEILING - 1; i += 1) fireEvent.click(zoomIn);
    expect(zoomIn).not.toBeDisabled();

    fireEvent.click(zoomIn);

    expect(zoomIn).toBeDisabled();
    expect(screen.getByText(`${LIGHTBOX_MAX_ZOOM * 100}%`)).toBeTruthy();
    // Po powiększeniu jest już co cofnąć.
    expect(screen.getByRole("button", { name: t.preview.zoomOut })).not.toBeDisabled();
  });

  it("klawiatura przewija galerię, gdy podgląd jest OTWARTY", () => {
    const onIndexChange = vi.fn();
    render(<ImageLightbox {...lightboxProps({ photos: GALLERY, index: 0, onIndexChange })} />);

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(onIndexChange).toHaveBeenLastCalledWith(1);

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(onIndexChange).toHaveBeenLastCalledWith(GALLERY.length - 1);
  });

  it("klawiatura MILCZY przy zamkniętym podglądzie - inaczej listy pod spodem skakałyby", () => {
    const onIndexChange = vi.fn();
    render(
      <ImageLightbox
        {...lightboxProps({ open: false, photos: GALLERY, index: 0, onIndexChange })}
      />,
    );

    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "+" });

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  // Strzałek przy jednym zdjęciu NIE MA w DOM-ie, ale klawiatura omija przyciski
  // i trafia prosto w `changeIndex` - bez progu `total <= 1` pojedyncze zdjęcie
  // zgłaszałoby właścicielowi zmianę indeksu na ten sam indeks przy każdym
  // naciśnięciu strzałki.
  it("strzałki klawiatury MILCZĄ przy pojedynczym zdjęciu - nie ma dokąd przewijać", () => {
    const onIndexChange = vi.fn();
    render(<ImageLightbox {...lightboxProps({ onIndexChange })} />);

    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  // Zoom i obrót to stan PODGLĄDU, nie zdjęcia. Bez zerowania przy zmianie
  // indeksu następne zdjęcie w galerii otwierałoby się powiększone i obrócone
  // kadrem poprzedniego.
  it("przejście na następne zdjęcie ZERUJE powiększenie i obrót", () => {
    const { rerender } = render(
      <ImageLightbox {...lightboxProps({ photos: GALLERY, index: 0 })} />,
    );
    fireEvent.keyDown(window, { key: "+" });
    fireEvent.keyDown(window, { key: "r" });
    expect(screen.getByText("140%")).toBeTruthy();
    expect(screen.getByRole("img", { name: "pierwsze.png" }).getAttribute("style")).toContain(
      "rotate(90deg)",
    );

    rerender(<ImageLightbox {...lightboxProps({ photos: GALLERY, index: 1 })} />);

    expect(screen.getByText("100%")).toBeTruthy();
    expect(screen.getByRole("img", { name: "drugie.png" }).getAttribute("style")).toContain(
      "rotate(0deg)",
    );
  });

  it("klawisze +, - i 0 sterują powiększeniem", () => {
    render(<ImageLightbox {...lightboxProps()} />);

    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByText("140%")).toBeTruthy();

    fireEvent.keyDown(window, { key: "+" });
    expect(screen.getByText("180%")).toBeTruthy();

    fireEvent.keyDown(window, { key: "-" });
    expect(screen.getByText("140%")).toBeTruthy();

    fireEvent.keyDown(window, { key: "0" });
    expect(screen.getByText("100%")).toBeTruthy();
  });

  it("klawisz „r” obraca obraz o ćwierć obrotu", () => {
    render(<ImageLightbox {...lightboxProps()} />);
    const img = screen.getByRole("img", { name: "krajobraz.png" });
    expect(img.getAttribute("style")).toContain("rotate(0deg)");

    fireEvent.keyDown(window, { key: "r" });

    expect(screen.getByRole("img", { name: "krajobraz.png" }).getAttribute("style")).toContain(
      "rotate(90deg)",
    );
  });

  // Przycisk „Obróć" i skrót klawiszowy MUSZĄ liczyć tę samą ćwiartkę. Przegląd
  // mutacyjny pokazał, że przycisk miał własną kopię wyrażenia `(r + 90) % 360`
  // zamiast wołać regułę `nextRotation`, więc podmiana kroku na 180 stopni
  // W SAMYM PASKU narzędzi przechodziła cały plik na zielono. Kopia została
  // usunięta (oba wejścia wołają `nextRotation`), a ten dowód pilnuje, żeby nie
  // wróciła.
  it("przycisk „Obróć” obraca o tę samą ćwiartkę co skrót i ZAWIJA się do pełnego koła", () => {
    render(<ImageLightbox {...lightboxProps()} />);
    const style = () => screen.getByRole("img", { name: "krajobraz.png" }).getAttribute("style");
    const rotate = () => screen.getByRole("button", { name: t.preview.rotate });
    expect(style()).toContain("rotate(0deg)");

    fireEvent.click(rotate());
    expect(style()).toContain("rotate(90deg)");

    fireEvent.click(rotate());
    fireEvent.click(rotate());
    expect(style()).toContain("rotate(270deg)");

    // Czwarta ćwiartka wraca do zera, a nie ucieka na 360 stopni.
    fireEvent.click(rotate());
    expect(style()).toContain("rotate(0deg)");
  });

  it("przycisk zamknięcia zgłasza zamknięcie właścicielowi stanu", () => {
    const onOpenChange = vi.fn();
    render(<ImageLightbox {...lightboxProps({ onOpenChange })} />);

    fireEvent.click(previewClose(screen.getByRole("dialog")));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("zdjęcie bez adresu pokazuje ładowanie i nie oferuje pobrania pustki", () => {
    render(
      <ImageLightbox {...lightboxProps({ photos: [{ path: IMAGE_PATH, name: "wolne.png" }] })} />,
    );
    expect(screen.getByText(t.mediaHistory.loading)).toBeInTheDocument();
    // Pytamy o ETYKIETĘ, nie o rolę: <a> z pustym `href` traci rolę „link”.
    expect(screen.queryByLabelText(t.preview.download)).toBeNull();
    expect(screen.queryByLabelText(t.preview.openInNewTab)).toBeNull();
  });

  it("nieudane wczytanie da się ponowić bez zamykania podglądu", () => {
    h.url.isError = true;
    render(
      <ImageLightbox {...lightboxProps({ photos: [{ path: IMAGE_PATH, name: "wolne.png" }] })} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Wczytaj ponownie/ }));
    expect(h.refetch).toHaveBeenCalledTimes(1);
  });

  it("z trzydziestu zdjęć wczytują się tylko oglądane i jego sąsiedzi", () => {
    const photos = Array.from({ length: 30 }, (_, i) => ({
      path: `${PHOTO_URL}?i=${i}`,
      name: `${i}.png`,
    }));
    const { rerender } = render(<ImageLightbox {...lightboxProps({ photos, index: 0 })} />);
    const loaded = () =>
      [...screen.getByRole("dialog").querySelectorAll("img")].map((img) => img.alt).sort();
    expect(loaded()).toEqual(["0.png", "1.png", "29.png"]);
    rerender(<ImageLightbox {...lightboxProps({ photos, index: 12 })} />);
    expect(loaded()).toEqual(["11.png", "12.png", "13.png"]);
    // Sąsiedzi stoją poza ekranem, więc czytnik też ich nie widzi.
    expect(screen.getAllByRole("img").map((img) => img.getAttribute("alt"))).toEqual(["12.png"]);
  });

  it("gotowy obraz daje pobranie pod nazwą pliku i otwarcie w nowej karcie", () => {
    render(<ImageLightbox {...lightboxProps()} />);

    const download = screen.getByRole("link", { name: t.preview.download });
    expect(download.getAttribute("href")).toBe(`${PHOTO_URL}?download=krajobraz.png`);
    expect(download.getAttribute("download")).toBe("krajobraz.png");

    const newTab = screen.getByRole("link", { name: t.preview.openInNewTab });
    expect(newTab.getAttribute("target")).toBe("_blank");
    expect(newTab.getAttribute("rel")).toBe("noreferrer noopener");
  });

  it("zdjęcie bez nazwy nadal ma opis w tytule okna i w alcie", () => {
    render(<ImageLightbox {...lightboxProps({ photos: [{ path: PHOTO_URL, name: "" }] })} />);

    expect(screen.getByRole("img", { name: t.photo })).toBeTruthy();
  });
});

function pdfProps(overrides: Partial<PdfPreviewDialogProps> = {}): PdfPreviewDialogProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    url: PDF_URL,
    name: "raport-kwartalny.pdf",
    ...overrides,
  };
}

describe("PdfPreviewDialog - szybki podgląd PDF", () => {
  it("okno tytułuje się nazwą pliku, a iframe wymusza pasek narzędzi bez panelu nawigacji", () => {
    render(<PdfPreviewDialog {...pdfProps()} />);

    expect(screen.getAllByText("raport-kwartalny.pdf").length).toBeGreaterThan(0);
    const iframe = document.querySelector("iframe");
    expect(iframe?.getAttribute("src")).toBe(`${PDF_URL}#toolbar=1&navpanes=0`);
    expect(iframe?.getAttribute("title")).toBe("raport-kwartalny.pdf");
  });

  it("REGRESJA: zamyka jeden przycisk - wbudowany stałby na własnym", () => {
    render(<PdfPreviewDialog {...pdfProps()} />);
    expect(screen.getByRole("dialog")).toHaveClass("[&>button]:hidden");
  });

  it("REGRESJA: tabulator od „Zamknij” trafia w oba odnośniki, zanim wejdzie w ramkę PDF", () => {
    // Fokus startuje na przycisku, a z ramki nie wraca na początek okna.
    render(<PdfPreviewDialog {...pdfProps()} />);
    const stops = screen.getByRole("dialog").querySelectorAll("button:not(:last-child), a, iframe");
    expect([...stops].map((stop) => stop.getAttribute("title"))).toEqual([
      t.preview.close,
      t.preview.download,
      t.preview.openInNewTab,
      "raport-kwartalny.pdf",
    ]);
  });

  it("plik bez nazwy dostaje tytuł rodzajowy, nie puste okno", () => {
    render(<PdfPreviewDialog {...pdfProps({ name: null })} />);

    expect(screen.getAllByText(t.preview.pdfTitle).length).toBeGreaterThan(0);
    expect(document.querySelector("iframe")?.getAttribute("title")).toBe(t.preview.pdfTitle);
  });

  it("dopóki nie ma URL-a: komunikat ładowania, żadnego iframe'a i ŻADNYCH linków", () => {
    render(<PdfPreviewDialog {...pdfProps({ url: null })} />);

    expect(screen.getByText(t.preview.pdfLoading)).toBeTruthy();
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.queryByTitle(t.preview.download)).toBeNull();
    expect(screen.queryByTitle(t.preview.openInNewTab)).toBeNull();
  });

  it("z URL-em wracają obie akcje: pobranie pod nazwą i otwarcie w nowej karcie", () => {
    render(<PdfPreviewDialog {...pdfProps()} />);

    const download = screen.getByTitle(t.preview.download);
    expect(download.getAttribute("href")).toBe(PDF_URL);
    expect(download.getAttribute("download")).toBe("raport-kwartalny.pdf");

    const newTab = screen.getByTitle(t.preview.openInNewTab);
    expect(newTab.getAttribute("target")).toBe("_blank");
    expect(newTab.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("przycisk zamknięcia zgłasza zamknięcie właścicielowi stanu", () => {
    const onOpenChange = vi.fn();
    render(<PdfPreviewDialog {...pdfProps({ onOpenChange })} />);

    fireEvent.click(previewClose(screen.getByRole("dialog")));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
