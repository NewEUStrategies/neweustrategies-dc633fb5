// Pozycja listy szablonów w bibliotece (szablon sekcji, widget globalny, wzorzec
// bloków) i dopisek w pustej grupie.
import type { ReactNode } from "react";
import type { PanelIcon } from "./types";

export function TemplateButton({
  icon: Icon,
  name,
  title,
  description,
  onClick,
  onDragStart,
}: {
  icon?: PanelIcon;
  name: string;
  title?: string;
  description?: string;
  onClick: () => void;
  onDragStart?: (data: DataTransfer) => void;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      draggable={onDragStart ? true : undefined}
      onDragStart={
        onDragStart
          ? (e) => {
              e.dataTransfer.effectAllowed = "copy";
              onDragStart(e.dataTransfer);
            }
          : undefined
      }
      className="flex min-h-9 w-full min-w-0 flex-1 items-center gap-2 rounded-[6px] border border-border bg-background px-2.5 py-1.5 text-left transition-colors hover:border-brand hover:bg-brand/10 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {Icon ? <Icon className="h-4 w-4 shrink-0 text-muted-foreground" /> : null}
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-medium [overflow-wrap:anywhere]">{name}</span>
        {description ? (
          <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="text-[12px] leading-snug text-muted-foreground">{children}</p>;
}
