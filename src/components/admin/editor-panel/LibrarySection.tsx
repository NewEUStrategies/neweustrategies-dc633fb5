// Zwijana sekcja biblioteki z przyklejonym nagłówkiem - kategoria elementów,
// lista szablonów albo widgetów globalnych.
import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { PanelIcon } from "./types";

interface Props {
  title: string;
  icon?: PanelIcon;
  count?: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function LibrarySection({ title, icon: Icon, count, open, onToggle, children }: Props) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="sticky top-0 z-10 flex h-9 w-full items-center gap-1.5 bg-card px-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <Chevron className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : null}
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">{title}</span>
        {count === undefined ? null : (
          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{count}</span>
        )}
      </button>
      {open ? <div className="space-y-2 px-3 pb-3 pt-0.5">{children}</div> : null}
    </section>
  );
}
