import type { PanelIcon } from "@/components/admin/editor-panel/types";
import { cn } from "@/lib/utils";

interface Props {
  label: string;
  icon: PanelIcon;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  danger?: boolean;
}

/** Przycisk na pasku bloku. Wciśnięcie nie zabiera fokusu ani zaznaczenia z tekstu. */
export function ToolbarButton({ label, icon: Icon, onClick, pressed, disabled, danger }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "editor-panel-icon-button",
        pressed && "bg-muted text-foreground",
        danger && "hover:!bg-destructive/10 hover:!text-destructive",
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

export function ToolbarDivider() {
  return <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />;
}
