// Operacje na dzieciach bloków kontenerowych (group/row/stack/grid: `children`,
// columns: `left`/`right`). Kształt danych jest IDENTYCZNY z tym, co czyta
// renderer publiczny (`readBlocksArray`), więc front renderuje zagnieżdżenia
// bez żadnej migracji. Czyste funkcje - testowalne bez DOM.

import type { Block, Json } from "./types";
import { toJson } from "@/lib/content-model/json";

/** Pola `data`, w których kontenery trzymają bloki dzieci. */
export type ChildKey = "children" | "left" | "right";
export const CHILD_KEYS: readonly ChildKey[] = ["children", "left", "right"];

const NO_LISTS: readonly ChildKey[] = [];
const CONTAINER_LISTS: ReadonlyMap<string, readonly ChildKey[]> = new Map([
  ["group", ["children"]],
  ["row", ["children"]],
  ["stack", ["children"]],
  ["grid", ["children"]],
  ["columns", ["left", "right"]],
]);

/** Listy dzieci kontenera w kolejności na stronie; pusta = blok nie jest kontenerem. */
export function containerLists(type: string): readonly ChildKey[] {
  return CONTAINER_LISTS.get(type) ?? NO_LISTS;
}

/** Bezpieczny odczyt tablicy bloków z pola data kontenera. */
export function readChildBlocks(data: Record<string, Json> | undefined, key: string): Block[] {
  const raw = data?.[key];
  if (!Array.isArray(raw)) return [];
  const out: Block[] = [];
  for (const x of raw) {
    if (x && typeof x === "object" && !Array.isArray(x) && "type" in x && "id" in x) {
      out.push(x as unknown as Block);
    }
  }
  return out;
}

/** Nowy blok kontenera z podmienioną tablicą dzieci pod wskazanym kluczem. */
export function withChildBlocks(block: Block, key: string, children: Block[]): Block {
  return { ...block, data: { ...block.data, [key]: toJson(children) } };
}

/** Wszystkie dzieci kontenera, kolumna po kolumnie. */
export function childBlocks(block: Block): Block[] {
  return CHILD_KEYS.flatMap((key) => readChildBlocks(block.data, key));
}

/** Wszystkie bloki w kolejności czytania: kontener, potem jego dzieci. */
export function blocksInOrder(blocks: readonly Block[]): Block[] {
  return blocks.flatMap((block) => [block, ...blocksInOrder(childBlocks(block))]);
}

/**
 * Bloki bez ukrytych, na każdym poziomie. Ukryty blok istnieje tylko w edytorze,
 * więc strona, przypisy, spis treści i nagranie artykułu czytają dokument przez
 * tę funkcję. Bez ukrytych zwraca TĘ SAMĄ tablicę.
 */
export function visibleBlocks(blocks: readonly Block[]): readonly Block[] {
  let changed = false;
  const next = blocks.flatMap((block) => {
    if (block.style?.hidden) {
      changed = true;
      return [];
    }
    let result = block;
    for (const key of CHILD_KEYS) {
      const children = readChildBlocks(block.data, key);
      const shown = visibleBlocks(children);
      if (shown !== children) result = withChildBlocks(result, key, [...shown]);
    }
    if (result !== block) changed = true;
    return [result];
  });
  return changed ? next : blocks;
}
