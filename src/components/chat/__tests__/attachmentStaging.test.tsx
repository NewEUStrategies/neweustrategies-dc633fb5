// Droga pliku do tacki: przycisk (mysz i palec), upuszczenie na okno i sama tacka.
// Kolejkę i limity ma `stagedFiles.test.ts`, wysyłkę z pola `ChatComposer.test.tsx`.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { stubTouchScreen } from "@/test/lowTouchScreen";
import { smallTouchTargets } from "@/test/touchTargets";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import type { ImageQuality } from "@/lib/chat/imageProcessing";

const h = vi.hoisted(() => ({ qualities: [] as ImageQuality[], preparedBytes: 1024 }));

vi.mock("@/lib/community/useCommunityModules", () => ({
  useCommunityModules: () => ({ attachment_retention_days: 90 }),
}));
vi.mock("@/lib/chat/imageProcessing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/imageProcessing")>()),
  prepareImage: async (source: File, quality: ImageQuality) => {
    h.qualities.push(quality);
    const file = new File([], source.name, { type: "image/jpeg" });
    Object.defineProperty(file, "size", { value: h.preparedBytes });
    return { file, width: 800, height: 600 };
  },
}));

import { createStagingStore } from "@/lib/chat/stagedFiles";
import { useStagedFiles } from "@/lib/chat/useStagedFiles";
import { AttachmentPicker } from "../AttachmentPicker";
import { ChatAttachmentTray } from "../ChatAttachmentTray";
import { ChatDropZone } from "../ChatDropZone";

const t = chatPl.chat;
const MB = 1024 * 1024;

function sized(name: string, type: string, size = 2048): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}
const photo = (name: string) => sized(name, "image/jpeg");
const pdf = (name: string, size?: number) => sized(name, "application/pdf", size);

beforeEach(() => {
  h.qualities = [];
  h.preparedBytes = 1024;
  let next = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++next}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const source = (key: string) =>
  document.querySelector<HTMLInputElement>(`input[data-attachment-source="${key}"]`)!;

describe("AttachmentPicker", () => {
  const renderPicker = () => {
    const onFiles = vi.fn();
    render(
      <AttachmentPicker onFiles={onFiles} label="Dodaj plik">
        +
      </AttachmentPicker>,
    );
    return onFiles;
  };

  it("myszą otwiera od razu okno wyboru wielu plików", () => {
    const onFiles = renderPicker();
    const click = vi.spyOn(source("all"), "click");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj plik" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(source("all")).toHaveAttribute("multiple");

    const files = [photo("a.jpg"), pdf("b.pdf")];
    fireEvent.change(source("all"), { target: { files } });
    expect(onFiles).toHaveBeenCalledWith(files);
  });

  it("palcem otwiera menu, w którym aparat, galeria i dokumenty są osobno", async () => {
    stubTouchScreen(390, 844);
    renderPicker();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj plik" }));
    const menu = await screen.findByRole("dialog", { name: t.staging.menu });
    expect(
      within(menu)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Zdjęcia z biblioteki", "Zrób zdjęcie", "Dokumenty"]);
    expect(smallTouchTargets(menu)).toEqual([]);

    const click = vi.spyOn(source("camera"), "click");
    fireEvent.click(within(menu).getByRole("button", { name: "Zrób zdjęcie" }));
    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("aparat robi jedno zdjęcie tylnym obiektywem, dokumenty nie proponują galerii", () => {
    renderPicker();
    expect(source("camera")).toHaveAttribute("capture", "environment");
    expect(source("camera")).not.toHaveAttribute("multiple");
    expect(source("library")).toHaveAttribute("multiple");
    expect(source("library")).not.toHaveAttribute("capture");
    expect(source("documents").accept).not.toContain("image/");
  });
});

describe("ChatDropZone", () => {
  const drag = (types: string[], files: File[] = []) => ({
    dataTransfer: { types, files, dropEffect: "none" },
  });
  const overlay = () => document.querySelector("[data-chat-drop-overlay]");
  const zone = () => screen.getByText("wątek").parentElement!;
  const renderZone = (disabled = false) => {
    const onFiles = vi.fn();
    render(
      <ChatDropZone onFiles={onFiles} disabled={disabled}>
        <p>wątek</p>
      </ChatDropZone>,
    );
    return onFiles;
  };

  it("nad oknem pokazuje, gdzie upuścić, i oddaje wszystkie pliki", () => {
    const onFiles = renderZone();
    fireEvent.dragEnter(zone(), drag(["Files"]));
    expect(overlay()).toHaveTextContent(t.staging.drop);
    const files = [photo("a.jpg"), pdf("b.pdf")];
    fireEvent.drop(overlay()!, drag(["Files"], files));
    expect(onFiles).toHaveBeenCalledWith(files);
    expect(overlay()).toBeNull();
  });

  it("wyjście kursorem chowa zapowiedź", () => {
    renderZone();
    fireEvent.dragEnter(zone(), drag(["Files"]));
    fireEvent.dragLeave(overlay()!);
    expect(overlay()).toBeNull();
  });

  it("przeciągany tekst zostawia w spokoju", () => {
    const onFiles = renderZone();
    fireEvent.dragEnter(zone(), drag(["text/plain"]));
    expect(overlay()).toBeNull();
    const drop = createEvent.drop(zone(), drag(["text/plain"]));
    fireEvent(zone(), drop);
    expect(drop.defaultPrevented).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("gdy nie da się wysłać, plik nie trafia do rozmowy ani nie otwiera się zamiast czatu", () => {
    const onFiles = renderZone(true);
    fireEvent.dragEnter(zone(), drag(["Files"]));
    expect(overlay()).toBeNull();
    const drop = createEvent.drop(zone(), drag(["Files"], [pdf("a.pdf")]));
    fireEvent(zone(), drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(onFiles).not.toHaveBeenCalled();
  });
});

describe("ChatAttachmentTray", () => {
  const onEmptied = vi.fn();
  let add: (files: File[]) => Promise<void>;

  function Tray() {
    const [store] = useState(() => createStagingStore());
    const staged = useStagedFiles({ lang: "pl", store });
    const [shown] = useState(true);
    add = (files) => act(async () => staged.add(files));
    return shown ? <ChatAttachmentTray staged={staged} lang="pl" onEmptied={onEmptied} /> : null;
  }
  const removeButton = (name: string) => screen.getByRole("button", { name: `Usuń: ${name}` });

  beforeEach(() => {
    onEmptied.mockClear();
    render(<Tray />);
  });

  it("bez plików nie zajmuje miejsca", () => {
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("liczy pliki i megabajty, a czytnikowi mówi to pełnym zdaniem", async () => {
    await add([pdf("a.pdf", 18.4 * MB), photo("b.jpg")]);
    expect(screen.getByText("2 z 30")).toBeInTheDocument();
    expect(screen.getByText("18,5 z 50 MB")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Liczba plików: 2 z 30");
    expect(screen.getByText("Rozmiar plików: 18,5 z 50 MB")).toBeInTheDocument();
    // Przełącznik HD ma 44 px dzięki etykiecie, która go otacza.
    expect(smallTouchTargets(document.body)).toEqual([t.staging.hd]);
    expect(screen.getByRole("switch").closest("label")).toHaveClass("pointer-coarse:min-h-11");
  });

  it("usunięcie przenosi fokus na sąsiada, a ostatnie oddaje go polu", async () => {
    await add([pdf("a.pdf"), pdf("b.pdf")]);
    fireEvent.click(removeButton("a.pdf"));
    await waitFor(() => expect(removeButton("b.pdf")).toHaveFocus());
    expect(onEmptied).not.toHaveBeenCalled();
    fireEvent.click(removeButton("b.pdf"));
    expect(onEmptied).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("„Usuń wszystkie” pojawia się od dwóch plików", async () => {
    await add([pdf("a.pdf")]);
    expect(screen.queryByRole("button", { name: t.staging.removeAll })).toBeNull();
    await add([pdf("b.pdf")]);
    fireEvent.click(screen.getByRole("button", { name: t.staging.removeAll }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(onEmptied).toHaveBeenCalledTimes(1);
  });

  it("HD dotyczy zdjęć: dla samych dokumentów go nie ma, a włączony przygotowuje od nowa", async () => {
    await add([pdf("a.pdf")]);
    expect(screen.queryByRole("switch")).toBeNull();
    await add([photo("b.jpg")]);
    const hd = screen.getByRole("switch", { name: t.staging.hd });
    await act(async () => void fireEvent.click(hd));
    expect(h.qualities).toEqual(["standard", "hd"]);
  });

  it("gdy HD przekroczy 50 MB, mówi, co można zrobić, i niczego nie wyrzuca", async () => {
    await add([pdf("a.pdf", 45 * MB), photo("b.jpg")]);
    h.preparedBytes = 9 * MB;
    await act(async () => void fireEvent.click(screen.getByRole("switch")));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Pliki mogą mieć razem najwyżej 50 MB. Usuń część z nich albo wyłącz wysoką jakość zdjęć.",
    );
    expect(removeButton("a.pdf")).toBeInTheDocument();
    expect(removeButton("b.jpg")).toBeInTheDocument();
  });

  it("wiele odrzuconych plików streszcza, zamiast wymieniać trzydzieści nazw", async () => {
    await add(Array.from({ length: 35 }, (_, i) => pdf(`${i + 1}.pdf`)));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "W jednej wiadomości zmieści się 30 plików. Nie dodano: 31.pdf, 32.pdf, 33.pdf i jeszcze 2.",
    );
    // Przy komplecie nie ma czego dokładać.
    expect(screen.queryByRole("button", { name: t.staging.addMore })).toBeNull();
  });
});
