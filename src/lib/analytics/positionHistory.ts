// Pozycja strony na frazę tydzień po tygodniu, prosto z Search Console. Czyste
// funkcje bez sieci. Niczego nie przechowujemy: Google trzyma 16 miesięcy.
import type { SearchRow } from "./gscPerformance";
import { weeklySeries, type WeekPoint } from "./contentEffect";

/** Rok: tyle wystarczy, żeby porównać ten sam sezon. */
export const HISTORY_WEEKS = 52;
/** Ostatnia pozycja pierwszej strony wyników. */
export const FIRST_PAGE = 10;
/** Pojedynczy tydzień z kilkoma wyświetleniami skacze o kilkanaście miejsc. */
const NOW_WEEKS = 4;

export interface PositionWeek extends WeekPoint {
  /** Średnia ważona wyświetleniami; `null` - Google w tym tygodniu nie pokazał strony. */
  position: number | null;
}

const averageOf = (
  rows: ReadonlyArray<{ impressions: number; position: number | null }>,
): number | null => {
  let shown = 0;
  let sum = 0;
  for (const { impressions, position } of rows) {
    if (position === null) continue;
    shown += impressions;
    sum += impressions * position;
  }
  return shown > 0 ? sum / shown : null;
};

/** `rows` z kluczami [zapytanie, dzień], już tylko dla szukanej frazy. */
export function positionWeeks(rows: readonly SearchRow[], endDate: string): PositionWeek[] {
  const days = rows.map(({ keys, clicks, impressions, position }) => ({
    date: keys[1] ?? "",
    clicks,
    impressions,
    position: position ?? null,
  }));
  return weeklySeries(days, endDate, HISTORY_WEEKS).map((week) => ({
    ...week,
    position: averageOf(days.filter(({ date }) => date >= week.start && date <= week.end)),
  }));
}

export interface PositionSummary {
  /** Ostatnie cztery tygodnie. */
  now: number | null;
  best: { position: number; start: string } | null;
  /** Pierwsze cztery tygodnie okresu, czyli rok temu. */
  yearAgo: number | null;
}

/** Trzy liczby nad wykresem. Bez słowa „wzrost": o zmianie rozstrzyga diagnoza. */
export function positionSummary(weeks: readonly PositionWeek[]): PositionSummary {
  let best: PositionSummary["best"] = null;
  for (const { position, start } of weeks) {
    if (position !== null && (best === null || position < best.position))
      best = { position, start };
  }
  return {
    now: averageOf(weeks.slice(-NOW_WEEKS)),
    best,
    yearAgo: averageOf(weeks.slice(0, NOW_WEEKS)),
  };
}
