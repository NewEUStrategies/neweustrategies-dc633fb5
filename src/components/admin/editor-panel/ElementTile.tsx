// Kafelek biblioteki: ikona i nazwa elementu. Ten sam w obu edytorach.
import { cn } from "@/lib/utils";
import type { PanelIcon } from "./types";

interface Props {
  label: string;
  icon: PanelIcon;
  /** Pełna nazwa działania, np. „Wstaw: Nagłówek". */
  actionLabel: string;
  description?: string;
  onPick: () => void;
  onDragStart?: (data: DataTransfer) => void;
  tabIndex?: number;
  onFocus?: () => void;
}

export function ElementTile({
  label,
  icon: Icon,
  actionLabel,
  description,
  onPick,
  onDragStart,
  tabIndex,
  onFocus,
}: Props) {
  return (
    <button
      type="button"
      data-element-tile
      aria-label={actionLabel}
      title={description ?? actionLabel}
      tabIndex={tabIndex}
      onFocus={onFocus}
      onClick={onPick}
      draggable={onDragStart ? true : undefined}
      onDragStart={
        onDragStart
          ? (e) => {
              e.dataTransfer.effectAllowed = "copy";
              e.dataTransfer.setData("text/plain", label);
              onDragStart(e.dataTransfer);
            }
          : undefined
      }
      className={cn(
        "group/tile flex min-h-10 min-w-0 select-none items-center gap-2 rounded-[6px] border border-border bg-background px-2 py-1.5 text-left transition-colors",
        "hover:border-brand hover:bg-brand/10 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        onDragStart && "cursor-grab active:cursor-grabbing",
      )}
    >
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover/tile:text-foreground" />
      <span className="line-clamp-2 min-w-0 text-[12px] font-medium leading-tight [overflow-wrap:anywhere]">
        {label}
      </span>
    </button>
  );
}
