// Kontenery w kanwie wyglądają jak na stronie: ten sam odstęp, tło i liczba
// kolumn. Atrapy niesie moduł wspólny tabeli, dlatego jego import jest pierwszy.
import { renderEditor } from "./blockEditMatrix.shared";

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BlockView } from "@/components/blocks/renderer";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { realT } from "@/test/i18nReal";
import { ColumnsBlock } from "../Columns";
import { GroupBlock } from "../Group";

const t = realT("pl");

const child: Block = { id: "p", type: "paragraph", data: { html: "<p>Treść</p>" } };

function boxes(type: BlockType, data: Record<string, Json>) {
  const block: Block = { id: "k", type, data: { children: [child] as unknown as Json, ...data } };
  const canvas = renderEditor(GroupBlock, block).container.firstElementChild;
  const page = render(<BlockView block={block} fnHtml={new Map()} />).container.firstElementChild;
  if (!(canvas instanceof HTMLElement) || !(page instanceof HTMLElement)) {
    throw new Error("kontener się nie narysował");
  }
  return { canvas, page, list: canvas.querySelector<HTMLElement>("[data-nested-canvas]") };
}

describe("grupa, wiersz, stos i siatka", () => {
  it.each<[BlockType, Record<string, Json>]>([
    ["group", {}],
    ["group", { padding: 24, background: "rgb(10, 20, 30)" }],
    ["group", { padding: 999 }],
    ["group", { padding: "dużo", background: { r: 1 } }],
    ["row", {}],
    ["row", { padding: -10 }],
    ["stack", { padding: 8 }],
    ["grid", { background: "red" }],
  ])("%s z %j ma ten sam odstęp i tło co na stronie", (type, data) => {
    const { canvas, page } = boxes(type, data);
    expect(canvas.style.padding || "0px").toBe(page.style.padding || "0px");
    expect(canvas.style.backgroundColor).toBe(page.style.backgroundColor);
  });

  // Blok nie ma koloru tekstu, więc na ciemnym tle napisy były czarne.
  it.each<[BlockType, string, string]>([
    ["group", "#0f2230", "dark"],
    ["stack", "#fff1de", "light"],
  ])("%s z tłem %s ma kolory motywu „%s”", (type, background, scheme) => {
    const { canvas, page } = boxes(type, { background });
    expect(canvas).toHaveClass(scheme, "text-foreground");
    expect(page).toHaveClass(scheme, "text-foreground");
  });

  it("tło o nieznanej jasności zostawia kolory strony", () => {
    const { page } = boxes("group", { background: "var(--muted)" });
    expect(page).not.toHaveClass("text-foreground");
  });

  it.each<[BlockType, Record<string, Json>, number]>([
    ["grid", {}, 3],
    ["grid", { columns: 4 }, 4],
    ["grid", { columns: 2.4 }, 2],
    ["grid", { columns: 99 }, 6],
    ["group", { layout: "grid" }, 2],
  ])("%s z %j ma tyle kolumn, ile na stronie", (type, data, columns) => {
    const { page, list } = boxes(type, data);
    expect(list).toHaveAttribute("data-widget-grid", String(columns));
    expect(page).toHaveAttribute("data-widget-grid", String(columns));
    expect(list?.style.gridTemplateColumns).toBe(page.style.gridTemplateColumns);
  });

  it("układ zapisany jako obiekt nie wywraca kanwy", () => {
    const { list } = boxes("group", { layout: { kind: "row" } });
    expect(list).toHaveTextContent("Treść");
  });
});

describe("kolumny", () => {
  it("obie kolumny mają nazwy, a pusta mówi, że czeka na blok", () => {
    const { getByRole } = renderEditor(ColumnsBlock, {
      id: "k",
      type: "columns",
      data: { left: [child] as unknown as Json, right: [] },
    });
    const column = (side: "left" | "right") =>
      getByRole("group", { name: t(`blocks.editors.columns.${side}`) });
    expect(column("left")).toHaveTextContent("Treść");
    expect(column("right")).toHaveTextContent(t("blocks.editors.columns.emptyColumn"));
  });
});
