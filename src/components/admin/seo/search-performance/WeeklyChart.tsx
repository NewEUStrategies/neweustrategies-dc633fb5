// Molekuła: ruch tydzień po tygodniu z oznaczonymi dniami zmian. Jedna seria,
// więc bez legendy; te same liczby stoją w tabeli pod wykresem.
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useEntered } from "@/components/admin/seo/useEntered";
import type { EffectMetric, WeekPoint } from "@/lib/analytics/contentEffect";
import { searchFormat } from "./format";

export interface WeekMark {
  day: string;
  /** Numer z listy zmian pod wykresem. */
  number: number;
}

export function WeeklyChart({
  weeks,
  metric,
  marks,
}: {
  weeks: readonly WeekPoint[];
  metric: EffectMetric;
  marks: readonly WeekMark[];
}) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const entered = useEntered();
  const max = Math.max(1, ...weeks.map((w) => w[metric]));
  const marksIn = (week: WeekPoint) =>
    marks.filter((m) => m.day >= week.start && m.day <= week.end);
  const name = t(`adminSearchPerformance.metrics.${metric}`);
  const range = (week: WeekPoint) => `${format.date(week.start)} - ${format.date(week.end)}`;
  return (
    <figure className="m-0">
      <figcaption className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
        <span>{t("adminSearchPerformance.weekly.title", { metric: name })}</span>
        <span className="tabular-nums">
          {t("adminSearchPerformance.weekly.max", { value: format.count(max) })}
        </span>
      </figcaption>
      <div className="mt-2 flex h-32 gap-0.5 border-b border-border" aria-hidden="true">
        {weeks.map((week) => {
          const here = marksIn(week);
          return (
            <Tooltip key={week.start} delayDuration={100}>
              <TooltipTrigger asChild>
                <div className="group/week relative flex h-full flex-1 flex-col items-center justify-end">
                  {here.length > 0 && (
                    <>
                      <span className="absolute inset-y-0 w-px border-l border-dashed border-foreground/30" />
                      <span className="absolute top-0 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[11px] font-semibold leading-none text-background tabular-nums">
                        {here.map((m) => m.number).join(",")}
                      </span>
                    </>
                  )}
                  <span
                    className="relative w-full max-w-6 rounded-t-[4px] bg-[var(--chart-1)] group-hover/week:opacity-80 motion-safe:transition-all duration-700 ease-out"
                    style={{ height: entered ? `${(week[metric] / max) * 78}%` : "0%" }}
                  />
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <span className="block font-semibold tabular-nums">
                  {name}: {format.count(week[metric])}
                </span>
                <span className="block text-muted-foreground">{range(week)}</span>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      <div
        className="mt-1 flex justify-between text-[11px] text-muted-foreground"
        aria-hidden="true"
      >
        <span>{format.date(weeks[0].start)}</span>
        <span>{format.date(weeks[weeks.length - 1].end)}</span>
      </div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
          {t("adminSearchPerformance.weekly.table")}
        </summary>
        <div className="mt-2 max-h-56 overflow-auto">
          <table className="w-full">
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <th scope="col" className="py-1.5 text-left font-medium">
                  {t("adminSearchPerformance.weekly.week")}
                </th>
                {(["clicks", "impressions"] as const).map((column) => (
                  <th key={column} scope="col" className="py-1.5 pl-3 text-right font-medium">
                    {t(`adminSearchPerformance.metrics.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week.start} className="border-b border-border last:border-0">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    {range(week)}
                  </th>
                  <td className="py-1.5 pl-3 text-right tabular-nums">
                    {format.count(week.clicks)}
                  </td>
                  <td className="py-1.5 pl-3 text-right tabular-nums">
                    {format.count(week.impressions)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
