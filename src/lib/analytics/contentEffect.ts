// Czy zmiana treści coś dała - porównanie ruchu przed zmianą i po niej na tle
// reszty serwisu. Czyste funkcje bez sieci.
//
// DLACZEGO TŁO. Samo „po poprawce +30%" nic nie mówi, jeśli w tym samym czasie
// cały serwis urósł o 30% (sezon, głośny temat, aktualizacja Google). Efektem
// nazywamy więc różnicę WZGLĘDEM pozostałych stron (metoda różnicy różnic na
// skali logarytmicznej) i dopiero wtedy, gdy przekracza przypadek.
//
// CZEGO TO NIE DOWODZI. Strona nie została do zmiany wylosowana, a w tym samym
// tygodniu mógł dojść link z zewnątrz. Wynik wskazuje, co sprawdzić - nie jest
// eksperymentem.

export interface DayRow {
  /** Dzień w strefie Google (Pacyfik), RRRR-MM-DD. */
  date: string;
  clicks: number;
  impressions: number;
}

/** Zakres wykresu i pomiaru: 16 pełnych tygodni. */
export const EFFECT_DAYS = 112;
/** Google odczytuje zmianę po dniach albo tygodniach - krócej mierzymy samo czekanie. */
export const EFFECT_MIN_DAYS = 14;
const EFFECT_MAX_DAYS = 28;
/** Przy mniejszej liczbie kliknięć o wyniku decyduje przypadek; wtedy liczą się wyświetlenia. */
const CLICKS_ENOUGH = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const ms = (day: string): number => Date.parse(`${day}T00:00:00Z`);
const day = (at: number): string => new Date(at).toISOString().slice(0, 10);

export interface WeekPoint {
  start: string;
  end: string;
  clicks: number;
  impressions: number;
}

/** Tygodnie kończące się w `endDate`; dzień bez wiersza to zero, a nie dziura. */
export function weeklySeries(
  rows: readonly DayRow[],
  endDate: string,
  weeks = EFFECT_DAYS / 7,
): WeekPoint[] {
  const last = ms(endDate);
  const points = Array.from({ length: weeks }, (_, i): WeekPoint => {
    const end = last - (weeks - 1 - i) * 7 * DAY_MS;
    return { start: day(end - 6 * DAY_MS), end: day(end), clicks: 0, impressions: 0 };
  });
  for (const row of rows) {
    const back = Math.floor((last - ms(row.date)) / (7 * DAY_MS));
    const point = points[weeks - 1 - back];
    if (!point) continue;
    point.clicks += row.clicks;
    point.impressions += row.impressions;
  }
  return points;
}

/** Wiersz dziennika `content_changes`: jedna zmieniona część treści jednego dnia. */
export interface ContentChange {
  /** Doba Google (czas Pacyfiku), RRRR-MM-DD. */
  changed_on: string;
  field: string;
}

export interface ChangeDay {
  day: string;
  fields: string[];
}

/** Zmiany z jednej doby to jedna zmiana - Google i tak ich nie rozróżni. */
export function mergeChangesByDay(changes: readonly ContentChange[]): ChangeDay[] {
  const byDay = new Map<string, string[]>();
  for (const { changed_on, field } of changes) {
    const fields = byDay.get(changed_on);
    if (!fields) byDay.set(changed_on, [field]);
    else if (!fields.includes(field)) fields.push(field);
  }
  return [...byDay]
    .map(([day, fields]) => ({ day, fields }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

export type EffectMetric = "clicks" | "impressions";

export type ChangeEffect =
  | { state: "tooEarly"; daysLeft: number }
  | { state: "outOfRange" }
  | {
      state: "measured";
      verdict: "better" | "worse" | "unclear";
      metric: EffectMetric;
      /** Dni porównane po każdej stronie zmiany. */
      days: number;
      before: number;
      after: number;
      /** Zmiana strony ponad to, co zrobiła reszta serwisu, w procentach. */
      percent: number;
      /** W oknie pomiaru była kolejna zmiana, więc nie wiadomo, która zadziałała. */
      mixed: boolean;
    };

const sumBetween = (
  rows: readonly DayRow[],
  metric: EffectMetric,
  from: number,
  to: number,
): number =>
  rows.reduce((sum, row) => {
    const at = ms(row.date);
    return at >= from && at <= to ? sum + row[metric] : sum;
  }, 0);

export function changeEffect(
  changeDay: string,
  data: { page: readonly DayRow[]; site: readonly DayRow[] },
  endDate: string,
  otherDays: readonly string[] = [],
): ChangeEffect {
  const at = ms(changeDay);
  const last = ms(endDate);
  const first = last - (EFFECT_DAYS - 1) * DAY_MS;
  const after = Math.round((last - at) / DAY_MS);
  const before = Math.round((at - first) / DAY_MS);
  if (before < EFFECT_MIN_DAYS) return { state: "outOfRange" };
  if (after < EFFECT_MIN_DAYS) return { state: "tooEarly", daysLeft: EFFECT_MIN_DAYS - after };
  // Pełne tygodnie po obu stronach; dzień samej zmiany nie należy do żadnej.
  const days = Math.floor(Math.min(before, after, EFFECT_MAX_DAYS) / 7) * 7;
  const beforeRange = [at - days * DAY_MS, at - DAY_MS] as const;
  const afterRange = [at + DAY_MS, at + days * DAY_MS] as const;

  const clicks =
    sumBetween(data.page, "clicks", ...beforeRange) +
    sumBetween(data.page, "clicks", ...afterRange);
  const metric: EffectMetric = clicks >= CLICKS_ENOUGH ? "clicks" : "impressions";
  const pageBefore = sumBetween(data.page, metric, ...beforeRange);
  const pageAfter = sumBetween(data.page, metric, ...afterRange);
  const restBefore = Math.max(0, sumBetween(data.site, metric, ...beforeRange) - pageBefore);
  const restAfter = Math.max(0, sumBetween(data.site, metric, ...afterRange) - pageAfter);

  const cells = [pageAfter, pageBefore, restAfter, restBefore].map((n) => n + 0.5);
  const [a1, a0, r1, r0] = cells;
  const log = Math.log(a1 / a0) - Math.log(r1 / r0);
  const spread = Math.sqrt(cells.reduce((sum, n) => sum + 1 / n, 0));
  const certain = Math.abs(log) > 1.96 * spread;
  return {
    state: "measured",
    verdict: !certain ? "unclear" : log > 0 ? "better" : "worse",
    metric,
    days,
    before: pageBefore,
    after: pageAfter,
    percent: Math.round((Math.exp(log) - 1) * 100),
    mixed: otherDays.some((other) => {
      const o = ms(other);
      return other !== changeDay && o >= beforeRange[0] && o <= afterRange[1];
    }),
  };
}
