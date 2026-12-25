// Schemat widgetu buildera `data-map` (kartogram) - pola panelu w kolejności
// wyświetlania.
//
// Do PR2 stał w `WIDGET_SCHEMAS` w `schemas.ts`; tam zostało jedno odwołanie
// (`"data-map": DATA_MAP_WIDGET_SCHEMA`), więc wpis jest TYM SAMYM obiektem co
// przed przeniesieniem. Nowe pola mapy danych dopisuje się TUTAJ - etykiety
// angielskie w `labelsEn.ts`, a przypadki `visibleWhen` w bramce
// `schemaVisibleWhen.test.ts`. Kolejność, grupy i nazwy są te same co w opcjach
// bloku (`admin/blocks/options/forms/charts.ts`).
import type { SchemaField } from "../schemas";
import { parseMapData } from "@/lib/charts/csv";
import { missingNotesNotes, sampleMapNotes } from "@/lib/charts/editorNotes";
import { asStr } from "@/lib/content-model/contentValue";
import {
  CHART_HONESTY_GROUP,
  CHART_NUMBER,
  CHART_PROVENANCE_OPTIONS,
  MAP_CLASS_OPTIONS,
  MAP_METHOD_OPTIONS,
  MAP_REGION_OPTIONS,
  MAP_SCHEME_OPTIONS,
  mapHasClasses,
} from "./shared";

const MAP_SCALE_GROUP = "Skala barw";

export const DATA_MAP_WIDGET_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "region",
    type: "select",
    default: "europe",
    label: "Region",
    options: MAP_REGION_OPTIONS,
  },
  { key: "focusCountries", type: "mapFocus", label: "Państwo" },
  { key: "title", type: "i18nText", label: "Tytuł" },
  { key: "description", type: "i18nText", rows: 2, label: "Opis" },
  {
    key: "data",
    type: "mapData",
    label: "Dane krajów",
    rows: 6,
    // Pole danych (`MapDataField`): textarea, wklejenie arkusza, import
    // z podglądem i arkusz mapy z nazwami krajów i podglądem.
    hint: "Jeden kraj w wierszu: „KOD; wartość”, np. „PL; 12,5”. Zakres wklejony z Excela albo Arkuszy Google zamieni się sam, a „Otwórz arkusz” pokaże nazwy krajów.",
    notes: (c) => sampleMapNotes(parseMapData(asStr(c.data))),
  },
  { key: "unit", type: "text", label: "Jednostka", placeholder: "np. %, mln" },
  { key: "source", type: "i18nText", label: "Źródło danych" },
  { key: "caption", type: "i18nText", rows: 2, label: "Podpis pod mapą" },
  // Te same pola co przy wykresie.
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
    notes: (c) => missingNotesNotes(asStr(c.notesHidden_pl) || asStr(c.notesHidden_en), "map"),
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
  // Brak zapisu każdego z tych kluczy daje mapę sprzed ich wprowadzenia: niebieską
  // i ciągłą (`widgetMapConfig`).
  {
    key: "scheme",
    type: "mapScheme",
    label: "Schemat barw",
    tab: "style",
    group: MAP_SCALE_GROUP,
    options: MAP_SCHEME_OPTIONS,
    hint: "Rozbieżny pokazuje wartości poniżej i powyżej środka skali.",
  },
  {
    key: "classes",
    type: "select",
    default: "0",
    label: "Liczba klas",
    tab: "style",
    group: MAP_SCALE_GROUP,
    options: MAP_CLASS_OPTIONS,
    hint: "Klasy łatwiej porównać z legendą, skala ciągła pokazuje każdą różnicę.",
  },
  {
    key: "method",
    type: "select",
    default: "quantile",
    label: "Metoda podziału",
    tab: "style",
    group: MAP_SCALE_GROUP,
    options: MAP_METHOD_OPTIONS,
    hint: "Kwantyle dają podobną liczbę krajów w każdej klasie. Przy równych przedziałach jeden odstający kraj może zostawić klasy puste.",
    visibleWhen: (c) => mapHasClasses(c.classes),
  },
  {
    key: "midpoint",
    ...CHART_NUMBER,
    label: "Środek skali",
    tab: "style",
    group: MAP_SCALE_GROUP,
    hint: "Na przykład średnia UE. Puste = 0.",
    visibleWhen: (c) => c.scheme === "diverging",
  },
];
