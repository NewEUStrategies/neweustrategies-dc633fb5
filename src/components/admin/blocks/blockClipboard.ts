// Schowek bloków spoza skrótów klawiszowych: „Kopiuj", „Wytnij" i „Wklej" z menu
// bloku i z panelu opcji. Ekran dotykowy nie ma Ctrl+C.
//
// Dane są te same co przy Ctrl+C (`serializeBlocksForClipboard`), a zapis idzie
// przez zdarzenie `copy`, nie przez `navigator.clipboard.write`: tamten czyści
// HTML z komentarzy, a w nich mieszka markup bloków WordPressa i nasz zapis.
import {
  parseBlocksFromClipboard,
  plainTextToBlocks,
  regenerateBlockIds,
  serializeBlocksForClipboard,
} from "@/lib/blocks/clipboard";
import type { Block } from "@/lib/blocks/types";
import { looksLikeRichPaste, parseWordHtml } from "@/lib/blocks/wordPaste";

/** Ostatnio skopiowane tutaj: odczyt schowka gubi komentarze albo jest zablokowany. */
let copiedHere: { text: string; blocks: Block[] } | null = null;

/** Zapisuje bloki w zdarzeniu `copy`/`cut` - z klawiatury albo z menu. */
export function writeBlocks(data: DataTransfer, blocks: Block[]): void {
  const { html, text } = serializeBlocksForClipboard(blocks);
  data.setData("text/html", html);
  data.setData("text/plain", text);
  copiedHere = { text, blocks };
}

export function copyBlocks(blocks: Block[]): boolean {
  let written = false;
  const onCopy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    writeBlocks(e.clipboardData, blocks);
    written = true;
  };
  // Safari wysyła zdarzenie `copy` tylko wtedy, gdy coś jest zaznaczone.
  const probe = document.createElement("span");
  probe.textContent = " ";
  probe.style.cssText = "position:fixed;white-space:pre;opacity:0";
  document.body.append(probe);
  document.addEventListener("copy", onCopy, true);
  window.getSelection()?.selectAllChildren(probe);
  try {
    document.execCommand("copy");
  } finally {
    document.removeEventListener("copy", onCopy, true);
    window.getSelection()?.removeAllRanges();
    probe.remove();
  }
  return written;
}

/** Treść spoza edytora bloków: Word i Dokumenty Google, na końcu zwykły tekst. */
export function foreignBlocks(html: string, text: string): Block[] {
  if (html && looksLikeRichPaste(html)) return parseWordHtml(html);
  return text.trim() ? plainTextToBlocks(text) : [];
}

/** `null` = przeglądarka nie pozwoliła odczytać schowka. */
export async function readClipboardBlocks(): Promise<Block[] | null> {
  try {
    const [item] = await navigator.clipboard.read();
    const read = async (type: string) =>
      item?.types.includes(type) ? await (await item.getType(type)).text() : "";
    const text = await read("text/plain");
    if (copiedHere && copiedHere.text === text) return regenerateBlockIds(copiedHere.blocks);
    const html = await read("text/html");
    return parseBlocksFromClipboard(html, text) ?? foreignBlocks(html, text);
  } catch {
    return copiedHere ? regenerateBlockIds(copiedHere.blocks) : null;
  }
}
