// Bloki w kontenerach zachowują się jak bloki dokumentu - na każdej głębokości.
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/blocks/types";
import {
  blockRow,
  container,
  mountCanvas,
  paragraph,
  separator,
  textField,
  toolbarButton,
} from "@/test/blockCanvas";
import { realT } from "@/test/i18nReal";

const t = realT("pl");
const add = (container_: HTMLElement) =>
  within(container_).getAllByRole("button", { name: t("blocks.addBlock") });
const pick = (type: string) =>
  fireEvent.click(screen.getByRole("option", { name: t(`blocks.types.${type}`) }));
const press = (id: string, key: string, init = {}) =>
  fireEvent.keyDown(textField(id), { key, ...init });

const heading = (id: string, text: string): Block => ({
  id,
  type: "heading",
  data: { text, level: 3 },
});
const group = (...children: Block[]) => [paragraph("p1", "przed"), container("g1", children)];

describe("kontener na kanwie", () => {
  it("pusty zaprasza do dodania bloku i przyjmuje go do środka", () => {
    const canvas = mountCanvas(group());
    expect(blockRow("g1")).toHaveTextContent(t("blocks.nested.empty"));
    fireEvent.click(add(blockRow("g1"))[0]);
    pick("quote");
    expect(canvas.outline).toBe("p1 g1[+quote]");
  });

  it("puste kolumny przyjmują blok każda do siebie", () => {
    const canvas = mountCanvas([{ id: "k1", type: "columns", data: {} }]);
    fireEvent.click(add(blockRow("k1"))[1]);
    pick("list");
    fireEvent.click(add(blockRow("k1"))[0]);
    pick("image");
    expect(canvas.outline).toBe("k1[+image][+list]");
  });

  it.each([
    [0, "p1 g1[+quote c1 c2]"],
    [1, "p1 g1[c1 +quote c2]"],
    [2, "p1 g1[c1 c2 +quote]"],
  ])("„+” nr %i wstawia w swoim miejscu", (index, outline) => {
    const canvas = mountCanvas(group(paragraph("c1", "a"), paragraph("c2", "b")));
    fireEvent.click(add(blockRow("g1"))[index]);
    pick("quote");
    expect(canvas.outline).toBe(outline);
  });

  it("działania dziecka dotyczą jego listy, także trzy poziomy w głąb", () => {
    const deep = container("g2", [container("g3", [paragraph("c1", "a"), separator("c2")])]);
    const canvas = mountCanvas([paragraph("p1", "przed"), deep], { active: "c2" });
    expect(toolbarButton(t("editorPanel.actions.moveDown"))).toBeDisabled();
    fireEvent.click(toolbarButton(t("editorPanel.actions.moveUp")));
    expect(canvas.outline).toBe("p1 g2[g3[c2 c1]]");
    fireEvent.click(toolbarButton(t("editorPanel.actions.duplicate")));
    expect(canvas.outline).toBe("p1 g2[g3[c2 +separator c1]]");
    fireEvent.click(toolbarButton(t("editorPanel.actions.remove")));
    expect(canvas.outline).toBe("p1 g2[g3[c2 c1]]");
  });

  it("zmiana dziecka nie rusza pozostałych bloków", () => {
    const before = group(paragraph("c1", "a"), separator("c2"));
    const canvas = mountCanvas(before, { active: "c2" });
    fireEvent.click(toolbarButton(t("editorPanel.actions.moveUp")));
    expect(canvas.blocks[0]).toBe(before[0]);
    expect(before[1]).toEqual(group(paragraph("c1", "a"), separator("c2"))[1]);
  });

  it("klik w dziecko zaznacza dziecko, a klik w uchwyt nie zaznacza kontenera", () => {
    const canvas = mountCanvas(group(separator("c1")));
    fireEvent.click(blockRow("c1"));
    expect(canvas.activeId).toBe("c1");
    fireEvent.click(blockRow("p1"));
    const handle = within(blockRow("c1")).getByRole("button", {
      name: t("blocks.actions.dragNamed", { name: t("blocks.types.separator") }),
    });
    fireEvent.click(handle);
    expect(canvas.activeId).toBe("c1");
  });
});

describe("pisanie w kontenerze", () => {
  const html = (block: Block | undefined) => block?.data.html ?? block?.data.text;
  const children = (canvas: { blocks: Block[] }) =>
    canvas.blocks[1].data.children as unknown as Block[];

  it("Enter zaczyna akapit obok dziecka, w tym samym kontenerze", () => {
    const canvas = mountCanvas(group(paragraph("c1", "a"), paragraph("c2", "b")), {
      active: "c2",
    });
    press("c2", "Enter");
    expect(canvas.outline).toBe("p1 g1[c1 +paragraph c2]");
  });

  it("Backspace na pustym dziecku usuwa je, a ostatnie opróżnia kontener", () => {
    const canvas = mountCanvas(group(paragraph("c1", "a"), paragraph("c2")), { active: "c2" });
    press("c2", "Backspace");
    expect(canvas.outline).toBe("p1 g1[c1]");
    expect(canvas.activeId).toBe("c1");

    const single = mountCanvas(group(paragraph("c9")), { active: "c9" });
    press("c9", "Backspace");
    expect(single.outline).toBe("p1 g1[]");
    expect(single.activeId).toBe("g1");
  });

  it.each([
    ["akapit z akapitem", paragraph("c1", "a"), paragraph("c2", "b"), "<p>ab</p>"],
    ["akapit z nagłówkiem", heading("c1", "a"), paragraph("c2", "b"), "ab"],
    ["nagłówek z akapitem", paragraph("c1", "a"), heading("c2", "b"), "<p>ab</p>"],
  ])("Backspace na początku scala: %s", (_name, first, second, merged) => {
    const last = separator("c3");
    const canvas = mountCanvas(group(first, second, last), { active: "c2" });
    press("c2", "Backspace");
    expect(canvas.outline).toBe("p1 g1[c1 c3]");
    expect(html(children(canvas)[0])).toBe(merged);
    expect(canvas.activeId).toBe("c1");
  });

  it("pusta linia przed dzieckiem znika, a dziecko zostaje sobą", () => {
    const canvas = mountCanvas(group(paragraph("c1"), heading("c2", "b")), { active: "c2" });
    press("c2", "Backspace");
    expect(children(canvas)).toEqual([heading("c2", "b")]);
  });

  it("Backspace nie scala z blokiem bez tekstu ani przez granicę kontenera", () => {
    const canvas = mountCanvas(group(separator("c1"), paragraph("c2", "b")), { active: "c2" });
    press("c2", "Backspace");
    expect(canvas.writes).toEqual([]);

    const first = mountCanvas(group(paragraph("c9", "a")), { active: "c9" });
    press("c9", "Backspace");
    expect(first.writes).toEqual([]);
  });

  it("strzałki przechodzą przez granicę kontenera do najbliższego tekstu", () => {
    const canvas = mountCanvas(
      [...group(separator("c1"), paragraph("c2", "b")), paragraph("p2", "po")],
      { active: "c2" },
    );
    press("c2", "ArrowUp");
    expect(canvas.activeId).toBe("p1");
  });

  it("Shift+strzałka w dziecku zostaje zaznaczaniem tekstu", () => {
    const canvas = mountCanvas(group(paragraph("c1", "a"), paragraph("c2", "b")), {
      active: "c2",
    });
    press("c2", "ArrowUp", { shiftKey: true });
    expect(canvas.selectedIds).toEqual([]);
  });
});
