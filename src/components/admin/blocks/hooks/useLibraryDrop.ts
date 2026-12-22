// Przeciąganie bloku z biblioteki w lewym panelu na kanwę: linia pokazuje
// miejsce, a upuszczenie wstawia blok dokładnie tam - także do kontenera.
import { useEffect, type RefObject } from "react";
import type { InsertionPoint } from "@/lib/blocks/insertion";
import type { ChildKey } from "@/lib/blocks/nested";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { BlockType } from "@/lib/blocks/types";
import type { BlockTreeOps } from "./useBlockTree";

export const BLOCK_DRAG_MIME = "application/x-block-type";

const LINE_ATTR = "data-drop-line";

interface DropTarget {
  element: Element;
  point: InsertionPoint | null;
}

function rowAt(root: Element, target: Element | null, y: number): Element | null {
  const inside = target?.closest("[data-block-type]");
  if (inside && root.contains(inside)) return inside.querySelector(":scope > [data-block-id]");
  // Poza blokami (margines, wiersz „Wpisz /"): ostatni blok zaczynający się wyżej.
  const rows = Array.from(root.querySelectorAll(":scope > [data-block-type] > [data-block-id]"));
  return rows.reverse().find((row) => row.getBoundingClientRect().top <= y) ?? rows.at(-1) ?? null;
}

function dropTarget(root: Element, e: DragEvent): DropTarget {
  const target = e.target instanceof Element ? e.target : null;
  const emptyList = target?.closest("[data-block-drop-list]");
  const container = emptyList?.closest("[data-block-id]")?.getAttribute("data-block-id");
  if (emptyList && container && root.contains(emptyList)) {
    const list = emptyList.getAttribute("data-block-drop-list") as ChildKey;
    return { element: emptyList, point: { place: "inside", id: container, list } };
  }
  const row = rowAt(root, target, e.clientY);
  const id = row?.getAttribute("data-block-id");
  if (!row || !id) return { element: root, point: null };
  const { top, height } = row.getBoundingClientRect();
  return {
    element: row,
    point: { place: e.clientY < top + height / 2 ? "before" : "after", id },
  };
}

export function useLibraryDrop(rootRef: RefObject<HTMLElement | null>, ops: BlockTreeOps): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let marked: Element | null = null;
    const clear = () => {
      marked?.removeAttribute(LINE_ATTR);
      marked = null;
    };
    const carriesBlock = (e: DragEvent) => !!e.dataTransfer?.types.includes(BLOCK_DRAG_MIME);

    const onDragOver = (e: DragEvent) => {
      if (!carriesBlock(e) || !e.dataTransfer) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "copy";
      const { element, point } = dropTarget(root, e);
      if (marked !== element) clear();
      marked = element;
      element.setAttribute(LINE_ATTR, point?.place ?? "inside");
    };
    const onDragLeave = (e: DragEvent) => {
      if (!(e.relatedTarget instanceof Node && root.contains(e.relatedTarget))) clear();
    };
    const onDrop = (e: DragEvent) => {
      if (!carriesBlock(e)) return;
      e.preventDefault();
      e.stopPropagation();
      clear();
      const type = e.dataTransfer?.getData(BLOCK_DRAG_MIME) ?? "";
      if (!Object.hasOwn(BLOCK_SPECS, type)) return;
      const { point } = dropTarget(root, e);
      ops.insert(point, [BLOCK_SPECS[type as BlockType].create()], "start");
    };

    // Faza przechwytywania: edytor tekstu pod kursorem wstawiłby nazwę bloku
    // jako zwykły tekst, zanim zdarzenie doszłoby do kanwy.
    root.addEventListener("dragover", onDragOver, true);
    root.addEventListener("dragleave", onDragLeave, true);
    root.addEventListener("drop", onDrop, true);
    window.addEventListener("dragend", clear);
    return () => {
      clear();
      root.removeEventListener("dragover", onDragOver, true);
      root.removeEventListener("dragleave", onDragLeave, true);
      root.removeEventListener("drop", onDrop, true);
      window.removeEventListener("dragend", clear);
    };
  }, [rootRef, ops]);
}
