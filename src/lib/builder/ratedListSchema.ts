// Opcje widgetu „Lista z oceną”.
//
// Zakresy liczb i wartości domyślne są te same co w `RatedListView`: panel ma
// pokazywać to, co rysuje strona, także w dokumentach sprzed schematu.
import { asBool, asNum, asNumInRange, asStr } from "@/lib/content-model/contentValue";
import { resolveAuthorDisplay } from "./authorDisplay";
import { autoInvertColor } from "./autoInvertColor";
import { WEIGHTS } from "./postListSchema";
import type { SchemaField } from "./schemas";

type Content = Record<string, unknown>;
type When = SchemaField["visibleWhen"];

const isDynamic = (c: Content): boolean => c.source === "dynamic";
const on =
  (key: string, fallback: boolean) =>
  (c: Content): boolean =>
    asBool(c[key], fallback);

const inGroup = (group: string, fields: readonly SchemaField[], visibleWhen?: When) =>
  fields.map((field): SchemaField => ({
    ...field,
    group,
    visibleWhen: field.visibleWhen ?? visibleWhen,
  }));
const look = (group: string, fields: readonly SchemaField[], visibleWhen?: When) =>
  inGroup(group, fields, visibleWhen).map((field): SchemaField => ({ ...field, tab: "style" }));

const px = (key: string, label: string, min: number, max: number, value: number): SchemaField => ({
  key,
  type: "number",
  label,
  min,
  max,
  default: value,
});

/** Pozycje jedna pod drugą albo w siatce - nie w pasku przewijanym w bok. */
const stacked = (c: Content): boolean => c.scrollingMode !== "carousel";
const manyColumns = (c: Content): boolean =>
  ["columnsDesktop", "columnsTablet", "columnsMobile"].some((key) => asNum(c[key], 1) > 1);

/** Kolor i jego wersja na ciemnym tle; bez niej strona przelicza kolor sama. */
const colors = (key: string, label: string, light = "", dark = ""): SchemaField[] => [
  { key, type: "color", label, inheritedValue: light || undefined },
  {
    key: `${key}Dark`,
    type: "color",
    label: `${label} w trybie ciemnym`,
    inherited: (c) => ({
      inheritedValue: asStr(c[key]) ? autoInvertColor(asStr(c[key]), "dark") : dark || undefined,
    }),
  },
];

const FONTS: SchemaField["options"] = [
  { value: "display", label: "nagłówkowy" },
  { value: "sans", label: "bezszeryfowy" },
  { value: "serif", label: "szeryfowy" },
  { value: "mono", label: "o stałej szerokości znaków" },
];
const fixedWeights = WEIGHTS?.filter(({ value }) => value !== "" && value !== "300");

/** Skąd biorą się pozycje - edytor rysuje to pole nad listą pozycji. */
export const RATED_LIST_SOURCE: SchemaField = {
  key: "source",
  type: "select",
  label: "Skąd brać pozycje",
  options: [
    { value: "manual", label: "własna lista" },
    { value: "dynamic", label: "wpisy z serwisu" },
  ],
  default: "manual",
};

export const RATED_LIST_SCHEMA: ReadonlyArray<SchemaField> = [
  RATED_LIST_SOURCE,
  ...inGroup(
    "Które wpisy",
    [
      { key: "categoriesFilter", type: "categories", label: "Tylko z kategorii" },
      { key: "excludeCategories", type: "categories", label: "Bez kategorii", placeholder: "Brak" },
      { key: "tagsFilter", type: "tags", label: "Tylko z tagami" },
      { key: "excludeTags", type: "tags", label: "Bez tagów", placeholder: "Brak" },
      {
        key: "postFormatFilter",
        type: "select",
        label: "Format wpisu",
        options: [
          { value: "all", label: "wszystkie" },
          { value: "standard", label: "standardowy" },
          { value: "video", label: "wideo" },
          { value: "audio", label: "dźwięk" },
          { value: "gallery", label: "galeria" },
          { value: "quote", label: "cytat" },
          { value: "link", label: "link" },
        ],
        default: "all",
      },
      {
        key: "authorFilter",
        type: "text",
        label: "Autorzy",
        placeholder: "Imię Nazwisko, Inna Osoba",
        hint: "Imiona i nazwiska po przecinku.",
      },
      {
        key: "postIdsFilter",
        type: "posts",
        ordered: true,
        label: "Tylko te wpisy",
        hint: "W tej kolejności, dopóki sortujesz od najnowszych. Inne sortowanie ma pierwszeństwo.",
      },
      { key: "excludePostIds", type: "posts", label: "Bez tych wpisów" },
    ],
    isDynamic,
  ),
  ...inGroup(
    "Kolejność i liczba",
    [
      {
        key: "orderBy",
        type: "select",
        label: "Kolejność",
        options: [
          { value: "last_published", label: "od najnowszych" },
          { value: "title_asc", label: "alfabetycznie od A do Z" },
          { value: "title_desc", label: "alfabetycznie od Z do A" },
          { value: "random", label: "losowo" },
        ],
        default: "last_published",
      },
      px("numberOfPosts", "Liczba wpisów", 1, 50, 4),
      { key: "postOffset", type: "number", label: "Pomiń pierwsze wpisy", min: 0, default: 0 },
    ],
    isDynamic,
  ),
  ...inGroup("Co pokazać", [
    // Wpis z serwisu nie ma oceny, więc przełącznik niczego by nie włączał.
    {
      key: "showRating",
      type: "bool",
      label: "Pokaż ocenę",
      default: true,
      visibleWhen: (c) => c.source !== "dynamic",
    },
    { key: "showCategory", type: "bool", label: "Pokaż kategorię" },
    { key: "showDate", type: "bool", label: "Pokaż datę" },
    { key: "showExcerpt", type: "bool", label: "Pokaż zajawkę", default: true },
    { key: "showReadMore", type: "bool", label: "Pokaż link „Czytaj więcej”" },
    {
      key: "readMoreText",
      type: "i18nText",
      label: "Tekst linku",
      placeholder: "Czytaj więcej",
      visibleWhen: on("showReadMore", false),
    },
    { key: "showBookmark", type: "bool", label: "Pokaż ikonę zakładki" },
    { key: "showPostFormat", type: "bool", label: "Pokaż ikonę formatu" },
  ]),
  ...inGroup("Działanie", [
    {
      key: "scrollingMode",
      type: "select",
      label: "Długa lista",
      options: [
        { value: "none", label: "cała naraz" },
        { value: "scroll", label: "przewijana w ramce" },
        { value: "loadmore", label: "przycisk „Pokaż więcej”" },
        { value: "carousel", label: "przewijana w bok" },
      ],
      default: "none",
    },
    {
      ...px("scrollMaxHeightPx", "Wysokość ramki (px)", 120, 1200, 400),
      visibleWhen: (c) => c.scrollingMode === "scroll",
    },
    {
      ...px("pageSize", "Pozycji na raz", 1, 50, 4),
      visibleWhen: (c) => c.scrollingMode === "loadmore",
    },
  ]),
  ...[
    {
      key: "colorScheme",
      type: "select",
      label: "Tryb kolorów",
      options: [
        { value: "auto", label: "jak strona" },
        { value: "light", label: "zawsze jasny" },
        { value: "dark", label: "zawsze ciemny" },
      ],
      default: "auto",
    } satisfies SchemaField,
    {
      key: "gridBorders",
      type: "select",
      label: "Linie",
      options: [
        { value: "none", label: "brak" },
        { value: "between", label: "między pozycjami" },
        { value: "full", label: "ramka wokół listy" },
      ],
      default: "none",
    } satisfies SchemaField,
    {
      ...px("gridBorderWidthPx", "Grubość linii (px)", 0, 8, 1),
      visibleWhen: (c: Content) => asStr(c.gridBorders) !== "" && c.gridBorders !== "none",
    },
    {
      key: "gridBorderColor",
      type: "color",
      label: "Kolor linii",
      inheritedValue: "var(--border)",
      visibleWhen: (c) => asStr(c.gridBorders) !== "" && c.gridBorders !== "none",
    } satisfies SchemaField,
  ].map((field): SchemaField => ({ ...field, tab: "style" })),
  ...look("Kolumny i odstępy", [
    { ...px("columnsDesktop", "Liczba kolumn", 1, 6, 1), visibleWhen: stacked },
    {
      ...px("columnsTablet", "Liczba kolumn na tablecie", 1, 6, 1),
      inherited: (c) => ({ default: Math.min(asNumInRange(c.columnsDesktop, 1, 1, 6), 2) }),
      visibleWhen: stacked,
    },
    { ...px("columnsMobile", "Liczba kolumn na telefonie", 1, 3, 1), visibleWhen: stacked },
    {
      ...px("columnGapPx", "Odstęp kolumn (px)", 0, 120, 24),
      visibleWhen: (c) => !stacked(c) || manyColumns(c),
    },
    {
      ...px("rowGapPx", "Odstęp wierszy (px)", 0, 120, 28),
      visibleWhen: (c) => stacked(c) && manyColumns(c),
    },
    {
      ...px("itemSpacingPx", "Odstęp pozycji w jednej kolumnie (px)", 0, 80, 28),
      inherited: (c) => ({ default: Math.min(80, asNum(c.rowGapPx, 28)) }),
      visibleWhen: (c) => (stacked(c) && !manyColumns(c)) || c.gridBorders === "between",
    },
    px("itemPaddingPx", "Margines wewnętrzny pozycji (px)", 0, 40, 0),
  ]),
  ...look("Numeracja", [
    { key: "numberFont", type: "select", label: "Krój pisma", options: FONTS, default: "display" },
    { key: "numberWeight", type: "select", label: "Grubość", options: WEIGHTS, default: "" },
    px("numberSizePx", "Rozmiar (px)", 12, 240, 52),
    {
      key: "numberPosition",
      type: "select",
      label: "Miejsce",
      options: [
        { value: "behind", label: "za treścią, w prawym rogu" },
        { value: "left", label: "z lewej" },
        { value: "top", label: "nad tytułem" },
      ],
      default: "behind",
    },
    ...colors(
      "numberColor",
      "Kolor",
      "var(--td-li-light, rgb(35,31,32))",
      "var(--td-li-dark, rgb(250,147,70))",
    ),
    {
      key: "numberOpacity",
      type: "number",
      unit: "%",
      label: "Krycie (%)",
      min: 0,
      max: 100,
      placeholder: "z motywu",
    },
  ]),
  ...look("Tytuł", [
    { key: "titleFont", type: "select", label: "Krój pisma", options: FONTS, default: "display" },
    { key: "titleWeight", type: "select", label: "Grubość", options: fixedWeights, default: "700" },
    ...colors("titleColor", "Kolor"),
    { key: "titleHoverColor", type: "color", label: "Kolor po najechaniu" },
  ]),
  ...look(
    "Kategoria",
    [
      px("categorySizePx", "Rozmiar (px)", 8, 32, 11),
      {
        key: "categoryWeight",
        type: "select",
        label: "Grubość",
        options: fixedWeights,
        default: "700",
      },
      { key: "categoryUppercase", type: "bool", label: "Wielkie litery", default: true },
      ...colors("categoryColor", "Kolor", "#dc2626", autoInvertColor("#dc2626", "dark")),
    ],
    on("showCategory", false),
  ),
  ...look(
    "Autor i data",
    [px("metaSizePx", "Rozmiar (px)", 8, 20, 12), ...colors("metaColor", "Kolor")],
    (c) => asBool(c.showDate, false) || resolveAuthorDisplay(c, "pl").visible,
  ),
  ...look(
    "Zajawka",
    [px("excerptLines", "Liczba linii", 1, 10, 3), ...colors("excerptColor", "Kolor")],
    on("showExcerpt", true),
  ),
  ...look("Link „Czytaj więcej”", colors("readMoreColor", "Kolor"), on("showReadMore", false)),
  ...look(
    "Ikona zakładki",
    [px("bookmarkSizePx", "Rozmiar (px)", 10, 32, 16), ...colors("bookmarkColor", "Kolor")],
    on("showBookmark", false),
  ),
  ...look("Ikona formatu", colors("postFormatColor", "Kolor"), on("showPostFormat", false)),
];
