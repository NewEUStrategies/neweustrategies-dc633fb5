// FARBA KARTOGRAMU - czyste funkcje między skalą mapy (`kinds/mapScale.ts`)
// a rysunkiem (`ChoroplethMap.tsx`, `MapLegend.tsx`). Bez Reacta i bez DOM,
// więc bramki liczą je wprost.
//
// DWIE DROGI KOLORU, i to jest decyzja, nie dublowanie.
//   * WYGLĄD OPUBLIKOWANY: schemat `blue` bez klas (klucze nieobecne w treści,
//     czyli każda mapa sprzed wyboru schematu). Rysuje DOKŁADNIE te napisy
//     stylu, które mapa rysowała przed modelem skali: `color-mix()` na
//     `--chart-seq-max` / `--chart-seq-min` z udziałem `0.15 + 0.85 * t`,
//     a atrybut awaryjny to ten sam hex interpolowany w sRGB. Tokeny
//     `--chart-map-blue-*` mają te same hexy, ale inny NAPIS stylu byłby
//     zmianą opublikowanej treści, której nikt nie zamawiał - bramka
//     `mapPublishedLook.test.tsx` porównuje napisy znak w znak.
//   * KAŻDY INNY SCHEMAT I KLASY: kolor z `MapScale.colorOf` (wyrażenie CSS
//     na tokenach `--chart-map-*`), a atrybut awaryjny z kotwic hex
//     `MapScale.stopOf` zmieszanych w OKLab tą samą arytmetyką, którą
//     przeglądarka liczy `color-mix(in oklab, ...)`.
//
// Żadnego literału hex w tym pliku: kotwice idą z modułu palety (SEQ_RAMP,
// MAP_RAMPS, MAP_NEUTRALS), tak jak każda inna liczba koloru w silniku.
import {
  CHART_PLATE,
  colorMixOklab,
  contrastRatio,
  MAP_NEUTRALS,
  MAP_RAMPS,
  SEQ_RAMP,
  type ChartThemeName,
} from "@/lib/charts/palette";
import type { MapScale } from "@/lib/charts/kinds/mapScale";
import type { MapDatum, MapMethod, MapScheme } from "@/lib/charts/types";
import { formatChartValue, type ChartLang } from "@/lib/charts/format";
import { MAP_NODATA_SWATCH } from "@/lib/maps/mapTone";

/** Wypełnienie kraju: wyrażenie CSS (styl) i hex awaryjny (atrybut `fill`). */
export interface MapPaint {
  style: string;
  fill: string;
}

/**
 * Czy mapa rysuje się WYGLĄDEM OPUBLIKOWANYM (patrz nagłówek). Tylko `blue`
 * w skali ciągłej - nowe mapy z klasami i każdy inny schemat idą przez model.
 */
export function usesPublishedRamp(scheme: MapScheme, scale: Pick<MapScale, "kind">): boolean {
  return scheme === "blue" && scale.kind === "continuous";
}

/** Interpolacja hex w sRGB - fallback mapy sprzed modelu, przepisany bez zmian. */
export function hexLerp(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const mix = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `#${mix.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Farba wartości. `theme` decyduje WYŁĄCZNIE o hexie awaryjnym - napis stylu
 * jest ten sam w obu motywach, bo motyw przełącza tokeny, nie wyrażenie.
 */
export function mapPaintOf(
  scale: MapScale,
  scheme: MapScheme,
  value: number,
  theme: ChartThemeName,
): MapPaint {
  if (usesPublishedRamp(scheme, scale)) {
    // Wzór mapy sprzed modelu, ZNAK W ZNAK (z literałem 0.85, nie
    // `1 - 0.15`): inna kolejność działań potrafi przesunąć udział o jeden
    // ulp, a `Math.round` na granicy połówki zmienia wtedy procent.
    const [lo, hi] = scale.domain;
    const span = hi - lo;
    const share = 0.15 + 0.85 * (span > 0 ? (value - lo) / span : 0);
    const pct = Math.round(share * 100);
    return {
      style: `color-mix(in oklab, var(--chart-seq-max) ${pct}%, var(--chart-seq-min))`,
      fill: hexLerp(SEQ_RAMP[theme].min, SEQ_RAMP[theme].max, share),
    };
  }
  const stop = scale.stopOf(value, theme);
  return {
    style: scale.colorOf(value),
    fill:
      stop === null
        ? MAP_RAMPS[scheme][theme].min
        : colorMixOklab(stop.to, Math.round(stop.t * 100), stop.from),
  };
}

/** Jeden kolor dla geometrii, legendy, tooltipa i klucza eksportu. */
export { MAP_NODATA_SWATCH };

export function noDataPaint(theme: ChartThemeName): MapPaint {
  return { fill: MAP_NEUTRALS[theme].nodata, style: MAP_NODATA_SWATCH };
}

/** Linia w kolorze karty o mniejszym kontraście ginie na wypełnieniu. */
const CARD_LINE_MIN = 2.2;

/** Motywy, w których kraj jest tak blady, że jego granicę pokazuje dopiero tusz (`MapBorderStyles`). */
export function paleIn(
  fillIn: (theme: ChartThemeName) => string,
): ChartThemeName | "both" | undefined {
  const [light, dark] = (["light", "dark"] as const).map(
    (theme) => contrastRatio(CHART_PLATE[theme], fillIn(theme)) < CARD_LINE_MIN,
  );
  if (light && dark) return "both";
  return light ? "light" : dark ? "dark" : undefined;
}

/**
 * Pozycja wartości w rankingu malejącym (1 = najwyższa). Remis dostaje tę
 * samą pozycję („1, 1, 3"), bo dwa kraje o tej samej wartości nie są jeden
 * przed drugim.
 */
export function rankById(values: readonly MapDatum[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const v of values) {
    let above = 0;
    for (const other of values) if (other.value > v.value) above += 1;
    out.set(v.id, above + 1);
  }
  return out;
}

/** `t` nakładki mapy - z prefiksem `chartsMap` i językiem strony. */
export type MapT = (key: string, values?: Record<string, string | number>) => string;

/**
 * Klucze nakładki (bez prefiksu `chartsMap`) wołane z funkcji, które dostają
 * `t` z zewnątrz. W mapie, nie w literałach wywołań: bramka rozjazdu
 * kod-słownik czyta literał w pliku bez haka `useTranslation` jako klucz
 * GLOBALNY (ten sam wzorzec co `FACT_KEYS` w `chartFacts.ts`).
 */
export const MAP_PAINT_KEYS = {
  range: "range",
} as const;

/** Nazwy schematów - kanoniczne, te same co w edytorze mapy (`mapEditor.schemes`). */
export const MAP_SCHEME_KEYS: Record<MapScheme, string> = {
  blue: "schemes.blue",
  slate: "schemes.slate",
  accent: "schemes.accent",
  diverging: "schemes.diverging",
};

/** Nazwy metod podziału - kanoniczne, te same co w edytorze mapy (`mapEditor.methods`). */
export const MAP_METHOD_KEYS: Record<MapMethod, string> = {
  quantile: "methods.quantile",
  equal: "methods.equal",
};

/**
 * Zdanie o interakcjach w „Jak czytać" - per rodzaj skali, bo tooltip skali
 * ciągłej nie ma faktu „Przedział" i pomoc nie może go obiecywać.
 */
export const MAP_INTERACTION_KEYS: Record<MapScale["kind"], string> = {
  classed: "read.interactionsClassed",
  continuous: "read.interactionsContinuous",
};

/** Odmiana jednostek kokpitu w etykietach i eksporcie. Zachowaj autorskie jednostki. */
let polishPlurals: Intl.PluralRules | undefined;

export function formatMapValue(value: number, lang: ChartLang, unit: string): string {
  if (lang === "pl" && (unit === " sesji" || unit === " kontaktów")) {
    polishPlurals ??= new Intl.PluralRules("pl");
    const form = polishPlurals.select(value);
    if (form === "one") unit = unit === " sesji" ? " sesja" : " kontakt";
    if (form === "few") unit = unit === " sesji" ? " sesje" : " kontakty";
  } else if (lang === "en" && value === 1 && (unit === " sessions" || unit === " contacts")) {
    unit = unit.slice(0, -1);
  }
  return formatChartValue(value, lang, unit);
}

/**
 * Podpis przedziału klasy w formacie jednostki: „od 10 do 20 mld EUR".
 * Jednostka stoi raz, przy górnej granicy; przedział zerowej szerokości
 * (jedna wartość) to jedna liczba.
 */
export function classRangeLabel(
  t: MapT,
  from: number,
  to: number,
  lang: ChartLang,
  unit: string,
): string {
  if (from === to) return formatMapValue(from, lang, unit);
  return t(MAP_PAINT_KEYS.range, {
    from: formatChartValue(from, lang),
    to: formatChartValue(to, lang, unit),
  });
}
