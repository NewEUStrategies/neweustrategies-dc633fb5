// Molekuła: okres, punkt odniesienia i rynek raportu z Google.
import { useTranslation } from "react-i18next";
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
      <Select
        value={String(value.days)}
        onValueChange={(v) =>
          onChange({ ...value, days: PERIOD_DAYS.find((d) => String(d) === v) ?? value.days })
        }
      >
        <SelectTrigger className="w-48" aria-label={t("adminSearchPerformance.period")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIOD_DAYS.map((days) => (
            <SelectItem key={days} value={String(days)}>
              {t(`adminSearchPerformance.days.${days}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={value.compare}
        onValueChange={(v) =>
          onChange({ ...value, compare: COMPARE_MODES.find((m) => m === v) ?? value.compare })
        }
      >
        <SelectTrigger className="w-48" aria-label={t("adminSearchPerformance.compare")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {COMPARE_MODES.map((mode) => (
            <SelectItem key={mode} value={mode}>
              {t(`adminSearchPerformance.compareWith.${mode}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={value.market}
        onValueChange={(v) =>
          onChange({ ...value, market: MARKETS.find((m) => m === v) ?? value.market })
        }
      >
        <SelectTrigger className="w-48" aria-label={t("adminSearchPerformance.market")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MARKETS.map((market) => (
            <SelectItem key={market} value={market}>
              {t(`adminSearchPerformance.markets.${market}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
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
    </div>
  );
}
