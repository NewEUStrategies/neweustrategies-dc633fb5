// Lista pozycji w opcjach elementu (pytania, slajdy, osoby…). Pozycja zwinięta
// pokazuje swój tekst, więc w panelu 320 px widać całą listę naraz, a formularz
// dostaje pełną szerokość dopiero dla pozycji, którą redaktor otworzył.
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";

interface Props<T> {
  label: string;
  items: readonly T[];
  onChange: (items: T[]) => void;
  /** Tekst pozycji; pusty = „Pozycja 3". */
  titleOf: (item: T) => string;
  create: () => T;
  max?: number;
  children: (item: T, onItemChange: (next: T) => void, index: number) => ReactNode;
}

export function ItemList<T>({
  label,
  items,
  onChange,
  titleOf,
  create,
  max = Number.POSITIVE_INFINITY,
  children,
}: Props<T>) {
  const { t } = useTranslation();
  const labelId = useId();
  const [openAt, setOpenAt] = useState<number | null>(items.length === 1 ? 0 : null);

  const swap = (from: number, to: number) => {
    const next = [...items];
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
    setOpenAt((at) => (at === from ? to : at === to ? from : at));
  };
  const remove = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
    setOpenAt((at) => (at === null || at === index ? null : at > index ? at - 1 : at));
  };

  return (
    <div role="group" aria-labelledby={labelId} className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span id={labelId} className="text-[12px] font-semibold">
          {label}
        </span>
        <button
          type="button"
          disabled={items.length >= max}
          onClick={() => {
            onChange([...items, create()]);
            setOpenAt(items.length);
          }}
          className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-md border border-border px-2 text-[12px] font-medium hover:border-brand hover:bg-brand/10 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus aria-hidden className="h-3.5 w-3.5" />
          {t("common.add")}
        </button>
      </div>
      {items.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">{t("editorPanel.list.empty")}</p>
      ) : null}
      <ul className="space-y-1">
        {items.map((item, index) => {
          const open = index === openAt;
          const title = titleOf(item).trim() || t("editorPanel.list.item", { n: index + 1 });
          const Chevron = open ? ChevronDown : ChevronRight;
          return (
            <li key={index} className="rounded-md border border-border">
              <div className="flex items-center gap-0.5 pr-1">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenAt(open ? null : index)}
                  className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-md pl-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <Chevron aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate text-[12px]">{title}</span>
                </button>
                <ItemButton
                  label={t("editorPanel.actions.moveUp")}
                  item={title}
                  icon={ArrowUp}
                  disabled={index === 0}
                  onClick={() => swap(index, index - 1)}
                />
                <ItemButton
                  label={t("editorPanel.actions.moveDown")}
                  item={title}
                  icon={ArrowDown}
                  disabled={index === items.length - 1}
                  onClick={() => swap(index, index + 1)}
                />
                <ItemButton
                  label={t("editorPanel.actions.remove")}
                  item={title}
                  icon={Trash2}
                  onClick={() => remove(index)}
                />
              </div>
              {open ? (
                <div className="space-y-3 border-t border-border p-2.5">
                  {children(
                    item,
                    (next) => onChange(items.map((other, i) => (i === index ? next : other))),
                    index,
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ItemButton({
  label,
  item,
  icon: Icon,
  disabled,
  onClick,
}: {
  label: string;
  item: string;
  icon: typeof ArrowUp;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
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
