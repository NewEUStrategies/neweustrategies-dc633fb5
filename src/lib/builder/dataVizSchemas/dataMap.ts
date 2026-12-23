// Schemat widgetu buildera `data-map` (kartogram) - pola panelu w kolejności
// wyświetlania.
//
// Do PR2 stał w `WIDGET_SCHEMAS` w `schemas.ts`; tam zostało jedno odwołanie
// (`"data-map": DATA_MAP_WIDGET_SCHEMA`), więc wpis jest TYM SAMYM obiektem co
// przed przeniesieniem. Nowe pola mapy danych dopisuje się TUTAJ - etykiety
// angielskie w `labelsEn.ts` (sekcja „data-map widget (PR2)"), a przypadki
// `visibleWhen` w bramce `schemaVisibleWhen.test.ts`.
import type { SchemaField } from "../schemas";
import { parseMapData } from "@/lib/charts/csv";
import { isSampleMap, SAMPLE_DATA_KEY } from "@/lib/charts/sampleData";
import {
  CHART_HONESTY_GROUP,
  CHART_PROVENANCE_OPTIONS,
  MAP_CLASS_OPTIONS,
  MAP_METHOD_OPTIONS,
  MAP_REGION_OPTIONS,
  MAP_SCHEME_OPTIONS,
  mapHasClasses,
} from "./shared";

const MAP_SCALE_GROUP = "Mapa / skala barw";

export const DATA_MAP_WIDGET_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "region",
    type: "select",
    default: "europe",
    label: "Region",
    options: MAP_REGION_OPTIONS,
  },
  { key: "title", type: "i18nText", label: "Tytuł" },
  { key: "description", type: "i18nText", label: "Opis" },
  {
    key: "data",
    type: "mapData",
    label: "Dane krajów",
    rows: 6,
    // Pole danych (`MapDataField`): textarea, wklejenie arkusza, import
    // z podglądem i arkusz mapy z nazwami krajów i podglądem.
    hint: "Jeden kraj w wierszu: „KOD; wartość”, np. „PL; 12,5”. Zakres wklejony z Excela albo Arkuszy Google zamieni się sam, a „Edytuj w arkuszu” pokaże nazwy krajów.",
    note: (c) =>
      isSampleMap(parseMapData(typeof c.data === "string" ? c.data : "")) ? SAMPLE_DATA_KEY : null,
  },
  { key: "unit", type: "text", label: "Jednostka", placeholder: "np. %, mln" },
  {
    key: "showLegend",
    type: "select",
    default: "on",
    label: "Legenda",
    options: [
      { value: "on", label: "tak" },
      { value: "off", label: "nie" },
    ],
    group: "Wygląd",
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
    group: "Wygląd",
  },
  { key: "source", type: "i18nText", label: "Źródło danych" },
  { key: "caption", type: "i18nText", label: "Podpis pod mapą" },
  // ---- Mapa / skala barw (PR2) ----
  // Klucze czyta adapter `widgetMapConfig` (`src/lib/charts/widgetConfig.ts`).
  // Brak zapisu każdego z nich daje mapę sprzed PR2: niebieską, ciągłą.
  {
    key: "scheme",
    type: "mapScheme",
    label: "Schemat barw",
    group: MAP_SCALE_GROUP,
    options: MAP_SCHEME_OPTIONS,
    hint: "Rozbieżny pokazuje wartości poniżej i powyżej środka skali.",
  },
  {
    key: "classes",
    type: "select",
    default: "0",
    label: "Liczba klas",
    group: MAP_SCALE_GROUP,
    options: MAP_CLASS_OPTIONS,
    hint: "Klasy łatwiej porównać z legendą, skala ciągła pokazuje każdą różnicę.",
  },
  {
    key: "method",
    type: "select",
    default: "quantile",
    label: "Metoda podziału",
    group: MAP_SCALE_GROUP,
    options: MAP_METHOD_OPTIONS,
    hint: "Kwantyle dają podobną liczbę krajów w każdej klasie. Przy równych przedziałach jeden odstający kraj może zostawić klasy puste.",
    visibleWhen: (c) => mapHasClasses(c.classes),
  },
  {
    // Napis, nie `number`: przecinek dziesiętny, jak cel i pasmo wykresu.
    key: "midpoint",
    type: "text",
    label: "Środek skali",
    group: MAP_SCALE_GROUP,
    placeholder: "np. 0",
    hint: "Na przykład średnia UE. Puste = 0.",
    visibleWhen: (c) => c.scheme === "diverging",
  },
  // ---- Uczciwość (PR2) - te same pola co przy wykresie ----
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
  { key: "notesShows", type: "i18nText", label: "Co pokazuje", group: CHART_HONESTY_GROUP },
  {
    key: "notesSurprising",
    type: "i18nText",
    label: "Co jest zaskakujące",
    group: CHART_HONESTY_GROUP,
  },
  {
    key: "notesHidden",
    type: "i18nText",
    label: "Czego nie pokazuje",
    group: CHART_HONESTY_GROUP,
  },
];
