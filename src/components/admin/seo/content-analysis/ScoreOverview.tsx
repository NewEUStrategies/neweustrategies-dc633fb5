// Molekuła: wynik ogólny, pięć wyników cząstkowych i fakty o tekście.
import { useTranslation } from "react-i18next";
import { TrendingUp } from "@/lib/lucide-shim";
import { cn } from "@/lib/utils";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { searchFormat } from "@/components/admin/seo/search-performance/format";
import { useEntered } from "@/components/admin/seo/useEntered";
import { seoGrade, type SeoGrade } from "@/lib/seo/contentStatus";
import { CRITICAL_SCORE_CAP } from "@/lib/seo/contentAnalysis/norms";
import type { ContentAnalysis } from "@/lib/seo/contentAnalysis";

const BAR: Record<SeoGrade, string> = {
  good: "bg-emerald-500",
  warn: "bg-brand",
  poor: "bg-destructive",
};
const RING: Record<SeoGrade, string> = {
  good: "text-emerald-500",
  warn: "text-brand",
  poor: "text-destructive",
};
const TEXT: Record<SeoGrade, string> = {
  good: "text-emerald-700 dark:text-emerald-400",
  warn: "text-brand-ink dark:text-brand",
  poor: "text-destructive",
};

/** Obwód pierścienia liczony w procentach (`pathLength`), więc wynik = długość łuku. */
function ScoreRing({ score, grade }: { score: number; grade: SeoGrade }) {
  const shown = useEntered() ? score : 0;
  return (
    <div className="relative h-24 w-24 shrink-0" aria-hidden="true">
      <svg viewBox="0 0 96 96" className="h-full w-full -rotate-90" fill="none" strokeWidth={7}>
        <circle cx="48" cy="48" r="42" stroke="var(--muted)" />
        <circle
          cx="48"
          cy="48"
          r="42"
          pathLength={100}
          stroke="currentColor"
          strokeLinecap="round"
          strokeDasharray={`${shown} 100`}
          className={cn(
            RING[grade],
            "motion-safe:transition-all duration-700 ease-out",
            shown === 0 && "opacity-0",
          )}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-3xl font-semibold tabular-nums">
        {score}
      </span>
    </div>
  );
}

export function ScoreOverview({
  analysis,
  previous,
}: {
  analysis: ContentAnalysis;
  /** Ostatnia zapisana ocena sprzed dzisiaj. */
  previous: { score: number; date: string } | null;
}) {
  const { t, i18n } = useTranslation();
  const entered = useEntered();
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
    <div className="@container flex flex-col gap-3">
      {/* Według szerokości pojemnika: ten sam wynik stoi w wąskim panelu edytora. */}
      <div className="grid items-center gap-x-8 gap-y-4 @lg:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-4">
          <ScoreRing score={score} grade={grade} />
          <div>
            <div className="flex items-center gap-1">
              <p className="m-0 text-xs text-muted-foreground">
                {t("adminContentAnalysis.ui.score")}
                <span className="sr-only">: {t("adminContentAnalysis.ui.scoreOf", { score })}</span>
              </p>
              <TermHelp
                term={t("adminContentAnalysis.ui.score")}
                text={t("adminContentAnalysis.help.score")}
              />
            </div>
            <p className={cn("m-0 text-sm font-semibold", TEXT[grade])}>
              {t(`adminContentAnalysis.ui.grades.${grade}`)}
            </p>
            {previous && (
              <p className="m-0 mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                {score > previous.score && (
                  <TrendingUp
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                )}
                {t("adminContentAnalysis.ui.scorePrevious", {
                  score: previous.score,
                  date: searchFormat(i18n.language).date(previous.date),
                })}
              </p>
            )}
          </div>
        </div>
        <ul className="m-0 grid list-none gap-1 p-0">
          {analysis.groups.map(({ group, score: value }) => {
            const title = t(`adminContentAnalysis.groups.${group}.title`);
            return (
              <li
                key={group}
                className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-2 text-xs"
              >
                <span className="flex items-center gap-1">
                  <span aria-hidden="true">{title}</span>
                  <TermHelp term={title} text={t(`adminContentAnalysis.groups.${group}.hint`)} />
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  {value !== null && (
                    <span
                      className={cn(
                        "block h-full rounded-full motion-safe:transition-all duration-700 ease-out",
                        BAR[seoGrade(value)],
                      )}
                      style={{ width: entered ? `${Math.max(value, 3)}%` : "0%" }}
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
      <div className="flex items-center gap-1">
        <p className="m-0 text-xs text-muted-foreground">
          {t("adminContentAnalysis.ui.facts", {
            words: facts.words,
            headings: facts.headings,
            images: facts.images,
            internal: facts.internalLinks,
            external: facts.externalLinks,
          })}
        </p>
        <TermHelp
          term={t("adminContentAnalysis.ui.factsTerm")}
          text={t("adminContentAnalysis.help.facts")}
        />
      </div>
    </div>
  );
}
