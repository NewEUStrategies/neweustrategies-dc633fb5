// Organizm: czy poprawki coś dały. Wykres tygodni z oznaczonymi dniami zmian,
// a pod nim werdykt dla każdej zmiany na tle reszty serwisu.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { WeeklyChart } from "@/components/admin/seo/search-performance/WeeklyChart";
import { searchFormat } from "@/components/admin/seo/search-performance/format";
import {
  changeEffect,
  mergeChangesByDay,
  weeklySeries,
  type ChangeEffect,
  type ContentChange,
  type DayRow,
} from "@/lib/analytics/contentEffect";
import { fetchChanges } from "@/lib/seo/contentMeasurements";
import type { ContentKey } from "@/lib/seo/contentScores";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis";
import { useCurrentTenantId } from "@/lib/tenant";
import { cn } from "@/lib/utils";

const CHANGES_SHOWN = 6;

/** Zmiana w drugim języku nie dotyczy adresu, który tu mierzymy. */
const inLanguage = ({ field }: ContentChange, lang: AnalysisLang): boolean =>
  !field.endsWith(lang === "pl" ? "_en" : "_pl");

const VERDICT = {
  better: "text-emerald-700 dark:text-emerald-400",
  worse: "text-destructive",
  unclear: "text-foreground",
} as const;

export function ChangeEffectSection({
  entity,
  lang,
  daily,
  endDate,
}: {
  entity: ContentKey;
  lang: AnalysisLang;
  daily: { page: DayRow[]; site: DayRow[] };
  /** Ostatni pełny dzień danych Google. */
  endDate: string;
}) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const tenantId = useCurrentTenantId() ?? "";
  const weeks = useMemo(() => weeklySeries(daily.page, endDate), [daily.page, endDate]);
  const since = weeks[0].start;
  const log = useQuery({
    queryKey: ["content-changes", tenantId, entity.kind, entity.id, since],
    enabled: Boolean(tenantId),
    staleTime: 60_000,
    queryFn: () => fetchChanges(entity, since),
  });
  const days = useMemo(
    () => mergeChangesByDay((log.data ?? []).filter((change) => inLanguage(change, lang))),
    [log.data, lang],
  );
  const metric = weeks.some((w) => w.clicks > 0) ? "clicks" : "impressions";
  const allDays = days.map((d) => d.day);
  const shown = days.slice(0, CHANGES_SHOWN);

  return (
    <section className="flex flex-col gap-3 rounded-[6px] border border-border p-4">
      <header>
        <div className="flex items-center gap-1">
          <h4 className="m-0 text-sm font-semibold">{t("adminContentAnalysis.effect.title")}</h4>
          <TermHelp
            term={t("adminContentAnalysis.effect.title")}
            text={t("adminContentAnalysis.help.effect")}
          />
        </div>
        <p className="m-0 mt-0.5 text-xs text-muted-foreground">
          {t("adminContentAnalysis.effect.hint")}
        </p>
      </header>
      <WeeklyChart
        weeks={weeks}
        metric={metric}
        marks={shown.map((d, index) => ({ day: d.day, number: index + 1 }))}
      />
      {shown.length > 0 ? (
        <ol className="m-0 list-none divide-y divide-border p-0">
          {shown.map(({ day, fields }, index) => {
            const effect = changeEffect(day, daily, endDate, allDays);
            return (
              <li key={day} className="flex gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                <span
                  className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-foreground px-1 text-[11px] font-semibold leading-none text-background tabular-nums"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="m-0">
                    <span className="font-medium">{format.date(day)}</span>
                    <span className="text-muted-foreground">
                      {": "}
                      {fields
                        .map((f) =>
                          t(`adminContentAnalysis.effect.fields.${f.replace(/_(pl|en)$/, "")}`),
                        )
                        .join(", ")}
                    </span>
                  </p>
                  <EffectText effect={effect} />
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="m-0 text-xs text-muted-foreground">
          {log.isError
            ? t("adminContentAnalysis.effect.loadError")
            : log.data === null
              ? t("adminContentAnalysis.effect.unavailable")
              : log.data && t("adminContentAnalysis.effect.none")}
        </p>
      )}
    </section>
  );
}

function EffectText({ effect }: { effect: ChangeEffect }) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  if (effect.state !== "measured") {
    return (
      <p className="m-0 mt-0.5 text-xs text-muted-foreground">
        {effect.state === "tooEarly"
          ? t("adminContentAnalysis.effect.tooEarly", { days: effect.daysLeft })
          : t("adminContentAnalysis.effect.outOfRange")}
      </p>
    );
  }
  return (
    <>
      <p className={cn("m-0 mt-0.5 text-xs font-medium", VERDICT[effect.verdict])}>
        {t(`adminContentAnalysis.effect.verdicts.${effect.verdict}`, {
          percent: Math.abs(effect.percent),
        })}
      </p>
      <p className="m-0 mt-0.5 text-xs text-muted-foreground tabular-nums">
        {t(`adminSearchPerformance.metrics.${effect.metric}`)}: {format.count(effect.before)} →{" "}
        {format.count(effect.after)}
        {" · "}
        {t("adminContentAnalysis.effect.window", { days: effect.days })}
        {effect.mixed && ` · ${t("adminContentAnalysis.effect.mixed")}`}
      </p>
    </>
  );
}
