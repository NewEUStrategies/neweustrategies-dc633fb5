// Opcje wykresu i mapy danych. Kolejność, grupy i nazwy są te same co
// w schematach widgetów CMS Elementor (`lib/builder/dataVizSchemas`).
//
// Pole, którego wybrany rodzaj nie rysuje (`KIND_CAPS`), znika z formularza,
// ale jego wartość zostaje w bloku i wraca razem z rodzajem. Tam, gdzie strona
// czyta zapis inaczej niż wprost (przecinek dziesiętny, zakres, `variant` zamiast
// `kind`), pole pokazuje odczyt strony.
import i18n from "@/lib/i18n";
import "@/lib/i18n-chart-data-editor";
import { accentSeriesChoices } from "@/components/admin/charts/chartColorSlots";
import { CHART_KIND_LABELS } from "@/lib/blocks/variants";
import {
  chartKindNotes,
  forecastNotes,
  missingNotesNotes,
  sampleChartNotes,
  sampleMapNotes,
  valueLabelsNotes,
} from "@/lib/charts/editorNotes";
import { KIND_CAPS } from "@/lib/charts/kindCaps";
import {
  CHART_HEIGHT_DEFAULT,
  CHART_HEIGHT_MAX,
  CHART_HEIGHT_MIN,
  chartKindOf,
  chartNumber,
  parseChartConfig,
  parseChartSources,
  parseChartTarget,
  parseDataMapConfig,
} from "@/lib/charts/parse";
import type { ChartPalette } from "@/lib/charts/seriesStyle";
import { CHART_PALETTES } from "@/lib/charts/seriesStyle";
import {
  MAX_CHART_SOURCES,
  PROVENANCES,
  RELIABILITIES,
  type Provenance,
  type Reliability,
} from "@/lib/charts/sources";
import { effectiveBand, METRIC_DIRECTIONS, type MetricDirection } from "@/lib/charts/status";
import {
  CHART_KINDS,
  MAP_METHODS,
  MAP_REGIONS,
  type MapMethod,
  type MapRegion,
} from "@/lib/charts/types";
import { newId } from "@/lib/content-model/json";
import type { BlockFormText } from "@/lib/i18n-block-forms";
import type { BlockData, BlockField, BlockFieldOption } from "../blockFields";
import { ChartDataControl, SeriesColorsControl } from "../editors/chartControls";
import { MapDataControl, MapFocusControl, MapSchemeControl } from "../editors/mapControls";

const PALETTE_LABELS: Record<ChartPalette, BlockFormText> = {
  focus: "paletteFocus",
  categorical: "paletteCategorical",
};
const DIRECTION_LABELS: Record<MetricDirection, BlockFormText> = {
  higher: "higherIsBetter",
  lower: "lowerIsBetter",
  range: "bestInRange",
};
const PROVENANCE_LABELS: Record<Provenance, BlockFormText> = {
  D: "provenanceData",
  W: "provenanceCalculated",
  B: "provenanceBenchmark",
  E: "provenanceEstimate",
  "?": "provenanceUnknown",
};
const RELIABILITY_LABELS: Record<Reliability, BlockFormText> = {
  A: "reliabilityPrimary",
  B: "reliabilitySecondary",
  C: "reliabilityCommentary",
};
const REGION_LABELS: Record<MapRegion, BlockFormText> = {
  europe: "regionEurope",
  world: "regionWorld",
  africa: "regionAfrica",
  asia: "regionAsia",
  "north-america": "regionNorthAmerica",
  "south-america": "regionSouthAmerica",
  oceania: "regionOceania",
};
const METHOD_LABELS: Record<MapMethod, BlockFormText> = {
  quantile: "methodQuantiles",
  equal: "methodEqual",
};

const choices = <T extends string>(
  values: readonly T[],
  labels: Record<T, BlockFormText>,
): BlockFieldOption[] => values.map((value) => ({ value, label: labels[value] }));

const capsOf = (data: BlockData) => KIND_CAPS[chartKindOf(data)];
/** Liczba zapisana z przecinkiem albo spacją tysięcy, jak czyta ją wykres. */
const decimal = (key: string) => (data: BlockData) => chartNumber(data[key]);
const text = (value: BlockData[string] | undefined) => (typeof value === "string" ? value : "");

const paragraph = (field: Pick<BlockField, "key" | "label" | "group" | "notes">): BlockField => ({
  type: "textarea",
  rows: 2,
  ...field,
});

/** Dane o pochodzeniu i jakości liczb - te same przy wykresie i mapie. */
const dataIntegrity = (of: "chart" | "map"): BlockField[] => [
  {
    type: "select",
    key: "provenance",
    label: "provenance",
    hint: "provenanceHint",
    group: "dataIntegrity",
    default: "",
    options: [{ value: "", label: "none" }, ...choices(PROVENANCES, PROVENANCE_LABELS)],
  },
  { type: "switch", key: "demo", label: "demoData", default: false, group: "dataIntegrity" },
  {
    type: "text",
    key: "sourceDate",
    label: "dataDate",
    hint: "dataDateHint",
    group: "dataIntegrity",
  },
  {
    type: "number",
    key: "sampleSize",
    label: "sampleSize",
    group: "dataIntegrity",
    min: 1,
    read: decimal("sampleSize"),
  },
  paragraph({ key: "notesShows", label: "notesShows", group: "dataIntegrity" }),
  paragraph({ key: "notesSurprising", label: "notesSurprising", group: "dataIntegrity" }),
  paragraph({
    key: "notesHidden",
    label: "notesHidden",
    group: "dataIntegrity",
    notes: (data) => missingNotesNotes(text(data.notesHidden), of),
  }),
];

const sources = (hint: BlockFormText): BlockField => ({
  type: "list",
  key: "sources",
  label: "sources",
  hint,
  group: "references",
  titleKey: "title",
  // Losowy identyfikator: numer zwolniony po usuniętym źródle przejmowało nowe,
  // a pasmo optimum wskazywało je zamiast tamtego.
  create: () => ({ id: newId() }),
  max: MAX_CHART_SOURCES,
  fields: [
    { type: "text", key: "author", label: "sourceAuthor" },
    { type: "text", key: "title", label: "sourceTitle" },
    { type: "text", key: "container", label: "sourceSeries", hint: "sourceSeriesHint" },
    { type: "text", key: "publisher", label: "publisher" },
    { type: "text", key: "published", label: "publishedDate" },
    { type: "text", key: "accessed", label: "accessedDate" },
    { type: "link", key: "url", label: "sourceAddress", external: true },
    {
      type: "select",
      key: "reliability",
      label: "reliability",
      default: "",
      options: [{ value: "", label: "notRated" }, ...choices(RELIABILITIES, RELIABILITY_LABELS)],
    },
  ],
});

const hasBandEdges = (band: BlockData) =>
  chartNumber(band.min) !== null && chartNumber(band.max) !== null;

const optimumBand: BlockField = {
  type: "object",
  key: "band",
  label: "bandSource",
  group: "references",
  when: (data) => capsOf(data).band,
  fields: [
    { type: "number", key: "min", label: "bandFrom", precision: 4, read: decimal("min") },
    { type: "number", key: "max", label: "bandTo", precision: 4, read: decimal("max") },
    {
      type: "select",
      key: "sourceId",
      label: "bandSource",
      default: "",
      when: hasBandEdges,
      options: (chart) => [
        { value: "", label: "bandNoSource" },
        ...parseChartSources(chart.sources).map(({ id, author, title, url }) => ({
          value: id,
          name: [author, title || url].filter(Boolean).join(" - "),
        })),
      ],
    },
    {
      type: "switch",
      key: "demo",
      label: "bandDemo",
      default: false,
      when: hasBandEdges,
      notes: (chart) => {
        const { band, sources: listed } = parseChartConfig(chart);
        const drawn = effectiveBand(
          band,
          listed.map(({ id }) => id),
        );
        return band && !drawn ? [{ key: "blockForm.bandWithoutSource" }] : [];
      },
    },
  ],
};

const hasMetricName = (metric: BlockData) => text(metric.name).trim() !== "";
const metricPart = (key: string, label: BlockFormText): BlockField => ({
  type: "textarea",
  rows: 2,
  key,
  label,
  when: hasMetricName,
});

export const CHART: readonly BlockField[] = [
  {
    type: "select",
    key: "variant",
    label: "chartKind",
    default: "bar",
    read: chartKindOf,
    options: choices(CHART_KINDS, CHART_KIND_LABELS),
    notes: (data, uiLang) => chartKindNotes(parseChartConfig(data), uiLang),
  },
  { type: "text", key: "title", label: "title" },
  paragraph({ key: "description", label: "description" }),
  {
    type: "custom",
    key: "series",
    label: "chartData",
    component: ChartDataControl,
    notes: (data) => sampleChartNotes(parseChartConfig(data)),
  },
  { type: "text", key: "unit", label: "unit", hint: "chartUnitHint" },
  { type: "text", key: "source", label: "dataSource" },
  paragraph({ key: "caption", label: "chartCaption" }),

  {
    type: "select",
    key: "direction",
    label: "metricDirection",
    hint: "metricDirectionHint",
    group: "references",
    default: "",
    options: [{ value: "", label: "none" }, ...choices(METRIC_DIRECTIONS, DIRECTION_LABELS)],
    when: (data) => capsOf(data).direction,
  },
  {
    type: "number",
    key: "target",
    label: "targetLine",
    hint: "targetLineHint",
    group: "references",
    precision: 4,
    read: (data) => parseChartTarget(data.target)?.value,
    when: (data) => capsOf(data).target,
  },
  optimumBand,
  sources("chartSourcesHint"),

  ...dataIntegrity("chart"),

  {
    type: "number",
    key: "forecastFrom",
    label: "forecastFrom",
    hint: "forecastFromHint",
    group: "forecast",
    // Dokument liczy kategorie od zera; prognoza od pierwszej nie miałaby historii.
    offset: 1,
    min: 1,
    max: (data) => Math.max(1, parseChartConfig(data).categories.length - 1),
    read: decimal("forecastFrom"),
    when: (data) => capsOf(data).forecast,
  },
  {
    type: "number",
    key: "forecastBandPct",
    label: "forecastBand",
    group: "forecast",
    min: 0,
    max: 100,
    precision: 1,
    read: decimal("forecastBandPct"),
    when: (data) => capsOf(data).forecastBand,
    notes: (data) => forecastNotes(parseChartConfig(data)),
  },

  {
    type: "object",
    key: "metric",
    label: "metric",
    group: "metric",
    fields: [
      { type: "text", key: "name", label: "metricName", hint: "metricNameHint" },
      metricPart("expansion", "metricExpansion"),
      metricPart("formula", "metricFormula"),
      metricPart("measures", "metricMeasures"),
      metricPart("reading", "metricReading"),
      metricPart("levers", "metricLevers"),
      metricPart("caution", "metricCaution"),
    ],
  },

  {
    type: "switch",
    key: "stacked",
    label: "stacked",
    default: false,
    tab: "style",
    when: (data) => capsOf(data).stacking,
  },
  {
    type: "number",
    key: "height",
    label: "height",
    hint: "chartHeightHint",
    min: CHART_HEIGHT_MIN,
    max: CHART_HEIGHT_MAX,
    step: 10,
    default: CHART_HEIGHT_DEFAULT,
    read: (data) => parseChartConfig(data).height,
    tab: "style",
  },
  {
    type: "switch",
    key: "showLegend",
    label: "legend",
    default: true,
    tab: "style",
    when: (data) => capsOf(data).legend,
  },
  {
    type: "switch",
    key: "showGrid",
    label: "gridLines",
    default: true,
    tab: "style",
    when: (data) => capsOf(data).grid,
  },
  {
    type: "switch",
    key: "showValues",
    label: "valueLabels",
    default: false,
    tab: "style",
    when: (data) => capsOf(data).valueLabels,
    notes: (data) => valueLabelsNotes(parseChartConfig(data)),
  },
  { type: "switch", key: "animate", label: "animate", default: true, tab: "style" },
  {
    type: "number",
    key: "smoothing",
    label: "smoothing",
    hint: "smoothingHint",
    per: 0.01,
    min: 0,
    max: 1,
    step: 5,
    default: 0.55,
    read: (data) => parseChartConfig(data).smoothing,
    tab: "style",
    when: (data) => capsOf(data).smoothing,
  },
  {
    type: "select",
    key: "palette",
    label: "chartPalette",
    hint: "chartPaletteHint",
    default: "focus",
    options: choices(CHART_PALETTES, PALETTE_LABELS),
    tab: "style",
    group: "colors",
    when: (data) => capsOf(data).palette,
  },
  {
    type: "custom",
    key: "seriesColors",
    label: "seriesColors",
    component: SeriesColorsControl,
    tab: "style",
    group: "colors",
    when: (data) => capsOf(data).colorTarget === "series",
  },
  {
    type: "select",
    key: "accentSeries",
    label: "accentSeries",
    hint: "accentSeriesHint",
    default: 0,
    read: (data) => parseChartConfig(data).accentSeries,
    options: (data) =>
      accentSeriesChoices(chartKindOf(data), parseChartConfig(data)).map(({ index, name }) => ({
        value: index,
        name: name || i18n.t("chartEditor.grid.seriesN", { n: index + 1 }),
      })),
    tab: "style",
    group: "colors",
    when: (data) => capsOf(data).colorTarget === "series" && capsOf(data).palette,
  },
  {
    type: "select",
    key: "accentCategory",
    label: "accentSlice",
    hint: "accentSliceHint",
    default: "",
    read: (data) => parseChartConfig(data).accentCategory ?? "",
    options: (data) => [
      { value: "", label: "largestSlice" },
      ...parseChartConfig(data).categories.map((name, index) => ({
        value: index,
        name: name || i18n.t("chartEditor.grid.categoryN", { n: index + 1 }),
      })),
    ],
    tab: "style",
    group: "colors",
    when: (data) => capsOf(data).colorTarget === "category",
  },
];

export const DATA_MAP: readonly BlockField[] = [
  {
    type: "select",
    key: "region",
    label: "region",
    default: "europe",
    options: choices(MAP_REGIONS, REGION_LABELS),
  },
  { type: "custom", key: "focusCountries", label: "mapCountry", component: MapFocusControl },
  { type: "text", key: "title", label: "title" },
  paragraph({ key: "description", label: "description" }),
  {
    type: "custom",
    key: "values",
    label: "mapData",
    component: MapDataControl,
    notes: (data) => sampleMapNotes(parseDataMapConfig(data).values),
  },
  { type: "text", key: "unit", label: "unit", hint: "mapUnitHint" },
  { type: "text", key: "source", label: "dataSource" },
  paragraph({ key: "caption", label: "mapCaption" }),

  sources("mapSourcesHint"),
  ...dataIntegrity("map"),

  { type: "switch", key: "showLegend", label: "legend", default: true, tab: "style" },
  { type: "switch", key: "animate", label: "animate", default: true, tab: "style" },
  {
    type: "custom",
    key: "scheme",
    label: "colorScheme",
    hint: "colorSchemeHint",
    component: MapSchemeControl,
    tab: "style",
    group: "colorScale",
  },
  {
    type: "select",
    key: "classes",
    label: "mapClasses",
    hint: "mapClassesHint",
    default: 0,
    read: (data) => parseDataMapConfig(data).classes,
    options: [
      { value: 0, label: "continuousScale" },
      { value: 3, label: "classes3" },
      { value: 4, label: "classes4" },
      { value: 5, label: "classes5" },
      { value: 6, label: "classes6" },
      { value: 7, label: "classes7" },
    ],
    tab: "style",
    group: "colorScale",
  },
  {
    type: "select",
    key: "method",
    label: "mapMethod",
    hint: "mapMethodHint",
    default: "quantile",
    options: choices(MAP_METHODS, METHOD_LABELS),
    tab: "style",
    group: "colorScale",
    when: (data) => parseDataMapConfig(data).classes > 0,
  },
  {
    type: "number",
    key: "midpoint",
    label: "scaleMidpoint",
    hint: "scaleMidpointHint",
    precision: 4,
    read: decimal("midpoint"),
    tab: "style",
    group: "colorScale",
    when: (data) => parseDataMapConfig(data).scheme === "diverging",
  },
];
