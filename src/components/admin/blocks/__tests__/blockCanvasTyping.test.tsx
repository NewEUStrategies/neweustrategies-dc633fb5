// Pisanie płynące przez dokument: klawisze, które zmieniają liczbę bloków, nie
// mogą po drodze zgubić ani powielić tekstu.
import { act, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/blocks/types";
import {
  blockRow,
  mountCanvas,
  paragraph,
  separator,
  textField,
  typeText,
} from "@/test/blockCanvas";

const heading = (id: string, text: string): Block => ({
  id,
  type: "heading",
  data: { text, level: 3 },
});
const press = (id: string, key: string, init = {}) =>
  fireEvent.keyDown(textField(id), { key, ...init });
const caret = (id: string, position: number) =>
  textField(id).editor.commands.setTextSelection(position);
const texts = (blocks: Block[]) => blocks.map((block) => block.data.html ?? block.data.text);
const canvasRoot = () => document.querySelector("[data-block-canvas]") as Element;
const three = () => [paragraph("p1", "alfa"), paragraph("p2", "beta"), paragraph("p3", "gamma")];

describe("Enter", () => {
  it("dzieli akapit w miejscu karetki, a pisanie idzie dalej w nowym", () => {
    const canvas = mountCanvas(three(), { active: "p2" });
    caret("p2", 3);
    press("p2", "Enter");
    expect(canvas.outline).toBe("p1 p2 +paragraph p3");
    expect(texts(canvas.blocks).slice(1, 3)).toEqual(["<p>be</p>", "<p>ta</p>"]);
    expect(canvas.activeId).toBe(canvas.blocks[2].id);
    expect(canvas.writes).toHaveLength(1);
  });

  it("z Shiftem łamie wiersz w tym samym bloku", () => {
    const canvas = mountCanvas(three(), { active: "p2" });
    press("p2", "Enter", { shiftKey: true });
    expect(canvas.outline).toBe("p1 p2 p3");
  });
});

describe("Backspace na początku bloku", () => {
  it.each([
    ["pusty blok znika", [paragraph("p1", "alfa"), paragraph("p2")], "p2", "p1", "p1"],
    [
      "pusty pierwszy blok oddaje miejsce następnemu",
      [paragraph("p1"), paragraph("p2", "beta")],
      "p1",
      "p2",
      "p2",
    ],
    ["sąsiad bez tekstu zostaje zaznaczony", [separator("s1"), paragraph("p2")], "p2", "s1", "s1"],
    ["jedyny blok zostaje: jest gdzie pisać", [paragraph("p1")], "p1", "p1", "p1"],
  ])("%s", (_name, blocks, id, outline, active) => {
    const canvas = mountCanvas(blocks, { active: id });
    press(id, "Backspace");
    expect(canvas.outline).toBe(outline);
    expect(canvas.activeId).toBe(active);
  });

  it.each([
    ["akapity", paragraph("p1", "alfa"), paragraph("p2", "beta"), "<p>alfabeta</p>"],
    ["akapit z nagłówkiem", heading("p1", "alfa"), paragraph("p2", "beta"), "alfabeta"],
    ["nagłówek z akapitem", paragraph("p1", "alfa"), heading("p2", "beta"), "<p>alfabeta</p>"],
    ["akapit z pustym nagłówkiem", heading("p1", ""), paragraph("p2", "beta"), "beta"],
  ])("scala %s bez utraty tekstu", (_name, first, second, merged) => {
    const last = paragraph("p3", "gamma");
    const canvas = mountCanvas([first, second, last], { active: "p2" });
    press("p2", "Backspace");
    expect(canvas.outline).toBe("p1 p3");
    expect(texts(canvas.blocks)[0]).toBe(merged);
    expect(canvas.activeId).toBe("p1");
    expect(canvas.blocks[1]).toBe(last);
  });

  it("pusta linia nad nagłówkiem znika, a nagłówek zostaje sobą", () => {
    const title = heading("h1", "Tytuł");
    const canvas = mountCanvas([paragraph("p1"), title], { active: "h1" });
    press("h1", "Backspace");
    expect(canvas.blocks).toEqual([title]);
  });

  it("nie scala z blokiem bez tekstu ani w pierwszym bloku", () => {
    const canvas = mountCanvas([paragraph("p1", "alfa"), separator("s1"), paragraph("p2", "b")]);
    press("p2", "Backspace");
    press("p1", "Backspace");
    expect(canvas.writes).toEqual([]);
  });
});

describe("strzałki", () => {
  it("omijają blok bez tekstu i nie wychodzą poza dokument", () => {
    const canvas = mountCanvas([paragraph("p1", "alfa"), separator("s1"), paragraph("p2", "b")], {
      active: "p2",
    });
    press("p2", "ArrowUp");
    expect(canvas.activeId).toBe("p1");
    press("p1", "ArrowUp");
    expect(canvas.activeId).toBe("p1");
  });

  it("z Shiftem na krawędzi tekstu zaznaczają całe bloki", () => {
    const canvas = mountCanvas(three(), { active: "p2" });
    press("p2", "ArrowUp", { shiftKey: true });
    expect(canvas.selectedIds).toEqual(["p1", "p2"]);
  });

  it("z Shiftem w pierwszym bloku nie zaznaczają bloku na pocieszenie", () => {
    const canvas = mountCanvas(three(), { active: "p1" });
    press("p1", "ArrowUp", { shiftKey: true });
    expect(canvas.selectedIds).toEqual([]);
  });
});

describe("menu „/”", () => {
  it("zamienia pusty akapit w miejscu i oddaje zaznaczenie nowemu blokowi", () => {
    const canvas = mountCanvas([paragraph("p1"), paragraph("p2", "beta")], { active: "p1" });
    typeText("p1", "/obraz");
    press("p1", "Enter");
    expect(canvas.outline).toBe("+image p2");
    expect(canvas.activeId).toBe(canvas.blocks[0].id);
  });
});

describe("klik w blok", () => {
  it("bez klawiszy zaznacza jeden, Ctrl dokłada, a Shift zaznacza zakres", () => {
    const canvas = mountCanvas(three());
    fireEvent.click(blockRow("p1"));
    expect(canvas.activeId).toBe("p1");
    fireEvent.click(blockRow("p3"), { ctrlKey: true });
    expect(canvas.selectedIds).toEqual(["p1", "p3"]);
    fireEvent.click(blockRow("p1"));
    expect(canvas.selectedIds).toEqual([]);
    fireEvent.click(blockRow("p3"), { shiftKey: true });
    expect(canvas.selectedIds).toEqual(["p1", "p2", "p3"]);
  });
});

describe("pisanie przy zaznaczonych blokach", () => {
  const typeOver = (key: string, init = {}) => {
    const canvas = mountCanvas(three(), { selected: ["p1", "p2"] });
    fireEvent.keyDown(canvasRoot(), { key, ...init });
    return canvas;
  };

  it.each([
    ["x", "<p>x</p>"],
    // Znak z klawiatury to tekst, nie znacznik.
    ["<", "<p>&lt;</p>"],
    ["Enter", ""],
  ])("%s zastępuje je jednym akapitem", (key, html) => {
    const canvas = typeOver(key);
    expect(canvas.outline).toBe("+paragraph p3");
    expect(texts(canvas.blocks)[0]).toBe(html);
    expect(canvas.activeId).toBe(canvas.blocks[0].id);
  });

  it("Shift+Enter ich nie kasuje", () => {
    expect(typeOver("Enter", { shiftKey: true }).writes).toEqual([]);
  });
});

describe("dawna i importowana treść akapitu przy dopisywaniu tekstu", () => {
  it("obraz w tekście zostaje razem z linkiem i wymiarami", () => {
    const image =
      '<img src="/a.jpg" srcset="/a-300.jpg 300w" alt="" width="300" height="200" class="alignleft">';
    const canvas = mountCanvas(
      [{ id: "p1", type: "paragraph", data: { html: `<a href="/x">${image}</a> Tekst` } }],
      { active: "p1" },
    );
    act(() => {
      textField("p1").editor.commands.setTextSelection(8);
    });
    typeText("p1", "!");
    const [html] = texts(canvas.blocks);
    expect(html).toContain(`${image}</a> Tekst!`);
    expect(html).toContain('href="/x"');
  });

  it("zostają różne wyrównania w jednym bloku", () => {
    const canvas = mountCanvas(
      [
        {
          id: "p1",
          type: "paragraph",
          data: { html: '<p style="text-align: center">środek</p><p>bok</p>' },
        },
      ],
      { active: "p1" },
    );
    caret("p1", 7);
    typeText("p1", "!");
    expect(texts(canvas.blocks)).toEqual(['<p style="text-align: center;">środek!</p><p>bok</p>']);
  });
});
