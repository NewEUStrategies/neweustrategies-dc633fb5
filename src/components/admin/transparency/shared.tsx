// Wspólne elementy trzech zakładek panelu przejrzystości: ramka formularza,
// pasek akcji wiersza (publikacja, edycja, usunięcie) i znacznik stanu.
// Mutacje NIE żyją tutaj: każda zakładka woła swoją tabelę literalną nazwą
// (`.from("transparency_...")`), bo tak czyta je bramka kontraktu TS <-> SQL.
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/appDialogs";

export function FormCard({
  title,
  busy,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  busy: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border border-border bg-card p-4"
      aria-label={title}
    >
      <h2 className="font-display text-base">{title}</h2>
      {children}
      <div className="flex gap-2 pt-1">
        <Button type="submit" size="sm" disabled={busy}>
          {t("adminTransparency.common.save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          {t("adminTransparency.common.cancel")}
        </Button>
      </div>
    </form>
  );
}

export function StatusBadge({ published }: { published: boolean }) {
  const { t } = useTranslation();
  return (
    <span
      className={
        "inline-flex rounded-[6px] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
        (published
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "bg-muted text-muted-foreground")
      }
    >
      {published ? t("adminTransparency.common.published") : t("adminTransparency.common.draft")}
    </span>
  );
}

export function RowActions({
  published,
  busy,
  deleteLabel,
  onTogglePublish,
  onEdit,
  onDelete,
}: {
  published: boolean;
  busy: boolean;
  /** Opis wiersza w oknie potwierdzenia usunięcia. */
  deleteLabel: string;
  onTogglePublish: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const confirmDelete = async () => {
    const ok = await confirmDialog({
      title: t("adminTransparency.common.deleteTitle"),
      description: deleteLabel,
      confirmLabel: t("adminTransparency.common.delete"),
      destructive: true,
    });
    if (ok) onDelete();
  };
  const publishLabel = published
    ? t("adminTransparency.common.unpublish")
    : t("adminTransparency.common.publish");
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        aria-label={publishLabel}
        title={publishLabel}
        disabled={busy}
        onClick={onTogglePublish}
      >
        {published ? (
          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        aria-label={t("adminTransparency.common.edit")}
        title={t("adminTransparency.common.edit")}
        disabled={busy}
        onClick={onEdit}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 w-7 p-0"
        aria-label={t("adminTransparency.common.delete")}
        title={t("adminTransparency.common.delete")}
        disabled={busy}
        onClick={() => void confirmDelete()}
      >
        <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
      </Button>
    </div>
  );
}
