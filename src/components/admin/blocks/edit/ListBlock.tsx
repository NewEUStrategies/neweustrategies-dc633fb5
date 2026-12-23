import { newBlockId, type Block } from "@/lib/blocks/types";
import { useRef } from "react";
import { alignClass } from "@/components/blocks/renderer/data";
import { cn } from "@/lib/utils";
import { InlineHtmlEditable } from "../atoms/InlineHtmlEditable";
import type { BlockEditorProps } from "./textEditing";

/** Pusta pozycja: przeglądarka zostawia w niej `<br>` albo puste znaczniki. */
const isBlank = (html: string): boolean =>
  !/<img/i.test(html) && !html.replace(/<[^>]*>|&nbsp;|\s/gi, "");

/** Zaznaczenie w polu; bez karetki - koniec treści. */
function rangeIn(field: HTMLElement): Range {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (range && field.contains(range.commonAncestorContainer)) return range;
  const end = document.createRange();
  end.selectNodeContents(field);
  end.collapse(false);
  return end;
}

/** Treść przed zaznaczeniem i za nim; formatowanie domyka się po obu stronach. */
function splitAtCaret(field: HTMLElement): [head: string, tail: string] {
  const caret = rangeIn(field);
  const part = (edge: "start" | "end"): string => {
    const range = document.createRange();
    range.selectNodeContents(field);
    if (edge === "start") range.setEnd(caret.startContainer, caret.startOffset);
    else range.setStart(caret.endContainer, caret.endOffset);
    const box = document.createElement("div");
    box.append(range.cloneContents());
    return isBlank(box.innerHTML) ? "" : box.innerHTML;
  };
  return [part("start"), part("end")];
}

/** Czy karetka stoi w pierwszym (`-1`) albo ostatnim (`1`) wierszu pola. */
function onEdgeLine(field: HTMLElement, dir: -1 | 1): boolean {
  const caret = rangeIn(field).getClientRects()[0];
  if (!caret) return true;
  const box = field.getBoundingClientRect();
  const gap = dir < 0 ? caret.top - box.top : box.bottom - caret.bottom;
  return gap <= caret.height / 2;
}

function focusItem(field: HTMLElement | null | undefined, at: "start" | "end"): void {
  if (!field) return;
  field.focus();
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(at === "start");
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Poziomy zagnieżdżenia (1-based) dopasowane długością do listy pozycji. */
function readLevels(block: Block, count: number): number[] {
  const raw = Array.isArray(block.data.levels) ? block.data.levels : [];
  return Array.from({ length: count }, (_, i) =>
    typeof raw[i] === "number" ? Math.max(1, Math.min(6, raw[i])) : 1,
  );
}

/**
 * Pozycje listy TAK, JAK CZYTA JE STRONA (`strList`): wyłącznie napisy, a ich
 * indeksy są indeksami `levels`. Wcześniej `items as string[]` było
 * rzutowaniem, nie strażnikiem - obiekt (`{ text: "Punkt" }`) szedł do pola
 * jako „[object Object]", a kolejna edycja utrwalała ten napis jako treść
 * punktu. Lista bez żadnej pozycji tekstowej dostaje jedną pustą, żeby
 * redaktor miał gdzie pisać.
 */
function readItems(block: Block): string[] {
  const raw = Array.isArray(block.data.items) ? block.data.items : [];
  const items = raw.filter((it): it is string => typeof it === "string");
  return items.length > 0 ? items : [""];
}

/**
 * Typ listy PER POZYCJA (`itemsOrdered` z wklejki listy mieszanej z Worda)
 * dopełniony do długości listy typem całej listy - tak czyta go render
 * publiczny (`orderedRaw[i]`, a bez wartości `ordered`). `null`, gdy blok
 * tej tablicy nie ma: zwykła lista nie dostaje nowego klucza.
 */
function readItemsOrdered(block: Block, count: number, ordered: boolean): boolean[] | null {
  const raw = block.data.itemsOrdered;
  if (!Array.isArray(raw)) return null;
  return Array.from({ length: count }, (_, i) => {
    const v = raw[i];
    return typeof v === "boolean" ? v : ordered;
  });
}

/** Część listy od pozycji `from` do `to`; tablice równoległe idą razem z nią. */
function listPart(block: Block, from: number, to: number): Block {
  const items = readItems(block);
  const levels = readLevels(block, items.length).slice(from, to);
  const itemsOrdered = readItemsOrdered(block, items.length, Boolean(block.data.ordered));
  // Pierwsza pozycja nie ma pod co być wcięta.
  const shift = (levels[0] ?? 1) - 1;
  const { levels: _levels, itemsOrdered: _ordered, ...rest } = block.data;
  const data: Block["data"] = { ...rest, items: items.slice(from, to) };
  const nextLevels = levels.map((level) => Math.max(1, level - shift));
  if (nextLevels.some((level) => level > 1)) data.levels = nextLevels;
  if (itemsOrdered) data.itemsOrdered = itemsOrdered.slice(from, to);
  return { ...block, data };
}

/** Lista bez pustej pozycji `idx`, a w jej miejscu akapit do dalszego pisania. */
function leaveList(block: Block, idx: number): { blocks: Block[]; paragraphId: string } {
  const count = readItems(block).length;
  const paragraph: Block = { id: newBlockId(), type: "paragraph", data: { html: "" } };
  const blocks: Block[] = idx > 0 ? [listPart(block, 0, idx), paragraph] : [paragraph];
  if (idx + 1 < count) {
    const tail = listPart(block, idx + 1, count);
    if (idx === 0) blocks.push(tail);
    else {
      // Numer startowy należy do pierwszej części.
      const { start: _start, ...data } = tail.data;
      blocks.push({ ...tail, id: newBlockId(), data });
    }
  }
  return { blocks, paragraphId: paragraph.id };
}

type Props = Pick<BlockEditorProps, "block" | "onChange"> &
  Partial<Pick<BlockEditorProps, "onTransform" | "onFocusPrevious" | "onFocusNext">>;

export function ListBlockEdit(props: Props) {
  const { block, onChange } = props;
  const items = readItems(block);
  const ordered = Boolean(block.data.ordered);
  const levels = readLevels(block, items.length);
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  // `nextOrdered` podają tylko Enter i Backspace - zmiana LICZBY pozycji.
  // `itemsOrdered` jest, jak `levels`, tablicą równoległą do `items`: bez
  // przesunięcia razem z pozycjami każda pozycja za kursorem dostawała na
  // stronie typ poprzedniczki (punktowana uwaga stawała się numerowanym
  // krokiem).
  const commit = (nextItems: string[], nextLevels: number[], nextOrdered?: boolean[] | null) => {
    const data: Record<string, typeof block.data.items> = { ...block.data, items: nextItems };
    if (nextLevels.some((l) => l > 1)) data.levels = nextLevels;
    else delete data.levels;
    if (nextOrdered) data.itemsOrdered = nextOrdered;
    onChange({ ...block, data });
  };

  const update = (idx: number, value: string) => {
    const next = [...items];
    next[idx] = value;
    commit(next, levels);
  };

  /** `false`, gdy poziomu nie da się już zmienić. */
  const setLevel = (idx: number, delta: number): boolean => {
    const next = [...levels];
    const max = idx === 0 ? 1 : Math.min(6, (levels[idx - 1] ?? 1) + 1);
    next[idx] = Math.max(1, Math.min(max, (levels[idx] ?? 1) + delta));
    if (next[idx] === levels[idx]) return false;
    commit(items, next);
    return true;
  };

  const moveTo = (idx: number, dir: -1 | 1): boolean => {
    const next = idx + dir;
    if (next < 0) return props.onFocusPrevious?.() ?? false;
    if (next >= items.length) return props.onFocusNext?.() ?? false;
    focusItem(refs.current[next], dir > 0 ? "start" : "end");
    return true;
  };

  const onKeyDown = (idx: number, e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      // Bez zmiany poziomu Tab idzie dalej - inaczej klawiatura utyka w liście.
      if (setLevel(idx, e.shiftKey ? -1 : 1)) e.preventDefault();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const dir = e.key === "ArrowUp" ? -1 : 1;
      if (onEdgeLine(e.currentTarget, dir) && moveTo(idx, dir)) e.preventDefault();
    } else if (e.key === "Enter" && e.shiftKey) {
      // Miękki enter: łamanie wiersza WEWNĄTRZ pozycji listy (parytet z Word/WP)
      // - nie tworzy nowego punktu wypunktowania.
      e.preventDefault();
      document.execCommand("insertLineBreak");
      const el = refs.current[idx];
      if (el) update(idx, el.innerHTML);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isBlank(items[idx])) {
        const { blocks, paragraphId } = leaveList(block, idx);
        props.onTransform?.(blocks, { id: paragraphId, at: "start" });
        return;
      }
      const nextItems = [...items];
      const nextLevels = [...levels];
      const nextOrdered = readItemsOrdered(block, items.length, ordered);
      nextItems.splice(idx, 1, ...splitAtCaret(e.currentTarget));
      nextLevels.splice(idx + 1, 0, levels[idx] ?? 1);
      // Nowa pozycja dziedziczy TYP bieżącej, tak jak dziedziczy jej poziom.
      if (nextOrdered) nextOrdered.splice(idx + 1, 0, nextOrdered[idx]);
      commit(nextItems, nextLevels, nextOrdered);
      setTimeout(() => focusItem(refs.current[idx + 1], "start"), 0);
    } else if (e.key === "Backspace" && isBlank(items[idx]) && items.length > 1) {
      e.preventDefault();
      commit(
        items.filter((_, i) => i !== idx),
        levels.filter((_, i) => i !== idx),
        readItemsOrdered(block, items.length, ordered)?.filter((_, i) => i !== idx),
      );
      setTimeout(() => focusItem(refs.current[Math.max(idx - 1, 0)], "end"), 0);
    }
  };

  const ListTag = ordered ? "ol" : "ul";
  // Numeracja liczona w obrębie poziomu, żeby import wielopoziomowy z Worda
  // zachowywał porządek 1., 1.1., 1.2., 2. …
  const counters: number[] = [];
  const numberFor = (idx: number): number => {
    const level = levels[idx] ?? 1;
    counters.length = level;
    counters[level - 1] = (counters[level - 1] ?? 0) + 1;
    return counters[level - 1];
  };

  return (
    <ListTag
      className={cn(
        "cms-block-list-editor",
        ordered ? "cms-block-list-editor--ordered" : "cms-block-list-editor--unordered",
        alignClass(block),
      )}
    >
      {items.map((it, i) => {
        const level = levels[i] ?? 1;
        const n = ordered ? numberFor(i) : 0;
        return (
          <li
            key={i}
            className="cms-block-list-editor__item"
            style={{ "--cms-list-level": level } as React.CSSProperties}
            data-level={level}
          >
            {ordered ? (
              <span className="cms-list-number" aria-hidden="true">
                <span className="cms-list-number-text">{n}</span>
              </span>
            ) : (
              <span className="cms-list-bullet" aria-hidden="true" />
            )}
            <InlineHtmlEditable
              editableRef={(el) => {
                refs.current[i] = el;
              }}
              value={it}
              placeholder="Pozycja listy…"
              data-field="list-item"
              onChange={(html) => update(i, html)}
              onKeyDown={(e) => onKeyDown(i, e)}
              className="cms-list-content flex-1 bg-transparent border-0 p-0 m-0 text-foreground text-base leading-relaxed"
            />
          </li>
        );
      })}
    </ListTag>
  );
}
