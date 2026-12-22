// Gdzie trafia blok z biblioteki. Reguła jest ta sama co w CMS Elementor
// (`lib/builder/insertion.ts`): za zaznaczonym elementem, w zaznaczonym
// kontenerze na jego końcu, a bez zaznaczenia na końcu dokumentu.
import type { Block } from "./types";
import { containerLists, readChildBlocks, withChildBlocks, type ChildKey } from "./nested";
import { editSiblings } from "./tree";

export interface InsertionPoint {
  place: "before" | "after" | "inside";
  id: string;
  /** Kolumna, w którą kliknięto; bez niej wybiera ją reguła. */
  list?: ChildKey;
}

/** Miejsce wynikające z zaznaczenia bloku. */
export function insertionPointFor(block: Block): InsertionPoint {
  return { place: containerLists(block.type).length > 0 ? "inside" : "after", id: block.id };
}

/** Pierwsza pusta kolumna; gdy wszystkie mają treść - ostatnia. */
function targetList(container: Block): ChildKey | undefined {
  const lists = containerLists(container.type);
  return (
    lists.find((key) => readChildBlocks(container.data, key).length === 0) ??
    lists[lists.length - 1]
  );
}

export function insertBlocks(
  blocks: Block[],
  point: InsertionPoint | null,
  incoming: readonly Block[],
): Block[] {
  if (incoming.length === 0) return blocks;
  const atEnd = [...blocks, ...incoming];
  if (!point) return atEnd;
  const next = editSiblings(blocks, point.id, (siblings, index) => {
    const key =
      point.place === "inside" ? (point.list ?? targetList(siblings[index])) : undefined;
    if (key) {
      return siblings.map((block, i) =>
        i === index
          ? withChildBlocks(block, key, [...readChildBlocks(block.data, key), ...incoming])
          : block,
      );
    }
    const at = point.place === "before" ? index : index + 1;
    return [...siblings.slice(0, at), ...incoming, ...siblings.slice(at)];
  });
  // Miejsce mogło zniknąć (cofnięcie, zmiana z zewnątrz) - treść nie może z nim.
  return next === blocks ? atEnd : next;
}
