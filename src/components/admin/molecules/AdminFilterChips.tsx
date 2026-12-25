// Molekuła: szybki filtr listy - rząd przycisków, jeden wybrany.
//
// Wysokość bierze się z tokenu kontrolek panelu (`Button`), więc filtr stoi
// w jednej osi z polem szukania. Wybór niesie ramka i odcień marki, nie pełne
// pomarańczowe tło - ono jest zarezerwowane dla głównej akcji ekranu.
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type AdminFilterChip<T extends string> = {
  id: T;
  label: string;
  /** Liczba pozycji pod filtrem; brak = filtr jej nie zna. */
  count?: number;
};

export function AdminFilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** Nazwa grupy dla czytnika ekranu, np. „Status linku". */
  label: string;
  options: readonly AdminFilterChip<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Button
            key={option.id}
            type="button"
            variant="outline"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={cn(
              "gap-1.5 leading-none shadow-none",
              active
                ? "border-brand/50 bg-brand/10 text-foreground hover:bg-brand/15"
                : "text-muted-foreground",
            )}
          >
            {option.label}
            {option.count === undefined ? null : (
              <span className="tabular-nums text-muted-foreground">{option.count}</span>
            )}
          </Button>
        );
      })}
    </div>
  );
}
