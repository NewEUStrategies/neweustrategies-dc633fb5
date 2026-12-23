// Operacje na dzieciach bloków kontenerowych (group/row/stack/grid: `children`,
// columns: `left`/`right`) - te same dla edytora i dla strony. Czyste funkcje.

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

const isRecord = (value: Json | undefined): value is Record<string, Json> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Bloki z pola kontenera. Schemat dokumentu sprawdza tylko najwyższy poziom,
 * więc dziecko bez `data` (import, ręczna edycja JSON-a) dostaje pustą treść:
 * wcześniej jego brak wywracał cały artykuł.
 */
export function readBlocks(raw: Json | undefined): Block[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!isRecord(item) || typeof item.type !== "string" || !("id" in item)) return [];
    return [(isRecord(item.data) ? item : { ...item, data: {} }) as unknown as Block];
  });
}

export function readChildBlocks(data: Record<string, Json> | undefined, key: string): Block[] {
  return readBlocks(data?.[key]);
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
