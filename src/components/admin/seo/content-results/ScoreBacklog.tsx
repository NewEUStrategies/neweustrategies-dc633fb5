// Molekuła: ile treści czeka na ocenę i przycisk, który je ocenia.
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { PendingScore, ScoreBatch } from "./useScoreBatch";

export function ScoreBacklog({
  pending,
  batch,
}: {
  pending: readonly PendingScore[];
  batch: ScoreBatch;
}) {
  const { t } = useTranslation();
  const { progress, failed } = batch;
  if (!progress && pending.length === 0) return null;
  const percent = progress ? Math.round((progress.done / Math.max(1, progress.total)) * 100) : 0;
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[6px] border border-brand/40 bg-brand/5 px-4 py-3"
      aria-live="polite"
    >
      <div className="min-w-0 flex-1 basis-72">
        <p className="m-0 text-sm font-medium">
          {progress
            ? t("adminContentResults.backlog.running", progress)
            : t("adminContentResults.backlog.title", { n: pending.length })}
        </p>
        {progress ? (
          <div
            role="progressbar"
            aria-label={t("adminContentResults.backlog.progress")}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="block h-full rounded-full bg-brand motion-safe:transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        ) : (
          <p className="m-0 mt-0.5 text-xs text-muted-foreground">
            {t(failed ? "adminContentResults.backlog.failed" : "adminContentResults.backlog.hint")}
          </p>
        )}
      </div>
      {progress ? (
        <Button type="button" variant="outline" onClick={batch.stop}>
          {t("adminContentResults.backlog.stop")}
        </Button>
      ) : (
        <Button type="button" onClick={() => batch.run(pending)}>
          {t(failed ? "common.retry" : "adminContentResults.backlog.run")}
        </Button>
      )}
    </div>
  );
}
