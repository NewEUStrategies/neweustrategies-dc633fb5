// Wyrównanie akapitu z dawnego paska tekstu przechodzi z HTML-a na blok.
import { describe, expect, it } from "vitest";
import { blockAlignments, liftTextAlign } from "@/lib/blocks/alignment";
import { childBlocks } from "@/lib/blocks/nested";
import type { Block, BlockStyle, Json } from "@/lib/blocks/types";

const paragraph = (html: string, style?: BlockStyle): Block => ({
  id: "p",
  type: "paragraph",
  data: { html },
  ...(style ? { style } : {}),
});
const lifted = (block: Block) => liftTextAlign({ version: 1, blocks: [block] }).blocks[0];

describe("liftTextAlign", () => {
  it.each(["left", "center", "right", "justify"])("przenosi „%s” na blok", (align) => {
    const block = lifted(paragraph(`<p style="text-align: ${align}">Tekst <b>ważny</b></p>`));
    expect(block.data.html).toBe("<p>Tekst <b>ważny</b></p>");
    expect(block.style).toEqual({ align });
  });

  it("zachowuje odstępy bloku i sięga do bloków zagnieżdżonych", () => {
    const inner = paragraph(
      '<p style="text-align: center;">a</p><p style="text-align: center;">b</p>',
      {
        marginTop: 20,
      },
    );
    const group: Block = { id: "g", type: "group", data: { children: [inner] as unknown as Json } };
    const [child] = childBlocks(lifted(group));
    expect(child.data.html).toBe("<p>a</p><p>b</p>");
    expect(child.style).toEqual({ marginTop: 20, align: "center" });
  });

  it("zostawia w HTML-u to, czego jeden blok nie odda", () => {
    const doc = {
      version: 1 as const,
      blocks: [
        paragraph('<p style="text-align: center">a</p><p>b</p>'),
        paragraph('<p style="text-align: center">a</p>', { align: "wide" }),
        paragraph('<p style="text-align: center; color: red">a</p>'),
        paragraph("<p>Własność text-align w treści</p>"),
      ],
    };
    // Ten sam obiekt: samo otwarcie edytora niczego nie zapisuje.
    expect(liftTextAlign(doc)).toBe(doc);
  });
});

describe("blockAlignments", () => {
  it("wyjustować można akapit, nagłówka nie", () => {
    expect(blockAlignments("paragraph")).toContain("justify");
    expect(blockAlignments("heading")).not.toContain("justify");
  });
});
