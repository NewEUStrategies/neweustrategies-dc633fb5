// Droga do elementu zasila okruszki w opcjach i drzewo „Struktura". Numeracja
// musi być ta sama w obu miejscach i liczona wśród rodzeństwa tego samego
// rodzaju - „Kolumna 2" to druga KOLUMNA, a nie drugi element sekcji.
import { describe, expect, it } from "vitest";
import { childNodes, nodePath, rootNodes } from "../nodePath";
import type { BuilderDocument, SectionNode } from "../types";

const D: BuilderDocument = {
  version: 1,
  sections: [
    { id: "s1", kind: "section", children: [] },
    {
      id: "s2",
      kind: "section",
      children: [
        { id: "c1", kind: "column", span: {}, children: [] },
        {
          id: "i1",
          kind: "inner-section",
          columns: [
            {
              id: "ic1",
              kind: "column",
              span: {},
              children: [{ id: "w1", kind: "widget", type: "text", content: {} }],
            },
          ],
        },
        { id: "c2", kind: "column", span: {}, children: [] },
      ],
    },
  ],
};
const shape = (refs: ReturnType<typeof nodePath>) =>
  refs.map(({ kind, node, n }) => `${kind}:${node.id}:${n}`);

describe("nodePath", () => {
  it("prowadzi od sekcji do widgetu w sekcji wewnętrznej", () => {
    expect(shape(nodePath(D, "widget", "w1"))).toEqual([
      "section:s2:2",
      "inner-section:i1:1",
      "column:ic1:1",
      "widget:w1:1",
    ]);
  });

  it("numeruje kolumny i sekcje wewnętrzne osobno", () => {
    expect(shape(nodePath(D, "column", "c2"))).toEqual(["section:s2:2", "column:c2:2"]);
  });

  it.each([
    ["nieznany identyfikator", "widget", "nie-ma"],
    ["zły rodzaj przy znanym identyfikatorze", "column", "i1"],
    ["brak zaznaczenia", null, null],
  ] as const)("%s daje pustą drogę", (_label, kind, id) => {
    expect(nodePath(D, kind, id)).toEqual([]);
  });

  it("dziury w dokumencie z importu nie przerywają przejścia", () => {
    const broken = {
      version: 1,
      sections: [null, { ...D.sections[1], children: [null, ...D.sections[1].children] }],
    } as unknown as BuilderDocument;
    expect(shape(rootNodes(broken))).toEqual(["section:s2:1"]);
    expect(shape(nodePath(broken, "widget", "w1"))[1]).toBe("inner-section:i1:1");
    expect(childNodes({ kind: "section", node: { id: "x" } as SectionNode, n: 1 })).toEqual([]);
  });
});
