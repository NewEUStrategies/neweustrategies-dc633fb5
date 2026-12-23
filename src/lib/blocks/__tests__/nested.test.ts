import { describe, it, expect } from "vitest";
import {
  blocksInOrder,
  childBlocks,
  containerLists,
  readChildBlocks,
  withChildBlocks,
} from "@/lib/blocks/nested";
import { IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import type { Block, Json } from "@/lib/blocks/types";

const child = (id: string): Block => ({ id, type: "paragraph", data: { html: id } });
const json = (...blocks: Block[]) => blocks as unknown as Json;
const ids = (blocks: readonly Block[]) => blocks.map((block) => block.id);

describe("readChildBlocks / withChildBlocks", () => {
  it("reads only well-shaped blocks and tolerates garbage", () => {
    const data: Record<string, Json> = {
      children: [child("a") as unknown as Json, null, "x", { type: "no-id" }],
    };
    expect(ids(readChildBlocks(data, "children"))).toEqual(["a"]);
    expect(readChildBlocks({}, "children")).toEqual([]);
    expect(readChildBlocks({ children: "nie tablica" }, "children")).toEqual([]);
    expect(readChildBlocks(undefined, "children")).toEqual([]);
  });

  it("writes children under the requested key without touching other data", () => {
    const group: Block = { id: "g", type: "group", data: { background: "#fff", children: [] } };
    const next = withChildBlocks(group, "children", [child("a"), child("b")]);
    expect(next.data.background).toBe("#fff");
    expect(ids(readChildBlocks(next.data, "children"))).toEqual(["a", "b"]);
    expect(group.data.children).toEqual([]);
  });
});

describe("kontenery", () => {
  it("wskazuje listy dzieci w kolejności na stronie, a zwykły blok nie ma żadnej", () => {
    expect(containerLists("columns")).toEqual(["left", "right"]);
    expect(containerLists("group")).toEqual(["children"]);
    expect(containerLists("paragraph")).toEqual([]);
  });

  it("zna każdy zarejestrowany blok, który trzyma dzieci", () => {
    const containers = IMPLEMENTED_BLOCKS.filter(
      ({ create }) => containerLists(create().type).length > 0,
    ).map(({ type }) => type);
    expect(containers.sort()).toEqual(["columns", "grid", "group", "row", "stack"]);
  });

  it("kolejność czytania: kontener, lewa kolumna, prawa, reszta dokumentu", () => {
    const columns: Block = {
      id: "cols",
      type: "columns",
      data: { left: json(child("l1"), child("l2")), right: json(child("r")) },
    };
    const group: Block = { id: "g", type: "group", data: { children: json(child("a"), columns) } };
    expect(ids(childBlocks(columns))).toEqual(["l1", "l2", "r"]);
    expect(ids(blocksInOrder([group, child("z")]))).toEqual([
      "g",
      "a",
      "cols",
      "l1",
      "l2",
      "r",
      "z",
    ]);
  });
});
