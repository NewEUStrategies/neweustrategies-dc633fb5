// Tekst czytany w nagraniu artykułu (TTS): to, co widzi czytelnik, w tej samej
// kolejności - bez ukrytych bloków, znaczników i przypisów.
import { inlineHtmlToText } from "@/lib/blocks/inlineHtml";
import { blocksInOrder, visibleBlocks } from "@/lib/blocks/nested";
import type { Block, BlocksDoc, BlockType, Json } from "@/lib/blocks/types";

/** Pola z treścią, w kolejności na stronie. Typ spoza listy nie jest czytany. */
const SPOKEN_FIELDS: Partial<Record<BlockType, readonly string[]>> = {
  heading: ["text"],
  paragraph: ["html"],
  html: ["html"],
  quote: ["text"],
  pullquote: ["text"],
  callout: ["text"],
  preformatted: ["text"],
  verse: ["text"],
  spoiler: ["summary", "html"],
  details: ["summary", "body"],
  "media-text": ["text"],
};

/** Listy pozycji: klucz listy i pola pozycji; pozycja bez pól to sam napis. */
const SPOKEN_ITEMS: Partial<Record<BlockType, { key: string; fields: readonly string[] }>> = {
  list: { key: "items", fields: ["text"] },
  faq: { key: "items", fields: ["q", "a"] },
  accordion: { key: "items", fields: ["title", "body"] },
  tabs: { key: "items", fields: ["label", "body"] },
};

/** Koniec bloku tekstu; pozostałe znaczniki stoją w środku słów i znikają bez odstępu. */
const BREAKS = /<(?:br|hr|\/(?:p|div|li|h[1-6]|blockquote|t[dhr]|figcaption))\b[^>]*>/gi;

function spoken(value: Json | undefined): string {
  if (typeof value !== "string") return "";
  const text = value
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/\[fn\][\s\S]*?\[\/fn\]/gi, "")
    .replace(BREAKS, " ");
  return inlineHtmlToText(text);
}

function spokenParts(block: Block): string[] {
  const parts = (SPOKEN_FIELDS[block.type] ?? []).map((key) => spoken(block.data[key]));
  const list = SPOKEN_ITEMS[block.type];
  const items = list ? block.data[list.key] : null;
  if (!list || !Array.isArray(items)) return parts;
  const itemParts = items.flatMap((item) => {
    if (typeof item === "string") return [spoken(item)];
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    return list.fields.map((key) => spoken(item[key]));
  });
  return [...parts, ...itemParts];
}

/** Lektor robi pauzę na kropce, więc nagłówek i pozycja listy bez niej ją dostają. */
const sentence = (part: string) => (/[.!?…:;,]$/.test(part) ? part : `${part}.`);

export function blocksToSpokenText(doc: BlocksDoc | null | undefined): string {
  if (!Array.isArray(doc?.blocks)) return "";
  return blocksInOrder(visibleBlocks(doc.blocks))
    .filter((block) => Boolean(block.data))
    .flatMap(spokenParts)
    .filter(Boolean)
    .map(sentence)
    .join(" ");
}
