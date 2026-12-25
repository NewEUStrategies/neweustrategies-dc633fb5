// Lista działań pod przyciskiem: „Więcej działań" w nagłówku opcji
// i „Przekształć w" na pasku bloku.
import { useRef, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ElementAction } from "./types";

interface Props {
  /** Nazwa przycisku, a przy `titled` także nagłówek listy. */
  label: string;
  actions: readonly ElementAction[];
  align?: "start" | "end";
  titled?: boolean;
  /** Działanie samo ustawia fokus (np. w tekście), więc nie wraca on do przycisku. */
  keepFocus?: boolean;
  className?: string;
  /** Zawartość przycisku. */
  children: ReactNode;
}

export function ActionMenu({
  label,
  actions,
  align,
  titled,
  keepFocus,
  className,
  children,
}: Props) {
  const [open, setOpen] = useState(false);
  const picked = useRef(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className={cn("editor-panel-icon-button", className)}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        align={align}
        onCloseAutoFocus={(e) => {
          if (keepFocus && picked.current) e.preventDefault();
          picked.current = false;
        }}
        // Zdarzenia Reacta idą przez portal do przodków w drzewie komponentów:
        // bez tego klik w listę zaznaczałby blok, nad którym stoi pasek.
        onClick={(e) => e.stopPropagation()}
        className="editor-panel w-64 overflow-y-auto p-1"
        style={{ maxHeight: "min(24rem, var(--radix-popover-content-available-height))" }}
      >
        {titled ? (
          <p className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">{label}</p>
        ) : null}
        <ul>
          {actions.map((action) => (
            <li key={action.id}>
              <button
                type="button"
                disabled={action.disabled}
                aria-pressed={action.pressed}
                onClick={() => {
                  picked.current = true;
                  setOpen(false);
                  action.onSelect();
                }}
                className={cn(
                  "flex min-h-8 w-full items-center gap-2 rounded px-2 text-left hover:bg-muted disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  action.danger && "text-destructive",
                )}
              >
                <action.icon className="h-4 w-4 shrink-0" />
                <span className="text-[12px]">{action.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
