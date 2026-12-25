import { describe, expect, it } from "vitest";
import type { BlocksDoc } from "@/lib/blocks/types";
import type { BuilderDocument } from "@/lib/builder/types";
import { activeContent, type StoredContent } from "../contentEngine";

const blocks = (text: string): BlocksDoc => ({
  version: 1,
  blocks: [{ id: "b", type: "paragraph", data: { text } }],
});
const builder: BuilderDocument = {
  version: 1,
  sections: [{ id: "s", kind: "section", children: [] }],
};
/** Zapis po zmianach edytora: w bazie leżą wszystkie trzy wersje treści naraz. */
const stored = (editor: string): StoredContent => ({
  editor,
  html: { pl: "<p>html</p>", en: "<p>html en</p>" },
  blocks: { pl: blocks("bloki"), en: blocks("blocks") },
  builder,
});

describe("activeContent", () => {
  it.each(["richtext", "blocks", "builder"])(
    "%s: oddaje dokładnie jeden dokument - ten, który widzi czytelnik",
    (editor) => {
      const content = activeContent(stored(editor), "pl");
      const present = Object.entries(content).filter(([, value]) => value !== null);
      expect(present.map(([key]) => key)).toEqual([
        { richtext: "html", blocks: "blocks", builder: "builder" }[editor],
      ]);
    },
  );

  it("bierze wersję językową, o którą pytano", () => {
    expect(activeContent(stored("richtext"), "en").html).toBe("<p>html en</p>");
    expect(activeContent(stored("blocks"), "en").blocks).toEqual(blocks("blocks"));
  });
});
