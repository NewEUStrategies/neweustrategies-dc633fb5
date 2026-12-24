// Molekuła: konflikt edycji i odłożone zmiany. Jedno miejsce, które mówi, co
// stało się z tekstem redaktora i daje trzy wyjścia: wczytaj najnowszą wersję,
// nałóż swoje zmiany, skopiuj treść.
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AlertTriangle, Copy, RotateCcw, Trash2 } from "@/lib/lucide-shim";
import { Button } from "@/components/ui/button";
import { conflictDraftGroups, conflictDraftText } from "../lib/conflictDraft";
import type { PostEditorFormApi } from "../hooks";
import type { EditConflictState } from "../hooks/usePostEditorForm";
import "@/lib/i18n-admin-post-panes";

/** Wspólny kontrakt edytora wpisu i strony - baner zna tylko szkic i jego fazę. */
type Props = Pick<
  PostEditorFormApi,
  "canApplyDraft" | "reloadLatest" | "applyDraft" | "discardDraft"
> & {
  conflict: Pick<EditConflictState, "phase" | "draft" | "stored"> | null;
};

export function ConflictDraftBanner({
  conflict,
  canApplyDraft,
  reloadLatest,
  applyDraft,
  discardDraft,
}: Props) {
  const { t, i18n } = useTranslation();
  if (!conflict) return null;
  const { phase, draft, stored } = conflict;
  const blocked = phase === "blocked";
  const parts = conflictDraftGroups(draft)
    .map((group) => t(`adminPostPanes.conflict.group.${group}`))
    .join(", ");
  const text = conflictDraftText(draft, (field, lang) => {
    const name = t(`adminPostPanes.conflict.field.${field}`);
    return lang ? `${name} (${lang.toUpperCase()})` : name;
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("adminPostPanes.conflict.copied"));
    } catch {
      toast.error(t("adminPostPanes.conflict.copyFailed"));
    }
  };

  return (
    <div
      role="alert"
      className="flex flex-wrap items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium">
          {t(
            blocked ? "adminPostPanes.conflict.blockedTitle" : "adminPostPanes.conflict.foundTitle",
            {
              date: new Date(draft.savedAt).toLocaleString(i18n.language),
            },
          )}
        </p>
        <p className="text-muted-foreground">
          {blocked
            ? t(
                stored
                  ? "adminPostPanes.conflict.blockedKept"
                  : "adminPostPanes.conflict.blockedNotKept",
              )
            : t("adminPostPanes.conflict.foundBody", { parts })}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {blocked ? (
          <Button type="button" size="sm" onClick={reloadLatest}>
            <RotateCcw className="mr-1 h-4 w-4" /> {t("adminPostPanes.conflict.loadLatest")}
          </Button>
        ) : (
          <Button type="button" size="sm" onClick={applyDraft} disabled={!canApplyDraft}>
            <RotateCcw className="mr-1 h-4 w-4" /> {t("adminPostPanes.conflict.apply")}
          </Button>
        )}
        {text !== "" && (
          <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
            <Copy className="mr-1 h-4 w-4" /> {t("adminPostPanes.conflict.copy")}
          </Button>
        )}
        {!blocked && (
          <Button type="button" size="sm" variant="ghost" onClick={() => void discardDraft()}>
            <Trash2 className="mr-1 h-4 w-4" /> {t("adminPostPanes.conflict.discard")}
          </Button>
        )}
      </div>
    </div>
  );
}
