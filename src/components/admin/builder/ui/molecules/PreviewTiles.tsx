// Kafelki z podglądem: wybór wariantu albo kształtu, który widać przed kliknięciem.
import type { ReactNode } from "react";
import { PropField } from "../atoms/PropField";

interface Props<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  preview: (value: T) => ReactNode;
  onChange: (value: T) => void;
  columns?: 2 | 3;
}

export function PreviewTiles<T extends string>({
  label,
  value,
  options,
  preview,
  onChange,
  columns = 2,
}: Props<T>) {
  return (
    <PropField label={label}>
      <div
        role="group"
        aria-label={label}
        className={`grid gap-2 ${columns === 3 ? "grid-cols-3" : "grid-cols-2"}`}
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <div
              key={option.value}
              className={`relative flex min-w-0 flex-col overflow-hidden rounded-md ring-1 ${active ? "ring-2 ring-brand" : "ring-border hover:ring-brand/60"}`}
            >
              {/* Podgląd jest rysunkiem: linki i przyciski widgetu nie łapią fokusu. */}
              <div inert className="relative flex-1 overflow-hidden bg-background">
                {preview(option.value)}
              </div>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onChange(option.value)}
                className="w-full border-t border-border bg-background px-2 py-1.5 text-left text-[12px] leading-tight after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
              >
                {option.label}
              </button>
            </div>
          );
        })}
      </div>
    </PropField>
  );
}
