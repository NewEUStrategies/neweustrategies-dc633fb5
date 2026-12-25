// Działania na bloku o podanym identyfikatorze - w dokumencie i w kontenerach
// na dowolnej głębokości.
//
// Kanwa główna i mini-kanwa kontenera miały tę samą logikę przepisaną dwa razy,
// więc blok w kolumnie nie miał schowka, skrótów ani opcji, a poprawka jednej
// kanwy nie trafiała do drugiej. Działania biorą ID, nie indeks: wiersz dostaje
// je raz i nie renderuje się przy literze wpisanej w innym bloku.
import { useMemo, useRef } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import { keepFocusAfterMove } from "@/components/admin/editor-panel/keepFocus";
import { str } from "@/components/blocks/renderer/data";
import { regenerateBlockIds } from "@/lib/blocks/clipboard";
import {
  blockElement,
  isTextEntryBlockType,
  requestBlockFocus,
  type CaretPlacement,
  type FocusPlacement,
} from "@/lib/blocks/focus";
import { insertBlocks, type InsertionPoint } from "@/lib/blocks/insertion";
import { htmlTextLength, innerInlineHtml, mergeInlineIntoHtml } from "@/lib/blocks/merge";
import { blocksInOrder } from "@/lib/blocks/nested";
import { blockPath, blockSiblings, editSiblings } from "@/lib/blocks/tree";
import type { Block, BlocksDoc } from "@/lib/blocks/types";
import type { CaretTarget } from "../edit/textEditing";

export interface BlockTreeOps {
  insert: (
    point: InsertionPoint | null,
    incoming: readonly Block[],
    caret?: CaretPlacement,
  ) => void;
  replace: (id: string, next: Block, immediate?: boolean) => void;
  /** Podmiana na jeden lub wiele bloków (markdown, slash, przekształcenie, wklejka). */
  replaceWith: (id: string, replacement: readonly Block[], caret?: CaretTarget) => void;
  /** Podmiana wielu bloków dokumentu jednym krokiem historii; pusta lista je usuwa. */
  replaceMany: (ids: ReadonlySet<string>, replacement: readonly Block[]) => void;
  /** Backspace na pustym bloku: znika, a karetka wraca na koniec poprzedniego. */
  deleteEmpty: (id: string) => void;
  /** Backspace na początku treści; `false` = poprzedni blok nie jest tekstem. */
  mergeWithPrevious: (id: string) => boolean;
  /** Karetka do najbliższego bloku z tekstem; `false` = nie ma go w tym kierunku. */
  focusNeighbor: (id: string, dir: -1 | 1) => boolean;
  move: (id: string, dir: -1 | 1) => void;
  /** Upuszczenie na innym bloku tej samej listy. */
  reorder: (id: string, overId: string) => void;
  duplicate: (id: string) => void;
  toggleHidden: (id: string) => void;
  remove: (id: string) => void;
}

interface Args {
  doc: BlocksDoc;
  activeId: string | null;
  onChange: (doc: BlocksDoc, immediate?: boolean) => void;
  onSelect: (id: string | null) => void;
}

export interface BlockTree {
  /** Aktualny dokument - także po zmianie z tego samego ticku. */
  docRef: React.MutableRefObject<BlocksDoc>;
  write: (blocks: Block[], immediate?: boolean) => void;
  ops: BlockTreeOps;
}

/** Blok z dopisaną treścią bieżącego i miejsce złączenia; `null` = nie ma co scalać. */
function mergedPrevious(prev: Block, current: Block): { block: Block; caret: number } | null {
  const incoming =
    current.type === "paragraph"
      ? innerInlineHtml(str(current.data, "html"))
      : current.type === "heading"
        ? str(current.data, "text")
        : null;
  if (incoming === null) return null;
  if (prev.type === "paragraph") {
    const merged = mergeInlineIntoHtml(str(prev.data, "html"), incoming);
    return {
      block: { ...prev, data: { ...prev.data, html: merged.html } },
      caret: merged.caretOffset,
    };
  }
  if (prev.type === "heading") {
    const text = str(prev.data, "text");
    return {
      block: { ...prev, data: { ...prev.data, text: `${text}${incoming}` } },
      caret: htmlTextLength(text),
    };
  }
  return null;
}

const isEmptyParagraph = (block: Block): boolean =>
  block.type === "paragraph" && innerInlineHtml(str(block.data, "html")) === "";

export function useBlockTree({ doc, activeId, onChange, onSelect }: Args): BlockTree {
  // Dokument aktualizuje się tu OPTYMISTYCZNIE, przed renderem rodzica, więc
  // zmiany z jednego ticku się składają: Enter w środku akapitu to przycięcie
  // bieżącego bloku i wstawienie nowego, a bez tego drugie nadpisywało pierwsze.
  const docRef = useRef(doc);
  docRef.current = doc;
  const latest = useRef({ activeId, onChange, onSelect });
  latest.current = { activeId, onChange, onSelect };

  return useMemo<BlockTree>(() => {
    const read = () => docRef.current.blocks;
    const select = (id: string | null) => latest.current.onSelect(id);
    const write = (blocks: Block[], immediate = true) => {
      if (blocks === read()) return;
      docRef.current = { ...docRef.current, blocks };
      latest.current.onChange(docRef.current, immediate);
    };
    const edit = (id: string, change: (siblings: Block[], index: number) => Block[]) =>
      write(editSiblings(read(), id, change));

    const place = (block: Block, caret: FocusPlacement) => {
      select(block.id);
      requestBlockFocus(block.id, isTextEntryBlockType(block.type) ? caret : "block");
    };
    /** Fokus, który zniknąłby razem z usuwanym blokiem, zostaje na kanwie. */
    const holdFocus = (id: string) => {
      const row = blockElement(id);
      if (!row?.contains(document.activeElement)) return;
      row.closest<HTMLElement>("[data-block-canvas]")?.focus({ preventScroll: true });
    };

    const ops: BlockTreeOps = {
      insert(point, incoming, caret = "end") {
        const last = incoming[incoming.length - 1];
        if (!last) return;
        write(insertBlocks(read(), point, incoming));
        place(last, caret);
      },
      replace(id, next, immediate = false) {
        write(
          editSiblings(read(), id, (siblings, index) =>
            siblings.map((block, i) => (i === index ? next : block)),
          ),
          immediate,
        );
      },
      replaceWith(id, replacement, caret) {
        edit(id, (siblings, index) => [
          ...siblings.slice(0, index),
          ...replacement,
          ...siblings.slice(index + 1),
        ]);
        const last = replacement[replacement.length - 1];
        const target = replacement.find((block) => block.id === caret?.id) ?? last;
        if (target) place(target, caret?.at ?? "end");
        else select(null);
      },
      replaceMany(ids, replacement) {
        const blocks = read();
        const at = blocks.findIndex((block) => ids.has(block.id));
        if (at < 0) return;
        const kept = blocks.filter((block) => !ids.has(block.id));
        write([...kept.slice(0, at), ...replacement, ...kept.slice(at)]);
        const last = replacement[replacement.length - 1];
        if (last) place(last, "end");
        else select(null);
      },
      deleteEmpty(id) {
        const parent = blockPath(read(), id).at(-2);
        const here = blockSiblings(read(), id);
        if (!here) return;
        const { siblings, index } = here;
        const neighbor = siblings[index - 1] ?? siblings[index + 1];
        // Ostatni blok dokumentu zostaje: jest gdzie pisać dalej. Kontener może
        // być pusty - ma własny przycisk dodawania.
        if (!neighbor && !parent) return;
        edit(id, (list) => list.filter((block) => block.id !== id));
        if (neighbor) place(neighbor, "end");
        else if (parent) place(parent, "end");
      },
      mergeWithPrevious(id) {
        const here = blockSiblings(read(), id);
        const current = here?.siblings[here.index];
        const prev = here?.siblings[here.index - 1];
        if (!current || !prev) return false;
        if (isEmptyParagraph(prev)) {
          // Pusta linia znika, a bieżący blok zostaje sobą - nagłówek
          // z poziomem i kotwicą nie może zmienić się w zwykły akapit.
          edit(id, (list) => list.filter((block) => block.id !== prev.id));
          place(current, "start");
          return true;
        }
        const merged = mergedPrevious(prev, current);
        if (!merged) return false;
        edit(id, (list) =>
          list
            .filter((block) => block.id !== id)
            .map((block) => (block.id === prev.id ? merged.block : block)),
        );
        place(prev, merged.caret);
        return true;
      },
      focusNeighbor(id, dir) {
        const order = blocksInOrder(read()).filter(
          (block) => block.id === id || isTextEntryBlockType(block.type),
        );
        const target = order[order.findIndex((block) => block.id === id) + dir];
        if (!target) return false;
        place(target, dir < 0 ? "end" : "start");
        return true;
      },
      move(id, dir) {
        keepFocusAfterMove();
        edit(id, (siblings, index) => {
          const to = index + dir;
          return to < 0 || to >= siblings.length ? siblings : arrayMove(siblings, index, to);
        });
      },
      reorder(id, overId) {
        keepFocusAfterMove();
        edit(id, (siblings, from) => {
          const to = siblings.findIndex((block) => block.id === overId);
          return to < 0 || to === from ? siblings : arrayMove(siblings, from, to);
        });
      },
      duplicate(id) {
        // Świeże id także w zagnieżdżeniach - kopia nie może współdzielić
        // identyfikatorów z oryginałem.
        const original = blockPath(read(), id).at(-1);
        if (!original) return;
        const [copy] = regenerateBlockIds([original]);
        write(insertBlocks(read(), { place: "after", id }, [copy]));
        select(copy.id);
      },
      toggleHidden(id) {
        const block = blockPath(read(), id).at(-1);
        if (!block) return;
        const { hidden, ...style } = block.style ?? {};
        ops.replace(id, { ...block, style: hidden ? style : { ...style, hidden: true } }, true);
      },
      remove(id) {
        const holdsActive = blockPath(read(), latest.current.activeId).some(
          (block) => block.id === id,
        );
        holdFocus(id);
        edit(id, (siblings) => siblings.filter((block) => block.id !== id));
        if (holdsActive) select(null);
      },
    };
    return { docRef, write, ops };
  }, []);
}
