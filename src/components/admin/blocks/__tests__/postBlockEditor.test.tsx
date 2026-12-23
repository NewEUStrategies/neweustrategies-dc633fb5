// Edytor bloków w całości: historia zmian, dwie wersje językowe i lewy panel.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { Block } from "@/lib/blocks/types";
import { blockRow, container, paragraph, separator, textField, typeText } from "@/test/blockCanvas";
import { editorPanel, localized, mountEditor, panelView } from "@/test/blockEditor";
import { realT } from "@/test/i18nReal";

const t = realT("pl");
const press = (key: string, init = {}, target: Element = document.body) =>
  fireEvent.keyDown(target, { key, ...init });
const undoButton = () => screen.getByRole("button", { name: t("editorPanel.history.undo") });
const redoButton = () => screen.getByRole("button", { name: t("editorPanel.history.redo") });
const click = (id: string) => fireEvent.click(blockRow(id));
const switchLang = (lang: "pl" | "en") =>
  fireEvent.click(screen.getByRole("button", { name: t(`common.lang.${lang}`) }));
const openTab = (name: string) => fireEvent.mouseDown(editorPanel().getByRole("tab", { name }));
const insertFromLibrary = (type: string) =>
  fireEvent.click(
    editorPanel().getByRole("button", {
      name: t("editorPanel.library.insert", { name: t(`blocks.types.${type}`) }),
    }),
  );
const heading = (id: string, anchor = ""): Block => ({
  id,
  type: "heading",
  data: { level: 2, text: "Sekcja", anchor },
});
const two = () => localized([paragraph("p1", "alfa"), paragraph("p2", "beta")]);

beforeEach(() => localStorage.clear());

describe("montowanie", () => {
  it("brak wartości to pusty dokument, w którym można pisać", () => {
    const editor = mountEditor(null);
    expect(document.querySelector("[data-block-canvas]")).not.toBeNull();
    expect(editor.writes).toEqual([]);
  });

  it("obudowa kanwy dostaje dokument, a jej zmianę też da się cofnąć", () => {
    const editor = mountEditor(two(), {
      canvasWrap: (canvas, { lang, doc, onChange }) => (
        <>
          {canvas}
          <button onClick={() => onChange({ ...doc, blocks: [] })}>Wyczyść {lang}</button>
        </>
      ),
    });
    fireEvent.click(screen.getByText("Wyczyść pl"));
    expect(editor.outline).toBe("");
    fireEvent.click(undoButton());
    expect(editor.outline).toBe("p1 p2");
  });

  it("link podglądu jest tylko dla zapisanego wpisu i otwiera nową kartę", () => {
    mountEditor(null, { previewHref: "/traktat" });
    const link = screen.getByRole("link", { name: t("blocks.actions.preview") });
    expect(link).toHaveAttribute("href", "/traktat");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("widok kodu pokazuje źródło dokumentu", () => {
    mountEditor(two());
    fireEvent.click(screen.getByRole("button", { name: t("blocks.codeView.button") }));
    expect(screen.getByRole("dialog")).toHaveTextContent("alfa");
  });
});

describe("historia", () => {
  it("przyciski działają dopiero, gdy jest co cofać", () => {
    const editor = mountEditor(two());
    expect(undoButton()).toBeDisabled();
    expect(redoButton()).toBeDisabled();
    click("p2");
    press("ArrowUp", { altKey: true });
    expect(editor.outline).toBe("p2 p1");
    fireEvent.click(undoButton());
    expect(editor.outline).toBe("p1 p2");
    fireEvent.click(redoButton());
    expect(editor.outline).toBe("p2 p1");
  });

  it.each([
    ["z dokumentu", () => document.body],
    ["z tekstu bloku", () => textField("p1")],
  ])("skróty %s cofają i ponawiają krok dokumentu", (_name, target) => {
    const editor = mountEditor(two());
    click("p1");
    press("ArrowDown", { altKey: true });
    for (const [undo, redo] of [
      [{ ctrlKey: true }, { ctrlKey: true, shiftKey: true }],
      [{ metaKey: true }, { metaKey: true, shiftKey: true }],
    ]) {
      press("z", undo, target());
      expect(editor.outline).toBe("p1 p2");
      press("Z", redo, target());
      expect(editor.outline).toBe("p2 p1");
    }
    press("z", { ctrlKey: true }, target());
    press("y", { ctrlKey: true }, target());
    expect(editor.outline).toBe("p2 p1");
  });

  it("wpisany tekst cofa się w całości i wraca", () => {
    const editor = mountEditor(two());
    act(() => {
      textField("p1").editor.commands.setTextSelection(5);
    });
    typeText("p1", " omega");
    press("z", { ctrlKey: true }, textField("p1"));
    expect(editor.value.pl.blocks[0].data.html).toBe("<p>alfa</p>");
    expect(textField("p1")).toHaveTextContent("alfa");
  });

  it("Alt+strzałka nie rusza niczego, gdy zaznaczony blok zniknął z dokumentu", () => {
    const editor = mountEditor(two());
    click("p2");
    editor.replace(localized([paragraph("x1", "a"), paragraph("x2", "b")]));
    press("ArrowUp", { altKey: true });
    expect(editor.outline).toBe("x1 x2");
    expect(editor.writes).toEqual([]);
  });
});

describe("wersje językowe", () => {
  it("przełącznik pokazuje drugą wersję, zdejmuje zaznaczenie i nic nie zapisuje", () => {
    const editor = mountEditor(localized([paragraph("a", "polska")], [paragraph("a", "English")]));
    click("a");
    switchLang("en");
    expect(textField("a")).toHaveTextContent("English");
    expect(panelView()).toBe(t("editorPanel.tabs.library"));
    expect(editor.writes).toEqual([]);
  });

  it("cofnięcie w EN nie wstawia polskiej treści, choć bloki mają te same id", () => {
    const start = localized([paragraph("a", "polska")], [paragraph("a", "English")]);
    const editor = mountEditor(start);
    act(() => {
      textField("a").editor.commands.setTextSelection(1);
    });
    typeText("a", "nowa ");
    switchLang("en");
    press("z", { ctrlKey: true }, textField("a"));
    expect(textField("a")).toHaveTextContent("English");
    expect(editor.value.en).toEqual(start.en);
    expect(editor.value.pl.blocks[0].data.html).toBe("<p>nowa polska</p>");
  });
});

describe("lewy panel", () => {
  it("zaznaczenie otwiera opcje, a odznaczenie wraca do ostatnio wybranej zakładki", () => {
    mountEditor(localized([separator("s1"), separator("s2")]));
    openTab(t("editorPanel.tabs.document"));
    expect(editorPanel().getByText("Ustawienia wpisu")).toBeInTheDocument();
    click("s1");
    expect(panelView()).toBe(t("editorPanel.tabs.options"));
    fireEvent.click(
      editorPanel().getByRole("button", { name: t("editorPanel.options.toLibrary") }),
    );
    expect(panelView()).toBe(t("editorPanel.tabs.document"));
  });

  it("opcja zmienia tylko zaznaczony blok i cofa się jak każda zmiana", () => {
    const neighbor = paragraph("p1", "wstęp");
    const editor = mountEditor(localized([neighbor, heading("h1", "stary")]));
    click("h1");
    openTab(t("editorPanel.options.advanced"));
    fireEvent.change(editorPanel().getByDisplayValue("stary"), { target: { value: "nowy" } });
    expect(editor.value.pl.blocks[1].data.anchor).toBe("nowy");
    expect(editor.value.pl.blocks[0]).toBe(neighbor);
    fireEvent.click(undoButton());
    expect(editorPanel().getByDisplayValue("stary")).toBeInTheDocument();
  });

  it("wyrównanie z dawnego paska tekstu widać w opcjach i nie ginie przy pisaniu", () => {
    const old: Block = {
      id: "p1",
      type: "paragraph",
      data: { html: '<p style="text-align: justify">Tekst</p>' },
    };
    const editor = mountEditor(localized([old]));
    click("p1");
    const align = within(editorPanel().getByRole("group", { name: t("blockForm.align") }));
    expect(
      align.getByRole("button", { name: t("editorPanel.align.justify"), pressed: true }),
    ).toBeInTheDocument();
    expect(editor.writes).toEqual([]);

    act(() => {
      textField("p1").editor.commands.setTextSelection(6);
    });
    typeText("p1", "!");
    expect(editor.value.pl.blocks[0]).toEqual({
      id: "p1",
      type: "paragraph",
      data: { html: "<p>Tekst!</p>" },
      style: { align: "justify" },
    });
  });

  it("biblioteka wstawia za zaznaczonym blokiem i otwiera jego opcje", () => {
    const editor = mountEditor(two());
    click("p1");
    openTab(t("editorPanel.tabs.library"));
    const place = t("editorPanel.library.targetAfter", { name: t("blocks.types.paragraph") });
    expect(editorPanel().getByText(new RegExp(place))).toBeInTheDocument();
    insertFromLibrary("separator");
    expect(editor.outline).toBe("p1 +separator p2");
    expect(panelView()).toBe(t("editorPanel.tabs.options"));
  });

  it("po wstawieniu kontenera biblioteka zostaje otwarta, a następny blok trafia do środka", () => {
    const editor = mountEditor(localized([]));
    insertFromLibrary("group");
    expect(panelView()).toBe(t("editorPanel.tabs.library"));
    insertFromLibrary("separator");
    expect(editor.outline).toBe("+group[+separator]");
  });

  it("struktura zaznacza blok zagnieżdżony, a ścieżka wraca do kontenera", () => {
    mountEditor(localized([container("g1", [separator("c1")])]));
    fireEvent.click(
      editorPanel().getByRole("button", {
        name: t("editorPanel.structure.title"),
        expanded: false,
      }),
    );
    const tree = editorPanel().getByRole("tree");
    const [group] = within(tree).getAllByRole("treeitem");
    fireEvent.keyDown(group, { key: "ArrowRight" });
    fireEvent.click(within(tree).getAllByRole("treeitem")[1]);
    const path = editorPanel().getByRole("navigation", { name: t("editorPanel.options.path") });
    expect(path).toHaveTextContent(t("blocks.types.separator"));
    fireEvent.click(within(path).getByRole("button", { name: t("blocks.types.group") }));
    expect(editorPanel().getByRole("heading", { level: 2 })).toHaveTextContent(
      t("blocks.types.group"),
    );
  });
});
