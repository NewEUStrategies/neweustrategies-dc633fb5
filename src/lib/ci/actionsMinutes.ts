// RACHUNEK MINUT GITHUB ACTIONS (dane: scripts/ci/actions-minutes.ts).
//
// GitHub zaokrągla każdy job w górę do pełnej minuty i liczy stawkę runnera.
// Job, który nie ruszył (pominięty albo zatrzymany przez budżet), kosztuje zero -
// API pokazuje taki job z czasami, ale bez ani jednego kroku.
//
// Moduł czysty (bez sieci i `process`), składnia wyłącznie wymazywalna.

export interface BilledJob {
  readonly workflow: string;
  readonly event: string;
  readonly name: string;
  readonly labels: readonly string[];
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly steps: number;
}

/** USD za minutę, prywatne repozytorium, cennik GitHuba sprawdzony 2026-12-25. */
export const RATES: Readonly<Record<string, number>> = {
  "ubuntu-slim": 0.002,
  "ubuntu-latest": 0.006,
};
const DEFAULT_RATE = 0.006;
/** Środki w planie Free na miesiąc; 2000 minut to 12 USD po stawce `ubuntu-latest`. */
export const FREE_PLAN_USD = 12;

export function billedMinutes(job: BilledJob): number {
  if (job.steps === 0 || !job.startedAt || !job.completedAt) return 0;
  const ms = Date.parse(job.completedAt) - Date.parse(job.startedAt);
  return ms > 0 ? Math.ceil(ms / 60_000) : 0;
}

export function rateOf(labels: readonly string[]): number {
  const known = labels.find((label) => label in RATES);
  return known === undefined ? DEFAULT_RATE : (RATES[known] ?? DEFAULT_RATE);
}

export interface MinutesRow {
  readonly key: string;
  readonly jobs: number;
  readonly minutes: number;
  readonly usd: number;
}

/** Sumy według klucza, od najdroższego; joby bez minut nie tworzą wiersza. */
export function sumBy(jobs: readonly BilledJob[], keyOf: (job: BilledJob) => string): MinutesRow[] {
  const rows = new Map<string, { jobs: number; minutes: number; usd: number }>();
  for (const job of jobs) {
    const minutes = billedMinutes(job);
    if (minutes === 0) continue;
    const row = rows.get(keyOf(job)) ?? { jobs: 0, minutes: 0, usd: 0 };
    row.jobs += 1;
    row.minutes += minutes;
    row.usd += minutes * rateOf(job.labels);
    rows.set(keyOf(job), row);
  }
  return [...rows]
    .map(([key, row]) => ({ key, ...row }))
    .sort((a, b) => b.usd - a.usd || b.minutes - a.minutes || a.key.localeCompare(b.key));
}

/** Nazwa joba bez wariantu macierzy: `test-shards (3)` -> `test-shards`. */
export function jobFamily(name: string): string {
  return name.replace(/ \([^)]*\)$/, "");
}

/** Dni miesiąca `RRRR-MM` do `today` włącznie; pusta lista = miesiąc w przyszłości. */
export function daysOfMonth(month: string, today: string): string[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error(`miesiąc RRRR-MM, a nie ${month}`);
  const [year, index] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return Array.from(
    { length: last },
    (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
  ).filter((day) => day <= today);
}
