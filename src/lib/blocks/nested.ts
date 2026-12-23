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
