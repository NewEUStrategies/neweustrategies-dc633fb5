// Opcje „Etykiety sekcji”, „Nagłówka animowanego” i „Tekstu rotującego”.
//
// Osobny plik, bo listy wariantów i kształtów leżą obok rendererów tych
// widgetów, a panel ma pokazywać tylko to, co wybrany wariant naprawdę rysuje.
import { asBool, asStr } from "@/lib/content-model/contentValue";
import {
  ANIMATED_MODES,
  ANIMATED_SHAPES,
  resolveAnimatedHeadingShape,
  type AnimatedHeadingShape,
} from "./animatedHeadingVariants";
import { autoInvertColor } from "./autoInvertColor";
import type { SchemaField } from "./schemas";
import {
  SECTION_LABEL_ARROWS,
  SECTION_LABEL_FONTS,
  SECTION_LABEL_VARIANTS,
  resolveAccentColor,
  type SectionLabelVariant,
} from "./sectionLabelVariants";

type Content = Record<string, unknown>;

const LEVEL_HINT = "H2 dzieli stronę na części, H3-H6 dzielą te części dalej.";
const levels = (...tags: readonly string[]) => tags.map((value) => ({ value }));
const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

/** Pola jednej grupy zakładki „Styl”; bez nazwy stoją w sekcji „Wygląd”. */
const look = (fields: readonly SchemaField[], group?: string): SchemaField[] =>
  fields.map((field) => ({ ...field, tab: "style", ...(group ? { group } : {}) }));

/**
 * Dawne własne wyrównanie. Ustawia tylko wiersze tekstu, który się łamie, więc
 * jeden wiersz stał tam, gdzie ramka, bez względu na wybór. Nowe widgety mają
 * jedno, wspólne „Wyrównanie zawartości”; zapisany wybór zostaje do cofnięcia.
 */
const SAVED_ALIGN: SchemaField = {
  key: "align",
  type: "select",
  label: "Wyrównanie wierszy",
  hint: "Działa, gdy tekst ma kilka wierszy. Cały widget przesuwa „Wyrównanie zawartości”.",
  options: [
    { value: "left", label: "do lewej" },
    { value: "center", label: "do środka" },
    { value: "right", label: "do prawej" },
  ],
  default: "left",
  visibleWhen: (c) => c.align === "center" || c.align === "right",
};

/* ── Etykieta sekcji ─────────────────────────────────────────────────────── */

export const DEFAULT_LABEL_VARIANT: SectionLabelVariant = "kinetic-signal-notch";

export const labelVariant = (stored: unknown): SectionLabelVariant =>
  SECTION_LABEL_VARIANTS.find(({ value }) => value === stored)?.value ?? DEFAULT_LABEL_VARIANT;

const NUMBER = ["indexNumber", "numberFont", "numberSize"];
const CATEGORY = ["category", "categoryFont", "categorySize"];
const PLAIN = ["showRule", "gapX", "gapY", ...NUMBER, ...CATEGORY];

/**
 * Ustawienia, których wariant NIE rysuje. Zgodność z rendererem sprawdza
 * `sectionLabelSettings.test.tsx`: zmienia każde ustawienie w każdym wariancie.
 */
const LABEL_IGNORES: Record<SectionLabelVariant, readonly string[]> = {
  "left-bar": PLAIN,
  "left-border": PLAIN,
  "small-corners": PLAIN,
  "only-text": PLAIN,
  "badge-filled": [...PLAIN, "titleFont"],
  "centered-rule": PLAIN,
  "centered-short-rule": PLAIN,
  "filled-bar": [...PLAIN, "titleFont"],
  "centered-underline": PLAIN,
  "slanted-ribbon-rule": [...PLAIN, "titleFont", "arrow"],
  "double-rule-centered": PLAIN,
  "editorial-index": CATEGORY,
  "double-deck-masthead": NUMBER,
  "bracket-label": [...NUMBER, ...CATEGORY],
  "kicker-tag-rule": ["gapY", ...NUMBER],
  "stacked-serif-lede": NUMBER,
  "dotted-leader": ["showRule", "gapY", "numberFont", ...CATEGORY],
  "numbered-rail": CATEGORY,
  "split-rule-duo": ["gapY", ...NUMBER],
  "ticker-strip": ["showRule", "gapY", ...NUMBER, ...CATEGORY],
  "underline-sweep": ["showRule", ...NUMBER, ...CATEGORY],
  // Rozmiar linku przypina tu arkusz (`.nes-kinetic-action`).
  "kinetic-signal-notch": ["gapY", "actionSize", ...NUMBER, ...CATEGORY],
};

const labelDraws = (setting: string) => (c: Content) =>
  !LABEL_IGNORES[labelVariant(c.variant)].includes(setting);
const labelLinks = (c: Content): boolean => asBool(c.showAction, true);

const labelAccent = (c: Content): string => asStr(c.accentColor) || asStr(c.color) || "brand";

const px = (key: string, label: string, extra?: Partial<SchemaField>): SchemaField => ({
  key,
  type: "number",
  unit: "px",
  label,
  min: 6,
  max: 200,
  placeholder: "z wariantu",
  ...extra,
});
const font = (
  key: string,
  label: string,
  visibleWhen: SchemaField["visibleWhen"],
): SchemaField => ({
  key,
  type: "select",
  label,
  options: SECTION_LABEL_FONTS,
  default: "inherit",
  visibleWhen,
});

export const SECTION_LABEL_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "label",
    type: "i18nText",
    label: "Etykieta sekcji",
    placeholder: "np. Najnowsze raporty",
  },
  {
    key: "indexNumber",
    type: "text",
    label: "Numer sekcji",
    placeholder: "np. 03",
    visibleWhen: labelDraws("indexNumber"),
  },
  {
    key: "category",
    type: "i18nText",
    label: "Kategoria",
    placeholder: "np. Analizy",
    visibleWhen: labelDraws("category"),
  },
  { key: "showAction", type: "bool", label: "Pokaż link", default: true, group: "Link" },
  {
    key: "action",
    type: "i18nText",
    label: "Tekst linku",
    placeholder: "np. więcej",
    visibleWhen: labelLinks,
    group: "Link",
  },
  { key: "href", type: "url", label: "Adres", visibleWhen: labelLinks, group: "Link" },
  ...look([
    {
      key: "variant",
      type: "select",
      label: "Wariant",
      options: SECTION_LABEL_VARIANTS,
      default: DEFAULT_LABEL_VARIANT,
    },
    {
      key: "accentColor",
      type: "color",
      label: "Kolor akcentu",
      inherited: (c) => ({ inheritedValue: resolveAccentColor(asStr(c.color) || "brand") }),
    },
    {
      key: "accentColorDark",
      type: "color",
      label: "Kolor akcentu w trybie ciemnym",
      inherited: (c) => ({
        inheritedValue: resolveAccentColor(autoInvertColor(labelAccent(c), "dark")),
      }),
    },
    {
      key: "showRule",
      type: "bool",
      label: "Pokaż linię",
      inherited: (c) => ({ default: labelVariant(c.variant) !== DEFAULT_LABEL_VARIANT }),
      visibleWhen: labelDraws("showRule"),
    },
    {
      key: "arrow",
      type: "select",
      label: "Strzałka przy linku",
      options: SECTION_LABEL_ARROWS,
      default: "arrow",
      visibleWhen: (c) => labelLinks(c) && labelDraws("arrow")(c),
    },
    px("gapX", "Odstęp poziomy (px)", { min: 0, max: 96, visibleWhen: labelDraws("gapX") }),
    px("gapY", "Odstęp pionowy (px)", { min: 0, max: 96, visibleWhen: labelDraws("gapY") }),
  ]),
  ...look(
    [
      font("titleFont", "Krój pisma", labelDraws("titleFont")),
      px("labelSize", "Rozmiar (px)"),
      { key: "labelColor", type: "color", label: "Kolor tekstu" },
    ],
    "Tekst etykiety",
  ),
  ...look(
    [
      px("actionSize", "Rozmiar (px)", {
        visibleWhen: (c) => labelLinks(c) && labelDraws("actionSize")(c),
      }),
      { key: "actionColor", type: "color", label: "Kolor tekstu", visibleWhen: labelLinks },
    ],
    "Tekst linku",
  ),
  ...look(
    [
      font("numberFont", "Krój pisma", labelDraws("numberFont")),
      px("numberSize", "Rozmiar (px)", { max: 160, visibleWhen: labelDraws("numberSize") }),
    ],
    "Numer sekcji",
  ),
  ...look(
    [
      font("categoryFont", "Krój pisma", labelDraws("categoryFont")),
      px("categorySize", "Rozmiar (px)", { visibleWhen: labelDraws("categorySize") }),
    ],
    "Kategoria",
  ),
];

/* ── Nagłówek animowany ──────────────────────────────────────────────────── */

const shapeFamily = (shape: string): string =>
  ["hover-line-", "hover-allsides-"].find((family) => shape.startsWith(family)) ?? "";
const MODE_FAMILY: Readonly<Record<string, string>> = {
  "hover-underline": "hover-line-",
  "hover-allsides": "hover-allsides-",
};

/** Kształty dostępne w trybie: efekty po najechaniu mają własne. */
export const headingShapes = (mode: unknown) =>
  ANIMATED_SHAPES.filter(({ value }) => shapeFamily(value) === (MODE_FAMILY[asStr(mode)] ?? ""));

/** Kształt po zmianie trybu: dotychczasowy albo pierwszy z nowej rodziny. */
export function shapeForMode(shape: unknown, mode: string): AnimatedHeadingShape {
  const current = resolveAnimatedHeadingShape(shape, mode);
  return headingShapes(mode).some(({ value }) => value === current)
    ? current
    : resolveAnimatedHeadingShape("", mode);
}

const rotates = (c: Content): boolean => c.mode === "rotate";
/** Kształt rysowany w czasie; efekty po najechaniu mają stałe tempo. */
const drawsShape = (c: Content): boolean => {
  const shape = resolveAnimatedHeadingShape(c.shape, c.mode);
  return shape !== "none" && shapeFamily(shape) === "";
};

export const ANIMATED_HEADING_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "mode",
    type: "select",
    label: "Efekt",
    options: ANIMATED_MODES,
    default: "highlight",
  },
  {
    key: "tag",
    type: "select",
    label: "Poziom",
    options: levels(...HEADINGS),
    default: "h2",
    hint: LEVEL_HINT,
  },
  {
    key: "textBefore",
    type: "i18nText",
    label: "Tekst przed",
    placeholder: "np. Dołącz",
    dynamicTags: true,
  },
  {
    key: "highlight",
    type: "i18nText",
    label: "Tekst z efektem",
    placeholder: "np. do nas",
    dynamicTags: true,
    visibleWhen: (c) => c.mode !== "rotate",
  },
  {
    key: "rotateWords",
    type: "i18nStringArray",
    label: "Zmieniające się teksty",
    hint: "Jeden tekst w linii.",
    dynamicTags: true,
    visibleWhen: (c) => c.mode === "rotate",
  },
  {
    key: "textAfter",
    type: "i18nText",
    label: "Tekst po",
    placeholder: "np. już dziś",
    dynamicTags: true,
  },
  ...look([
    {
      key: "shape",
      type: "select",
      label: "Kształt",
      options: ANIMATED_SHAPES,
      inherited: (c) => ({ default: resolveAnimatedHeadingShape("", c.mode) }),
    },
    SAVED_ALIGN,
  ]),
  ...look(
    [
      { key: "color", type: "color", label: "Kolor tekstu" },
      {
        key: "accentColor",
        type: "color",
        label: "Kolor tekstu z efektem i kształtu",
        inheritedValue: "#FA9346",
      },
    ],
    "Kolory",
  ),
  ...look(
    [
      {
        key: "durationMs",
        type: "number",
        label: "Czas animacji (ms)",
        min: 300,
        step: 100,
        default: 1600,
        visibleWhen: (c) => rotates(c) || drawsShape(c),
      },
      {
        key: "delayMs",
        type: "number",
        label: "Opóźnienie startu (ms)",
        min: 0,
        step: 100,
        default: 200,
        visibleWhen: drawsShape,
      },
      {
        key: "loop",
        type: "bool",
        label: "Powtarzaj",
        default: true,
        visibleWhen: (c) => !rotates(c) && drawsShape(c),
      },
    ],
    "Animacja",
  ),
];

/* ── Tekst rotujący ──────────────────────────────────────────────────────── */

const changesItself = (c: Content): boolean => asBool(c.auto, true);

export const TEXT_ROTATE_SCHEMA: ReadonlyArray<SchemaField> = [
  { key: "before", type: "i18nText", label: "Tekst przed", placeholder: "np. Buduj" },
  {
    key: "texts",
    type: "i18nStringArray",
    label: "Zmieniające się teksty",
    hint: "Jeden tekst w linii. Bez wersji angielskiej strona pokazuje polską.",
  },
  { key: "after", type: "i18nText", label: "Tekst po", placeholder: "np. z nami" },
  {
    key: "tag",
    type: "select",
    label: "Poziom",
    options: [...levels(...HEADINGS), { value: "span", label: "zwykły tekst" }],
    default: "h2",
    hint: LEVEL_HINT,
  },
  ...look([SAVED_ALIGN]),
  ...look(
    [
      { key: "color", type: "color", label: "Kolor tekstu" },
      { key: "accentColor", type: "color", label: "Kolor zmieniających się tekstów" },
    ],
    "Kolory",
  ),
  ...look(
    [
      { key: "auto", type: "bool", label: "Zmieniaj teksty", default: true },
      {
        key: "loop",
        type: "bool",
        label: "Zaczynaj od nowa po ostatnim",
        default: true,
        visibleWhen: changesItself,
      },
      {
        key: "rotationInterval",
        type: "number",
        label: "Czas jednego tekstu (ms)",
        min: 400,
        max: 20000,
        step: 100,
        default: 2200,
        visibleWhen: changesItself,
      },
      {
        key: "splitBy",
        type: "select",
        label: "Tekst pojawia się",
        options: [
          { value: "characters", label: "litera po literze" },
          { value: "words", label: "słowo po słowie" },
          { value: "lines", label: "cały naraz" },
        ],
        default: "characters",
      },
      {
        key: "staggerFrom",
        type: "select",
        label: "Od której strony",
        options: [
          { value: "first", label: "od początku" },
          { value: "last", label: "od końca" },
          { value: "center", label: "od środka" },
        ],
        default: "first",
        visibleWhen: (c) => c.splitBy !== "lines",
      },
      {
        key: "staggerDurationMs",
        type: "number",
        label: "Odstęp między częściami (ms)",
        min: 0,
        max: 500,
        step: 5,
        default: 30,
        visibleWhen: (c) => c.splitBy !== "lines",
      },
      {
        key: "transitionMs",
        type: "number",
        label: "Czas pojawiania się części (ms)",
        min: 80,
        max: 4000,
        step: 20,
        default: 450,
      },
    ],
    "Animacja",
  ),
];
