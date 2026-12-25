import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import "@/lib/i18n-builder";

export type DeleteKind = "section" | "inner-section" | "column" | "widget" | "widgets";

export function ConfirmDeleteDialog({
  pending,
  onCancel,
  onConfirm,
}: {
  /** `count` = ile widgetów znika przy usuwaniu zbiorczym. */
  pending: { kind: DeleteKind; count?: number } | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  // Okno znika z animacją, gdy `pending` jest już puste - pytanie o sekcję nie
  // może w tym czasie zamienić się w pytanie o widget.
  const [shown, setShown] = useState(pending);
  if (pending && pending !== shown) setShown(pending);
  const LABELS: Record<DeleteKind, { title: string; desc: string }> = {
    section: {
      title: t("builder.confirmDelete.sectionTitle"),
      desc: t("builder.confirmDelete.sectionDesc"),
    },
    "inner-section": {
      title: t("builder.confirmDelete.innerSectionTitle"),
      desc: t("builder.confirmDelete.innerSectionDesc"),
    },
    column: {
      title: t("builder.confirmDelete.columnTitle"),
      desc: t("builder.confirmDelete.columnDesc"),
    },
    widget: {
      title: t("builder.confirmDelete.widgetTitle"),
      desc: t("builder.confirmDelete.widgetDesc"),
    },
    widgets: {
      title: t("builder.confirmDelete.widgetsTitle", { count: shown?.count ?? 0 }),
      desc: t("builder.confirmDelete.widgetsDesc"),
    },
  };
  const open = !!pending;
  const copy = LABELS[shown?.kind ?? "widget"];
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription>{copy.desc}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("builder.common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={onConfirm}
            autoFocus
          >
            {t("builder.common.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
