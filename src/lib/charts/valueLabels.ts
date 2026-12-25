// KIEDY „ETYKIETY WARTOŚCI" SĄ WŁĄCZONE, A RYSUNEK ICH NIE POKAZUJE.
//
// Rodzaj, który etykiet nie rysuje nigdy, ma `KIND_CAPS.valueLabels` = false
// i pole znika z panelu. Tutaj stoją ograniczenia zależne od DANYCH: rysownik
// i oba panele czytają te same reguły, więc panel nie obieca liczb, których na
// stronie nie będzie.
//
// MIEJSCE NA RYSUNKU. Druga połowa pliku rozstrzyga, który z napisów zostaje,
// gdy dla wszystkich nie ma miejsca. Liczbę pominiętą na rysunku niosą dymek
// i tabela danych.
import { scatterModelFromConfig } from "./kinds/scatter";
import type { LabelBox } from "./pointLabels";
import type { Point } from "./smooth";
import type { ChartConfig } from "./types";

/**
 * Powyżej tylu punktów nazwy przy kropkach nie są rysowane: pełny zbiór niosą
 * dymek i tabela. Przy dwunastu obserwacjach średni odstęp na pełnej szerokości
 * to 55 px wobec 34 px krótkiej etykiety. To próg czytelności, nie gwarancja -
 * punkty bywają skupione, więc strony nazw wybiera `placePointLabels`,
 * a nazwa bez wolnego miejsca zostaje w dymku.
 */
export const SCATTER_LABELS_MAX_POINTS = 12;

/** Liczby nad słupkami stoją tylko przy jednej serii - przy kilku robi się ściana liczb. */
export const barsShowValues = (drawnSeries: number): boolean => drawnSeries === 1;

export type ValueLabelsLimit = "severalSeries" | "tooManyPoints";

/** Zdanie dla autora (`chartEditor.*`) do każdego ograniczenia. */
export const VALUE_LABELS_LIMIT_KEYS: Record<ValueLabelsLimit, string> = {
  severalSeries: "chartEditor.valueLabels.severalSeries",
  tooManyPoints: "chartEditor.valueLabels.tooManyPoints",
};

/** Co w tych danych nie pozwala narysować etykiet; `null` = etykiety się rysują. */
export function valueLabelsLimit(config: ChartConfig): ValueLabelsLimit | null {
  if (config.kind === "bar" || config.kind === "bar-horizontal") {
    const drawn = config.series.filter((s) => s.values.some((v) => v !== null)).length;
    return drawn > 1 ? "severalSeries" : null;
  }
  if (config.kind === "scatter") {
    const points = scatterModelFromConfig(config).points.length;
    return points > SCATTER_LABELS_MAX_POINTS ? "tooManyPoints" : null;
  }
  return null;
}

/** Napis z miejscem na rysunku: `y` to linia pisma, `x` - punkt kotwicy. */
export interface PlacedLabel extends LabelBox {
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

export function labelAt(
  text: string,
  x: number,
  y: number,
  anchor: PlacedLabel["anchor"],
  width: number,
  fontSize: number,
): PlacedLabel {
  const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
  const top = y - fontSize * 0.8;
  return { text, x, y, anchor, left, right: left + width, top, bottom: top + fontSize };
}

/** Prześwit w poziomie, przy którym dwie liczby nie czytają się jak jedna, w pikselach. */
const CLEARANCE = 4;

export const isFree = (label: LabelBox, taken: readonly LabelBox[]): boolean =>
  taken.every(
    (t) =>
      label.right + CLEARANCE <= t.left ||
      t.right + CLEARANCE <= label.left ||
      label.bottom <= t.top ||
      t.bottom <= label.top,
  );

/**
 * Napisy, które się mieszczą. Pierwszeństwo mają pierwszy i ostatni (jak na
 * osi kategorii; na mostku to stan początkowy i suma), potem kolejne od lewej.
 */
export function keepLabels<T extends LabelBox>(labels: readonly T[]): T[] {
  const kept: T[] = [];
  for (const label of [...labels.slice(0, 1), ...labels.slice(-1), ...labels]) {
    if (isFree(label, kept)) kept.push(label);
  }
  return labels.filter((label) => kept.includes(label));
}

/**
 * Wysokości nazw przy końcach linii, od górnej: w dół, aż się rozejdą, a od
 * `lowest` z powrotem w górę. Nazwa bez kolizji zostaje przy swojej linii.
 */
export function spreadLabels(ys: readonly number[], gap: number, lowest: number): number[] {
  const out = [...ys];
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + gap);
  let limit = lowest;
  for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i], limit);
    limit = out[i] - gap;
  }
  return out;
}

/** Najwyższy i najniższy piksel łamanej między `from` i `to`; `null`, gdy tam nie biegnie. */
export function lineSpan(
  points: readonly Point[],
  from: number,
  to: number,
): { top: number; bottom: number } | null {
  const ys = points.flatMap(([x1, y1], i) => {
    const [x2, y2] = points[i + 1] ?? [x1, y1];
    const ends = [Math.max(x1, from), Math.min(x2, to)];
    if (ends[0] > ends[1]) return [];
    return ends.map((x) => (x2 > x1 ? y1 + ((y2 - y1) * (x - x1)) / (x2 - x1) : y1));
  });
  return ys.length > 0 ? { top: Math.min(...ys), bottom: Math.max(...ys) } : null;
}

/** Czy łamana biegnie przez napis; zapas mieści grubość linii i jej wygładzenie. */
export function lineHits(points: readonly Point[], label: LabelBox): boolean {
  const span = lineSpan(points, label.left, label.right);
  return span !== null && span.top < label.bottom + 2 && span.bottom > label.top - 2;
}
