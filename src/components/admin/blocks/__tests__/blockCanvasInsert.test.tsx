// Wstawianie bloków: „+" na kanwie, wiersz na końcu dokumentu i upuszczenie
// bloku z biblioteki.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InsertionPoint } from "@/lib/blocks/insertion";
import { blockRow, container, mountCanvas, paragraph, textField } from "@/test/blockCanvas";
import { realT } from "@/test/i18nReal";
import { BLOCK_DRAG_MIME } from "../hooks/useLibraryDrop";

const t = realT("pl");
const typeName = (type: string) => t(`blocks.types.${type}`);
const two = () => [paragraph("p1", "alfa"), paragraph("p2", "beta")];

/** „+" po kolei: nad pierwszym blokiem, pod każdym następnym, na końcu dokumentu. */
const openInserter = (index: number, within_: HTMLElement = document.body) =>
  fireEvent.click(within(within_).getAllByRole("button", { name: t("blocks.addBlock") })[index]);
const search = () => screen.getByRole("combobox", { name: t("blocks.search") });
const options = () => screen.queryAllByRole("option").map((option) => option.textContent);
const chosen = () =>
  document.getElementById(search().getAttribute("aria-activedescendant") ?? "")?.textContent;
const pick = (type: string) =>
  fireEvent.click(screen.getByRole("option", { name: typeName(type) }));

describe("miejsce wstawienia", () => {
  it.each([
    ["nad pierwszym blokiem", 0, "+quote p1 p2"],
    ["między blokami", 1, "p1 +quote p2"],
    ["pod ostatnim blokiem", 2, "p1 p2 +quote"],
    ["na końcu dokumentu", 3, "p1 p2 +quote"],
  ])("„+” %s", (_name, index, outline) => {
    const canvas = mountCanvas(two());
    openInserter(index);
    pick("quote");
    expect(canvas.outline).toBe(outline);
    expect(canvas.blocks.find((block) => block.id === canvas.activeId)?.type).toBe("quote");
    expect(canvas.writes).toHaveLength(1);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("pusty dokument przyjmuje pierwszy blok, a wiersz zachęty zaczyna akapit", () => {
    const canvas = mountCanvas([]);
    openInserter(0);
    pick("image");
    fireEvent.click(screen.getByRole("button", { name: t("blocks.slash.hint") }));
    expect(canvas.outline).toBe("+image +paragraph");
    expect(canvas.activeId).toBe(canvas.blocks[1].id);
  });

  it("nowy akapit od razu przyjmuje pisanie", async () => {
    const canvas = mountCanvas(two());
    openInserter(1);
    pick("paragraph");
    await vi.waitFor(() => expect(textField(canvas.blocks[1].id)).toHaveFocus());
  });
});

describe("lista bloków pod „+”", () => {
  it("ma sześć najczęstszych bloków, a wyszukiwarka sięga do wszystkich", () => {
    mountCanvas(two());
    openInserter(0);
    expect(options()).toEqual(
      ["paragraph", "heading", "image", "list", "quote", "separator"].map(typeName),
    );
    fireEvent.change(search(), { target: { value: typeName("pricing-table") } });
    expect(options()[0]).toBe(typeName("pricing-table"));
    fireEvent.change(search(), { target: { value: "qxz" } });
    expect(options()).toEqual([]);
    expect(screen.getByRole("dialog")).toHaveTextContent(t("blocks.noResults"));
  });

  it("strzałki chodzą po siatce trzech kolumn i nie wychodzą poza nią", () => {
    mountCanvas(two());
    openInserter(0);
    const names = options();
    for (const [key, index] of [
      ["ArrowLeft", 0],
      ["ArrowRight", 1],
      ["ArrowDown", 4],
      ["ArrowUp", 1],
      ["End", 5],
      ["ArrowDown", 5],
      ["Home", 0],
    ] as const) {
      fireEvent.keyDown(search(), { key });
      expect(chosen(), key).toBe(names[index]);
    }
  });

  it("Enter wstawia wskazany blok, a bez wyników nic", () => {
    const canvas = mountCanvas(two());
    openInserter(0);
    fireEvent.change(search(), { target: { value: "qxz" } });
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(canvas.writes).toEqual([]);
    fireEvent.change(search(), { target: { value: "" } });
    fireEvent.keyDown(search(), { key: "ArrowRight" });
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(canvas.outline).toBe("+heading p1 p2");
  });

  it("Escape zamyka listę i oddaje fokus przyciskowi", () => {
    mountCanvas(two());
    openInserter(1);
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("„Przeglądaj wszystko” prowadzi do biblioteki w panelu dla tego samego miejsca", () => {
    const browse = vi.fn<(point: InsertionPoint | null) => void>();
    mountCanvas(two(), { browse });
    openInserter(1);
    fireEvent.click(screen.getByRole("button", { name: t("blocks.inserter.browseAll") }));
    expect(browse).toHaveBeenCalledExactlyOnceWith({ place: "after", id: "p1" });
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("bez panelu z biblioteką nie obiecuje pełnej listy", () => {
    mountCanvas(two());
    openInserter(0);
    expect(screen.queryByRole("button", { name: t("blocks.inserter.browseAll") })).toBeNull();
  });
});

describe("upuszczenie bloku z biblioteki", () => {
  afterEach(() => vi.restoreAllMocks());

  /** Każdy blok ma 100 px wysokości, jeden pod drugim. */
  function layOut(ids: string[]) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const index = ids.indexOf(this.getAttribute("data-block-id") ?? "");
      return index < 0 ? new DOMRect() : new DOMRect(0, index * 100, 600, 100);
    });
  }

  function drag(type: string, target: Element, clientY: number, block = "quote") {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, {
      clientY,
      dataTransfer: {
        types: [BLOCK_DRAG_MIME],
        getData: (mime: string) => (mime === BLOCK_DRAG_MIME ? block : ""),
      },
    });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  }

  it.each([
    ["górna połowa bloku", "p2", 110, "p1 +quote p2"],
    ["dolna połowa bloku", "p2", 190, "p1 p2 +quote"],
    ["tekst bloku pod kursorem", "p1", 20, "+quote p1 p2"],
  ])("%s wyznacza miejsce, a linia je pokazuje", (_name, id, y, outline) => {
    layOut(["p1", "p2"]);
    const canvas = mountCanvas(two());
    drag("dragover", textField(id), y);
    expect(blockRow(id)).toHaveAttribute("data-drop-line");
    const drop = drag("drop", textField(id), y);
    expect(drop.defaultPrevented).toBe(true);
    expect(canvas.outline).toBe(outline);
    expect(document.querySelector("[data-drop-line]")).toBeNull();
  });

  it("pusty kontener przyjmuje blok do środka", () => {
    const canvas = mountCanvas([container("g1", []), paragraph("p1", "alfa")]);
    const list = blockRow("g1").querySelector("[data-block-drop-list]") as Element;
    drag("drop", list, 50);
    expect(canvas.outline).toBe("g1[+quote] p1");
  });

  it("obcy typ i zwykły tekst nie zmieniają dokumentu", () => {
    const canvas = mountCanvas(two());
    drag("drop", blockRow("p1"), 0, "constructor");
    expect(canvas.writes).toEqual([]);
    const text = new Event("dragover", { bubbles: true, cancelable: true });
    Object.assign(text, { dataTransfer: { types: ["text/plain"] } });
    blockRow("p1").dispatchEvent(text);
    expect(document.querySelector("[data-drop-line]")).toBeNull();
  });
});
