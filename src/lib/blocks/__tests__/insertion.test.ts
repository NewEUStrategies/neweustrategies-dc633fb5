// Miejsce wstawienia bloku - ta sama reguła co w CMS Elementor.
import { describe, it, expect } from "vitest";
import { insertBlocks, insertionPointFor, type InsertionPoint } from "../insertion";
import { childBlocks, readChildBlocks } from "../nested";
import type { Block, Json } from "../types";

const p = (id: string): Block => ({ id, type: "paragraph", data: { html: id } });
const json = (...blocks: Block[]) => blocks as unknown as Json;
const ids = (blocks: readonly Block[]) => blocks.map((block) => block.id);
const group = (...children: Block[]): Block => ({
  id: "g",
  type: "group",
  data: { children: json(...children) },
});
const columns = (left: Block[], right: Block[]): Block => ({
  id: "cols",
  type: "columns",
  data: { left: json(...left), right: json(...right) },
});
const inside = (container: Block, point: InsertionPoint = insertionPointFor(container)) =>
  insertBlocks([container], point, [p("new")])[0];

describe("insertBlocks", () => {
  it("bez zaznaczenia dopisuje na końcu dokumentu", () => {
    expect(ids(insertBlocks([p("a"), p("b")], null, [p("x"), p("y")]))).toEqual([
      "a",
      "b",
      "x",
      "y",
    ]);
  });

  it("wstawia za zaznaczonym blokiem, a na życzenie przed nim", () => {
    const doc = [p("a"), p("b")];
    expect(ids(insertBlocks(doc, insertionPointFor(doc[0]), [p("x")]))).toEqual(["a", "x", "b"]);
    expect(ids(insertBlocks(doc, { place: "before", id: "a" }, [p("x")]))).toEqual(["x", "a", "b"]);
  });

  it("zaznaczony kontener przyjmuje blok na swoim końcu", () => {
    expect(ids(childBlocks(inside(group(p("a")))))).toEqual(["a", "new"]);
  });

  it("w kolumnach zaczyna od pierwszej pustej, a gdy obie mają treść - od ostatniej", () => {
    expect(ids(readChildBlocks(inside(columns([], [])).data, "left"))).toEqual(["new"]);
    expect(ids(readChildBlocks(inside(columns([p("a")], [])).data, "right"))).toEqual(["new"]);
    const full = inside(columns([p("a")], [p("b")]));
    expect(ids(readChildBlocks(full.data, "right"))).toEqual(["b", "new"]);
  });

  it("kliknięta kolumna wygrywa z regułą", () => {
    const next = inside(columns([p("a")], []), { place: "inside", id: "cols", list: "left" });
    expect(ids(readChildBlocks(next.data, "left"))).toEqual(["a", "new"]);
  });

  it("wstawia obok bloku zagnieżdżonego, w tej samej liście", () => {
    const next = insertBlocks([group(p("a"), p("b"))], { place: "after", id: "a" }, [p("x")]);
    expect(ids(childBlocks(next[0]))).toEqual(["a", "x", "b"]);
  });

  it("gdy wskazane miejsce zniknęło, treść trafia na koniec, zamiast przepaść", () => {
    expect(ids(insertBlocks([p("a")], { place: "after", id: "usunięty" }, [p("x")]))).toEqual([
      "a",
      "x",
    ]);
  });

  it("bez bloków do wstawienia nie zmienia dokumentu", () => {
    const doc = [p("a")];
    expect(insertBlocks(doc, null, [])).toBe(doc);
  });
});
