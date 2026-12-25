/**
 * TimeRangeFilter - BI-style time window control used across analytics
 * dashboards. Presets (24h / 7d / 30d / 90d) plus a custom range picker
 * that emits ISO `sinceIso` / `untilIso` for backend server functions.
 *
 * Design goals:
 *  - Zero coupling to a specific dashboard; consumers pass an initial value
 *    and receive a stable callback.
 *  - Semantic tokens only; no hardcoded colors.
 *  - Fully keyboard accessible via shadcn primitives.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-analytics";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { pl, enGB } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toLocalIsoDate } from "@/lib/analytics/semantic/window";
import { cn } from "@/lib/utils";

export type TimeRangePresetId = "24h" | "7d" | "30d" | "90d" | "custom";

export interface TimeRangeValue {
  presetId: TimeRangePresetId;
  /** ISO string, inclusive lower bound. */
  sinceIso: string;
  /** ISO string, inclusive upper bound. */
  untilIso: string;
  /** Rounded days span, for labels/display. */
  days: number;
  /**
   * Tylko `custom`: wybrane DNI kalendarza (`YYYY-MM-DD`, z lokalnych
   * komponentów daty, po uporządkowaniu granic), włącznie (D13).
   *
   * DLACZEGO OBOK `sinceIso/untilIso`. Instanty niosą lokalną północ, a ta
   * w Warszawie jest dniem WCZEŚNIEJ w UTC - serwer tnący instanty do dni UTC
   * liczył „3-9 VIII” jako „2-9 VIII”. Daty mówią, KTÓRE dni wybrano, więc
   * konsument okna dobowego buduje z nich `resolveCalendarWindow` (i jego
   * granice wysyła do `getSemanticSnapshot`). Instanty zostają dla
   * konsumentów kroczących (bez zmian).
   */
  fromDate?: string;
  toDate?: string;
}

interface PresetSpec {
  id: Exclude<TimeRangePresetId, "custom">;
  labelKey: string;
  hours: number;
}

const PRESETS: PresetSpec[] = [
  { id: "24h", labelKey: "adminAnalytics.timeRange.preset24h", hours: 24 },
  { id: "7d", labelKey: "adminAnalytics.timeRange.preset7d", hours: 24 * 7 },
  { id: "30d", labelKey: "adminAnalytics.timeRange.preset30d", hours: 24 * 30 },
  { id: "90d", labelKey: "adminAnalytics.timeRange.preset90d", hours: 24 * 90 },
];

export function buildPresetRange(id: Exclude<TimeRangePresetId, "custom">): TimeRangeValue {
  const spec = PRESETS.find((p) => p.id === id) ?? PRESETS[1];
  const untilMs = Date.now();
  const sinceMs = untilMs - (spec.hours ?? 24 * 7) * 3_600_000;
  return {
    presetId: id,
    sinceIso: new Date(sinceMs).toISOString(),
    untilIso: new Date(untilMs).toISOString(),
    days: Math.max(1, Math.round((untilMs - sinceMs) / 86_400_000)),
  };
}

function buildCustomRange(from: Date, to: Date): TimeRangeValue {
  // GRANICE IDĄ W KOLEJNOŚCI ROSNĄCEJ, niezależnie od tego, co podał wołający.
  // Kalendarz sam okna na wspak nie wyprodukuje (`addToRange` porządkuje
  // granice), ale `value` przychodzi też z adresu URL, z zapisanego filtra
  // i wprost z pulpitu - a okno z `sinceIso` późniejszym niż `untilIso` zwraca
  // pustkę w każdym zapytaniu i kłamie o swojej długości w etykiecie. Zamiana
  // miejscami jest tu jedyną barierą, jaka może stanąć.
  const [wczesniej, pozniej] = from.getTime() <= to.getTime() ? [from, to] : [to, from];
  // Normalize to start-of-day / end-of-day so a full day is included.
  const sinceMs = new Date(
    wczesniej.getFullYear(),
    wczesniej.getMonth(),
    wczesniej.getDate(),
    0,
    0,
    0,
    0,
  ).getTime();
  const untilMs = new Date(
    pozniej.getFullYear(),
    pozniej.getMonth(),
    pozniej.getDate(),
    23,
    59,
    59,
    999,
  ).getTime();
  return {
    presetId: "custom",
    sinceIso: new Date(sinceMs).toISOString(),
    untilIso: new Date(untilMs).toISOString(),
    days: Math.max(1, Math.ceil((untilMs - sinceMs) / 86_400_000)),
    fromDate: toLocalIsoDate(wczesniej),
    toDate: toLocalIsoDate(pozniej),
  };
}

interface TimeRangeFilterProps {
  value: TimeRangeValue;
  onChange: (next: TimeRangeValue) => void;
  className?: string;
}

export function TimeRangeFilter({ value, onChange, className }: TimeRangeFilterProps) {
  const { t, i18n } = useTranslation();
  const dfLocale = i18n.language?.toLowerCase().startsWith("en") ? enGB : pl;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(() =>
    value.presetId === "custom"
      ? { from: new Date(value.sinceIso), to: new Date(value.untilIso) }
      : undefined,
  );

  const label = useMemo(() => {
    if (value.presetId !== "custom") {
      const preset = PRESETS.find((p) => p.id === value.presetId);
      return preset ? t(preset.labelKey) : value.presetId;
    }
    const from = new Date(value.sinceIso);
    const to = new Date(value.untilIso);
    return `${format(from, "d MMM", { locale: dfLocale })} - ${format(to, "d MMM yyyy", { locale: dfLocale })}`;
  }, [value, t, dfLocale]);

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      <div className="inline-flex rounded-[6px] border border-border bg-background p-0.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(buildPresetRange(p.id))}
            className={cn(
              "px-2.5 h-7 text-xs font-medium rounded-md transition-colors",
              value.presetId === p.id
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-muted",
            )}
            aria-pressed={value.presetId === p.id}
          >
            {t(p.labelKey)}
          </button>
        ))}
      </div>

      <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
        <PopoverTrigger asChild>
          <Button
            variant={value.presetId === "custom" ? "default" : "outline"}
            size="sm"
            className="h-7 text-xs gap-1.5"
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            {value.presetId === "custom" ? label : t("adminAnalytics.timeRange.range")}
          </Button>
        </PopoverTrigger>
        {/* Radiksowy `PopoverContent` renderuje `role="dialog"`. Rola okna
            dialogowego bez nazwy jest ogłaszana jako samo „dialog", więc osoba
            niewidząca nie wie, że wylądowała w wyborze zakresu dat, a nie
            w menu. */}
        <PopoverContent
          align="end"
          className="w-auto p-0 pointer-events-auto"
          aria-label={t("adminAnalytics.timeRange.calendarDialog")}
        >
          <Calendar
            mode="range"
            numberOfMonths={2}
            selected={draft}
            onSelect={setDraft}
            defaultMonth={draft?.from ?? new Date(value.sinceIso)}
            locale={dfLocale}
            className="p-3 pointer-events-auto"
          />
          <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
            <span className="text-xs text-muted-foreground">
              {draft?.from && draft?.to
                ? `${format(draft.from, "d MMM yyyy", { locale: dfLocale })} - ${format(draft.to, "d MMM yyyy", { locale: dfLocale })}`
                : t("adminAnalytics.timeRange.pickHint")}
            </span>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setDraft(undefined);
                  setPickerOpen(false);
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                size="sm"
                className="h-7 text-xs"
                disabled={!draft?.from || !draft?.to}
                onClick={() => {
                  if (draft?.from && draft?.to) {
                    onChange(buildCustomRange(draft.from, draft.to));
                    setPickerOpen(false);
                  }
                }}
              >
                {t("adminAnalytics.timeRange.apply")}
              </Button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
