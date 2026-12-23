// Działania na pozycjach zakładki „Szablony" i stan „wczytywanie".
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import type { PanelIcon } from "@/components/admin/editor-panel";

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

export function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="text-[12px] text-muted-foreground">
      {t("builder.widgetLibrary.loading")}
    </p>
  );
}
