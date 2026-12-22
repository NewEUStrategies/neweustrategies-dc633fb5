// Drzewo bloków dokumentu: droga do bloku, zmiana listy, w której leży, i widok
// spłaszczony dla „Struktury". Czyste funkcje - testowalne bez DOM.

import type { Block } from "./types";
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

/** Wszystkie bloki w kolejności czytania: kontener, potem jego dzieci. */
export function blocksInOrder(blocks: readonly Block[]): Block[] {
  return blocks.flatMap((block) => [
    block,
    ...CHILD_KEYS.flatMap((key) => blocksInOrder(readChildBlocks(block.data, key))),
  ]);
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

export interface BlockTreeRow {
  id: string;
  type: Block["type"];
  /** 0 = blok top-level; dzieci wcinane o poziom. */
  depth: number;
  /** Id przodka top-level - selekcja/DnD operują na top-level. */
  rootId: string;
  /** Krótki podgląd treści (pusty, gdy blok nie niesie tekstu). */
  snippet: string;
}

const MAX_SNIPPET = 48;

/** Krótki podgląd treści bloku do etykiety wiersza List View. */
export function blockSnippet(block: Block): string {
  const text = blocksToPlainText([block]).split("\n")[0]?.trim() ?? "";
  if (text.length <= MAX_SNIPPET) return text;
  return `${text.slice(0, MAX_SNIPPET - 1).trimEnd()}…`;
}

/** Spłaszcza dokument do wierszy w kolejności dokumentu (rodzic przed dziećmi). */
export function flattenBlockTree(blocks: readonly Block[]): BlockTreeRow[] {
  const rows: BlockTreeRow[] = [];
  const visit = (block: Block, depth: number, rootId: string): void => {
    rows.push({ id: block.id, type: block.type, depth, rootId, snippet: blockSnippet(block) });
    for (const key of CHILD_KEYS) {
      for (const child of readChildBlocks(block.data, key)) {
        visit(child, depth + 1, rootId);
      }
    }
  };
  for (const block of blocks) visit(block, 0, block.id);
  return rows;
}
