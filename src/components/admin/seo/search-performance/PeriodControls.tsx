// Molekuła: okres, punkt odniesienia i rynek raportu z Google.
import { useTranslation } from "react-i18next";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MARKETS,
  PERIOD_DAYS,
  type CompareMode,
  type Comparison,
  type DateRange,
} from "@/lib/analytics/gscPerformance";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";
import { searchFormat, type PeriodChoice } from "./format";

const COMPARE_MODES: readonly CompareMode[] = ["previous", "year"];

function Choice<T extends string>({
  label,
  value,
  options,
  textOf,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  textOf: (option: T) => string;
  onChange: (next: T) => void;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(options.find((option) => option === v) ?? value)}
    >
      <SelectTrigger className="w-full sm:w-48" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {textOf(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PeriodControls({
  value,
  onChange,
  periods,
}: {
  value: PeriodChoice;
  onChange: (next: PeriodChoice) => void;
  /** Daty z odpowiedzi serwera - ekran pokazuje to, co naprawdę porównano. */
  periods?: Comparison<DateRange>;
}) {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const { date } = searchFormat(i18n.language);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Choice
        label={t("adminSearchPerformance.period")}
        value={String(value.days)}
        options={PERIOD_DAYS.map(String)}
        textOf={(days) => t(`adminSearchPerformance.days.${days}`)}
        onChange={(v) =>
          onChange({ ...value, days: PERIOD_DAYS.find((d) => String(d) === v) ?? value.days })
        }
      />
      <Choice
        label={t("adminSearchPerformance.compare")}
        value={value.compare}
        options={COMPARE_MODES}
        textOf={(mode) => t(`adminSearchPerformance.compareWith.${mode}`)}
        onChange={(compare) => onChange({ ...value, compare })}
      />
      <Choice
        label={t("adminSearchPerformance.market")}
        value={value.market}
        options={MARKETS}
        textOf={(market) => t(`adminSearchPerformance.markets.${market}`)}
        onChange={(market) => onChange({ ...value, market })}
      />
      <div className="flex items-center gap-1">
        {periods && (
          <p className="m-0 text-xs text-muted-foreground">
            {t("adminSearchPerformance.range", {
              from: date(periods.current.startDate),
              to: date(periods.current.endDate),
              prevFrom: date(periods.previous.startDate),
              prevTo: date(periods.previous.endDate),
            })}
          </p>
        )}
        <TermHelp
          term={t("adminSearchPerformance.controls")}
          text={t("adminSearchPerformance.help.controls")}
          values={(["period", "compare", "market"] as const).map((name) => ({
            name: t(`adminSearchPerformance.${name}`),
            meaning: t(`adminSearchPerformance.help.${name}`),
          }))}
        />
      </div>
    </div>
  );
}
