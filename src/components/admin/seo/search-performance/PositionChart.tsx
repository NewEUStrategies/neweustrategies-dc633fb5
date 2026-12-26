// Molekuła: pozycja w Google tydzień po tygodniu. Pierwsze miejsce jest na górze,
// tydzień bez wyświetleń przerywa linię, a te same liczby stoją w tabeli.
import { useTranslation } from "react-i18next";
import { ExpandableNote } from "@/components/admin/seo/atoms/Expandable";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FIRST_PAGE, type PositionWeek } from "@/lib/analytics/positionHistory";
import { searchFormat } from "./format";

const HEIGHT = 100;
/** Miejsce na grubość linii i kropki przy pierwszej oraz ostatniej pozycji. */
const PADDING = 6;

export function PositionChart({ weeks }: { weeks: readonly PositionWeek[] }) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const positions = weeks.flatMap(({ position }) => (position === null ? [] : [position]));
  const worst = Math.max(FIRST_PAGE + 2, ...positions);
  const y = (position: number) => PADDING + ((position - 1) / (worst - 1)) * (HEIGHT - 2 * PADDING);
  const x = (index: number) => ((index + 0.5) / weeks.length) * 100;
  const line = weeks
    .map(({ position }, i) => {
      if (position === null) return "";
      const joined = i > 0 && weeks[i - 1].position !== null;
      return `${joined ? "L" : "M"}${x(i).toFixed(2)} ${y(position).toFixed(2)}`;
    })
    .join("");
  /** Tydzień bez sąsiadów nie ma linii - pokazuje go kropka. */
  const alone = (i: number) =>
    (weeks[i - 1]?.position ?? null) === null && (weeks[i + 1]?.position ?? null) === null;
  const range = (week: PositionWeek) => `${format.date(week.start)} - ${format.date(week.end)}`;
  const name = t("adminSearchPerformance.metrics.position");
  return (
    <figure className="m-0">
      <div className="relative ml-6 h-36" aria-hidden="true">
        {[1, FIRST_PAGE].map((position) => (
          <span
            key={position}
            className="absolute -left-6 w-4 -translate-y-1/2 text-right text-[11px] leading-none text-muted-foreground tabular-nums"
            style={{ top: `${y(position)}%` }}
          >
            {position}
          </span>
        ))}
        <svg
          className="absolute inset-0 h-full w-full overflow-visible"
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
        >
          <line
            x1={0}
            x2={100}
            y1={y(FIRST_PAGE)}
            y2={y(FIRST_PAGE)}
            className="stroke-border"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={line}
            fill="none"
            stroke="var(--chart-1)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="absolute inset-0 flex">
          {weeks.map((week, i) => (
            <Tooltip key={week.start} delayDuration={100}>
              <TooltipTrigger asChild>
                <div className="group/week relative h-full flex-1">
                  {week.position !== null && (
                    <span
                      className={`absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--chart-1)] ring-2 ring-card group-hover/week:opacity-100 ${alone(i) ? "" : "opacity-0"}`}
                      style={{ top: `${y(week.position)}%` }}
                    />
                  )}
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <span className="block font-semibold tabular-nums">
                  {name}: {format.position(week.position)}
                </span>
                <span className="block text-muted-foreground tabular-nums">
                  {t("adminSearchPerformance.metrics.impressions")}:{" "}
                  {format.count(week.impressions)}
                </span>
                <span className="block text-muted-foreground">{range(week)}</span>
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
      </div>
      <div
        className="ml-6 mt-1 flex justify-between text-[11px] text-muted-foreground"
        aria-hidden="true"
      >
        <span>{format.date(weeks[0].start)}</span>
        <span>{format.date(weeks[weeks.length - 1].end)}</span>
      </div>
      <ExpandableNote label={t("adminSearchPerformance.weekly.table")}>
        <div className="max-h-72 overflow-auto">
          <table className="w-full">
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <th scope="col" className="py-1.5 text-left font-medium">
                  {t("adminSearchPerformance.weekly.week")}
                </th>
                {(["position", "impressions", "clicks"] as const).map((column) => (
                  <th key={column} scope="col" className="py-1.5 pl-3 text-right font-medium">
                    {t(`adminSearchPerformance.metrics.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks
                .filter(({ impressions }) => impressions > 0)
                .reverse()
                .map((week) => (
                  <tr key={week.start} className="border-b border-border last:border-0">
                    <th scope="row" className="py-1.5 text-left font-normal">
                      {range(week)}
                    </th>
                    <td className="py-1.5 pl-3 text-right tabular-nums">
                      {format.position(week.position)}
                    </td>
                    <td className="py-1.5 pl-3 text-right tabular-nums">
                      {format.count(week.impressions)}
                    </td>
                    <td className="py-1.5 pl-3 text-right tabular-nums">
                      {format.count(week.clicks)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </ExpandableNote>
    </figure>
  );
}
