// Wiersze zakładki „Szablony": pozycja listy z działaniami oraz stany
// „pusto" i „wczytywanie".
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import type { PanelIcon } from "@/components/admin/editor-panel";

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
      className="flex min-h-9 w-full min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-left transition-colors hover:border-brand hover:bg-brand/10 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

/** Działanie na pozycji listy - widoczne zawsze, nie dopiero pod kursorem. */
export function RowButton({
  icon: Icon,
  label,
  name,
  danger = false,
  onClick,
}: {
  icon: PanelIcon;
  label: string;
  name: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={`${label}: ${name}`}
      onClick={onClick}
      className={`editor-panel-icon-button shrink-0 ${
        danger ? "hover:!bg-destructive/10 hover:!text-destructive" : ""
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="text-[12px] leading-snug text-muted-foreground">{children}</p>;
}

export function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="text-[12px] text-muted-foreground">
      {t("builder.widgetLibrary.loading")}
    </p>
  );
}
