// Znacznik wpisany na początku akapitu zamienia go w inny blok (jak w WordPressie).
import { describe, it, expect } from "vitest";
import { applyMarkdownShortcut, markdownShortcut } from "../markdown";
import type { Block } from "../types";

describe("markdownShortcut", () => {
  it.each([
    ["# ", 2],
    ["## ", 2],
    ["### ", 3],
    ["#### ", 4],
    ["##### ", 5],
    ["###### ", 5],
  ])("„%s” to nagłówek poziomu %i (H1 jest tytułem wpisu)", (typed, level) => {
    expect(markdownShortcut(typed)).toEqual({ type: "heading", data: { level } });
  });

  it.each([
    ["> ", { type: "quote" }],
    ["- ", { type: "list" }],
    ["* ", { type: "list" }],
    ["1. ", { type: "list", data: { ordered: true } }],
    ["1) ", { type: "list", data: { ordered: true } }],
    ["---", { type: "separator" }],
    ["```", { type: "code" }],
  ])("„%s”", (typed, expected) => {
    expect(markdownShortcut(typed)).toEqual(expected);
  });

  it("twarda spacja, którą wstawia przeglądarka, działa jak zwykła", () => {
    expect(markdownShortcut("##\u00A0")).toEqual({ type: "heading", data: { level: 2 } });
  });

  it.each(["", "##", "#tekst", "--", "2. ", "tekst ## ", " - ", "```ts", "####### "])(
    "zwykły tekst „%s” zostaje tekstem",
    (typed) => {
      expect(markdownShortcut(typed)).toBeNull();
    },
  );
});

describe("applyMarkdownShortcut", () => {
  const paragraph: Block = {
    id: "p",
    type: "paragraph",
    data: { html: "## <b>Unia</b> Europejska" },
    style: { align: "center" },
  };

  it("reszta akapitu zostaje treścią, z formatowaniem i ustawieniami bloku", () => {
    const [heading, ...rest] = applyMarkdownShortcut(
      paragraph,
      { type: "heading", data: { level: 3 } },
      "<b>Unia</b> Europejska",
    );
    expect(rest).toEqual([]);
    expect(heading).toMatchObject({
      type: "heading",
      data: { level: 3, text: "<b>Unia</b> Europejska" },
      style: { align: "center" },
    });
  });

  it("lista numerowana dostaje treść jako pierwszą pozycję", () => {
    const [list] = applyMarkdownShortcut(
      paragraph,
      { type: "list", data: { ordered: true } },
      "Pierwszy",
    );
    expect(list).toMatchObject({ type: "list", data: { ordered: true, items: ["Pierwszy"] } });
  });

  it("linia trafia NAD akapit, w którym toczy się pisanie", () => {
    const blocks = applyMarkdownShortcut(paragraph, { type: "separator" }, "dalej");
    expect(blocks.map((block) => block.type)).toEqual(["separator", "paragraph"]);
    expect(blocks[1].data.html).toBe("dalej");
  });

  it("pusty akapit też staje się wybranym blokiem", () => {
    const [quote] = applyMarkdownShortcut(paragraph, { type: "quote" }, "");
    expect(quote.type).toBe("quote");
  });
});
