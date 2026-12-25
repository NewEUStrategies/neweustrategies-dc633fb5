// Lista pozycji w opcjach elementu (pytania, slajdy, osoby…). Pozycja zwinięta
// pokazuje swój tekst, więc w panelu 320 px widać całą listę naraz, a formularz
// dostaje pełną szerokość dopiero dla pozycji, którą redaktor otworzył.
//
// Kolejność zmienia się strzałką albo przeciągnięciem za uchwyt: przestawienie
// trzydziestej osoby na początek samymi strzałkami to dwadzieścia dziewięć kliknięć.
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { mediaRenderUrl } from "@/lib/media/publicUrl";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";

/** Rodzaj pozycji na liście mieszanej (np. wydarzenie albo nagłówek daty). */
export interface ItemKind<T> {
  label: string;
  create: () => T;
}

type ListChange<T> = (items: readonly T[]) => T[];

interface Props<T> {
  label: string;
  hint?: string;
  items: readonly T[];
  /**
   * `change` daje ten sam wynik z dowolnej wersji listy. Bierze go zapis, który
   * może przyjść po zamknięciu panelu (koniec wysyłki obrazu).
   */
  onChange: (items: T[], change: ListChange<T>) => void;
  /** Tekst pozycji; pusty = „Pozycja 3". */
  titleOf: (item: T) => string;
  /** Obraz pozycji - miniatura w zwiniętym wierszu; pusty adres = bez miniatury. */
  imageOf?: (item: T) => string;
  create: (() => T) | readonly ItemKind<T>[];
  /** Kopia pozycji. Bez niej lista nie ma przycisku „Duplikuj". */
  duplicate?: (item: T) => T;
  max?: number;
  /** Funkcja w `onItemChange` dostaje bieżącą treść pozycji, nie tę z renderu. */
  children: (
    item: T,
    onItemChange: (next: T | ((current: T) => T)) => void,
    index: number,
  ) => ReactNode;
}

/** Uchwyt służy myszy i dotykowi; klawiatura i czytnik ekranu mają strzałki. */
const POINTER_ONLY = {
  screenReaderInstructions: { draggable: "" },
  announcements: {
    onDragStart: () => undefined,
    onDragOver: () => undefined,
    onDragEnd: () => undefined,
    onDragCancel: () => undefined,
  },
};

/** Klucze wierszy w kolejności pozycji; `next` = pierwszy wolny. */
interface RowKeys {
  next: number;
  order: number[];
}

export function ItemList<T>({
  label,
  hint,
  items,
  onChange,
  titleOf,
  imageOf,
  create,
  duplicate,
  max = Number.POSITIVE_INFINITY,
  children,
}: Props<T>) {
  const { t } = useTranslation();
  const labelId = useId();

  // Pozycja nie ma w dokumencie identyfikatora, a wiersz musi iść za nią: obraz
  // wysyłany w chwili przestawienia trafia do swojej pozycji, a wysyłany do
  // pozycji, którą w międzyczasie usunięto - nigdzie.
  const [keys] = useState<RowKeys>(() => ({ next: 0, order: [] }));
  keys.order.length = Math.min(keys.order.length, items.length);
  while (keys.order.length < items.length) keys.order.push(keys.next++);
  const [openKey, setOpenKey] = useState(items.length === 1 ? keys.order[0] : null);

  const latest = useRef({ items, onChange });
  useEffect(() => {
    latest.current = { items, onChange };
  });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const full = items.length >= max;

  const update = (change: ListChange<T>) => {
    const next = change(latest.current.items);
    latest.current.items = next;
    latest.current.onChange(next, change);
  };
  const indexOf = (id: string | number) => keys.order.findIndex((key) => rowId(key) === String(id));
  const insert = (at: number, item: T) => {
    const key = keys.next++;
    keys.order.splice(at, 0, key);
    update((list) => [...list.slice(0, at), item, ...list.slice(at)]);
    setOpenKey(key);
  };
  const move = (from: number, to: number) => {
    keys.order = arrayMove(keys.order, from, to);
    update((list) => arrayMove([...list], from, to));
  };
  const remove = (index: number) => {
    keys.order.splice(index, 1);
    update((list) => list.filter((_, i) => i !== index));
  };
  const changeItem = (key: number, next: T | ((current: T) => T)) => {
    const index = keys.order.indexOf(key);
    if (index < 0) return;
    update((list) =>
      list.map((item, i) => {
        if (i !== index) return item;
        return typeof next === "function" ? (next as (current: T) => T)(item) : next;
      }),
    );
  };

  const add = typeof create === "function" ? [{ label: t("common.add"), create }] : create;
  const addButtons = add.map((kind) => (
    <button
      key={kind.label}
      type="button"
      disabled={full}
      onClick={() => insert(items.length, kind.create())}
      className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-[6px] border border-border px-2 text-[12px] font-medium hover:border-brand hover:bg-brand/10 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus aria-hidden className="h-3.5 w-3.5" />
      {kind.label}
    </button>
  ));

  return (
    <div role="group" aria-labelledby={labelId} className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <span id={labelId} className="text-[12px] font-semibold">
            {label}
          </span>
          {items.length > 1 ? (
            <span className="ml-1.5 text-[11px] text-muted-foreground">{items.length}</span>
          ) : null}
        </span>
        <span className="flex flex-wrap gap-1">{addButtons}</span>
      </div>
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
      {items.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">{t("editorPanel.list.empty")}</p>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={POINTER_ONLY}
        onDragEnd={({ active, over }) => {
          if (over && over.id !== active.id) move(indexOf(active.id), indexOf(over.id));
        }}
      >
        <SortableContext items={keys.order.map(rowId)} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1">
            {items.map((item, index) => {
              const key = keys.order[index];
              const title = titleOf(item).trim() || t("editorPanel.list.item", { n: index + 1 });
              return (
                <Row
                  key={key}
                  id={rowId(key)}
                  index={index}
                  last={items.length - 1}
                  title={title}
                  image={imageOf?.(item).trim()}
                  open={key === openKey}
                  onToggle={() => setOpenKey(key === openKey ? null : key)}
                  onMove={move}
                  onDuplicate={duplicate && !full ? () => insert(index + 1, duplicate(item)) : null}
                  onRemove={() => remove(index)}
                >
                  {() => children(item, (next) => changeItem(key, next), index)}
                </Row>
              );
            })}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}

const rowId = (key: number) => `pozycja-${key}`;

interface RowProps {
  id: string;
  index: number;
  last: number;
  title: string;
  image?: string;
  open: boolean;
  onToggle: () => void;
  onMove: (from: number, to: number) => void;
  onDuplicate: (() => void) | null;
  onRemove: () => void;
  children: () => ReactNode;
}

function Row({
  id,
  index,
  last,
  title,
  image,
  open,
  onToggle,
  onMove,
  onDuplicate,
  onRemove,
  children,
}: RowProps) {
  const { t } = useTranslation();
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const Chevron = open ? ChevronDown : ChevronRight;

  // Fokus idzie z wierszem, więc drugie naciśnięcie strzałki przesuwa tę samą
  // pozycję dalej. Na skraju listy strzałka gaśnie i fokus przejmuje pozycja.
  const step = (to: number) => (event: MouseEvent<HTMLButtonElement>) => {
    if (to === 0 || to === last) {
      event.currentTarget.closest("li")?.querySelector("button")?.focus();
    }
    onMove(index, to);
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`rounded-md border border-border bg-background ${isDragging ? "relative z-10 shadow-lg" : ""}`}
    >
      <div className="editor-panel-item-actions flex items-center pr-1">
        {last > 0 ? (
          <span
            {...listeners}
            aria-hidden
            data-item-handle
            title={t("editorPanel.list.drag")}
            className="flex min-h-9 shrink-0 cursor-grab touch-none items-center pl-1 text-muted-foreground active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        ) : null}
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-[6px] pl-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Chevron aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          {image ? (
            <img
              src={mediaRenderUrl(image)}
              alt=""
              loading="lazy"
              className="h-6 w-6 shrink-0 rounded-[4px] border border-border/60 bg-muted object-cover"
            />
          ) : null}
          <span className="truncate text-[12px]" title={title}>
            {title}
          </span>
        </button>
        {last > 0 ? (
          <>
            <ItemButton
              action="moveUp"
              item={title}
              icon={ArrowUp}
              disabled={index === 0}
              onClick={step(index - 1)}
            />
            <ItemButton
              action="moveDown"
              item={title}
              icon={ArrowDown}
              disabled={index === last}
              onClick={step(index + 1)}
            />
          </>
        ) : null}
        {onDuplicate ? (
          <ItemButton action="duplicate" item={title} icon={Copy} onClick={onDuplicate} />
        ) : null}
        <ItemButton action="remove" item={title} icon={Trash2} onClick={onRemove} />
      </div>
      {open ? <div className="space-y-3 border-t border-border p-2.5">{children()}</div> : null}
    </li>
  );
}

function ItemButton({
  action,
  item,
  icon: Icon,
  disabled,
  onClick,
}: {
  action: "moveUp" | "moveDown" | "duplicate" | "remove";
  item: string;
  icon: typeof ArrowUp;
  disabled?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const { t } = useTranslation();
  const label = t(`editorPanel.actions.${action}`);
  return (
    <button
      type="button"
      data-item-action={action}
      aria-label={`${label}: ${item}`}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="editor-panel-icon-button shrink-0"
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}
