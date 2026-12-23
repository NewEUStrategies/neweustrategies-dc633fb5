import { describe, it, expect } from "vitest";
import {
  blockPath,
  blockSiblings,
  blockSnippet,
  editSiblings,
  mapBlocks,
  updateBlock,
} from "@/lib/blocks/tree";
import { childBlocks } from "@/lib/blocks/nested";
import type { Block, Json } from "@/lib/blocks/types";

const p = (id: string, html = id): Block => ({ id, type: "paragraph", data: { html } });
const json = (...blocks: Block[]) => blocks as unknown as Json;
const ids = (blocks: readonly Block[]) => blocks.map((block) => block.id);

const right = p("r1");
const columns: Block = {
  id: "cols",
  type: "columns",
  data: { left: json(p("l1"), p("l2")), right: json(right) },
};
const group: Block = { id: "g", type: "group", data: { children: json(p("g1"), columns) } };
const doc: Block[] = [p("a"), group, p("z")];

describe("blockPath", () => {
  it("prowadzi od bloku najwyższego poziomu do szukanego", () => {
    expect(ids(blockPath(doc, "r1"))).toEqual(["g", "cols", "r1"]);
    expect(ids(blockPath(doc, "a"))).toEqual(["a"]);
  });

  it("jest pusta bez zaznaczenia i dla nieznanego bloku", () => {
    expect(blockPath(doc, null)).toEqual([]);
    expect(blockPath(doc, "obcy")).toEqual([]);
  });
});

describe("blockSiblings / editSiblings", () => {
  it("znajduje listę, w której leży blok, na dowolnej głębokości", () => {
    const found = blockSiblings(doc, "l2");
    expect(found && [ids(found.siblings), found.index]).toEqual([["l1", "l2"], 1]);
    expect(blockSiblings(doc, "obcy")).toBeNull();
  });

  it("zmienia tylko drogę do bloku, a pozostałe bloki zachowują tożsamość", () => {
    const next = editSiblings(doc, "l1", (list) => list.filter((block) => block.id !== "l1"));
    expect(next[0]).toBe(doc[0]);
    expect(next[2]).toBe(doc[2]);
    const [, nextColumns] = childBlocks(next[1]);
    expect(ids(childBlocks(nextColumns))).toEqual(["l2", "r1"]);
    expect(childBlocks(nextColumns)[1]).toBe(right);
    // Dokument wejściowy zostaje nietknięty - na nim stoi „Cofnij".
    expect(ids(childBlocks(columns))).toEqual(["l1", "l2", "r1"]);
  });

  it("bez zmiany zwraca TĘ SAMĄ tablicę, więc historia nie dostaje pustego kroku", () => {
    expect(editSiblings(doc, "l1", (list) => list)).toBe(doc);
    expect(editSiblings(doc, "obcy", () => [])).toBe(doc);
  });
});

describe("updateBlock", () => {
  const written = { version: 1 as const, blocks: doc };

  it("zmienia blok na dowolnej głębokości, a reszta dokumentu zachowuje tożsamość", () => {
    const next = updateBlock(written, "l1", (block) => ({ ...block, data: { html: "x" } }));
    const [, nextColumns] = childBlocks(next.blocks[1]);
    expect(childBlocks(nextColumns)[0].data.html).toBe("x");
    expect(next.blocks[0]).toBe(doc[0]);
  });

  it("zwraca TEN SAM dokument, gdy bloku już nie ma albo nic się nie zmieniło", () => {
    expect(updateBlock(written, "obcy", () => p("nowy"))).toBe(written);
    expect(updateBlock(written, "l1", (block) => block)).toBe(written);
  });
});

describe("mapBlocks", () => {
  it("zmienia bloki na każdym poziomie", () => {
    const next = mapBlocks(doc, (block) =>
      block.type === "paragraph" ? { ...block, data: { html: "x" } } : block,
    );
    const [, nextColumns] = childBlocks(next[1]);
    expect(childBlocks(nextColumns).map((block) => block.data.html)).toEqual(["x", "x", "x"]);
  });

  it("bez zmian zwraca TĘ SAMĄ tablicę", () => {
    expect(mapBlocks(doc, (block) => block)).toBe(doc);
  });
});

describe("blockSnippet", () => {
  it("extracts first-line text and truncates long content", () => {
    expect(blockSnippet(p("x", "<p>Hello <strong>world</strong></p>"))).toBe("Hello world");
    const snip = blockSnippet(p("y", `<p>${"a".repeat(120)}</p>`));
    expect(snip.length).toBeLessThanOrEqual(48);
    expect(snip.endsWith("…")).toBe(true);
  });

  it("is empty for blocks without text content", () => {
    expect(blockSnippet({ id: "s", type: "separator", data: { variant: "line" } })).toBe("---");
  });
});
