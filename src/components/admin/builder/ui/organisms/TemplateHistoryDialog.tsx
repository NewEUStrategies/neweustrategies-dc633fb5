// Dialog showing revision history for a section template.
// Allows: insert a revision as a new section into canvas,
// or restore a revision as the current template content (creates a new revision via DB trigger).
import {
  TEMPLATE_REVISIONS_LIMIT,
  useTemplateRevisions,
  type SectionTemplate,
  type TemplateRevision,
} from "@/lib/builder/templates";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Clock, Undo as RotateCcw, Plus } from "@/lib/lucide-shim";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

interface Props {
  template: SectionTemplate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInsert: (rev: TemplateRevision) => void;
  onRestore: (rev: TemplateRevision) => void;
}

/** Data rewizji; niepoprawny znacznik czasu zostaje surowy zamiast „Invalid Date". */
function fmt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("pl-PL", { dateStyle: "short", timeStyle: "short" });
}

export function TemplateHistoryDialog({
  template,
  open,
  onOpenChange,
  onInsert,
  onRestore,
}: Props) {
  const { t } = useTranslation();
  const { items, loading, error, truncated } = useTemplateRevisions(
    open ? (template?.id ?? null) : null,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="inline-flex items-center gap-2">
            <Clock className="w-4 h-4" />{" "}
            {t("builder.templateHistory.title", { name: template?.name ?? "" })}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {t("builder.templateHistory.description")}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="text-xs text-muted-foreground py-6 text-center">
            {t("builder.templateHistory.loading")}
          </div>
        ) : error ? (
          // Odmowa odczytu to nie „brak rewizji" - redaktor musi wiedzieć,
          // że historii NIE WIDZI, a nie że jej nie ma.
          <div role="alert" className="text-xs text-destructive py-6 text-center">
            {t("builder.templateHistory.error")}
          </div>
        ) : items.length === 0 ? (
          <div className="text-xs text-muted-foreground py-6 text-center">
            {t("builder.templateHistory.empty")}
          </div>
        ) : (
          <ul className="space-y-1.5 max-h-[60vh] overflow-y-auto">
            {items.map((r, idx) => (
              <li
                key={r.id}
                className="flex items-center gap-2 p-2 border border-border rounded text-xs"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">
                    {idx === 0
                      ? t("builder.templateHistory.current")
                      : t("builder.templateHistory.version", { n: items.length - idx })}
                    <span className="text-muted-foreground font-normal"> · {r.name}</span>
                  </div>
                  <div className="text-muted-foreground text-[10px]">{fmt(r.created_at)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onInsert(r)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] hover:bg-muted border border-border"
                  title={t("builder.templateHistory.insertTitle")}
                >
                  <Plus className="w-3 h-3" /> {t("builder.templateHistory.insert")}
                </button>
                {idx !== 0 && (
                  <button
                    type="button"
                    onClick={() => onRestore(r)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] hover:bg-brand hover:text-brand-foreground border border-border"
                    title={t("builder.templateHistory.restoreTitle")}
                  >
                    <RotateCcw className="w-3 h-3" /> {t("builder.templateHistory.restore")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!loading && !error && truncated ? (
          <p className="text-[10px] text-muted-foreground">
            {t("builder.templateHistory.truncated", { n: TEMPLATE_REVISIONS_LIMIT })}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
