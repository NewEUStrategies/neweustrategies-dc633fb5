// Wyrównania, które COŚ ZMIENIAJĄ na stronie, per typ bloku. Panel pokazywał
// wszystkie pięć przy każdym bloku, a przy części nie działo się nic: strona nie
// czyta wyrównania separatora, a „szeroko" przy bloku, który i tak zajmuje całą
// kolumnę, ZWĘŻAŁO go do 1024 px.
import { mapBlocks } from "./tree";
import type { Block, BlocksDoc, BlockStyle, BlockType } from "./types";

type BlockAlign = NonNullable<BlockStyle["align"]>;

/** Bez wyrównania na stronie albo z własnym, zapisanym w `data.align`. */
const FIXED: ReadonlySet<BlockType> = new Set<BlockType>([
  "separator",
  "spacer",
  "page-break",
  "read-more",
  "image",
  "buttons",
  "social-icons",
  "icon-box",
  "hero",
  "divider-text",
  "video-hero",
]);

/** Bloki w mierze tekstu artykułu (`--article-measure`) - tylko one mają z niej wyjść. */
const IN_TEXT_MEASURE: ReadonlySet<BlockType> = new Set<BlockType>([
  "paragraph",
  "heading",
  "list",
  "quote",
  "pullquote",
  "verse",
  "html",
]);

const TEXT_ALIGN: readonly BlockAlign[] = ["left", "center", "right"];
const ALL: readonly BlockAlign[] = [...TEXT_ALIGN, "wide", "full"];
const PARAGRAPH: readonly BlockAlign[] = [...TEXT_ALIGN, "justify", "wide", "full"];

export function blockAlignments(type: BlockType): readonly BlockAlign[] {
  if (type === "paragraph") return PARAGRAPH;
  if (FIXED.has(type)) return [];
  return IN_TEXT_MEASURE.has(type) ? ALL : TEXT_ALIGN;
}

const PARAGRAPH_TAG = /<p\b[^>]*>/gi;
const ALIGNED_TAG = /^<p style="text-align:\s*(left|center|right|justify);?">$/i;

/**
 * Dawny pasek tekstu zapisywał wyrównanie w HTML-u akapitu, a edytor ustawia je
 * na bloku. Przeniesione przy otwarciu dokumentu daje się zmienić w opcjach;
 * akapity wyrównane różnie zostają w HTML-u. Bez zmian wraca TEN SAM dokument.
 */
export function liftTextAlign(doc: BlocksDoc): BlocksDoc {
  const blocks = mapBlocks(doc.blocks, alignedBlock);
  return blocks === doc.blocks ? doc : { ...doc, blocks };
}

function alignedBlock(block: Block): Block {
  const { html } = block.data;
  const width = block.style?.align;
  if (block.type !== "paragraph" || typeof html !== "string" || !html.includes("text-align")) {
    return block;
  }
  if (width === "wide" || width === "full") return block;
  const aligns = new Set(
    [...html.matchAll(PARAGRAPH_TAG)].map(([tag]) => ALIGNED_TAG.exec(tag)?.[1].toLowerCase()),
  );
  const [align] = aligns;
  if (aligns.size !== 1 || !align) return block;
  return {
    ...block,
    data: { ...block.data, html: html.replace(PARAGRAPH_TAG, "<p>") },
    style: { ...block.style, align: align as BlockAlign },
  };
}
