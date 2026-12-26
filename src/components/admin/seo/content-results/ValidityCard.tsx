// Molekuła: czy wyższa ocena idzie w parze z większym ruchem - osobno dla oceny
// ogólnej i pięciu grup reguł. Kropka to siła związku, kreska to przedział
// ufności: gdy przecina zero, danych jest za mało na wniosek.
import { useTranslation } from "react-i18next";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { ReportSection } from "@/components/admin/seo/search-performance/ReportSection";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  VALIDITY_MIN_ITEMS,
  type Correlation,
  type ScoreValidity,
} from "@/lib/analytics/scoreValidity";
import type { CheckGroup } from "@/lib/seo/contentAnalysis";
import { cn } from "@/lib/utils";

const at = (rho: number): string => `${((rho + 1) / 2) * 100}%`;

const VERDICT: Record<Correlation["verdict"], string> = {
  predicts: "text-emerald-700 dark:text-emerald-400",
  inverse: "text-destructive",
  unclear: "text-muted-foreground",
};

function ValidityRow({ label, value }: { label: string; value: Correlation | null }) {
  const { t, i18n } = useTranslation();
  const number = (n: number) =>
    n.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const details = value
    ? t("adminContentResults.validity.details", {
        rho: number(value.rho),
        low: number(value.low),
        high: number(value.high),
        n: value.n,
      })
    : t("adminContentResults.validity.noVariation");
  return (
    <li className="grid grid-cols-[7rem_1fr] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[8rem_1fr_11rem]">
      <span>{label}</span>
      <Tooltip delayDuration={100}>
        <TooltipTrigger asChild>
          <span className="relative block h-6" aria-hidden="true">
            <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
            <span className="absolute inset-y-0 left-1/2 w-px bg-foreground/30" />
            {value && (
              <>
                <span
                  className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-[var(--chart-1)] opacity-50"
                  style={{ left: at(value.low), right: `calc(100% - ${at(value.high)})` }}
                />
                <span
                  className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--chart-1)] ring-2 ring-card"
                  style={{ left: at(value.rho) }}
                />
              </>
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent>{details}</TooltipContent>
      </Tooltip>
      <span
        className={cn(
          "col-start-2 text-xs sm:col-start-3",
          value ? VERDICT[value.verdict] : "text-muted-foreground",
        )}
      >
        {t(`adminContentResults.validity.verdict.${value?.verdict ?? "none"}`)}
        <span className="sr-only">: {details}</span>
      </span>
    </li>
  );
}

const GROUPS: readonly CheckGroup[] = ["seo", "aeo", "geo", "readability", "trust"];

export function ValidityCard({ validity }: { validity: ScoreValidity }) {
  const { t } = useTranslation();
  const { items, overall, groups } = validity;
  return (
    <ReportSection
      title={t("adminContentResults.validity.title")}
      hint={t("adminContentResults.validity.hint")}
      help={
        <TermHelp
          term={t("adminContentResults.validity.title")}
          text={t("adminContentResults.help.validity")}
          values={GROUPS.map((group) => ({
            name: t(`adminContentResults.groups.${group}`),
            meaning: t(`adminContentResults.help.groups.${group}`),
          }))}
        />
      }
      empty={
        items < VALIDITY_MIN_ITEMS &&
        t("adminContentResults.validity.tooFew", { n: items, min: VALIDITY_MIN_ITEMS })
      }
    >
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        <ValidityRow label={t("adminContentResults.validity.overall")} value={overall} />
        {GROUPS.map((group) => (
          <ValidityRow
            key={group}
            label={t(`adminContentResults.groups.${group}`)}
            value={groups[group]}
          />
        ))}
      </ul>
      <div className="mt-1 grid grid-cols-[7rem_1fr] gap-x-3 text-[11px] text-muted-foreground sm:grid-cols-[8rem_1fr_11rem]">
        <span className="col-start-2 flex justify-between gap-6" aria-hidden="true">
          <span>{t("adminContentResults.validity.axisLow")}</span>
          <span className="text-right">{t("adminContentResults.validity.axisHigh")}</span>
        </span>
      </div>
      <p className="m-0 mt-3 text-xs text-muted-foreground">
        {t("adminContentResults.validity.caveat", { n: items })}
      </p>
    </ReportSection>
  );
}
