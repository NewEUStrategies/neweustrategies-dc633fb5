// Wybór jednej z kilku wartości jako przyciski obok siebie - ta sama kontrolka
// dla trybu, szerokości, wyrównania i układu w obu edytorach.
import type { PanelIcon } from "./types";

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  icon?: PanelIcon;
  /** Dłuższe objaśnienie w dymku. */
  title?: string;
  /** Sama ikona; `label` zostaje nazwą dla czytnika ekranu. */
  iconOnly?: boolean;
}

interface Props<V extends string> {
  /** Nazwa grupy dla czytnika ekranu. */
  label: string;
  value: V | null;
  options: readonly SegmentOption<V>[];
  /** Tylko zmiana: kliknięcie wybranej opcji niczego nie zapisuje. */
  onChange: (value: V) => void;
  /** Dwie kolumny, gdy napisy nie mieszczą się w jednym wierszu. */
  columns?: 2;
}

export function SegmentedControl<V extends string>({
  label,
  value,
  options,
  onChange,
  columns,
}: Props<V>) {
  return (
    <div role="group" aria-label={label} data-columns={columns} className="editor-panel-segments">
      {options.map(({ value: option, label: name, icon: Icon, title, iconOnly }) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          aria-label={iconOnly ? name : undefined}
          title={title ?? (iconOnly ? name : undefined)}
          onClick={() => {
            if (option !== value) onChange(option);
          }}
        >
          {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" /> : null}
          {iconOnly ? null : name}
        </button>
      ))}
    </div>
  );
}
