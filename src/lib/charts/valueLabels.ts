// KIEDY „ETYKIETY WARTOŚCI" SĄ WŁĄCZONE, A RYSUNEK ICH NIE POKAZUJE.
//
// Rodzaj, który etykiet nie rysuje nigdy, ma `KIND_CAPS.valueLabels` = false
// i pole znika z panelu. Tutaj stoją ograniczenia zależne od DANYCH: rysownik
// i oba panele czytają te same reguły, więc panel nie obieca liczb, których na
// stronie nie będzie.
import { scatterModelFromConfig } from "./kinds/scatter";
import type { ChartConfig } from "./types";

/**
 * Powyżej tylu punktów etykiety bezpośrednie przestają być rysowane.
 *
 * DWANAŚCIE, i liczba jest z geometrii, nie z gustu. Etykieta zajmuje około
 * 34 px, a pole rysunku około 660 px: przy dwunastu
 * obserwacjach średni odstęp to 55 px (etykiety mają zapas), przy dwudziestu
 * spada do 33 px i zaczynają na siebie wchodzić. Kluczowe jest to, że
 * etykiet NIE MOŻNA tu rozsuwać iteracyjnie tak, jak rozsuwa się je przy
 * końcach linii: przy linii sąsiedztwo jest jednowymiarowe, a w chmurze
 * etykieta odsunięta od swojego punktu przestaje wskazywać, do którego
 * z kilku pobliskich punktów należy. Pełny zbiór nazw niesie dymek i tabela.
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
