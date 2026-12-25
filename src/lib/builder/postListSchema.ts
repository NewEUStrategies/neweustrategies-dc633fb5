// Opcje widgetów „Lista wpisów” i „Karuzela wpisów”.
//
// Listy wariantów, sortowań i zakresy pochodzą z warstwy, która je czyta
// (`postListVariants`, `postListQuery`, `postListCarousel`), więc panel nie
// zaproponuje niczego, czego widget nie narysuje.
import {
  CAROUSEL_AUTOPLAY_DEFAULT_MS,
  CAROUSEL_AUTOPLAY_MAX_MS,
  CAROUSEL_AUTOPLAY_MIN_MS,
  carouselAutoplayEnabled,
} from "./postListCarousel";
import { POST_LIST_ORDER_BY } from "./postListQuery";
import {
  postListVariant,
  postListVariantUses,
  postListVariants,
  type PostListField,
  type PostListVariant,
  type PostListWidgetType,
} from "./postListVariants";
import type { SchemaField } from "./schemas";

type Content = Parameters<typeof postListVariant>[0];

const VARIANT_LABELS: Record<PostListVariant, string> = {
  card: "karty",
  "boxed-grid": "karty z tłem",
  minimal: "minimalny",
  classic: "klasyczny (duża okładka)",
  "flex-grid": "duży wpis i lista obok",
  overlay: "tytuł na okładce",
  list: "lista",
  "boxed-list": "lista z tłem",
  numbered: "lista numerowana",
  ranked: "ranking (numer i autor, bez obrazów)",
};

const ORDER_LABELS: Record<(typeof POST_LIST_ORDER_BY)[number], string> = {
  published_at: "data publikacji",
  created_at: "data utworzenia",
  title: "alfabetycznie",
  popular: "popularność",
  random: "losowo",
};

/** Grubość pisma; puste = z motywu. */
export const WEIGHTS: SchemaField["options"] = [
  { value: "", label: "z motywu" },
  ...["300", "400", "500", "600", "700", "800", "900"].map((value) => ({ value })),
];

const digit = (key: string, label: string): SchemaField => ({
  key,
  type: "select",
  label,
  options: [
    { value: "1", label: "tak" },
    { value: "0", label: "nie" },
  ],
  default: "1",
});

const NUMBERING: ReadonlyArray<SchemaField> = [
  { key: "indexSizePx", type: "number", label: "Rozmiar (px)", min: 12, max: 240, default: 52 },
  { key: "indexWeight", type: "select", label: "Grubość", options: WEIGHTS, default: "" },
  {
    key: "indexSide",
    type: "select",
    label: "Strona",
    options: [
      { value: "left", label: "lewa" },
      { value: "right", label: "prawa" },
    ],
    default: "right",
  },
  {
    key: "indexVAlign",
    type: "select",
    label: "Wysokość",
    options: [
      { value: "top", label: "równo z tytułem" },
      { value: "middle", label: "pośrodku" },
      { value: "bottom", label: "na dole" },
    ],
    default: "top",
  },
  {
    key: "indexColor",
    type: "color",
    label: "Kolor",
    inheritedValue: "var(--td-li-light, rgb(35,31,32))",
  },
  {
    key: "indexColorDark",
    type: "color",
    label: "Kolor w trybie ciemnym",
    inheritedValue: "var(--td-li-dark, rgb(250,147,70))",
  },
  {
    key: "indexOpacity",
    type: "number",
    unit: "%",
    label: "Krycie (%)",
    min: 0,
    max: 100,
    placeholder: "z motywu",
  },
];

const inGroup = (group: string, fields: readonly SchemaField[]): SchemaField[] =>
  fields.map((field) => ({ ...field, group }));

export function postListSchema(widget: PostListWidgetType): ReadonlyArray<SchemaField> {
  /** Pole działające w części wariantów; karuzela ma jeden zestaw dla wszystkich. */
  const variantField = (setting: PostListField, field: SchemaField): SchemaField[] => {
    if (widget === "carousel") return postListVariantUses(widget, "card", setting) ? [field] : [];
    const visibleWhen: SchemaField["visibleWhen"] = (c) =>
      postListVariantUses(
        widget,
        postListVariant({ variant: c.variant } as Content, widget),
        setting,
      );
    return [{ ...field, visibleWhen }];
  };
  const autoplays = (c: Record<string, unknown>) => carouselAutoplayEnabled(c as Content);

  const query: SchemaField[] = [
    { key: "categoriesCsv", type: "categories", label: "Tylko z kategorii" },
    {
      key: "excludeCategoriesCsv",
      type: "categories",
      label: "Bez kategorii",
      placeholder: "Brak",
    },
    { key: "tagsCsv", type: "tags", label: "Tylko z tagami" },
    { key: "excludeTagsCsv", type: "tags", label: "Bez tagów", placeholder: "Brak" },
    {
      key: "postFormat",
      type: "select",
      label: "Format wpisu",
      options: [
        { value: "", label: "wszystkie" },
        { value: "standard", label: "standardowy" },
        { value: "video", label: "wideo" },
        { value: "audio", label: "dźwięk" },
        { value: "gallery", label: "galeria" },
        { value: "quote", label: "cytat" },
      ],
      default: "",
    },
    { key: "authorId", type: "profile", label: "Autor" },
    {
      key: "includeIdsCsv",
      type: "posts",
      ordered: true,
      label: "Tylko te wpisy",
      hint: "W tej kolejności, dopóki sortujesz od najnowszych. Inne sortowanie ma pierwszeństwo.",
    },
    { key: "excludeIdsCsv", type: "posts", label: "Bez tych wpisów" },
    { key: "dateFrom", type: "date", label: "Data od" },
    { key: "dateTo", type: "date", label: "Data do" },
  ];

  const order: SchemaField[] = [
    {
      key: "orderBy",
      type: "select",
      label: "Kolejność",
      options: POST_LIST_ORDER_BY.map((value) => ({ value, label: ORDER_LABELS[value] })),
      default: "published_at",
    },
    {
      key: "orderDir",
      type: "select",
      label: "Kierunek",
      options: [
        { value: "desc", label: "malejąco" },
        { value: "asc", label: "rosnąco" },
      ],
      default: "desc",
      visibleWhen: (c) => c.orderBy !== "random",
    },
    {
      key: "popularDays",
      type: "number",
      label: "Okres popularności (dni)",
      min: 1,
      max: 365,
      default: 30,
      visibleWhen: (c) => c.orderBy === "popular",
    },
    { key: "limit", type: "number", label: "Liczba wpisów", min: 1, max: 100, default: 6 },
    {
      key: "offset",
      type: "number",
      label: "Pomiń pierwsze wpisy",
      min: 0,
      max: 1000,
      default: 0,
    },
  ];

  const behaviour: SchemaField[] = [
    ...(widget === "carousel"
      ? ([
          {
            key: "autoplay",
            type: "bool",
            label: "Przewijaj samoczynnie",
            hint: "Karuzela zatrzymuje się po najechaniu, przy obsłudze z klawiatury i przyciskiem pauzy. Czytelnicy z ustawieniem „ogranicz ruch” widzą ją nieruchomą.",
          },
          {
            key: "autoplayIntervalMs",
            type: "number",
            label: "Czas slajdu (ms)",
            min: CAROUSEL_AUTOPLAY_MIN_MS,
            max: CAROUSEL_AUTOPLAY_MAX_MS,
            step: 500,
            default: CAROUSEL_AUTOPLAY_DEFAULT_MS,
            visibleWhen: autoplays,
          },
        ] satisfies SchemaField[])
      : []),
    ...variantField("mobileScroll", {
      key: "mobileHorizontalScroll",
      type: "bool",
      label: "Przewijanie w bok na telefonie",
    }),
    {
      key: "uniqueOnPage",
      type: "bool",
      label: "Pomijaj wpisy pokazane wyżej",
      hint: "Wpis z wcześniejszej listy na tej stronie nie powtórzy się tutaj.",
    },
  ];

  const look: SchemaField[] = [
    {
      key: "variant",
      type: "select",
      label: "Wariant",
      options: postListVariants(widget).map((value) => ({ value, label: VARIANT_LABELS[value] })),
      default: "card",
    },
    ...variantField("columns", {
      key: "columns",
      type: "number",
      label: "Liczba kolumn",
      min: 1,
      max: 6,
      default: 3,
    }),
    ...variantField("imageAspect", {
      key: "imageAspect",
      type: "select",
      label: "Proporcje obrazu",
      options: [
        { value: "4/3", label: "4:3 (poziomo)" },
        { value: "3/4", label: "3:4 (pionowo)" },
        { value: "1/1", label: "1:1 (kwadrat)" },
        { value: "16/9", label: "16:9 (szeroko)" },
      ],
      default: "4/3",
    }),
    { key: "titleWeight", type: "select", label: "Grubość tytułu", options: WEIGHTS, default: "" },
    ...variantField("excerpt", {
      key: "excerptWeight",
      type: "select",
      label: "Grubość zajawki",
      options: WEIGHTS,
      default: "",
    }),
    ...inGroup(
      "Numeracja",
      NUMBERING.flatMap((field) => variantField("numbering", field)),
    ),
  ];

  return [
    ...inGroup("Które wpisy", query),
    ...inGroup("Kolejność i liczba", order),
    ...inGroup("Co pokazać", [
      ...variantField("cover", digit("showCover", "Pokaż obraz")),
      digit("showTitle", "Pokaż tytuł"),
      ...variantField("excerpt", digit("showExcerpt", "Pokaż zajawkę")),
    ]),
    ...inGroup("Działanie", behaviour),
    ...look.map((field): SchemaField => ({ ...field, tab: "style" })),
  ];
}
