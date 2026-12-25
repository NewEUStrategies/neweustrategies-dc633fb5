// Drzewo bloków dokumentu: droga do bloku i zmiana listy, w której leży. Czyste
// funkcje - testowalne bez DOM.

import type { Block, BlocksDoc } from "./types";
import { CHILD_KEYS, readChildBlocks, withChildBlocks } from "./nested";
import { blocksToPlainText } from "./clipboard";

/** Droga od bloku najwyższego poziomu do `id`, z nim na końcu; pusta = nie ma go. */
export function blockPath(blocks: readonly Block[], id: string | null): readonly Block[] {
  if (id === null) return [];
  for (const block of blocks) {
    if (block.id === id) return [block];
    for (const key of CHILD_KEYS) {
      const rest = blockPath(readChildBlocks(block.data, key), id);
      if (rest.length > 0) return [block, ...rest];
    }
  }
  return [];
}

/** Zmienia każdy blok drzewa; bez zmian zwraca TĘ SAMĄ tablicę. */
export function mapBlocks(blocks: Block[], change: (block: Block) => Block): Block[] {
  let changed = false;
  const next = blocks.map((block) => {
    let result = change(block);
    for (const key of CHILD_KEYS) {
      const children = readChildBlocks(result.data, key);
      const mapped = mapBlocks(children, change);
      if (mapped !== children) result = withChildBlocks(result, key, mapped);
    }
    if (result !== block) changed = true;
    return result;
  });
  return changed ? next : blocks;
}

/** Lista, w której leży blok `id`, i jego miejsce na niej. */
export function blockSiblings(
  blocks: Block[],
  id: string,
): { siblings: Block[]; index: number } | null {
  let found: { siblings: Block[]; index: number } | null = null;
  editSiblings(blocks, id, (siblings, index) => {
    found = { siblings, index };
    return siblings;
  });
  return found;
}

/**
 * Zmienia listę, w której leży blok `id` - dokument albo dzieci kontenera na
 * dowolnej głębokości. Bloki poza drogą do niego zachowują tożsamość, a gdy nic
 * się nie zmieniło, wraca TA SAMA tablica (nie ma czego zapisywać w historii).
 */
export function editSiblings(
  blocks: Block[],
  id: string,
  edit: (siblings: Block[], index: number) => Block[],
): Block[] {
  const index = blocks.findIndex((block) => block.id === id);
  if (index >= 0) return edit(blocks, index);
  for (const [at, block] of blocks.entries()) {
    for (const key of CHILD_KEYS) {
      const children = readChildBlocks(block.data, key);
      const next = editSiblings(children, id, edit);
      if (next === children) continue;
      return blocks.map((b, i) => (i === at ? withChildBlocks(block, key, next) : b));
    }
  }
  return blocks;
}

/** Dokument ze zmienionym blokiem `id`; bez zmian zwraca TEN SAM obiekt. */
export function updateBlock(
  doc: BlocksDoc,
  id: string,
  change: (block: Block) => Block,
): BlocksDoc {
  const blocks = editSiblings(doc.blocks, id, (siblings, index) => {
    const next = change(siblings[index]);
    return next === siblings[index]
      ? siblings
      : siblings.map((block, i) => (i === index ? next : block));
  });
  return blocks === doc.blocks ? doc : { ...doc, blocks };
}

const MAX_SNIPPET = 48;

/** Początek treści bloku - odróżnia w „Strukturze" dziesięć akapitów z rzędu. */
export function blockSnippet(block: Block): string {
  const line = blocksToPlainText([block]).split("\n")[0]?.trim() ?? "";
  const text = line.replace(/^(?:[-•]|\d+\.)\s+/, "");
  if (text.length <= MAX_SNIPPET) return text;
  return `${text.slice(0, MAX_SNIPPET - 1).trimEnd()}…`;
}
