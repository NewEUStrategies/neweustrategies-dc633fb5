// DANE PRZYKŁADOWE NOWEGO WYKRESU I NOWEJ MAPY - jedno źródło dla obu
// edytorów i dla ostrzeżenia, że liczby nadal są przykładem.
//
// Nowy wykres startuje z danymi, żeby autor od razu widział jego kształt. Czy
// to wciąż przykład, rozstrzyga PORÓWNANIE danych, a nie zapisany znacznik:
// wystarczy zmienić jedną liczbę i ostrzeżenie znika, a stare wpisy nie
// wymagają żadnej migracji.
import type { ChartSeries, MapDatum } from "./types";

type SampleSeries = Pick<ChartSeries, "name" | "values">;
interface ChartData {
  categories: readonly string[];
  series: readonly SampleSeries[];
}

export const SAMPLE_CHART: ChartData = {
  categories: ["2021", "2022", "2023", "2024"],
  series: [
    { name: "Seria A", values: [12, 19, 14, 24] },
    { name: "Seria B", values: [8, 11, 13, 17] },
  ],
};

export const SAMPLE_MAP: readonly MapDatum[] = [
  { id: "PL", value: 38 },
  { id: "DE", value: 84 },
  { id: "FR", value: 68 },
  { id: "IT", value: 59 },
  { id: "ES", value: 48 },
  { id: "UA", value: 37 },
];

/** Przykład w formacie pola danych widgetu: nagłówek serii, potem wiersz na kategorię. */
export const SAMPLE_CHART_TEXT = [
  ["", ...SAMPLE_CHART.series.map((s) => s.name)],
  ...SAMPLE_CHART.categories.map((name, i) => [
    name,
    ...SAMPLE_CHART.series.map((s) => s.values[i]),
  ]),
]
  .map((row) => row.join("; "))
  .join("\n");

export const SAMPLE_MAP_TEXT = SAMPLE_MAP.map(({ id, value }) => `${id}; ${value}`).join("\n");

/** Zdanie pokazywane autorowi, dopóki dane są przykładem. */
export const SAMPLE_DATA_KEY = "chartEditor.sampleData";

const same = <T>(a: readonly T[], b: readonly T[], eq: (x: T, y: T) => boolean): boolean =>
  a.length === b.length && a.every((x, i) => eq(x, b[i]));

export const isSampleChart = ({ categories, series }: ChartData): boolean =>
  same(categories, SAMPLE_CHART.categories, Object.is) &&
  same(
    series,
    SAMPLE_CHART.series,
    (a, b) => a.name === b.name && same(a.values, b.values, Object.is),
  );

export const isSampleMap = (values: readonly MapDatum[]): boolean =>
  same(values, SAMPLE_MAP, (a, b) => a.id === b.id && a.value === b.value);
