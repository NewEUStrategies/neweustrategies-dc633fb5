// Ukryty blok istnieje tylko w edytorze: nie ma go na stronie, w spisie treści,
// w przypisach ani w źródle strony. Bloki w kontenerach liczą się tak jak reszta.
import { describe, expect, it } from "vitest";
import { extractHeadingsFromBlockList } from "@/lib/toc/settings";
import { resolveBlockAnchors } from "../anchors";
import { blocksInOrder, childBlocks, visibleBlocks } from "../nested";
import type { Block, Json } from "../types";

const heading = (id: string, text: string, data: Record<string, Json> = {}): Block => ({
  id,
  type: "heading",
  data: { level: 2, text, ...data },
});
const hidden = (block: Block): Block => ({ ...block, style: { hidden: true } });
const group = (id: string, ...children: Block[]): Block => ({
  id,
  type: "group",
  data: { children: children as unknown as Json },
});

describe("visibleBlocks", () => {
  it("usuwa ukryte bloki na każdym poziomie, a reszty nie rusza", () => {
    const deep = group("g2", heading("a", "A"), hidden(heading("b", "B")));
    const doc = [heading("top", "Top"), hidden(heading("off", "Off")), group("g1", deep)];
    expect(blocksInOrder(visibleBlocks(doc)).map((b) => b.id)).toEqual(["top", "g1", "g2", "a"]);
    expect(childBlocks(deep)).toHaveLength(2);
  });

  it("dokument bez ukrytych bloków wraca jako ta sama tablica (bez zbędnych renderów)", () => {
    const doc = [heading("a", "A"), group("g", heading("b", "B"))];
    expect(visibleBlocks(doc)).toBe(doc);
  });
});

describe("spis treści i kotwice", () => {
  const items = (blocks: Block[]) =>
    extractHeadingsFromBlockList(blocks).map((h) => `${h.anchor}:${h.text}`);

  it("nagłówek w kontenerze jest w spisie, a ukryty i wyłączony z niego nie", () => {
    expect(
      items([
        heading("a", "Wstęp"),
        group("g", heading("b", "Analiza"), hidden(heading("c", "Szkic"))),
        heading("d", "Metoda", { inToc: false }),
        hidden(group("h", heading("e", "Robocze"))),
      ]),
    ).toEqual(["wstep:Wstęp", "analiza:Analiza"]);
  });

  it("powtórzony tytuł w kontenerze ma własną kotwicę w obrębie całego dokumentu", () => {
    const doc = [heading("a", "Wnioski"), group("g", heading("b", "Wnioski"))];
    const anchors = resolveBlockAnchors(doc);
    expect([anchors.get("a")?.id, anchors.get("b")?.id]).toEqual(["wnioski", "wnioski-2"]);
    expect(items(doc)).toEqual(["wnioski:Wnioski", "wnioski-2:Wnioski"]);
  });

  it("encja w nagłówku jest znakiem, a dawny adres z `amp` dalej działa", () => {
    const doc = [heading("a", "R&amp;D w Europie")];
    expect(items(doc)).toEqual(["r-d-w-europie:R&D w Europie"]);
    expect(resolveBlockAnchors(doc).get("a")?.legacyIds).toContain("r-amp-d-w-europie");
  });
});
