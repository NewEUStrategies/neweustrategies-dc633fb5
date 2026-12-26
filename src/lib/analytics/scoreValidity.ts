// Czy ocena treści przewiduje ruch z Google w TYM serwisie. Czyste funkcje.
//
// Wagi reguł są decyzją projektową, a nie prawem przyrody - trzeba je sprawdzić
// na własnych danych. Miarą jest korelacja rang Spearmana: ruch ma rozkład
// z długim ogonem i jedna popularna analiza zniekształciłaby zwykłą korelację.
// Podajemy przedział ufności, bo przy kilkudziesięciu treściach sama liczba
// wygląda pewniej, niż jest.
import type { CheckGroup } from "@/lib/seo/contentAnalysis/types";

/** Poniżej tylu treści przedział obejmuje prawie wszystko i niczego nie rozstrzyga. */
export const VALIDITY_MIN_ITEMS = 20;

export interface Correlation {
  n: number;
  rho: number;
  low: number;
  high: number;
  verdict: "predicts" | "inverse" | "unclear";
}

/** Rangi od 1; równe wartości dostają średnią swoich miejsc. */
function ranks(values: readonly number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const out = new Array<number>(values.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1].value === order[i].value) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[order[k].index] = rank;
    i = j + 1;
  }
  return out;
}

const mean = (values: readonly number[]): number =>
  values.reduce((sum, v) => sum + v, 0) / values.length;

/** Spearman; `null`, gdy jedna ze stron nie ma żadnej zmienności. */
export function spearman(xs: readonly number[], ys: readonly number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;
  const rx = ranks(xs);
  const ry = ranks(ys);
  const mx = mean(rx);
  const my = mean(ry);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < rx.length; i++) {
    cov += (rx[i] - mx) * (ry[i] - my);
    vx += (rx[i] - mx) ** 2;
    vy += (ry[i] - my) ** 2;
  }
  return vx === 0 || vy === 0 ? null : cov / Math.sqrt(vx * vy);
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Przedział 95% na skali Fishera z poprawką Bonetta i Wrighta dla rang. */
export function correlate(xs: readonly number[], ys: readonly number[]): Correlation | null {
  const n = xs.length;
  if (n < VALIDITY_MIN_ITEMS) return null;
  const rho = spearman(xs, ys);
  if (rho === null) return null;
  const z = Math.atanh(Math.max(-0.999, Math.min(0.999, rho)));
  const margin = 1.96 * Math.sqrt((1 + rho ** 2 / 2) / (n - 3));
  const low = Math.tanh(z - margin);
  const high = Math.tanh(z + margin);
  return {
    n,
    rho: round2(rho),
    low: round2(low),
    high: round2(high),
    verdict: low > 0 ? "predicts" : high < 0 ? "inverse" : "unclear",
  };
}

export interface ScoredTraffic {
  score: number;
  groups: Readonly<Record<CheckGroup, number | null>>;
  clicks: number;
}

export interface ScoreValidity {
  /** Ile treści nadaje się do porównania. */
  items: number;
  overall: Correlation | null;
  groups: Record<CheckGroup, Correlation | null>;
}

export function scoreValidity(
  rows: readonly ScoredTraffic[],
  groups: readonly CheckGroup[],
): ScoreValidity {
  const against = (pick: (row: ScoredTraffic) => number | null) => {
    const usable = rows.flatMap((row) => {
      const value = pick(row);
      return value === null ? [] : [{ value, clicks: row.clicks }];
    });
    return correlate(
      usable.map((r) => r.value),
      usable.map((r) => r.clicks),
    );
  };
  return {
    items: rows.length,
    overall: against((row) => row.score),
    groups: Object.fromEntries(
      groups.map((group) => [group, against((row) => row.groups[group])]),
    ) as Record<CheckGroup, Correlation | null>,
  };
}
