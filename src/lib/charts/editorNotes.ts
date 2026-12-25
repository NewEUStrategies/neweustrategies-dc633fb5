// Uwagi dla autora przy opcjach wykresu i mapy - te same w CMS Elementor i CMS
// Gutenberg. Liczone z konfiguracji, którą rysuje strona, więc uwaga mówi o tym
// samym wykresie, który widać na kanwie. Nie blokują zapisu: reguły doboru formy
// mają wyjątki, których kod nie zna.
import "@/lib/i18n-chart-data-editor";
import "@/lib/i18n-charts-editor";
import "@/lib/i18n-map-editor";
import type { FieldNote } from "@/lib/content-model/fieldNote";
import { chartFormAdvice } from "./formAdvice";
import type { ChartLang } from "./format";
import {
  isForecastMissingBand,
  PIE_CLOSE_SHARES_PP,
  pieFormAdvice,
  seriesOverSafePalette,
  type PieFormAdvice,
} from "./honesty";
import { SLOTS_CLASHING_WITH_SIGN } from "./palette";
import { pieModel } from "./pieModel";
import { isSampleChart, isSampleMap, SAMPLE_DATA_KEY } from "./sampleData";
import { CATEGORICAL_SAFE_SERIES, PIE_MAX_SLICES, type ChartConfig, type MapDatum } from "./types";
import { VALUE_LABELS_LIMIT_KEYS, valueLabelsLimit } from "./valueLabels";

const SAMPLE: FieldNote = { key: SAMPLE_DATA_KEY, tone: "info" };

export const sampleChartNotes = (
  data: Pick<ChartConfig, "categories" | "series">,
): readonly FieldNote[] => (isSampleChart(data) ? [SAMPLE] : []);

export const sampleMapNotes = (values: readonly MapDatum[]): readonly FieldNote[] =>
  isSampleMap(values) ? [SAMPLE] : [];

const PIE_NOTES: Record<PieFormAdvice, FieldNote> = {
  tooFew: { key: "charts.editor.pieTooFewSlices" },
  tooClose: { key: "charts.editor.pieClosePercentages", values: { pp: PIE_CLOSE_SHARES_PP } },
  tooMany: { key: "charts.editor.tooManySlices", values: { max: PIE_MAX_SLICES } },
};

/** Czy wybrany rodzaj wykresu pasuje do danych. `lang` zapisuje liczby w uwagach. */
export function chartKindNotes(config: ChartConfig, lang: ChartLang): readonly FieldNote[] {
  const notes: FieldNote[] = [];
  if (seriesOverSafePalette(config, CATEGORICAL_SAFE_SERIES) > 0) {
    notes.push({ key: "charts.editor.tooManySeries", values: { max: CATEGORICAL_SAFE_SERIES } });
  }
  if (config.kind === "pie" || config.kind === "donut") {
    const model = pieModel(config, lang);
    const shares = model.slices.map((slice) => slice.share);
    const advice = pieFormAdvice(shares, { positives: model.positives, maxSlices: PIE_MAX_SLICES });
    notes.push(...advice.map((name) => PIE_NOTES[name]));
  }
  if (
    config.kind === "waterfall" &&
    config.series.some((series) => SLOTS_CLASHING_WITH_SIGN.includes(series.colorSlot))
  ) {
    notes.push({ key: "charts.editor.signClashesWithTerracotta" });
  }
  for (const { key, values } of chartFormAdvice(config, lang)) {
    notes.push({ key: `charts.${key}`, values });
  }
  return notes;
}

/** Gdzie stoją etykiety wartości i dlaczego przy tych danych mogą się nie pokazać. */
export function valueLabelsNotes(config: ChartConfig): readonly FieldNote[] {
  if (config.kind === "pie" || config.kind === "donut") {
    return [{ key: "chartEditor.valueLabels.inSlices", tone: "info" }];
  }
  const limit = valueLabelsLimit(config);
  return limit === null ? [] : [{ key: VALUE_LABELS_LIMIT_KEYS[limit], tone: "info" }];
}

export const forecastNotes = (config: ChartConfig): readonly FieldNote[] =>
  isForecastMissingBand(config) ? [{ key: "charts.editor.forecastWithoutBand" }] : [];

/** Podpis bez zdania „czego nie pokazuje". */
export const missingNotesNotes = (
  notesHidden: string,
  of: "chart" | "map",
): readonly FieldNote[] => {
  if (notesHidden.trim() !== "") return [];
  const key = of === "chart" ? "charts.editor.missingNotes" : "mapEditor.block.missingNotes";
  return [{ key, tone: "info" }];
};
