// Atom: framed item with title + remove button. Used inside list editors.
import { useId } from "react";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

export function ItemFrame({
  title,
  onRemove,
  children,
}: {
  title: string;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <div className="space-y-2 rounded-md border border-border bg-background p-2">
      <div className="flex items-center justify-between">
        <span id={titleId} className="text-[12px] font-medium text-muted-foreground">
          {title}
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("builder.common.delete")}
          aria-describedby={titleId}
          title={t("builder.common.delete")}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Trash2 aria-hidden className="h-3.5 w-3.5" />
        </button>
      </div>
      {children}
    </div>
  );
}
