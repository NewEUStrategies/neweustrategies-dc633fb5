// Schemat widgetu buildera `chart` - pola panelu w kolejności wyświetlania.
//
// Do PR2 stał w `WIDGET_SCHEMAS` w `schemas.ts`; tam zostało jedno odwołanie
// (`chart: CHART_WIDGET_SCHEMA`), więc wpis jest TYM SAMYM obiektem co przed
// przeniesieniem. Nowe pola widgetu wykresu dopisuje się TUTAJ - etykiety
// angielskie w `labelsEn.ts`, a przypadki `visibleWhen` w bramce
// `schemaVisibleWhen.test.ts`. Kolejność, grupy i nazwy są te same co w opcjach
// bloku (`admin/blocks/options/forms/charts.ts`).
import type { SchemaField } from "../schemas";
import { parseChartData } from "@/lib/charts/csv";
import {
  chartKindNotes,
  forecastNotes,
  missingNotesNotes,
  sampleChartNotes,
  valueLabelsNotes,
} from "@/lib/charts/editorNotes";
import { CHART_HEIGHT_DEFAULT } from "@/lib/charts/parse";
import { widgetChartConfig } from "@/lib/charts/widgetConfig";
import { asStr } from "@/lib/content-model/contentValue";
import {
  CHART_COLORS_GROUP,
  CHART_DIRECTION_OPTIONS,
  CHART_FORECAST_GROUP,
  CHART_HONESTY_GROUP,
  CHART_NUMBER,
  CHART_PALETTE_OPTIONS,
  CHART_PROVENANCE_OPTIONS,
  CHART_REFERENCE_GROUP,
  CHART_RELIABILITY_OPTIONS,
  capsOfKind,
  chartColorsByCategory,
  chartColorsBySeries,
  hasChartBandEdges,
} from "./shared";

// POLA ODNIESIEŃ TYLKO TAM, GDZIE RODZAJ JE RYSUJE (`KIND_CAPS`), dokładnie
// jak w edytorze bloku CMS. Ukrycie pola nie kasuje zapisu: wartość zostaje
// w treści i wraca w panelu przy rodzaju, który ją rysuje. Predykaty wołają
// `capsOfKind(c.kind)` wprost, bo bramka zgodności ustawień rozpoznaje klucz
// widoczności po źródle predykatu.
const drawsTarget = (c: Record<string, unknown>): boolean => capsOfKind(c.kind).target;
const drawsBand = (c: Record<string, unknown>): boolean => capsOfKind(c.kind).band;
/** Przypis pasma: rodzaj rysuje pasmo, a pasmo ma obie krawędzie. */
const showsBandSource = (c: Record<string, unknown>): boolean =>
  capsOfKind(c.kind).band && hasChartBandEdges(c);

/**
 * Wykres, o którym mówią uwagi. Klucze czytane POJEDYNCZO: bramka zgodności
 * ustawień liczy odczyty panelu i odczyt hurtowy udawałby, że panel oferuje
 * każdy klucz treści.
 */
const notedChart = (c: Record<string, unknown>, uiLang: "pl" | "en") =>
  widgetChartConfig(
    {
      kind: c.kind,
      data: c.data,
      unit: c.unit,
      stacked: c.stacked,
      palette: c.palette,
      seriesColors: c.seriesColors,
      accentCategory: c.accentCategory,
      sampleSize: c.sampleSize,
      forecastFrom: c.forecastFrom,
      forecastBandPct: c.forecastBandPct,
    },
    uiLang,
  );

export const CHART_WIDGET_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "kind",
    type: "select",
    default: "bar",
    label: "Rodzaj wykresu",
    notes: (c, uiLang) => chartKindNotes(notedChart(c, uiLang), uiLang),
    options: [
      { value: "bar", label: "kolumnowy" },
      { value: "bar-horizontal", label: "słupkowy (poziome słupki)" },
      { value: "line", label: "liniowy" },
      { value: "area", label: "warstwowy" },
      { value: "pie", label: "kołowy" },
      { value: "donut", label: "pierścieniowy" },
      // Mostek był w typie `ChartKind` i w edytorze bloku CMS, ale nie tutaj -
      // czyli autor widgetu buildera nie mógł go wybrać wcale. Bramka
      // `src/lib/charts/__tests__/chartKinds.test.ts` pilnuje, żeby ta lista
      // obejmowała każdy rodzaj z `CHART_KINDS`.
      { value: "waterfall", label: "kaskadowy (mostek)" },
      { value: "histogram", label: "histogram (rozkład)" },
      { value: "boxplot", label: "skrzynka i wąsy (rozkład)" },
      { value: "beeswarm", label: "rój punktów (rozkład)" },
      { value: "scatter", label: "punktowy (zależność)" },
      { value: "heatmap", label: "mapa ciepła (wrażliwość)" },
      { value: "tornado", label: "tornado (wrażliwość)" },
      { value: "fan", label: "wachlarzowy (scenariusze)" },
      { value: "index-base", label: "indeks, baza = 100 (różne skale)" },
      { value: "percent-stacked", label: "skumulowany do 100% (struktura)" },
      { value: "small-multiples", label: "małe wykresy (wiele podmiotów)" },
    ],
  },
  { key: "title", type: "i18nText", label: "Tytuł" },
  { key: "description", type: "i18nText", rows: 2, label: "Opis" },
  {
    key: "data",
    type: "chartData",
    label: "Dane",
    rows: 6,
    hint: "Arkusz otwiera się w osobnym oknie z podglądem wykresu. Można też pisać tutaj: pierwszy wiersz to „; Nazwa serii; Nazwa serii”, a kolejne „Kategoria; wartość; wartość”. Zakres wklejony z Excela albo Arkuszy Google zamieni się sam.",
    notes: (c) => sampleChartNotes(parseChartData(asStr(c.data))),
  },
  { key: "unit", type: "text", label: "Jednostka", placeholder: "np. %, mld EUR" },
  { key: "source", type: "i18nText", label: "Źródło danych" },
  { key: "caption", type: "i18nText", rows: 2, label: "Podpis pod wykresem" },
  // Odniesienia. Cel i krawędzie pasma są NAPISAMI (`text`, nie `number`): renderer
  // czyta je tym samym parserem co blok CMS, z przecinkiem dziesiętnym. Pasmo ma
  // tu jedno źródło w polach płaskich, które renderer składa w przypis.
  {
    key: "direction",
    type: "select",
    label: "Kierunek wskaźnika",
    group: CHART_REFERENCE_GROUP,
    options: CHART_DIRECTION_OPTIONS,
    hint: "Decyduje, czy wartość poza pasmem optimum jest dobrą, czy złą wiadomością.",
    visibleWhen: (c) => capsOfKind(c.kind).direction,
  },
  {
    key: "target",
    ...CHART_NUMBER,
    label: "Linia celu",
    group: CHART_REFERENCE_GROUP,
    hint: "Przerywana linia „cel X”. Puste = bez linii.",
    visibleWhen: drawsTarget,
  },
  {
    key: "bandMin",
    ...CHART_NUMBER,
    label: "Pasmo optimum - od",
    group: CHART_REFERENCE_GROUP,
    visibleWhen: drawsBand,
  },
  {
    key: "bandMax",
    ...CHART_NUMBER,
    label: "Pasmo optimum - do",
    group: CHART_REFERENCE_GROUP,
    hint: "Pasmo rysuje się tylko ze źródłem - podaj tytuł albo adres poniżej.",
    visibleWhen: drawsBand,
  },
  {
    key: "bandSourceAuthor",
    type: "text",
    label: "Autor lub instytucja",
    group: CHART_REFERENCE_GROUP,
    placeholder: "np. Eurostat",
    visibleWhen: showsBandSource,
  },
  {
    key: "bandSourceTitle",
    type: "text",
    label: "Tytuł źródła",
    group: CHART_REFERENCE_GROUP,
    visibleWhen: showsBandSource,
  },
  {
    key: "bandSourceContainer",
    type: "text",
    label: "Czasopismo, serwis albo seria",
    group: CHART_REFERENCE_GROUP,
    hint: "Puste przy raporcie albo książce.",
    visibleWhen: showsBandSource,
  },
  {
    key: "bandSourcePublisher",
    type: "text",
    label: "Wydawca",
    group: CHART_REFERENCE_GROUP,
    visibleWhen: showsBandSource,
  },
  {
    key: "bandSourcePublished",
    type: "text",
    label: "Data publikacji",
    group: CHART_REFERENCE_GROUP,
    visibleWhen: showsBandSource,
  },
  {
    key: "bandSourceAccessed",
    type: "text",
    label: "Data dostępu",
    group: CHART_REFERENCE_GROUP,
    visibleWhen: showsBandSource,
  },
  {
    key: "bandSourceUrl",
    type: "url",
    label: "Adres źródła",
    group: CHART_REFERENCE_GROUP,
    visibleWhen: showsBandSource,
    address: "external",
  },
  {
    key: "bandSourceReliability",
    type: "select",
    label: "Wiarygodność źródła",
    group: CHART_REFERENCE_GROUP,
    options: CHART_RELIABILITY_OPTIONS,
    visibleWhen: showsBandSource,
  },
  // Te same pola i etykiety co w bloku CMS.
  {
    key: "provenance",
    type: "select",
    label: "Pochodzenie liczb",
    group: CHART_HONESTY_GROUP,
    options: CHART_PROVENANCE_OPTIONS,
    hint: "Litera przy opisie mówi czytelnikowi, czy liczba jest pomiarem, wyliczeniem czy szacunkiem.",
  },
  {
    key: "demo",
    type: "select",
    default: "off",
    label: "Dane demonstracyjne (odznaka „demo”)",
    group: CHART_HONESTY_GROUP,
    options: [
      { value: "off", label: "nie" },
      { value: "on", label: "tak" },
    ],
  },
  {
    key: "sourceDate",
    type: "text",
    label: "Data danych",
    group: CHART_HONESTY_GROUP,
    placeholder: "np. 2026-06-30",
  },
  {
    key: "sampleSize",
    type: "number",
    label: "Liczba obserwacji (n)",
    group: CHART_HONESTY_GROUP,
    min: 1,
    step: 1,
  },
  {
    key: "notesShows",
    type: "i18nText",
    rows: 2,
    label: "Co pokazuje",
    group: CHART_HONESTY_GROUP,
  },
  {
    key: "notesSurprising",
    type: "i18nText",
    rows: 2,
    label: "Co jest zaskakujące",
    group: CHART_HONESTY_GROUP,
  },
  {
    key: "notesHidden",
    type: "i18nText",
    rows: 2,
    label: "Czego nie pokazuje",
    group: CHART_HONESTY_GROUP,
    notes: (c) => missingNotesNotes(asStr(c.notesHidden_pl) || asStr(c.notesHidden_en), "chart"),
  },
  {
    // NUMER kategorii liczony od jednej, jak w edytorze bloku; adapter
    // widgetu przelicza go na indeks silnika.
    key: "forecastFrom",
    type: "number",
    label: "Prognoza od kategorii numer",
    group: CHART_FORECAST_GROUP,
    // Od drugiej: prognoza od pierwszej kategorii nie ma historii, a parser
    // takiej granicy nie przyjmuje.
    min: 2,
    step: 1,
    hint: "Puste = cały szereg jest historią. Numer 2 znaczy: prognoza od drugiej kategorii.",
    visibleWhen: (c) => capsOfKind(c.kind).forecast,
  },
  {
    key: "forecastBandPct",
    type: "number",
    label: "Pasmo niepewności ±%",
    group: CHART_FORECAST_GROUP,
    min: 0,
    max: 100,
    step: 1,
    visibleWhen: (c) => capsOfKind(c.kind).forecastBand,
    notes: (c, uiLang) => forecastNotes(notedChart(c, uiLang)),
  },
  {
    key: "stacked",
    type: "select",
    default: "off",
    label: "Skumulowany",
    options: [
      { value: "off", label: "nie" },
      { value: "on", label: "tak" },
    ],
    visibleWhen: (c) => capsOfKind(c.kind).stacking,
    tab: "style",
  },
  {
    key: "height",
    type: "number",
    label: "Wysokość (px)",
    hint: "Najmniejsza wysokość. Poziome słupki i małe wykresy rosną, gdy brakuje miejsca na wiersze.",
    default: CHART_HEIGHT_DEFAULT,
    min: 160,
    max: 640,
    step: 10,
    tab: "style",
  },
  {
    key: "showLegend",
    type: "select",
    default: "on",
    label: "Legenda",
    options: [
      { value: "on", label: "tak" },
      { value: "off", label: "nie" },
    ],
    visibleWhen: (c) => capsOfKind(c.kind).legend,
    tab: "style",
  },
  {
    key: "showGrid",
    type: "select",
    default: "on",
    label: "Siatka",
    options: [
      { value: "on", label: "tak" },
      { value: "off", label: "nie" },
    ],
    // Tarcza i mapa ciepła nie mają osi wartości, więc nie ma czego kreskować.
    visibleWhen: (c) => capsOfKind(c.kind).grid,
    tab: "style",
  },
  {
    key: "showValues",
    type: "select",
    default: "off",
    label: "Etykiety wartości",
    options: [
      { value: "off", label: "nie" },
      { value: "on", label: "tak" },
    ],
    visibleWhen: (c) => capsOfKind(c.kind).valueLabels,
    notes: (c, uiLang) =>
      valueLabelsNotes(widgetChartConfig({ kind: c.kind, data: c.data }, uiLang)),
    tab: "style",
  },
  {
    key: "animate",
    type: "select",
    default: "on",
    label: "Animuj pojawianie się",
    options: [
      { value: "on", label: "tak" },
      { value: "off", label: "nie" },
    ],
    tab: "style",
  },
  {
    // Procenty, a nie ułamek silnika; przelicza `widgetChartConfig`.
    key: "smoothing",
    type: "number",
    label: "Wygładzenie linii (%)",
    min: 0,
    max: 100,
    step: 5,
    default: 55,
    hint: "Ustaw 0, gdy skoki są prawdziwe albo dokument jest techniczny.",
    visibleWhen: (c) => capsOfKind(c.kind).smoothing,
    tab: "style",
  },
  // `seriesColors` to napis POZYCYJNY numerów slotów („3;4;8" - seria 1, 2, 3),
  // akcenty są indeksami liczonymi od zera, jak w bloku CMS.
  {
    key: "palette",
    type: "select",
    label: "Paleta kolorów",
    tab: "style",
    group: CHART_COLORS_GROUP,
    options: CHART_PALETTE_OPTIONS,
    default: "focus",
    hint: "Akcent wyróżnia jedną serię na tle pozostałych.",
    // Mostek, mapa ciepła i tornado kodują kolorem znak albo wartość
    // (`KIND_CAPS.palette` = false) - wybór palety nie zmienia tam rysunku.
    visibleWhen: (c) => capsOfKind(c.kind).palette,
  },
  {
    key: "seriesColors",
    type: "chartSeriesColors",
    label: "Kolory serii",
    tab: "style",
    group: CHART_COLORS_GROUP,
    visibleWhen: (c) => chartColorsBySeries(c.kind),
  },
  {
    key: "accentSeries",
    type: "chartAccent",
    label: "Seria wyróżniona",
    tab: "style",
    group: CHART_COLORS_GROUP,
    hint: "Pozostałe serie są tłem. Domyślnie pierwsza.",
    // W OBU PALETACH. Ranga serii wyróżnionej steruje też kształtem (linia
    // ciągła, znacznik koła; przerywanie i kreskowanie dalszych serii), więc
    // pole ukryte pod paletą kategorialną zostawiało zapisany wybór, który
    // nadal zmieniał rysunek, bez kontrolki do jego cofnięcia. Rodzaj, który
    // palety nie stosuje (`KIND_CAPS.palette` = false), rangi nie rysuje -
    // tak samo małe panele (`colorTarget: "panels"`): każdy panel ma jedną
    // farbę, a serii wyróżnionej rysunek nie czyta.
    visibleWhen: (c) => capsOfKind(c.kind).colorTarget === "series" && capsOfKind(c.kind).palette,
  },
  {
    key: "accentCategory",
    type: "chartAccent",
    label: "Wycinek wyróżniony",
    tab: "style",
    group: CHART_COLORS_GROUP,
    hint: "Domyślnie największy wycinek.",
    visibleWhen: (c) => chartColorsByCategory(c.kind),
  },
];
