// Wyrównania, które COŚ ZMIENIAJĄ na stronie, per typ bloku. Panel pokazywał
// wszystkie pięć przy każdym bloku, a przy części nie działo się nic: strona nie
// czyta wyrównania separatora, a „szeroko" przy bloku, który i tak zajmuje całą
// kolumnę, ZWĘŻAŁO go do 1024 px.
import type { BlockStyle, BlockType } from "./types";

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

export function blockAlignments(type: BlockType): readonly BlockAlign[] {
  if (FIXED.has(type)) return [];
  return IN_TEXT_MEASURE.has(type) ? ALL : TEXT_ALIGN;
}
