// AdminCalendar - shadcn Calendar wrapper with a "zoom-out" caption:
// - click on "month year" label -> month grid
// - click again -> year grid
// - pick a year -> back to month grid
// - pick a month -> back to day grid, focused on the chosen month
//
// Used by AdminDatePicker / AdminDateTimePicker so every admin surface shares
// this navigation UX. Keeps react-day-picker for the day grid to preserve
// selection/keyboard behaviour.
//
// Kontrakt wyboru: kalendarz jest `required` - klik w JUŻ wybrany dzień
// POTWIERDZA datę (oddaje ją ponownie), a nie kasuje jej. Kasowanie ma w polu
// własny, jawny przycisk „Wyczyść”. Stan wybrania i „dzisiaj” w siatkach
// miesięcy i lat jest w drzewie dostępności (`aria-pressed`, `aria-current`),
// nie wyłącznie w kolorze tła.
import * as React from "react";
import { format } from "date-fns";
import type { Locale } from "date-fns";
import { ChevronLeft, ChevronRight } from "@/lib/lucide-shim";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";

type Props = {
  selected?: Date;
  /** Wybrany dzień - zawsze data (kalendarz nie odznacza, patrz nagłówek). */
  onSelect: (d: Date) => void;
  locale: Locale;
  className?: string;
};

type View = "day" | "month" | "year";

const YEAR_PAGE_SIZE = 12;

export function AdminCalendar({ selected, onSelect, locale, className }: Props) {
  const [view, setView] = React.useState<View>("day");
  const [month, setMonth] = React.useState<Date>(selected ?? new Date());
  const isEn = (locale.code ?? "").startsWith("en");

  // Synchronizacja po WARTOŚCI, nie po tożsamości: rodzic parsuje napis daty
  // przy każdym renderze, więc ta sama data przychodzi jako nowy obiekt -
  // a to nie może cofać miesiąca, na który redaktor właśnie przewinął.
  const selectedTime = selected?.getTime();
  React.useEffect(() => {
    if (selectedTime !== undefined) setMonth(new Date(selectedTime));
  }, [selectedTime]);

  // Podpis jako STAŁY typ komponentu (nie literał w renderze): nowa funkcja
  // w każdym renderze byłaby dla Reacta nowym typem i montowała podpis od
  // nowa przy każdej zmianie rodzica - przycisk z fokusem gubiłby go.
  const components = React.useMemo(
    () => ({
      MonthCaption: ({ calendarMonth }: { calendarMonth: { date: Date } }) => (
        <div className="flex justify-center pt-1 pb-2">
          <button
            type="button"
            onClick={() => setView("month")}
            className="admin-calendar-caption-btn text-sm font-medium capitalize px-3 py-1 rounded-[6px] hover:bg-[#FA9346] hover:text-foreground transition"
          >
            {format(calendarMonth.date, "LLLL yyyy", { locale })}
          </button>
        </div>
      ),
    }),
    [locale],
  );

  if (view === "day") {
    return (
      <Calendar
        mode="single"
        required
        selected={selected}
        onSelect={onSelect}
        month={month}
        onMonthChange={setMonth}
        autoFocus
        locale={locale}
        className={cn("pointer-events-auto", className)}
        components={components}
      />
    );
  }

  if (view === "month") {
    const monthNames = Array.from({ length: 12 }, (_, i) =>
      format(new Date(month.getFullYear(), i, 1), "LLL", { locale }),
    );
    const currentMonth = new Date().getMonth();
    const currentYear = new Date().getFullYear();
    return (
      <div className={cn("p-3 w-[252px]", className)}>
        <div className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={() => setMonth(new Date(month.getFullYear() - 1, month.getMonth(), 1))}
            className="h-7 w-7 rounded-[6px] hover:bg-[#FA9346] hover:text-foreground inline-flex items-center justify-center transition"
            aria-label={isEn ? "Previous year" : "Poprzedni rok"}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setView("year")}
            className="text-sm font-semibold px-3 py-1 rounded-[6px] hover:bg-[#FA9346] hover:text-foreground transition"
          >
            {month.getFullYear()}
          </button>
          <button
            type="button"
            onClick={() => setMonth(new Date(month.getFullYear() + 1, month.getMonth(), 1))}
            className="h-7 w-7 rounded-[6px] hover:bg-[#FA9346] hover:text-foreground inline-flex items-center justify-center transition"
            aria-label={isEn ? "Next year" : "Następny rok"}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {monthNames.map((name, idx) => {
            const isSelected =
              !!selected &&
              selected.getFullYear() === month.getFullYear() &&
              selected.getMonth() === idx;
            const isToday = currentYear === month.getFullYear() && currentMonth === idx;
            return (
              <button
                key={name}
                type="button"
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                onClick={() => {
                  setMonth(new Date(month.getFullYear(), idx, 1));
                  setView("day");
                }}
                className={cn(
                  "h-9 rounded-[6px] text-xs font-medium capitalize transition",
                  "hover:bg-[#FA9346] hover:text-foreground",
                  isSelected && "bg-primary text-primary-foreground",
                  !isSelected && isToday && "ring-1 ring-border",
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // year view
  const baseYear = Math.floor(month.getFullYear() / YEAR_PAGE_SIZE) * YEAR_PAGE_SIZE;
  const years = Array.from({ length: YEAR_PAGE_SIZE }, (_, i) => baseYear + i);
  const currentYearNow = new Date().getFullYear();
  return (
    <div className={cn("p-3 w-[252px]", className)}>
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={() => setMonth(new Date(baseYear - YEAR_PAGE_SIZE, month.getMonth(), 1))}
          className="h-7 w-7 rounded-[6px] hover:bg-[#FA9346] hover:text-foreground inline-flex items-center justify-center transition"
          aria-label={isEn ? "Previous decade" : "Poprzednia dekada"}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-semibold px-3 py-1">
          {baseYear} – {baseYear + YEAR_PAGE_SIZE - 1}
        </span>
        <button
          type="button"
          onClick={() => setMonth(new Date(baseYear + YEAR_PAGE_SIZE, month.getMonth(), 1))}
          className="h-7 w-7 rounded-[6px] hover:bg-[#FA9346] hover:text-foreground inline-flex items-center justify-center transition"
          aria-label={isEn ? "Next decade" : "Następna dekada"}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {years.map((y) => {
          const isSelected = !!selected && selected.getFullYear() === y;
          const isCurrent = y === currentYearNow;
          return (
            <button
              key={y}
              type="button"
              aria-pressed={isSelected}
              aria-current={isCurrent ? "date" : undefined}
              onClick={() => {
                setMonth(new Date(y, month.getMonth(), 1));
                setView("month");
              }}
              className={cn(
                "h-9 rounded-[6px] text-xs font-medium transition",
                "hover:bg-[#FA9346] hover:text-foreground",
                isSelected && "bg-primary text-primary-foreground",
                !isSelected && isCurrent && "ring-1 ring-border",
              )}
            >
              {y}
            </button>
          );
        })}
      </div>
    </div>
  );
}
