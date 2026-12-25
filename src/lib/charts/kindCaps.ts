// ZDOLNOŚCI RODZAJÓW WYKRESU - jedna tabela zamiast zgadywania w każdym
// edytorze i w każdej ramie, co który rodzaj naprawdę rysuje.
//
// PO CO. Przełącznik palety, pola pasma optimum i celu, podpowiedź „Jak
// czytać" i przełączanie serii w legendzie były oferowane każdemu rodzajowi,
// a rysował je tylko rysownik kartezjański. Autor ustawiał pasmo na tarczy,
// zapisywał blok i nie widział nic - bez słowa, dlaczego. Edytory (pola
// widoczne warunkowo), schemat widgetu (`visibleWhen`) i rama wykresu
// (`hasBand`/`hasTarget`, teksty pomocy) czytają TĘ tabelę, więc obietnica
// interfejsu i rysunek nie mogą się rozjechać.
//
// TABELA OPISUJE STAN FAKTYCZNY, NIE PLAN. Flaga przechodzi na `true` w tej
// samej zmianie, w której rysownik zaczyna daną rzecz rysować - bramka
// `__tests__/kindCaps.test.tsx` renderuje każdy rodzaj i sprawdza flagi
// w OBIE strony (flaga `true` bez rysunku i rysunek bez flagi oblewają ją
// tak samo).
import type { ChartKind } from "./types";

/**
 * Do czego należy kolor na rysunku:
 *   * `series` - każda seria ma swój kolor (linie, słupki, grupy rozkładu),
 *   * `category` - kolor ma kategoria, nie seria (wycinki tarczy),
 *   * `single` - rysunek ma jeden kolor (histogram, linia centralna wachlarza),
 *   * `encoded` - kolor koduje WARTOŚĆ albo ZNAK (mapa ciepła, tornado, mostek),
 *     więc wybór koloru przez autora nie ma tu sensu,
 *   * `panels` - jeden kolor na panel (małe panele).
 */
export type ColorTarget = "series" | "category" | "single" | "encoded" | "panels";

export interface KindCaps {
  /** Wybór palety `focus`/`categorical` zmienia rysunek. */
  palette: boolean;
  colorTarget: ColorTarget;
  /** Rysuje pasmo optimum (ze źródłem albo demonstracyjne). */
  band: boolean;
  /** Rysuje linię celu. */
  target: boolean;
  /** Pozycje legendy ukrywają i pokazują serie. */
  legendToggle: boolean;
  /** Tooltip pokazuje siatkę ocen (Zmiana, Status, Znaczenie, Poziom). */
  facts: boolean;
  /** Rama ma legendę z próbkami, którą da się wyłączyć. */
  legend: boolean;
  /** Rysuje linie siatki. */
  grid: boolean;
  /** „Etykiety wartości" zmieniają rysunek (kiedy dokładnie - `valueLabels.ts`). */
  valueLabels: boolean;
  /** Umie ustawić serie w stos. */
  stacking: boolean;
  /** Wygładza linię. */
  smoothing: boolean;
  /** Kierunek wskaźnika zmienia oceny w dymku i oknie punktu. */
  direction: boolean;
  /** Rysuje granicę prognozy albo oznacza prognozę w dymku i tabeli. */
  forecast: boolean;
  /** Rysuje pasmo niepewności prognozy. */
  forecastBand: boolean;
  /** Rodzina - steruje tekstami pomocy i grupowaniem w edytorze. */
  family: "cartesian" | "distribution" | "part" | "relation" | "sensitivity" | "panels";
}

/** Rodzaje rysowane przez `CartesianChart` z paletą ról i legendą przełączaną. */
const CARTESIAN_SERIES: KindCaps = {
  palette: true,
  colorTarget: "series",
  band: true,
  target: true,
  legendToggle: true,
  facts: true,
  legend: true,
  grid: true,
  valueLabels: true,
  stacking: false,
  smoothing: false,
  direction: true,
  forecast: true,
  forecastBand: false,
  family: "cartesian",
};

const LINE: KindCaps = { ...CARTESIAN_SERIES, smoothing: true, forecastBand: true };
const BAR: KindCaps = { ...CARTESIAN_SERIES, stacking: true };

/** Rodzaj bez żadnej z cech systemu odniesień - punkt wyjścia dla reszty. */
const PLAIN = {
  palette: false,
  band: false,
  target: false,
  legendToggle: false,
  facts: false,
  legend: false,
  grid: true,
  valueLabels: false,
  stacking: false,
  smoothing: false,
  direction: false,
  forecast: false,
  forecastBand: false,
} as const;

export const KIND_CAPS: Record<ChartKind, KindCaps> = {
  line: LINE,
  area: LINE,
  bar: BAR,
  "bar-horizontal": BAR,
  // MOSTEK idzie przez ten sam rysownik, więc dostaje pasmo, cel i siatkę
  // ocen w tooltipie (Zmiana i Poziom kroku), ale kolor koduje ZNAK kroku
  // i paleta go nie dotyczy, a legenda jest kluczem znaku, nie listą serii.
  // Wartości kroków stoją na mostku zawsze, więc nie ma czego włączać.
  waterfall: {
    ...CARTESIAN_SERIES,
    palette: false,
    colorTarget: "encoded",
    legendToggle: false,
    valueLabels: false,
    direction: false,
  },
  // PALETA RÓL W KAŻDYM RODZAJU (PR2): rysowniki spoza silnika
  // kartezjańskiego malują przez `components/charts/kindPaint.ts` (rola
  // z `seriesRank`, wycinki z `categoryPaint`), więc wybór palety zmienia
  // ich rysunek - flaga `palette` stoi tam, gdzie kolor jest WYBOREM.
  // Przełączanie serii w legendzie zostaje wyłącznie kartezjańskie.
  pie: {
    ...PLAIN,
    grid: false,
    valueLabels: true,
    palette: true,
    colorTarget: "category",
    family: "part",
  },
  donut: {
    ...PLAIN,
    grid: false,
    valueLabels: true,
    palette: true,
    colorTarget: "category",
    family: "part",
  },
  histogram: { ...PLAIN, palette: true, colorTarget: "single", family: "distribution" },
  boxplot: {
    ...PLAIN,
    valueLabels: true,
    palette: true,
    colorTarget: "series",
    family: "distribution",
  },
  beeswarm: { ...PLAIN, palette: true, colorTarget: "series", family: "distribution" },
  scatter: {
    ...PLAIN,
    legend: true,
    valueLabels: true,
    palette: true,
    colorTarget: "series",
    family: "relation",
  },
  // Kolor KODUJE wartość (mapa ciepła) albo znak (tornado) - paleta nie ma
  // tu czego zmieniać.
  heatmap: { ...PLAIN, grid: false, colorTarget: "encoded", family: "sensitivity" },
  tornado: { ...PLAIN, valueLabels: true, colorTarget: "encoded", family: "sensitivity" },
  // Wachlarz rysuje JEDNĄ linię centralną z pasmami - kolor ma ta linia.
  fan: {
    ...PLAIN,
    forecast: true,
    forecastBand: true,
    palette: true,
    colorTarget: "single",
    family: "cartesian",
  },
  "index-base": {
    ...PLAIN,
    legend: true,
    palette: true,
    colorTarget: "series",
    family: "cartesian",
  },
  "percent-stacked": {
    ...PLAIN,
    legend: true,
    valueLabels: true,
    palette: true,
    colorTarget: "series",
    family: "part",
  },
  "small-multiples": {
    ...PLAIN,
    valueLabels: true,
    palette: true,
    colorTarget: "panels",
    family: "panels",
  },
};
