// Molekuła: wynik ogólny, pięć wyników cząstkowych i fakty o tekście.
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { seoGrade, type SeoGrade } from "@/lib/seo/contentStatus";
import { CRITICAL_SCORE_CAP } from "@/lib/seo/contentAnalysis/norms";
import type { ContentAnalysis } from "@/lib/seo/contentAnalysis";

const BAR: Record<SeoGrade, string> = {
  good: "bg-emerald-500",
  warn: "bg-brand",
  poor: "bg-destructive",
};
const TEXT: Record<SeoGrade, string> = {
  good: "text-emerald-600 dark:text-emerald-400",
  warn: "text-brand-ink dark:text-brand",
  poor: "text-destructive",
};

export function ScoreOverview({ analysis }: { analysis: ContentAnalysis }) {
  const { t } = useTranslation();
  const { score, facts } = analysis;
  if (score === null) {
    return (
      <div className="rounded-[6px] border border-dashed border-border p-4">
        <p className="m-0 text-sm font-medium">{t("adminContentAnalysis.ui.noScore")}</p>
        <p className="m-0 mt-1 text-xs text-muted-foreground">
          {t("adminContentAnalysis.ui.noScoreHint")}
        </p>
      </div>
    );
  }
  const grade = seoGrade(score);
  const capped = analysis.checks.some((c) => c.critical);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid items-center gap-x-6 gap-y-4 sm:grid-cols-[auto_1fr]">
        <div>
          <p className="m-0 text-xs text-muted-foreground">{t("adminContentAnalysis.ui.score")}</p>
          <p className={cn("m-0 text-4xl font-semibold tabular-nums", TEXT[grade])}>
            <span aria-hidden="true">{score}</span>
            <span className="sr-only">{t("adminContentAnalysis.ui.scoreOf", { score })}</span>
          </p>
          <p className="m-0 text-xs font-medium">{t(`adminContentAnalysis.ui.grades.${grade}`)}</p>
        </div>
        <ul className="m-0 grid list-none gap-2 p-0">
          {analysis.groups.map(({ group, score: value }) => {
            const title = t(`adminContentAnalysis.groups.${group}.title`);
            return (
              <li
                key={group}
                className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-xs"
                title={t(`adminContentAnalysis.groups.${group}.hint`)}
              >
                <span aria-hidden="true">{title}</span>
                <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  {value !== null && (
                    <span
                      className={cn("block h-full rounded-full", BAR[seoGrade(value)])}
                      style={{ width: `${Math.max(value, 3)}%` }}
                    />
                  )}
                </span>
                <span className="text-right tabular-nums" aria-hidden="true">
                  {value ?? "-"}
                </span>
                <span className="sr-only">
                  {value === null
                    ? `${title}: ${t("adminContentAnalysis.ui.groupEmpty")}`
                    : t("adminContentAnalysis.ui.groupScore", { group: title, score: value })}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {capped && (
        <p className="m-0 text-xs font-medium text-destructive">
          {t("adminContentAnalysis.ui.critical", { cap: CRITICAL_SCORE_CAP })}
        </p>
      )}
      <p className="m-0 text-xs text-muted-foreground">
        {t("adminContentAnalysis.ui.facts", {
          words: facts.words,
          headings: facts.headings,
          images: facts.images,
          internal: facts.internalLinks,
          external: facts.externalLinks,
        })}
      </p>
    </div>
  );
}
