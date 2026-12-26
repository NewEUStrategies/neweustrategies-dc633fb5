// Declarative widget content schemas.
// Single source of truth for the simple widget content editors.
// Complex list-style widgets (accordion, tabs, pricing) keep custom editors.
import type { Json, WidgetType } from "./types";
import { asBool } from "@/lib/content-model/contentValue";
import type { FieldNote } from "@/lib/content-model/fieldNote";
import { CLUB_HUB_DEFAULTS } from "./clubHub";
import { SOCIAL_ICONS_SCHEMA } from "./socialIconsSchema";
import {
  CONTACT_FORM_SCHEMA,
  JOIN_US_SCHEMA,
  LOGIN_FORM_SCHEMA,
  LOST_PASSWORD_FORM_SCHEMA,
  NEWSLETTER_SCHEMA,
  REGISTER_FORM_SCHEMA,
  RESET_PASSWORD_FORM_SCHEMA,
} from "./formSchemas";
import {
  ANIMATED_HEADING_SCHEMA,
  SECTION_LABEL_SCHEMA,
  TEXT_ROTATE_SCHEMA,
} from "./headingSchemas";
import { postListSchema } from "./postListSchema";
import { RATED_LIST_SCHEMA } from "./ratedListSchema";
import { MAP_REGION_OPTIONS } from "./dataVizSchemas/shared";
import { CHART_WIDGET_SCHEMA } from "./dataVizSchemas/chart";
import { DATA_MAP_WIDGET_SCHEMA } from "./dataVizSchemas/dataMap";
import {
  PROMO_CARD_DEFAULTS,
  PROMO_CARD_RATIOS,
  promoCardImageSize,
  promoCardRatio,
  type PromoCardRatio,
} from "./promoCard";

// Opcje regionów map, palety, kierunku, pochodzenia i wiarygodności oraz
// schematy widgetów `chart` i `data-map` żyją w `./dataVizSchemas/*`
// (wspólne stałe w `shared.ts`). `MAP_REGION_OPTIONS` jest importowane wyżej,
// bo pole `region` ma też widget `feature-corridor-map`.

/**
 * Proporcje kadru karty promocyjnej - opcje WYPROWADZONE z `PROMO_CARD_RATIOS`,
 * dokładnie jak regiony map w `dataVizSchemas/shared.ts`. Etykieta jest literałem (schemat trzyma
 * napisy źródłowe), ale tablica jest typowana `Record<PromoCardRatio, string>`,
 * więc proporcja dopisana do modelu bez etykiety NIE SKOMPILUJE SIĘ, a etykieta
 * dla proporcji, której model nie zna, jest niewyrażalna.
 */
const PROMO_CARD_RATIO_LABEL_PL: Record<PromoCardRatio, string> = {
  "21:9": "21:9 (panorama)",
  "16:9": "16:9 (wideo)",
  "3:2": "3:2 (foto)",
  "4:3": "4:3",
  "1:1": "1:1 (kwadrat)",
  "4:5": "4:5 (pion)",
  "3:4": "3:4 (pion)",
  auto: "stała wysokość (px)",
};

const PROMO_CARD_RATIO_OPTIONS: ReadonlyArray<{ value: string; label: string }> =
  PROMO_CARD_RATIOS.map((value) => ({ value, label: PROMO_CARD_RATIO_LABEL_PL[value] }));

/**
 * Wspólna podpowiedź widgetów `post-*`. Od naprawy wycieku danych
 * przykładowych widget bez kontekstu wpisu renderuje `null` poza kanwą
 * buildera - redaktor musi to wiedzieć, zanim wstawi go do nagłówka.
 */
const POST_CTX_HINT = "Widget pokazuje dane otwartego wpisu. Na innych stronach jest ukryty.";

export const IMAGE_ALT_HINT =
  "Co widać na obrazie - dla czytników ekranu i wyszukiwarek. Zostaw puste tylko przy obrazie ozdobnym.";

export type FieldType =
  | "text" // single-line, language-agnostic
  | "i18nText" // single-line, separate PL/EN values stored as `${key}_pl|_en`
  | "i18nHtml" // textarea HTML, separate PL/EN values
  | "url"
  | "image" // URL input + file upload to storage
  | "icon" // Lucide icon picker (searchable library)
  | "number"
  | "select"
  | "bool" // real boolean switch - NEVER model an on/off setting as a "0"/"1" select
  | "color" // hex color with native picker + text fallback ("" = inherit)
  | "textarea"
  | "chartData" // textarea CSV + spreadsheet dialog with live chart preview
  | "mapData" // textarea "KOD; wartość" + import z pliku (xlsx/csv)
  | "stringArray" // textarea with one item per line
  | "i18nStringArray" // textarea with one item per line, stored as `${key}_pl|_en`
  | "eventPicker" // select wydarzenia z WEWNĘTRZNEGO modułu wydarzeń (zapisuje id)
  | "date" // data "RRRR-MM-DD" z kalendarza
  | "categories" // kategorie wpisów, adresy po przecinku (puste = wszystkie)
  | "tags" // tagi wpisów, adresy po przecinku (puste = wszystkie)
  | "posts" // wpisy wybierane po tytule, identyfikatory po przecinku
  | "profile" // osoba z serwisu (zapisuje identyfikator)
  | "topics" // kategorie i tagi do wyboru przez czytelnika, lista adresów
  | "club" // klub dyskusyjny (zapisuje końcówkę adresu)
  | "clubTopic" // temat klubów (puste = wszystkie)
  | "menu" // menu z Wygląd → Menu (zapisuje klucz)
  | "focalPoint" // punkt obrazu, który zostaje w kadrze (`object-position`)
  | "formFields" // własne pola formularza: lista obiektów, dawniej wiersze JSON
  // Pola widgetów wizualizacji danych (PR2). Każde rysuje WŁASNY komponent
  // z `src/components/admin/charts/*` (propsy `SchemaFieldEditorProps` niżej),
  // bo zapis bywa wielokluczowy (`setContentPatch`) i potrzebuje hooków.
  | "chartSeriesColors" // kolory serii wykresu, napis pozycyjny "3;4;8"
  | "chartAccent" // seria (albo kategoria) wyróżniona akcentem palety ról
  | "mapScheme" // schemat barw kartogramu
  | "mapFocus"; // państwa pokazane zamiast całego regionu mapy

/**
 * Zmiana WIELU kluczy treści widgetu w jednym zapisie - jeden krok historii
 * buildera (jedno cofnięcie). `undefined` USUWA klucz z treści.
 */
export type ContentPatch = Readonly<Record<string, Json | undefined>>;

export interface SchemaField {
  /** Storage key for non-i18n fields, OR base key (without `_pl|_en`) for i18n fields. */
  key: string;
  /**
   * Klucze HISTORYCZNE tego samego ustawienia, czytane gdy klucz kanoniczny jest
   * pusty. Panel pokazuje wtedy starą wartość (zamiast pustego pola nad
   * działającym ustawieniem), ale zapisuje ZAWSZE `key` - treść migruje sama
   * przy pierwszej edycji. Renderer musi rozumieć oba klucze; bramka wierności
   * ustawień pilnuje, że tak jest.
   */
  legacyKeys?: ReadonlyArray<string>;
  type: FieldType;
  label: string;
  placeholder?: string;
  /**
   * Kolor FAKTYCZNIE użyty, gdy pole jest puste - panel pokazuje go jako
   * próbkę zamiast pustego kwadratu („z motywu").
   */
  inheritedValue?: string;
  /** For number fields. */
  min?: number;
  max?: number;
  step?: number;
  /** Miejsca po przecinku w polu liczby; bez wpisu wynikają ze `step`. */
  precision?: number;
  /** Odczyt liczby, którą starsza treść trzyma jako napis; `null` = brak. */
  readNumber?: (stored: unknown) => number | null;
  /**
   * Zapis liczby inny niż liczba w polu: `px` = tekst („16px”), `%` = ułamek
   * 0-1. Zakres i krok podaje się w jednostce pola.
   */
  unit?: "px" | "%";
  /** Optional default value used when content has no value yet. */
  default?: number | string | boolean;
  /** Domyślna wartość albo dziedziczony kolor, gdy zależą od innych ustawień. */
  inherited?: (
    content: Record<string, unknown>,
  ) => Partial<Pick<SchemaField, "default" | "inheritedValue">>;
  /** Dla `posts`: kolejność na liście ma znaczenie. */
  ordered?: true;
  /** Dla opisu obrazu: klucz z adresem tego obrazu - z niego AI proponuje opis. */
  describes?: string;
  /** Dla tekstów: przycisk wstawiania znaczników, które strona zamienia na dane. */
  dynamicTags?: true;
  /**
   * Dokąd prowadzi pole `url`; bez wpisu - do strony serwisu. Adresom pliku
   * i stronom zewnętrznym panel nie podpowiada podstron.
   */
  address?: "file" | "external";
  /**
   * Dla list wyboru. `retired` = zapis, którego lista już nie proponuje (rysuje
   * to samo co inna opcja), ale pokazuje go, gdy widget go ma.
   */
  options?: ReadonlyArray<{ value: string; label?: string; retired?: boolean }>;
  /** Wysokość pola wielowierszowego; pole `i18nText` z `rows` też jest wielowierszowe. */
  rows?: number;
  /** Optional hint shown under the control. */
  hint?: string;
  /**
   * Rekomendowany rozmiar pliku dla pola `image`, LICZONY z treści widgetu.
   *
   * Statyczna podpowiedź (`hint`) nie umie tego powiedzieć: zalecany rozmiar
   * zależy od tego, jaki kadr i jaką szerokość redakcja wybrała przed chwilą w
   * sąsiednich kontrolkach. Zwracamy więc same LICZBY, a napis („Zalecany
   * rozmiar: 1024 × 576 px") składa panel w swoim języku - dzięki temu
   * rekomendacja nie wchodzi do słownika etykiet i nie może się z nim rozjechać.
   *
   * `null` = to pole nie ma rekomendacji.
   */
  recommendedSize?: (content: Record<string, unknown>) => { width: number; height: number } | null;
  /** Show only when this predicate returns true (against full content object). */
  visibleWhen?: (content: Record<string, unknown>) => boolean;
  /** `style` = jak widget wygląda. Bez wpisu pole należy do treści - jak w `blockFields`. */
  tab?: "style";
  /** Optional group label to visually cluster related fields in the editor. */
  group?: string;
  /**
   * Nazwa rzeczy, której dotyczy pole (np. pole formularza „Telefon"). Pola z tą
   * samą nazwą stoją w grupie w jednym zwijanym wierszu, więc ich etykiety mogą
   * być krótkie („Wymagane", „Etykieta").
   */
  row?: string;
  /** `show` = przełącznik całego wiersza, `require` = dopisek „wymagane" przy nazwie. */
  rowRole?: "show" | "require";
  /** Dla `focalPoint`: klucz obrazu, na którym wskazuje się punkt. */
  imageKey?: string;
  /**
   * Ostrzeżenie LICZONE z wartości pola (pole i18n: oba języki) - panel
   * pokazuje notkę pod kontrolką, zapisu nie blokuje (decyzja należy do
   * redakcji). Regułę i napis trzyma panel (`SchemaFieldControl`), schemat
   * tylko ją wskazuje - jak `type` wskazuje kontrolkę.
   */
  warning?: SchemaFieldWarning;
  /** Uwagi pod polem LICZONE z treści; `uiLang` zapisuje w nich liczby. Zapisu nie blokują. */
  notes?: (content: Record<string, unknown>, uiLang: "pl" | "en") => readonly FieldNote[];
}

/**
 * Reguły ostrzeżeń pól schematu:
 *   * `newsletterConsentMentionsMeasurement` (I9d-Y2b, R1.24; przegląd R1 -
 *     ui-r1-2) - WŁASNY tekst zgody na newsletter (treść zgody widżetu
 *     „Dołącz do nas", etykieta zapisu do newslettera w formularzu kontaktu
 *     i rejestracji) wspomina pomiar otwarć i kliknięć. Zapis przez formularz
 *     nie daje zgody na pomiar - pomiar ma osobne pole - więc taki tekst
 *     wprowadzałby czytelnika w błąd. Lustro kontroli Y2b-K5b runbooka
 *     i ostrzeżeń panelu newslettera (`consentTextRules.ts`).
 */
export type SchemaFieldWarning = "newsletterConsentMentionsMeasurement";

/**
 * Propsy komponentu, który rysuje pole o typie spoza zestawu podstawowego
 * (`chartSeriesColors`, `chartAccent`, `mapScheme`, `mapFocus`). `SchemaFieldControl`
 * przekazuje je bez zmian, a `setContentPatch` pochodzi od wołającego panelu
 * i zapisuje kilka kluczy jako JEDEN krok historii.
 */
export interface SchemaFieldEditorProps {
  field: SchemaField;
  content: Record<string, unknown>;
  lang: "pl" | "en";
  setContent: (key: string, value: Json) => void;
  setContentPatch: (patch: ContentPatch) => void;
}

const readsCustomText = (c: Record<string, unknown>): boolean => c.source === "custom";

/** Ustawienia darowizn, które rysuje tylko część wariantów (`DonationsWidgetView`). */
const DONATIONS_VARIANTS_WITH: Readonly<Record<string, ReadonlyArray<string>>> = {
  subtitle: ["hero", "progress", "stats-strip", "compact-card", "thermometer"],
  goalCents: ["hero", "progress", "thermometer"],
  showMonth: ["hero", "progress", "stats-strip", "compact-card"],
  showCount: ["hero", "progress", "stats-strip", "inline-bar"],
  showRecent: ["thermometer"],
};

function donationsVariantShows(key: string): (content: Record<string, unknown>) => boolean {
  return (c) => DONATIONS_VARIANTS_WITH[key].includes(String(c.variant || "hero"));
}

/** Widgety „Kategorie" i „Tagi": ta sama lista linków do archiwów. */
const taxonomyListFields = (limit: string): ReadonlyArray<SchemaField> => [
  {
    key: "order",
    type: "select",
    label: "Kolejność",
    options: [
      { value: "added", label: "od najstarszych" },
      { value: "name", label: "alfabetycznie" },
    ],
    default: "added",
  },
  {
    key: "limit",
    type: "number",
    label: limit,
    min: 0,
    max: 100,
    default: 0,
    hint: "0 = wszystkie.",
  },
];

// Empty schemas mean "use the custom editor branch" or "no editable fields".
export const WIDGET_SCHEMAS: Partial<Record<WidgetType, ReadonlyArray<SchemaField>>> = {
  heading: [
    { key: "text", type: "i18nText", label: "Tekst" },
    { key: "subtitle", type: "i18nText", label: "Podtytuł" },
    {
      key: "tag",
      type: "select",
      default: "h2",
      label: "Poziom",
      options: ["h1", "h2", "h3", "h4", "h5", "h6"].map((v) => ({ value: v })),
      hint: "H2 dzieli stronę na części, H3-H6 dzielą te części dalej.",
    },
    {
      key: "variant",
      type: "select",
      default: "default",
      label: "Wariant",
      options: [
        { value: "default", label: "klasyczny" },
        { value: "gradient", label: "gradient" },
        { value: "outlined", label: "obrysowany" },
        { value: "highlight", label: "podkreślony" },
        { value: "uppercase", label: "wersaliki" },
        { value: "serif", label: "krój szeryfowy" },
      ],
      tab: "style",
    },
    {
      key: "gradientFrom",
      type: "color",
      label: "Gradient - kolor 1",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "gradientTo",
      type: "color",
      label: "Gradient - kolor 2",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "gradientAngle",
      type: "number",
      label: "Gradient - kąt (°)",
      min: 0,
      max: 360,
      step: 5,
      default: 90,
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "highlightColor",
      type: "color",
      label: "Kolor podkreślenia",
      visibleWhen: (c) => c.variant === "highlight",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "outlineColor",
      type: "color",
      label: "Kolor obrysu",
      visibleWhen: (c) => c.variant === "outlined",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "sizePreset",
      type: "select",
      label: "Rozmiar",
      options: [
        { value: "", label: "z motywu (jak tytuły wpisów)" },
        { value: "sm", label: "mały" },
        { value: "md", label: "średni" },
        { value: "lg", label: "duży" },
        { value: "xl", label: "bardzo duży" },
        { value: "display", label: "największy" },
      ],
      tab: "style",
      group: "Rozmiary tekstu",
    },
    {
      key: "sizePx",
      type: "number",
      label: "Tytuł (px)",
      min: 8,
      max: 200,
      hint: "Ma pierwszeństwo przed polem „Rozmiar”. Na telefonie duży nagłówek zmniejsza się, żeby zmieścić się na ekranie.",
      tab: "style",
      group: "Rozmiary tekstu",
      placeholder: "auto",
    },
    {
      key: "titleWeight",
      type: "select",
      label: "Grubość tytułu",
      options: [
        { value: "", label: "domyślna" },
        { value: "300", label: "300" },
        { value: "400", label: "400" },
        { value: "500", label: "500" },
        { value: "600", label: "600" },
        { value: "700", label: "700" },
        { value: "800", label: "800" },
        { value: "900", label: "900" },
      ],
      tab: "style",
      group: "Rozmiary tekstu",
    },
    {
      key: "subtitleSizePx",
      type: "number",
      label: "Podtytuł (px)",
      min: 8,
      max: 120,
      hint: "Taki sam na każdym ekranie.",
      tab: "style",
      group: "Rozmiary tekstu",
      placeholder: "auto",
    },
    // Uwaga: `authorSizePx` / `authorAvatarSizePx` NIE należą do nagłówka.
    // Były skopiowane ze schematu slidera (jedyny czytelnik: sliderVariants),
    // więc panel nagłówka pokazywał dwa pola bez żadnego efektu w renderze.
    {
      key: "subtitleWeight",
      type: "select",
      label: "Grubość podtytułu",
      options: [
        { value: "", label: "domyślna" },
        { value: "300", label: "300" },
        { value: "400", label: "400" },
        { value: "500", label: "500" },
        { value: "600", label: "600" },
        { value: "700", label: "700" },
      ],
      tab: "style",
      group: "Rozmiary tekstu",
    },
    {
      key: "href",
      type: "url",
      label: "Link",
      group: "Link i ikona",
    },
    {
      key: "target",
      type: "select",
      default: "self",
      label: "Otwieraj w nowej karcie",
      options: [
        { value: "self", label: "nie" },
        { value: "blank", label: "tak" },
      ],
      visibleWhen: (c) => typeof c.href === "string" && c.href.length > 0,
      group: "Link i ikona",
    },
    {
      key: "iconName",
      type: "icon",
      label: "Ikona",
      group: "Link i ikona",
    },
    {
      key: "iconPosition",
      type: "select",
      default: "left",
      label: "Pozycja ikony",
      options: [
        { value: "left", label: "po lewej" },
        { value: "right", label: "po prawej" },
      ],
      visibleWhen: (c) => typeof c.iconName === "string" && c.iconName.length > 0,
      tab: "style",
    },
  ],
  text: [
    { key: "html", type: "i18nHtml", label: "Treść", rows: 6 },
    {
      key: "columns",
      type: "number",
      label: "Liczba kolumn",
      min: 1,
      max: 4,
      hint: "Tekst układa się w kolumny jak w gazecie. Na telefonie zawsze jedna, na tablecie najwyżej dwie.",
      tab: "style",
      default: 1,
    },
    {
      key: "dropCap",
      type: "select",
      default: "off",
      label: "Duża pierwsza litera",
      options: [
        { value: "off", label: "nie" },
        { value: "on", label: "tak" },
      ],
      tab: "style",
    },
  ],
  image: [
    // Renderer umie podstawić logo witryny z Opcji motywu (razem z wariantem
    // dark), ale wyłącznie ten klucz to włącza - bez kontrolki jedyną drogą był
    // przypadek: alt zawierający słowo "logo".
    {
      key: "useSiteLogo",
      type: "select",
      label: "Logo serwisu",
      options: [
        { value: "", label: "nie - obraz wybrany tutaj" },
        { value: "main", label: "główne" },
        { value: "mobile", label: "na telefon" },
        { value: "transparent", label: "na przezroczystym tle" },
      ],
      default: "",
      hint: "Logo ustawia się w Wygląd → Opcje motywu. Obraz wybrany tutaj pokaże się tylko wtedy, gdy serwis nie ma logo.",
    },
    { key: "src", type: "url", label: "Obraz", placeholder: "https://..." },
    {
      key: "srcDark",
      type: "url",
      label: "Obraz w trybie ciemnym",
      hint: "Puste = ten sam co w trybie jasnym.",
    },
    {
      key: "alt",
      type: "i18nText",
      label: "Opis obrazu",
      hint: IMAGE_ALT_HINT,
      describes: "src",
    },
    { key: "caption", type: "i18nText", label: "Podpis" },
    {
      key: "variant",
      type: "select",
      default: "default",
      label: "Wariant",
      options: [
        { value: "default", label: "domyślny" },
        { value: "rounded", label: "zaokrąglony" },
        { value: "circle", label: "okrąg" },
        { value: "polaroid", label: "polaroid" },
        { value: "shadow", label: "z cieniem" },
        { value: "frame", label: "w ramce" },
        { value: "zoom-hover", label: "powiększany po najechaniu" },
      ],
      tab: "style",
    },
    {
      key: "objectFit",
      type: "select",
      default: "cover",
      label: "Dopasowanie obrazu",
      options: [
        { value: "cover", label: "wypełnij kadr (przytnij)" },
        { value: "contain", label: "zmieść w całości" },
        { value: "fill", label: "rozciągnij do kadru" },
        { value: "none", label: "rozmiar oryginalny" },
      ],
      tab: "style",
    },
    {
      key: "ratio",
      type: "select",
      default: "auto",
      label: "Proporcje",
      options: [
        { value: "auto", label: "jak w pliku" },
        { value: "1/1", label: "1:1" },
        { value: "4/3", label: "4:3" },
        { value: "16/9", label: "16:9" },
        { value: "3/4", label: "3:4" },
        { value: "9/16", label: "9:16" },
      ],
      tab: "style",
    },
  ],
  button: [
    { key: "label", type: "i18nText", label: "Napis na przycisku" },
    { key: "href", type: "url", label: "Link" },
    {
      key: "target",
      type: "select",
      default: "self",
      label: "Otwieraj w nowej karcie",
      options: [
        { value: "self", label: "nie" },
        { value: "blank", label: "tak" },
      ],
    },
    {
      key: "variant",
      type: "select",
      default: "primary",
      label: "Wariant",
      options: [
        { value: "primary", label: "wypełniony" },
        { value: "outline", label: "z obramowaniem" },
        { value: "ghost", label: "sam tekst" },
        { value: "gradient", label: "gradient" },
        { value: "soft", label: "na jasnym tle" },
        { value: "link", label: "link" },
      ],
      tab: "style",
    },
    {
      key: "gradientFrom",
      type: "color",
      label: "Gradient - kolor 1",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "gradientTo",
      type: "color",
      label: "Gradient - kolor 2",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "gradientAngle",
      type: "number",
      label: "Gradient - kąt (°)",
      min: 0,
      max: 360,
      step: 5,
      default: 90,
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "btnBgColor",
      type: "color",
      label: "Kolor tła",
      visibleWhen: (c) =>
        c.variant === "primary" || c.variant === "soft" || c.variant === "outline",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "btnTextColor",
      type: "color",
      label: "Kolor tekstu",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "btnBorderColor",
      type: "color",
      label: "Kolor obramowania",
      visibleWhen: (c) => c.variant === "outline",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "size",
      type: "select",
      default: "md",
      label: "Rozmiar",
      options: [
        { value: "sm", label: "mały" },
        { value: "md", label: "średni" },
        { value: "lg", label: "duży" },
      ],
      tab: "style",
    },
    {
      key: "fullWidth",
      type: "select",
      default: "auto",
      label: "Na całą szerokość",
      options: [
        { value: "auto", label: "nie" },
        { value: "full", label: "tak" },
      ],
      tab: "style",
    },
    {
      key: "iconName",
      type: "icon",
      label: "Ikona",
    },
    {
      key: "iconPosition",
      type: "select",
      default: "left",
      label: "Pozycja ikony",
      options: [
        { value: "left", label: "po lewej" },
        { value: "right", label: "po prawej" },
      ],
      visibleWhen: (c) => typeof c.iconName === "string" && c.iconName.length > 0,
      tab: "style",
    },
  ],

  divider: [
    {
      key: "variant",
      type: "select",
      default: "line",
      label: "Wariant",
      options: [
        { value: "line", label: "linia" },
        { value: "dashed", label: "kreskowana" },
        { value: "dotted", label: "kropkowana" },
        { value: "double", label: "podwójna" },
        { value: "gradient", label: "gradient" },
        { value: "icon", label: "z ikoną na środku" },
        { value: "wave", label: "fala" },
        { value: "space", label: "tylko odstęp (bez linii)" },
      ],
      tab: "style",
    },
    {
      key: "iconName",
      type: "icon",
      label: "Ikona",
      visibleWhen: (c) => c.variant === "icon",
      tab: "style",
    },
    {
      key: "thickness",
      type: "number",
      label: "Grubość / wysokość (px)",
      min: 1,
      max: 400,
      default: 2,
      hint: "W wariancie „tylko odstęp” to wysokość pustego miejsca.",
      visibleWhen: (c) => c.variant !== "wave",
      tab: "style",
    },
    {
      key: "widthPct",
      type: "number",
      label: "Szerokość (%)",
      min: 10,
      max: 100,
      step: 5,
      default: 100,
      visibleWhen: (c) => c.variant !== "space",
      tab: "style",
    },
    {
      key: "align",
      type: "select",
      label: "Wyrównanie",
      options: [
        { value: "left", label: "do lewej" },
        { value: "center", label: "wyśrodkowane" },
        { value: "right", label: "do prawej" },
      ],
      default: "center",
      visibleWhen: (c) => c.variant !== "space" && Number(c.widthPct ?? 100) < 100,
      tab: "style",
    },
    {
      key: "color",
      type: "color",
      label: "Kolor",
      hint: "Puste = kolor linii z motywu.",
      visibleWhen: (c) => c.variant !== "space" && c.variant !== "gradient",
      tab: "style",
    },
    {
      key: "gradientFrom",
      type: "color",
      label: "Gradient - kolor 1",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "gradientTo",
      type: "color",
      label: "Gradient - kolor 2",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "iconColor",
      type: "color",
      label: "Kolor ikony",
      visibleWhen: (c) => c.variant === "icon",
      tab: "style",
      group: "Kolory",
    },
  ],
  spacer: [
    {
      key: "height",
      type: "number",
      label: "Komputer (px)",
      min: 1,
      max: 800,
      default: 32,
      tab: "style",
      group: "Wysokość",
    },
    {
      key: "heightTablet",
      type: "number",
      label: "Tablet (px)",
      min: 0,
      max: 800,
      default: 0,
      tab: "style",
      group: "Wysokość",
      hint: "0 = jak na komputerze.",
    },
    {
      key: "heightMobile",
      type: "number",
      label: "Telefon (px)",
      min: 0,
      max: 800,
      default: 0,
      tab: "style",
      group: "Wysokość",
      hint: "0 = jak na tablecie.",
    },
    {
      key: "widthPct",
      type: "number",
      label: "Szerokość (%)",
      min: 10,
      max: 100,
      default: 100,
      tab: "style",
    },
    {
      key: "align",
      type: "select",
      default: "left",
      label: "Wyrównanie",
      options: [
        { value: "left", label: "Lewo" },
        { value: "center", label: "Środek" },
        { value: "right", label: "Prawo" },
      ],
      tab: "style",
    },
    {
      key: "bgColor",
      type: "color",
      label: "Kolor tła",
      hint: "Puste = przezroczysty.",
      tab: "style",
    },
    {
      key: "showLabel",
      type: "select",
      label: "Pokaż wymiary w edytorze",
      options: [
        { value: "show", label: "Pokaż" },
        { value: "hide", label: "Ukryj" },
      ],
      default: "show",
      tab: "style",
      group: "Wysokość",
    },
  ],
  counter: [
    { key: "value", type: "number", label: "Liczba", min: 0, max: 1000000, default: 0 },
    { key: "from", type: "number", label: "Licz od", min: 0, max: 1000000, default: 0 },
    {
      key: "durationMs",
      type: "number",
      label: "Czas liczenia (ms)",
      min: 200,
      max: 10000,
      tab: "style",
      default: 2000,
    },
    { key: "prefix", type: "text", label: "Znak przed liczbą" },
    { key: "suffix", type: "text", label: "Znak po liczbie" },
    { key: "delimiter", type: "text", label: "Separator tysięcy" },
    { key: "label", type: "i18nText", label: "Etykieta" },

    {
      key: "align",
      type: "select",
      default: "center",
      label: "Wyrównanie",
      options: [
        { value: "left", label: "Lewa" },
        { value: "center", label: "Środek" },
        { value: "right", label: "Prawa" },
      ],
      tab: "style",
    },
    { key: "accentColor", type: "color", label: "Kolor liczby", tab: "style" },
    {
      key: "numberSize",
      type: "number",
      label: "Rozmiar liczby (px)",
      min: 20,
      max: 200,
      tab: "style",
      default: 72,
    },
    {
      key: "labelSize",
      type: "number",
      label: "Rozmiar etykiety (px)",
      min: 10,
      max: 40,
      tab: "style",
      default: 14,
    },
  ],
  video: [
    {
      key: "url",
      type: "url",
      label: "Adres filmu",
      address: "file",
      hint: "YouTube albo plik MP4.",
    },
    {
      key: "autoplay",
      type: "select",
      default: "off",
      label: "Odtwarzaj automatycznie",
      options: [
        { value: "off", label: "nie" },
        { value: "on", label: "tak" },
      ],
      hint: "Przeglądarki pozwalają na to tylko bez dźwięku.",
    },
    {
      key: "loop",
      type: "select",
      default: "off",
      label: "Odtwarzaj w pętli",
      options: [
        { value: "off", label: "nie" },
        { value: "on", label: "tak" },
      ],
    },
    {
      key: "controls",
      type: "select",
      default: "on",
      label: "Pokaż przyciski odtwarzacza",
      options: [
        { value: "on", label: "tak" },
        { value: "off", label: "nie" },
      ],
    },
    {
      key: "ratio",
      type: "select",
      default: "16/9",
      label: "Proporcje",
      options: [
        { value: "16/9", label: "16:9" },
        { value: "4/3", label: "4:3" },
        { value: "1/1", label: "1:1" },
        { value: "21/9", label: "21:9" },
        { value: "9/16", label: "9:16 (pion)" },
      ],
      tab: "style",
    },
  ],
  gallery: [
    {
      key: "columns",
      type: "number",
      label: "Liczba kolumn",
      hint: "Na telefonie zawsze jedna, na tablecie najwyżej dwie.",
      min: 1,
      max: 6,
      default: 3,
      // Karuzela ma stałą szerokość kadru, więc liczba kolumn jej nie zmienia.
      visibleWhen: (c) => c.variant !== "carousel",
      tab: "style",
    },
    {
      key: "variant",
      type: "select",
      default: "grid",
      label: "Wariant",
      options: [
        { value: "grid", label: "siatka" },
        { value: "masonry", label: "mozaika (różne wysokości)" },
        { value: "carousel", label: "karuzela" },
        { value: "polaroid", label: "polaroid" },
      ],
      tab: "style",
    },
    {
      key: "gap",
      type: "select",
      default: "sm",
      label: "Odstęp",
      options: [
        { value: "none", label: "brak" },
        { value: "xs", label: "bardzo mały" },
        { value: "sm", label: "mały" },
        { value: "md", label: "średni" },
        { value: "lg", label: "duży" },
      ],
      tab: "style",
    },
    {
      key: "lightbox",
      type: "bool",
      label: "Powiększaj zdjęcia po kliknięciu",
      default: false,
      hint: "Zdjęcie otwiera się na pełnym ekranie. Strzałki przewijają, Esc zamyka.",
    },
  ],
  icon: [
    { key: "name", type: "icon", label: "Ikona" },
    {
      key: "size",
      type: "number",
      label: "Rozmiar (px)",
      min: 8,
      max: 256,
      tab: "style",
      default: 32,
    },
    {
      key: "variant",
      type: "select",
      default: "plain",
      label: "Wariant",
      options: [
        { value: "plain", label: "sama ikona" },
        { value: "circle", label: "kółko" },
        { value: "square", label: "kwadrat" },
        { value: "soft", label: "na jasnym tle" },
        { value: "outlined", label: "obrysowana" },
      ],
      tab: "style",
    },
    {
      key: "spin",
      type: "select",
      default: "none",
      label: "Animacja ciągła",
      options: [
        { value: "none", label: "brak" },
        { value: "spin", label: "obrót" },
        { value: "pulse", label: "pulsowanie" },
        { value: "bounce", label: "skakanie" },
      ],
      tab: "style",
    },
  ],
  map: [
    { key: "query", type: "text", label: "Adres albo nazwa miejsca" },
    {
      key: "ratio",
      type: "select",
      default: "16/9",
      label: "Proporcje",
      options: [
        { value: "16/9", label: "16:9" },
        { value: "4/3", label: "4:3" },
        { value: "1/1", label: "1:1" },
      ],
      tab: "style",
    },
  ],
  chart: CHART_WIDGET_SCHEMA,
  "data-map": DATA_MAP_WIDGET_SCHEMA,
  // Mapa świata: listę połączeń, kolory i podpięcie profili obsługuje własny
  // edytor (`WorldMapEditor`); tutaj zostają ustawienia skalarne, które panel
  // dorysowuje pod nim w sekcji „Pozostałe ustawienia".
  "world-map": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "subtitle", type: "i18nText", label: "Podtytuł" },
    {
      key: "land",
      type: "select",
      default: "countries",
      label: "Rysunek lądu",
      options: [
        { value: "countries", label: "państwa" },
        { value: "dots", label: "kropki" },
      ],
      hint: "Na mapie państw wskazany kraj podświetla się razem z konturem.",
      tab: "style",
    },
    {
      key: "fit",
      type: "select",
      default: "auto",
      label: "Kadr mapy",
      options: [
        { value: "auto", label: "dopasuj do połączeń" },
        { value: "europe", label: "Europa" },
        { value: "world", label: "cały świat" },
      ],
      hint: "Dopasowanie przybliża mapę do punktów. Gdy któryś leży w Europie, widać ją całą z otoczeniem.",
      tab: "style",
    },
    {
      key: "showLabels",
      type: "bool",
      default: true,
      label: "Pokaż nazwy przy punktach",
      hint: "Nazwy nie nachodzą na siebie. Na małej mapie część z nich widać dopiero po wskazaniu kropki.",
      tab: "style",
    },
    {
      key: "animate",
      type: "bool",
      default: true,
      label: "Animuj rysowanie łuków",
      tab: "style",
      group: "Animacja",
    },
    {
      key: "animationDuration",
      type: "number",
      label: "Czas rysowania łuku (s)",
      min: 0.4,
      max: 10,
      step: 0.1,
      visibleWhen: (c) => asBool(c.animate, true),
      tab: "style",
      group: "Animacja",
      default: 2,
    },
    {
      key: "loop",
      type: "bool",
      default: true,
      label: "Powtarzaj w pętli",
      hint: "Wyłączone: łuki rysują się raz i zostają.",
      visibleWhen: (c) => asBool(c.animate, true),
      tab: "style",
      group: "Animacja",
    },
  ],
  // ---- NES Digital Features ----
  "feature-timeline": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "description", type: "i18nText", label: "Opis" },
    {
      key: "data",
      type: "textarea",
      label: "Wydarzenia",
      rows: 8,
      hint: 'Jeden wiersz na wydarzenie: "Data; Tytuł|Title; Opis|Description; slot(1-8, opc.)". Separator ";", tłumaczenie po "|".',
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
    { key: "source", type: "i18nText", label: "Źródło danych" },
  ],
  "feature-sankey": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "description", type: "i18nText", label: "Opis" },
    {
      key: "data",
      type: "textarea",
      label: "Przepływy",
      rows: 8,
      hint: 'Jeden wiersz na przepływ: "Źródło|Source; Cel|Target; wartość". Wartości > 0. Nazwa użyta raz jako cel, a raz jako źródło jest etapem pośrednim.',
    },
    { key: "unit", type: "text", label: "Jednostka", placeholder: "np. mld m³" },
    {
      key: "height",
      type: "number",
      label: "Wysokość (px)",
      min: 160,
      max: 640,
      step: 10,
      tab: "style",
      default: 340,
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
    { key: "source", type: "i18nText", label: "Źródło danych" },
  ],
  "feature-compare": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "description", type: "i18nText", label: "Opis" },
    {
      key: "data",
      type: "textarea",
      label: "Dane",
      rows: 8,
      hint: 'Nagłówek: "; Kolumna1|Column1; Kolumna2|Column2". Wiersze: "Wskaźnik [jedn.]|Indicator [unit]; v1; v2". Jednostka w "[...]".',
    },
    {
      key: "highlight",
      type: "number",
      label: "Wyróżniona kolumna",
      min: 0,
      max: 20,
      hint: "0 = pierwsza kolumna z danymi. Puste = bez wyróżnienia.",
      tab: "style",
      placeholder: "brak",
    },
    {
      key: "showBars",
      type: "select",
      default: "on",
      label: "Pokaż paski w komórkach",
      options: [
        { value: "on", label: "tak" },
        { value: "off", label: "nie" },
      ],
      tab: "style",
    },
    { key: "source", type: "i18nText", label: "Źródło danych" },
  ],
  "feature-risk-matrix": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "description", type: "i18nText", label: "Opis" },
    {
      key: "data",
      type: "textarea",
      label: "Elementy ryzyka",
      rows: 8,
      hint: 'Jeden wiersz na ryzyko: "Nazwa|Name; prawdopodobieństwo 1-5; wpływ 1-5; opis|desc (opc.)".',
    },
    { key: "axisXLabel", type: "i18nText", label: "Etykieta osi X (wpływ)" },
    { key: "axisYLabel", type: "i18nText", label: "Etykieta osi Y (prawdopodobieństwo)" },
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
    { key: "source", type: "i18nText", label: "Źródło danych" },
  ],
  "feature-indicator": [
    { key: "label", type: "i18nText", label: "Nazwa wskaźnika" },
    { key: "value", type: "text", label: "Wartość", placeholder: "np. 72,4" },
    { key: "unit", type: "text", label: "Jednostka", placeholder: "np. /100, %" },
    { key: "delta", type: "text", label: "Zmiana", placeholder: "np. +5,1" },
    { key: "deltaLabel", type: "i18nText", label: "Opis zmiany", placeholder: "np. r/r" },
    {
      key: "deltaArrow",
      type: "select",
      default: "none",
      label: "Strzałka zmiany",
      options: [
        { value: "up", label: "w górę" },
        { value: "down", label: "w dół" },
        { value: "none", label: "brak" },
      ],
    },
    {
      key: "deltaTone",
      type: "select",
      default: "neutral",
      label: "Ocena zmiany",
      options: [
        { value: "positive", label: "korzystna (zielony)" },
        { value: "negative", label: "niekorzystna (czerwony)" },
        { value: "neutral", label: "neutralna (szary)" },
      ],
    },
    {
      key: "spark",
      type: "textarea",
      label: "Mały wykres",
      rows: 2,
      hint: 'Liczby rozdzielone średnikiem albo w nowych wierszach, np. "58; 61; 60; 64".',
    },
    { key: "source", type: "i18nText", label: "Źródło danych" },
    { key: "href", type: "url", label: "Link" },
  ],
  "feature-network": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "description", type: "i18nText", label: "Opis" },
    {
      key: "edges",
      type: "textarea",
      label: "Powiązania (krawędzie)",
      rows: 7,
      hint: 'Jeden wiersz na powiązanie: "A|A_en; B|B_en; siła 1-5 (opc.); etykieta|label (opc.)".',
    },
    {
      key: "groups",
      type: "textarea",
      label: "Grupy węzłów (kolory)",
      rows: 5,
      hint: 'Jeden wiersz na przypisanie: "Węzeł|Node; grupa|group". Grupa = wspólny kolor i pozycja legendy; węzły bez grupy to „Pozostałe”.',
    },
    {
      key: "height",
      type: "number",
      label: "Wysokość (px)",
      min: 240,
      max: 720,
      step: 20,
      tab: "style",
      default: 420,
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
    { key: "source", type: "i18nText", label: "Źródło danych" },
  ],
  "feature-corridor-map": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "description", type: "i18nText", label: "Opis" },
    {
      key: "region",
      type: "select",
      default: "europe",
      label: "Region",
      options: MAP_REGION_OPTIONS,
    },
    {
      key: "corridors",
      type: "textarea",
      label: "Korytarze",
      rows: 6,
      hint: 'Jeden wiersz na korytarz: "Nazwa|Name; slot 1-8; lat,lon Miasto|City > lat,lon Miasto|City > ...". Przystanki rozdziela ">". Nazwa po współrzędnych pokazuje się na mapie i w tabeli.',
    },
    {
      key: "markers",
      type: "textarea",
      label: "Markery (węzły)",
      rows: 5,
      hint: 'Jeden wiersz na węzeł: "lat,lon; Etykieta|Label". Węzeł ma większą kropkę niż przystanek trasy.',
    },
    {
      key: "highlightCountries",
      type: "text",
      label: "Podświetlone kraje",
      placeholder: "PL; DE; AT",
      hint: "Dwuliterowe kody krajów rozdzielone przecinkiem albo średnikiem.",
    },
    {
      key: "labels",
      type: "select",
      default: "all",
      label: "Nazwy miejscowości",
      options: [
        { value: "all", label: "węzły i przystanki" },
        { value: "nodes", label: "tylko węzły" },
        { value: "none", label: "po wskazaniu kropki" },
      ],
      hint: "Nazwy nie nachodzą na siebie. Na małej mapie część z nich widać dopiero po wskazaniu kropki.",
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
    { key: "source", type: "i18nText", label: "Źródło danych" },
  ],
  "feature-sources": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "description", type: "i18nText", label: "Opis" },
    {
      key: "entries",
      type: "textarea",
      label: "Źródła",
      rows: 8,
      hint: 'Jeden wiersz na źródło: "Typ|Type; Rok; Tytuł|Title; Wydawca|Publisher; URL".',
    },
    {
      key: "sort",
      type: "select",
      default: "authored",
      label: "Sortowanie",
      options: [
        { value: "authored", label: "kolejność wpisów" },
        { value: "year-desc", label: "rok malejąco" },
      ],
    },
    {
      key: "showSearch",
      type: "select",
      default: "on",
      label: "Pokaż wyszukiwarkę",
      options: [
        { value: "on", label: "tak" },
        { value: "off", label: "nie" },
      ],
    },
    { key: "source", type: "i18nText", label: "Źródło danych" },
  ],
  "feature-methodology": [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "version", type: "text", label: "Wersja", placeholder: "np. 1.0" },
    { key: "updated", type: "text", label: "Aktualizacja", placeholder: "np. 2026-07" },
    {
      key: "defaultOpen",
      type: "select",
      default: "0",
      label: "Rozwinięte od razu",
      options: [
        { value: "0", label: "nie" },
        { value: "1", label: "tak" },
      ],
    },
    { key: "html", type: "i18nHtml", label: "Treść", rows: 6 },
  ],
  // Głos, model i wgrane nagranie należą do WPISU (edytor wpisu, Ustawienia
  // czytania). Własny tekst z głosem i modelem zostaje tylko w widgetach, które
  // już go mają: syntezę dowolnego tekstu serwer robi wyłącznie dla redakcji.
  tts: [
    {
      key: "source",
      type: "select",
      default: "post",
      label: "Źródło tekstu",
      options: [
        { value: "post", label: "Treść wpisu (automatycznie)" },
        { value: "custom", label: "Własny tekst" },
      ],
      visibleWhen: readsCustomText,
    },
    {
      key: "text",
      type: "i18nText",
      label: "Własny tekst",
      visibleWhen: readsCustomText,
    },
    {
      key: "label",
      type: "i18nText",
      label: "Napis na przycisku",
      hint: "Przycisk czyta wpis, w którym stoi. Głos ustawisz w edytorze wpisu albo w ustawieniach czytania.",
    },
    {
      key: "voiceId",
      type: "select",
      default: "JBFqnCBsd6RMkjVDRZzb",
      label: "Głos",
      options: [
        // LISTA MUSI BYĆ PODZBIOREM `TTS_VOICES` z `lib/audio/ttsCanonical`.
        //
        // Do 2026-09-14 stały tu DWIE pozycje spoza allowlisty kanonicznej:
        // Liam (TX3LPaxmHKxFdv7VOQHJ) i Jessica (cgSgspJ2msm6clMCkdW9).
        // Przechodziły, bo `/api/tts` sprawdzała wtedy KSZTAŁT identyfikatora
        // regexem, a nie jego PRZYNALEŻNOŚĆ. Po domknięciu walidacji trasy
        // widget z takim głosem dostawałby 400 i przestawał mówić, a redakcja
        // wybrałaby go z panelu zupełnie legalnie. Panel nie ma prawa oferować
        // wartości, którą serwer odrzuca - dlatego obie pozycje znikają stąd
        // razem ze swoimi wpisami w `labelsEn.ts`.
        { value: "JBFqnCBsd6RMkjVDRZzb", label: "George (męski, EN)" },
        { value: "EXAVITQu4vr4xnSDxMaL", label: "Sarah (kobiecy, EN)" },
        { value: "FGY2WhTYpPnrIDTdsKH5", label: "Laura (kobiecy, EN)" },
        { value: "XrExE9yKIg1WjnnlVkGX", label: "Matilda (kobiecy, EN)" },
        { value: "pFZP5JQG7iQjIQuC4Bku", label: "Lily (kobiecy, EN)" },
        { value: "onwK4e9ZLuTAKqWW03F9", label: "Daniel (męski, EN)" },
      ],
      visibleWhen: readsCustomText,
    },
    {
      key: "model",
      type: "select",
      default: "eleven_multilingual_v2",
      label: "Model",
      options: [
        { value: "eleven_multilingual_v2", label: "Multilingual v2 (PL/EN, najlepsza jakość)" },
        { value: "eleven_turbo_v2_5", label: "Turbo v2.5 (szybszy)" },
      ],
      visibleWhen: readsCustomText,
    },
  ],
  "post-list": postListSchema("post-list"),
  carousel: postListSchema("carousel"),
  "rated-list": RATED_LIST_SCHEMA,
  newsletter: NEWSLETTER_SCHEMA,
  cta: [
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "subtitle", type: "i18nText", label: "Opis" },
    { key: "cta", type: "i18nText", label: "Napis na przycisku" },
    { key: "href", type: "url", label: "Link przycisku" },
    {
      key: "variant",
      type: "select",
      default: "default",
      label: "Wariant",
      options: [
        { value: "default", label: "domyślny" },
        { value: "gradient", label: "gradient" },
        { value: "split", label: "w dwóch rzędach" },
        { value: "bar", label: "wąski pasek" },
        { value: "card", label: "karta z cieniem" },
      ],
      tab: "style",
    },
    {
      key: "ctaBgFrom",
      type: "color",
      label: "Tło - kolor 1",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "ctaBgTo",
      type: "color",
      label: "Tło - kolor 2",
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "ctaGradientAngle",
      type: "number",
      label: "Gradient - kąt (°)",
      min: 0,
      max: 360,
      step: 5,
      default: 135,
      visibleWhen: (c) => c.variant === "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "ctaBgColor",
      type: "color",
      label: "Kolor tła",
      visibleWhen: (c) => c.variant !== "gradient",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "ctaTextColor",
      type: "color",
      label: "Kolor tekstu",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "ctaBtnBg",
      type: "color",
      label: "Przycisk - tło",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "ctaBtnText",
      type: "color",
      label: "Przycisk - tekst",
      tab: "style",
      group: "Kolory",
    },
    {
      key: "align",
      type: "select",
      default: "between",
      label: "Wyrównanie",
      options: [
        { value: "left", label: "do lewej" },
        { value: "center", label: "do środka" },
        { value: "between", label: "tekst i przycisk po bokach" },
      ],
      tab: "style",
    },
  ],
  donations: [
    {
      key: "variant",
      type: "select",
      default: "hero",
      label: "Wariant",
      options: [
        { value: "hero", label: "duża kwota i przycisk" },
        { value: "progress", label: "pasek celu" },
        { value: "stats-strip", label: "pasek z trzema liczbami" },
        { value: "compact-card", label: "mała karta" },
        { value: "inline-bar", label: "wąski pasek" },
        { value: "thermometer", label: "termometr" },
      ],
      tab: "style",
    },
    { key: "title", type: "i18nText", label: "Tytuł" },
    {
      key: "subtitle",
      type: "i18nText",
      label: "Podtytuł",
      visibleWhen: donationsVariantShows("subtitle"),
    },
    { key: "cta", type: "i18nText", label: "Napis na przycisku" },
    {
      key: "href",
      type: "url",
      label: "Link przycisku",
      placeholder: "/support",
      hint: "Puste = strona darowizn.",
      visibleWhen: (c) => c.mode !== "quick" && c.mode !== "form",
    },
    {
      key: "goalCents",
      type: "number",
      label: "Cel zbiórki (w groszach)",
      min: 0,
      step: 10000,
      hint: "0 = bez celu. Cel jest w tej samej walucie co wpłaty.",
      visibleWhen: donationsVariantShows("goalCents"),
      default: 0,
    },
    {
      key: "showMonth",
      type: "select",
      default: "true",
      label: "Pokaż sumę miesięczną",
      visibleWhen: donationsVariantShows("showMonth"),
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      group: "Co pokazać",
    },
    {
      key: "showCount",
      type: "select",
      default: "true",
      label: "Pokaż liczbę darczyńców",
      visibleWhen: donationsVariantShows("showCount"),
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      group: "Co pokazać",
    },
    {
      key: "showRecent",
      type: "select",
      default: "false",
      label: "Pokaż ostatnie kwoty",
      visibleWhen: donationsVariantShows("showRecent"),
      options: [
        { value: "false", label: "nie" },
        { value: "true", label: "tak" },
      ],
      hint: "Najwyżej 5 ostatnich kwot - bez nazwisk, adresów i wiadomości.",
      group: "Co pokazać",
    },
    {
      key: "accent",
      type: "color",
      label: "Kolor akcentu",
      tab: "style",
    },
    {
      key: "mode",
      type: "select",
      default: "link",
      label: "Dokąd prowadzi przycisk",
      options: [
        { value: "link", label: "na stronę z pola „Link przycisku”" },
        { value: "quick", label: "od razu do wpłaty" },
      ],
    },
  ],
  // Dawna nazwa formularza kontaktowego: stare strony mają te same ustawienia.
  contact: CONTACT_FORM_SCHEMA,

  menu: [
    {
      key: "menu_key",
      type: "menu",
      label: "Menu",
      hint: "Menu układa się w Wygląd → Menu.",
      default: "main",
    },
  ],

  "nav-link": [
    { key: "label", type: "i18nText", label: "Tekst linku" },
    { key: "href", type: "url", label: "Link" },
    {
      key: "target",
      type: "select",
      default: "self",
      label: "Otwieraj w nowej karcie",
      options: [
        { value: "self", label: "nie" },
        { value: "blank", label: "tak" },
      ],
    },
    {
      key: "variant",
      type: "select",
      default: "text",
      label: "Wariant",
      options: [
        { value: "text", label: "tekst" },
        { value: "underline", label: "podkreślony" },
        { value: "pill", label: "pigułka" },
        { value: "primary", label: "przycisk wypełniony" },
        { value: "outline", label: "przycisk z obramowaniem" },
      ],
      tab: "style",
    },
    {
      key: "iconName",
      type: "icon",
      label: "Ikona",
    },
  ],
  testimonial: [
    { key: "quote", type: "i18nHtml", label: "Treść opinii", rows: 3 },
    { key: "author", type: "text", label: "Imię i nazwisko" },
    { key: "role", type: "i18nText", label: "Stanowisko" },
    { key: "avatar", type: "image", label: "Zdjęcie" },
    {
      key: "rating",
      type: "number",
      label: "Gwiazdki (0 = bez oceny)",
      min: 0,
      max: 5,
      default: 0,
    },
    {
      key: "variant",
      type: "select",
      default: "card",
      label: "Wariant",
      options: [
        { value: "card", label: "karta" },
        { value: "minimal", label: "minimalny" },
        { value: "quote", label: "z dużym cudzysłowem" },
        { value: "centered", label: "wyśrodkowany" },
      ],
      tab: "style",
    },
  ],
  "team-member": [
    {
      key: "photo",
      type: "image",
      label: "Zdjęcie",
    },
    { key: "name", type: "text", label: "Imię i nazwisko" },
    { key: "position", type: "i18nText", label: "Stanowisko" },
    {
      key: "programLabel",
      type: "i18nText",
      label: "Napis nad kartą",
      placeholder: "np. RADA FUNDACJI",
    },
    { key: "bio", type: "i18nHtml", label: "O osobie", rows: 6 },
    {
      key: "email",
      type: "text",
      label: "E-mail",
      placeholder: "osoba@domena.pl",
      group: "Kontakt i profile",
    },
    {
      key: "phone",
      type: "text",
      label: "Telefon",
      placeholder: "+48 …",
      group: "Kontakt i profile",
    },
    {
      key: "x",
      type: "url",
      label: "Profil w X",
      placeholder: "https://x.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "facebook",
      type: "url",
      label: "Profil na Facebooku",
      placeholder: "https://facebook.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "linkedin",
      type: "url",
      label: "Profil w LinkedIn",
      placeholder: "https://linkedin.com/in/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "instagram",
      type: "url",
      label: "Profil na Instagramie",
      placeholder: "https://instagram.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "youtube",
      type: "url",
      label: "Kanał w YouTube",
      placeholder: "https://youtube.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "website",
      type: "url",
      label: "Strona WWW",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "accentColor",
      type: "color",
      label: "Kolor stanowiska",
      hint: "Puste = kolor główny.",
      tab: "style",
    },
    {
      key: "overlayAlpha",
      type: "number",
      label: "Przyciemnienie dołu karty (0–1)",
      min: 0,
      max: 1,
      step: 0.05,
      tab: "style",
      default: 0.55,
    },
    {
      key: "cardMaxWidth",
      type: "number",
      label: "Największa szerokość (px)",
      min: 120,
      max: 1000,
      hint: "Puste = cała szerokość kolumny. Ta sama liczba daje karty jednakowej wielkości w układach o różnej liczbie kolumn.",
      tab: "style",
      placeholder: "brak",
    },
  ],
  // Karta trasy: mapa w tle, tytuł + autor, wielki dystans, polubienie.
  // Renderer (TravelRouteCardView) czyta KAŻDY z tych kluczy bezwarunkowo.
  "cover-overlay-card": [
    {
      key: "image",
      type: "image",
      label: "Okładka",
      hint: "Kadr pionowy lub kwadratowy. Puste = sama płaszczyzna w kolorze nakładki.",
      group: "Obraz",
    },
    {
      key: "imageAlt",
      type: "i18nText",
      label: "Opis obrazu",
      hint: IMAGE_ALT_HINT,
      describes: "image",
      group: "Obraz",
    },
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "excerpt", type: "i18nText", label: "Zajawka" },
    {
      key: "date",
      type: "date",
      label: "Data",
    },
    { key: "showDate", type: "bool", label: "Pokaż datę" },
    {
      key: "href",
      type: "url",
      label: "Link",
      hint: "Puste = tytuł nie jest linkiem.",
    },
    {
      key: "clampLines",
      type: "number",
      label: "Najwięcej wierszy zajawki",
      tab: "style",
      min: 1,
      max: 6,
      step: 1,
      default: 3,
    },
    {
      key: "overlayColor",
      type: "color",
      label: "Kolor nakładki",
      tab: "style",
      inheritedValue: "#111827",
      hint: "Przyciemnienie sprawia, że biały tekst na zdjęciu da się przeczytać.",
    },
    {
      key: "overlayAlphaTop",
      type: "number",
      label: "Krycie nakładki u góry (0-1)",
      tab: "style",
      min: 0,
      max: 1,
      step: 0.05,
      default: 0.25,
    },
    {
      key: "overlayAlphaBottom",
      type: "number",
      label: "Krycie nakładki u dołu (0-1)",
      tab: "style",
      min: 0,
      max: 1,
      step: 0.05,
      default: 0.5,
    },
    {
      key: "mediaMinHeight",
      type: "number",
      label: "Wysokość kadru nad treścią (px)",
      tab: "style",
      min: 0,
      max: 720,
      step: 8,
      default: 256,
    },
    {
      key: "radius",
      type: "number",
      label: "Zaokrąglenie (px)",
      tab: "style",
      min: 0,
      max: 48,
      step: 1,
      default: 6,
    },
    {
      key: "maxWidth",
      type: "number",
      label: "Największa szerokość (px)",
      tab: "style",
      min: 0,
      max: 1200,
      step: 8,
      default: 0,
      hint: "0 = cała szerokość kolumny.",
    },
    {
      key: "hoverLift",
      type: "bool",
      default: true,
      label: "Cień po najechaniu",
      tab: "style",
    },
  ],
  // Karta promocyjna: okładka pod nakładką, tytuł/podtytuł i przycisk CTA.
  // Renderer (PromoCardView) czyta KAŻDY z tych kluczy bezwarunkowo.
  "promo-card": [
    {
      key: "image",
      type: "image",
      label: "Okładka",
      hint: "Puste = sam kolor nakładki, a przy wydarzeniu jego okładka.",
      // Rekomendacja liczy się z WYBRANEGO kadru i szerokości karty, więc
      // zmiana proporcji od razu zmienia liczbę pokazaną przy polu.
      recommendedSize: (c) =>
        promoCardImageSize(
          promoCardRatio(c.ratio),
          typeof c.maxWidth === "number" ? c.maxWidth : PROMO_CARD_DEFAULTS.maxWidth,
          typeof c.heightPx === "number" ? c.heightPx : PROMO_CARD_DEFAULTS.heightPx,
        ),
      group: "Obraz",
    },
    {
      key: "imageAlt",
      type: "i18nText",
      label: "Opis obrazu",
      hint: IMAGE_ALT_HINT,
      describes: "image",
      group: "Obraz",
    },
    {
      key: "title",
      type: "i18nText",
      label: "Tytuł",
      hint: "Puste przy wydarzeniu = tytuł wydarzenia.",
    },
    { key: "subtitle", type: "i18nText", label: "Podtytuł" },
    {
      key: "mode",
      type: "select",
      default: "link",
      label: "Dokąd prowadzi przycisk",
      options: [
        { value: "link", label: "pod wpisany adres" },
        { value: "event", label: "do wydarzenia" },
      ],
    },
    {
      key: "eventId",
      type: "eventPicker",
      label: "Wydarzenie",
      visibleWhen: (c) => c.mode === "event",
      hint: "Puste pola karty biorą z wydarzenia tytuł, okładkę i termin.",
    },
    {
      key: "showEventMeta",
      type: "bool",
      label: "Pokaż termin i miejsce wydarzenia",
      visibleWhen: (c) => c.mode === "event",
    },
    {
      key: "href",
      type: "url",
      label: "Link przycisku",
      hint: "Puste przy wydarzeniu = strona wydarzenia.",
    },
    {
      key: "buttonText",
      type: "i18nText",
      label: "Napis na przycisku",
    },
    { key: "newTab", type: "bool", label: "Otwieraj w nowej karcie" },
    {
      key: "ratio",
      type: "select",
      default: "16:9",
      label: "Proporcje kadru",
      group: "Obraz",
      options: PROMO_CARD_RATIO_OPTIONS,
      tab: "style",
    },
    {
      key: "heightPx",
      type: "number",
      label: "Wysokość kadru (px)",
      group: "Obraz",
      min: 80,
      max: 1200,
      step: 8,
      default: 288,
      visibleWhen: (c) => c.ratio === "auto",
      tab: "style",
    },
    {
      key: "maxWidth",
      type: "number",
      label: "Największa szerokość (px)",
      group: "Obraz",
      min: 0,
      max: 1600,
      step: 8,
      default: 512,
      hint: "0 = cała szerokość kolumny. Od tej liczby zależy zalecany rozmiar okładki.",
      tab: "style",
    },
    {
      key: "fit",
      type: "select",
      default: "cover",
      label: "Dopasowanie obrazu",
      group: "Obraz",
      options: [
        { value: "cover", label: "wypełnij kadr (przytnij)" },
        { value: "contain", label: "zmieść w całości" },
      ],
      tab: "style",
    },
    {
      key: "imagePosition",
      type: "select",
      default: "center",
      label: "Część, która zostaje w kadrze",
      group: "Obraz",
      options: [
        { value: "center", label: "środek" },
        { value: "top", label: "góra" },
        { value: "bottom", label: "dół" },
        { value: "left", label: "lewo" },
        { value: "right", label: "prawo" },
      ],
      tab: "style",
    },
    {
      key: "overlayColor",
      type: "color",
      label: "Kolor nakładki",
      tab: "style",
      inheritedValue: "#0B1220",
      hint: "Przyciemnienie sprawia, że biały tekst na zdjęciu da się przeczytać.",
    },
    {
      key: "overlayAlphaTop",
      type: "number",
      label: "Krycie nakładki u góry (0-1)",
      tab: "style",
      min: 0,
      max: 1,
      step: 0.05,
      default: 0,
    },
    {
      key: "overlayAlphaBottom",
      type: "number",
      label: "Krycie nakładki u dołu (0-1)",
      tab: "style",
      min: 0,
      max: 1,
      step: 0.05,
      default: 0.7,
    },
    {
      key: "radius",
      type: "number",
      label: "Zaokrąglenie (px)",
      tab: "style",
      min: 0,
      max: 48,
      step: 1,
      default: 6,
    },
    {
      key: "align",
      type: "select",
      default: "left",
      label: "Wyrównanie treści",
      tab: "style",
      options: [
        { value: "left", label: "do lewej" },
        { value: "center", label: "do środka" },
      ],
    },
    {
      key: "textColor",
      type: "color",
      label: "Kolor tekstu",
      tab: "style",
      inheritedValue: "#FFFFFF",
    },
    {
      key: "buttonBg",
      type: "color",
      label: "Tło przycisku",
      tab: "style",
      hint: "Puste = kolor główny.",
    },
    {
      key: "buttonTextColor",
      type: "color",
      label: "Kolor tekstu przycisku",
      tab: "style",
    },
    {
      key: "hover",
      type: "select",
      default: "zoom-in",
      label: "Okładka po najechaniu",
      tab: "style",
      options: [
        { value: "zoom-in", label: "zbliżenie okładki" },
        { value: "zoom-out", label: "oddalenie okładki" },
        { value: "fade", label: "rozjaśnienie nakładki" },
        { value: "shadow", label: "cień" },
        { value: "none", label: "bez reakcji" },
      ],
    },
    {
      key: "entrance",
      type: "select",
      default: "fade",
      label: "Pojawianie się",
      tab: "style",
      options: [
        { value: "fade", label: "przenikanie" },
        { value: "zoom", label: "przenikanie + zbliżenie" },
        { value: "none", label: "bez animacji" },
      ],
      hint: "Osoby, które wyłączyły animacje w systemie, zobaczą kartę od razu.",
    },
  ],
  "travel-route-card": [
    {
      key: "image",
      type: "image",
      label: "Mapa / zdjęcie w tle",
      hint: "Kadr poziomy. Puste = sam kolor nakładki.",
      group: "Obraz",
    },
    {
      key: "imageAlt",
      type: "i18nText",
      label: "Opis obrazu",
      hint: IMAGE_ALT_HINT,
      describes: "image",
      group: "Obraz",
    },
    { key: "title", type: "i18nText", label: "Tytuł" },
    {
      key: "author",
      type: "i18nText",
      label: "Autor",
      placeholder: "np. Trasa Pawła",
    },
    {
      key: "distance",
      type: "text",
      label: "Dystans",
      placeholder: "np. 12K",
      hint: "Sama liczba - jednostkę wpisz w podpisie.",
    },
    {
      key: "distanceCaption",
      type: "i18nText",
      label: "Podpis pod liczbą",
      placeholder: "np. km",
    },
    {
      key: "href",
      type: "url",
      label: "Link",
      hint: "Puste = karta nie jest linkiem.",
    },
    {
      key: "showLikes",
      type: "bool",
      default: true,
      label: "Pokaż polubienia",
      hint: "Polubienie zapamiętuje tylko przeglądarka czytelnika - nie sumuje się między osobami.",
      group: "Polubienia",
    },
    {
      key: "likes",
      type: "number",
      label: "Liczba na starcie",
      min: 0,
      max: 100000000,
      step: 1,
      default: 0,
      group: "Polubienia",
    },
    {
      key: "likeAccentColor",
      type: "color",
      label: "Kolor po polubieniu",
      inheritedValue: "#ef4444",
      tab: "style",
    },
    {
      key: "overlayColor",
      type: "color",
      label: "Kolor nakładki",
      tab: "style",
      hint: "Puste = kolor główny. Przyciemnienie sprawia, że biały tekst na zdjęciu da się przeczytać.",
    },
    {
      key: "overlayAlpha",
      type: "number",
      label: "Krycie nakładki (0-1)",
      tab: "style",
      min: 0,
      max: 1,
      step: 0.05,
      default: 0.6,
    },
    {
      key: "minHeight",
      type: "number",
      label: "Wysokość karty (px)",
      tab: "style",
      min: 120,
      max: 720,
      step: 8,
      default: 224,
    },
    {
      key: "maxWidth",
      type: "number",
      label: "Największa szerokość (px)",
      tab: "style",
      min: 0,
      max: 1200,
      step: 8,
      default: 448,
      hint: "0 = cała szerokość kolumny.",
    },
    {
      key: "radius",
      type: "number",
      label: "Zaokrąglenie (px)",
      tab: "style",
      min: 0,
      max: 48,
      step: 1,
      default: 6,
    },
    {
      key: "distanceSizePx",
      type: "number",
      label: "Rozmiar dystansu (px)",
      tab: "style",
      min: 24,
      max: 200,
      step: 2,
      default: 96,
      hint: "Rozmiar tytułu i opisu ustawisz w zakładce Styl.",
    },
    {
      key: "animate",
      type: "bool",
      default: true,
      label: "Animuj pojawianie się",
      tab: "style",
    },
    {
      key: "hoverLift",
      type: "bool",
      default: true,
      label: "Powiększaj po najechaniu",
      tab: "style",
    },
  ],
  // Karta profilu autora: prezentacja współdzielona z wariantem `profile`
  // bloku `author-bio` (komponent ProfileCard).
  "author-profile-card": [
    {
      key: "photo",
      type: "image",
      label: "Zdjęcie",
      hint: "Najlepiej portret 3:4.",
    },
    { key: "name", type: "text", label: "Imię i nazwisko" },
    { key: "position", type: "i18nText", label: "Stanowisko" },
    {
      key: "eyebrow",
      type: "i18nText",
      label: "Napis nad nazwiskiem",
      placeholder: "np. EKSPERT",
    },
    { key: "description", type: "i18nText", label: "O osobie", rows: 4 },
    {
      key: "email",
      type: "text",
      label: "E-mail",
      placeholder: "osoba@domena.pl",
      group: "Kontakt i profile",
    },
    {
      key: "x",
      type: "url",
      label: "Profil w X",
      placeholder: "https://x.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "linkedin",
      type: "url",
      label: "Profil w LinkedIn",
      placeholder: "https://linkedin.com/in/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "facebook",
      type: "url",
      label: "Profil na Facebooku",
      placeholder: "https://facebook.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "instagram",
      type: "url",
      label: "Profil na Instagramie",
      placeholder: "https://instagram.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "youtube",
      type: "url",
      label: "Kanał w YouTube",
      placeholder: "https://youtube.com/…",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "website",
      type: "url",
      label: "Strona WWW",
      address: "external",
      group: "Kontakt i profile",
    },
    {
      key: "showSocials",
      type: "bool",
      label: "Pokaż profile społecznościowe",
    },
    {
      key: "showProfileLink",
      type: "bool",
      label: "Nazwisko prowadzi do profilu",
      hint: "Działa po wybraniu osoby z bazy.",
    },
    // --- Prezentacja: te same klucze steruja wariantem `profile` bloku
    // `author-bio` w block editorze (patrz PROFILE_CARD_STYLE_KEYS). ---
    {
      key: "imageSize",
      type: "number",
      label: "Zdjęcie (px)",
      tab: "style",
      min: 200,
      max: 720,
      step: 10,
      default: 470,
      hint: "Najwyżej 46% szerokości karty: w wąskiej kolumnie większa wartość nic nie zmienia.",
    },
    {
      key: "overlap",
      type: "number",
      label: "Nachodzenie karty na zdjęcie (px)",
      tab: "style",
      min: 0,
      max: 200,
      step: 5,
      default: 80,
    },
    {
      key: "cardMaxWidth",
      type: "number",
      label: "Największa szerokość (px)",
      tab: "style",
      min: 480,
      max: 1600,
      step: 20,
      default: 1024,
    },
    {
      key: "shadow",
      type: "select",
      label: "Cień",
      tab: "style",
      options: [
        { value: "none", label: "brak" },
        { value: "sm", label: "delikatny" },
        { value: "md", label: "średni" },
        { value: "lg", label: "mocny" },
        { value: "xl", label: "bardzo mocny" },
      ],
      default: "xl",
    },
    {
      key: "socialStyle",
      type: "select",
      label: "Wygląd ikon",
      tab: "style",
      options: [
        { value: "solid", label: "wypełnione" },
        { value: "outline", label: "same ramki" },
      ],
      default: "solid",
    },
    {
      key: "socialSize",
      type: "number",
      label: "Ikony profili (px)",
      tab: "style",
      min: 28,
      max: 72,
      step: 2,
      default: 48,
    },
    {
      key: "mobileAlign",
      type: "select",
      label: "Wyrównanie na telefonie",
      tab: "style",
      options: [
        { value: "center", label: "wyśrodkowane" },
        { value: "left", label: "do lewej" },
      ],
      default: "center",
    },
    {
      key: "animate",
      type: "bool",
      default: true,
      label: "Animuj pojawianie się",
      tab: "style",
    },
  ],
  // "Speakers" ma dedykowany edytor (SpeakersEditor) - schema pusta, żeby
  // fallback po schemacie nie próbował renderować duplikatów pól.
  speakers: [],
  // Siatka zespołu ma dedykowany edytor (TeamMemberGridEditor): lista osób
  // z przeciąganiem wierszy i kilkunastoma polami kartoteki na osobę nie
  // mieści się w schemacie płaskich pól. Pusta tablica z tego samego
  // powodu co `speakers` wyżej.
  "team-member-grid": [],
  // Agenda i odliczanie maja dedykowane edytory (EventScheduleEditor /
  // EventCountdownEditor) - schema pusta z tego samego powodu co speakers.
  "event-schedule": [],
  "event-countdown": [],
  // Karta odliczania - dedykowany edytor (EventCountdownCardEditor).
  "event-countdown-card": [],
  // Potwierdzenie zakupu: treść nagłówka/opisu + przełączniki bloków.
  // Dane (data końca dostępu, portal klienta) pochodzą z konta kupującego.
  "purchase-confirmation": [
    {
      key: "heading",
      type: "i18nText",
      label: "Tytuł",
      placeholder: "Dziękujemy za zakup",
    },
    {
      key: "body",
      type: "i18nText",
      label: "Opis",
      placeholder: "Dostęp jest już aktywny na Twoim koncie.",
      hint: "Tytuł i opis widzi kupujący z aktywnym dostępem.",
    },
    {
      key: "pendingHeading",
      type: "i18nText",
      label: "Tytuł",
      placeholder: "Czekamy na potwierdzenie płatności",
      group: "Płatność w toku",
    },
    { key: "pendingBody", type: "i18nText", label: "Opis", group: "Płatność w toku" },
    {
      key: "guestHeading",
      type: "i18nText",
      label: "Tytuł",
      placeholder: "Zaloguj się, aby zobaczyć swój zakup",
      group: "Osoba niezalogowana",
    },
    { key: "guestBody", type: "i18nText", label: "Opis", group: "Osoba niezalogowana" },
    {
      key: "showAccessEnd",
      type: "select",
      default: "true",
      label: "Data końca dostępu",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      hint: "Przy subskrypcji to data odnowienia, przy jednorazowym zakupie - koniec dostępu.",
      group: "Co pokazać",
    },
    {
      key: "showPortalLink",
      type: "select",
      default: "true",
      label: "Przycisk do faktur i płatności",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      hint: "Otwiera stronę operatora płatności: faktury, zmiana karty, rezygnacja.",
      group: "Co pokazać",
    },
    {
      key: "showOrdersLink",
      type: "select",
      default: "true",
      label: "Link do historii zamówień",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      group: "Co pokazać",
    },
    {
      key: "showReference",
      type: "select",
      default: "true",
      label: "Numer transakcji",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      group: "Co pokazać",
    },
    {
      key: "showSecureNote",
      type: "select",
      default: "true",
      label: "Informacja o bezpiecznej płatności",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      group: "Co pokazać",
    },
    { key: "accentColor", type: "color", label: "Kolor akcentu", tab: "style" },
    { key: "href", type: "url", label: "Link przycisku", group: "Dodatkowy przycisk" },
    { key: "ctaLabel", type: "i18nText", label: "Napis na przycisku", group: "Dodatkowy przycisk" },
  ],
  // Networking 1-1 i sponsorzy - dedykowane edytory (MeetingBookingEditor /
  // SponsorsEditor).
  "onboarding-form": [
    { key: "heading", type: "i18nText", label: "Tytuł", placeholder: "Brief projektu" },
    { key: "intro", type: "i18nText", label: "Wstęp" },
    { key: "submitLabel", type: "i18nText", label: "Napis na przycisku" },
    { key: "accentColor", type: "color", label: "Kolor akcentu", tab: "style" },
    {
      key: "showStepIndicator",
      type: "select",
      default: "true",
      label: "Pokaż licznik kroków",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
    },
    {
      key: "requireConsent",
      type: "select",
      default: "true",
      label: "Wymagaj zgody",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
    },
  ],
  // Lista slajdów ma własny edytor (ProgressCarouselEditor); te dwa ustawienia
  // renderer czytał od zawsze (ProgressCarouselView: `ratio`, `accentColor`),
  // więc mieszkają w schemacie i są renderowane przez ten sam edytor
  // (SchemaFieldControl), zamiast być duplikowane ręcznym JSX.
  "progress-carousel": [
    {
      key: "ratio",
      type: "select",
      default: "16/9",
      label: "Proporcje",
      options: [
        { value: "16/9", label: "16:9 (wideo)" },
        { value: "21/9", label: "21:9 (panorama)" },
        { value: "3/2", label: "3:2 (foto)" },
        { value: "4/3", label: "4:3" },
        { value: "1/1", label: "1:1 (kwadrat)" },
      ],
      hint: "Kształt obrazu na telefonie i tablecie.",
      tab: "style",
    },
    {
      key: "accentColor",
      type: "color",
      label: "Kolor akcentu",
      hint: "Kolor paska postępu. Puste = kolor główny.",
      tab: "style",
    },
  ],
  // Lista kart ma własny edytor (CircularCarouselEditor); te pola czyta
  // renderer (CircularCarouselView) i rysuje je SchemaFieldControl.
  "circular-carousel": [
    {
      key: "visibleCount",
      type: "number",
      label: "Liczba widocznych kart",
      min: 3,
      max: 7,
      default: 5,
      tab: "style",
      hint: "Nieparzysta, od 3 do 7.",
    },
    {
      key: "radiusX",
      type: "number",
      label: "Szerokość kręgu (px)",
      min: 40,
      max: 600,
      default: 220,
      tab: "style",
    },
    {
      key: "radiusY",
      type: "number",
      label: "Wysokość kręgu (px)",
      min: 40,
      max: 600,
      default: 100,
      tab: "style",
    },
    {
      key: "accentColor",
      type: "color",
      label: "Kolor akcentu",
      hint: "Ramka wybranej karty, licznik i kropki. Puste = kolor główny.",
      tab: "style",
    },
  ],
  "meeting-booking": [],
  "event-sponsors": [],
  // --- Kluby dyskusyjne (spec §5.5) ---
  "club-card": [
    {
      key: "clubSlug",
      type: "club",
      label: "Klub",
      hint: "Bez klubu czytelnicy nie zobaczą tego widgetu.",
    },
    {
      key: "showStats",
      type: "bool",
      label: "Pokaż liczbę członków i wątków",
    },
    { key: "ctaLabel", type: "i18nText", label: "Tekst linku" },
  ],
  "club-threads": [
    { key: "heading", type: "i18nText", label: "Tytuł", placeholder: "Dyskusje w klubach" },
    {
      key: "sort",
      type: "select",
      default: "hot",
      label: "Kolejność",
      options: [
        { value: "hot", label: "najgorętsze" },
        { value: "new", label: "najnowsze" },
      ],
    },
    {
      key: "policyArea",
      type: "clubTopic",
      label: "Temat",
    },
    { key: "limit", type: "number", label: "Liczba wątków", min: 1, max: 12, default: 4 },
  ],
  "club-hub": [
    {
      key: "clubSlug",
      type: "club",
      label: "Klub",
      hint: "Bez klubu czytelnicy nie zobaczą tego widgetu.",
    },
    { key: "showHeader", type: "bool", label: "Pokaż nagłówek klubu" },
    { key: "showCover", type: "bool", label: "Pokaż okładkę" },
    {
      key: "showArticles",
      type: "bool",
      label: "Pokaż artykuły",
      group: "Części klubu",
      row: "Artykuły",
      rowRole: "show",
    },
    {
      key: "showComments",
      type: "bool",
      label: "Pokaż komentarze",
      group: "Części klubu",
      row: "Komentarze",
      rowRole: "show",
    },
    {
      key: "showSignups",
      type: "bool",
      label: "Pokaż zapisy",
      group: "Części klubu",
      row: "Zapisy",
      rowRole: "show",
    },
    {
      key: "articlesTitle",
      type: "i18nText",
      label: "Tytuł",
      group: "Części klubu",
      row: "Artykuły",
    },
    {
      key: "commentsTitle",
      type: "i18nText",
      label: "Tytuł",
      group: "Części klubu",
      row: "Komentarze",
    },
    { key: "signupsTitle", type: "i18nText", label: "Tytuł", group: "Części klubu", row: "Zapisy" },
    {
      key: "articlesLimit",
      type: "number",
      label: "Liczba artykułów",
      min: 1,
      max: 12,
      group: "Części klubu",
      row: "Artykuły",
      default: CLUB_HUB_DEFAULTS.articlesLimit,
    },
    {
      key: "commentsLimit",
      type: "number",
      label: "Liczba komentarzy",
      min: 1,
      max: 12,
      group: "Części klubu",
      row: "Komentarze",
      default: CLUB_HUB_DEFAULTS.commentsLimit,
    },
    {
      key: "signupsLimit",
      type: "number",
      label: "Liczba zapisów",
      min: 1,
      max: 12,
      group: "Części klubu",
      row: "Zapisy",
      default: CLUB_HUB_DEFAULTS.signupsLimit,
    },
    {
      key: "joinLabel",
      type: "i18nText",
      label: "Napis na przycisku",
      group: "Części klubu",
      row: "Zapisy",
    },
  ],
  "event-list": [
    { key: "heading", type: "i18nText", label: "Tytuł", placeholder: "Nadchodzące wydarzenia" },
    {
      key: "scope",
      type: "select",
      default: "upcoming",
      label: "Które wydarzenia",
      options: [
        { value: "upcoming", label: "nadchodzące" },
        { value: "past", label: "minione" },
        { value: "all", label: "wszystkie" },
      ],
    },
    {
      key: "kind",
      type: "select",
      label: "Rodzaj",
      options: [
        { value: "", label: "Wszystkie" },
        { value: "webinar", label: "Webinar" },
        { value: "briefing", label: "Briefing" },
        { value: "roundtable", label: "Okrągły stół" },
        { value: "ama", label: "AMA" },
        { value: "in_person", label: "Stacjonarne" },
        { value: "hybrid", label: "Hybrydowe" },
      ],
    },
    { key: "limit", type: "number", label: "Liczba wydarzeń", min: 1, max: 50, default: 6 },
    {
      key: "variant",
      type: "select",
      default: "cards",
      label: "Wariant",
      options: [
        { value: "cards", label: "Karty" },
        { value: "list", label: "Lista" },
      ],
      tab: "style",
    },
    {
      key: "columns",
      type: "number",
      label: "Liczba kolumn",
      hint: "Na telefonie zawsze jedna, na tablecie najwyżej dwie.",
      min: 2,
      max: 4,
      default: 3,
      visibleWhen: (c) => (typeof c.variant === "string" ? c.variant : "cards") === "cards",
      tab: "style",
    },
    { key: "accentColor", type: "color", label: "Kolor akcentu", tab: "style" },
    {
      key: "showCountdown",
      type: "select",
      default: "true",
      label: "Pokaż „za X dni”",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      group: "Co pokazać",
    },
    {
      key: "showKindBadge",
      type: "select",
      default: "true",
      label: "Pokaż rodzaj wydarzenia",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      group: "Co pokazać",
    },
    {
      key: "showRsvpCount",
      type: "select",
      default: "false",
      label: "Pokaż liczbę zapisanych",
      options: [
        { value: "false", label: "nie" },
        { value: "true", label: "tak" },
      ],
      group: "Co pokazać",
    },
    {
      key: "emptyText",
      type: "i18nText",
      label: "Tekst, gdy nie ma wydarzeń",
      placeholder: "Brak zaplanowanych wydarzeń.",
    },
  ],
  // Chrome (nagłówek / stopka). Te trzy widgety miały konsumowane ustawienia
  // bez ŻADNEJ kontrolki w panelu: redakcja widziała "brak edytowalnych pól",
  // a renderer i tak czytał `text`/`brand`/`showYear`, `label`, `action`.
  copyright: [
    { key: "brand", type: "text", label: "Nazwa marki", placeholder: "New European Strategies" },
    { key: "text", type: "i18nText", label: "Tekst", placeholder: "Wszelkie prawa zastrzeżone" },
    {
      key: "showYear",
      type: "bool",
      label: "Pokaż rok",
      default: true,
      hint: "Znak © i bieżący rok przed nazwą marki.",
    },
  ],
  "lang-switcher": [
    {
      key: "label",
      type: "i18nText",
      label: "Etykieta",
      placeholder: "Zmień język",
      hint: "Dla czytników ekranu. Na stronie widać tylko flagi PL i EN.",
    },
  ],
  categories: taxonomyListFields("Liczba kategorii"),
  tags: taxonomyListFields("Liczba tagów"),
  "search-form": [
    {
      key: "action",
      type: "url",
      label: "Strona wyników",
      placeholder: "/search",
      hint: "Puste = wyszukiwarka serwisu.",
    },
    { key: "placeholder", type: "i18nText", label: "Podpowiedź w polu", placeholder: "Szukaj..." },
    { key: "button", type: "i18nText", label: "Napis na przycisku", placeholder: "Szukaj" },
  ],
  "search-button": [
    { key: "label", type: "i18nText", label: "Podpowiedź w polu", placeholder: "Szukaj" },
    {
      key: "height",
      type: "number",
      label: "Wysokość pola (px)",
      min: 28,
      max: 36,
      default: 36,
      hint: "Pole stoi w pasku nagłówka, dlatego zostaje niskie.",
      tab: "style",
    },
    {
      key: "radius",
      type: "number",
      label: "Zaokrąglenie (px)",
      min: 0,
      max: 6,
      default: 6,
      tab: "style",
    },
    { key: "limit", type: "number", label: "Liczba wyników", min: 1, max: 20, default: 8 },
    {
      key: "liveResults",
      type: "select",
      default: "on",
      label: "Pokazuj wyniki w trakcie pisania",
      options: [
        { value: "on", label: "tak" },
        { value: "off", label: "nie" },
      ],
    },
  ],

  // ---------- Home-page building blocks ----------
  "section-label": SECTION_LABEL_SCHEMA,
  "animated-heading": ANIMATED_HEADING_SCHEMA,
  "text-rotate": TEXT_ROTATE_SCHEMA,
  toc: [
    {
      key: "variant",
      type: "select",
      default: "list",
      label: "Wariant",
      options: [
        { value: "list", label: "lista" },
        { value: "grid", label: "dwie kolumny" },
        { value: "sidebar", label: "w kolumnie bocznej" },
      ],
      tab: "style",
    },
    { key: "title", type: "i18nText", label: "Tytuł", placeholder: "Spis treści" },
    { key: "showNumbers", type: "bool", label: "Numeruj pozycje", default: true, tab: "style" },
    {
      key: "showProgress",
      type: "bool",
      label: "Pokaż postęp czytania",
      default: false,
    },
    {
      key: "sticky",
      type: "bool",
      label: "Widoczny podczas przewijania",
      default: false,
      hint: "Tylko na szerokim ekranie. Najlepiej w wąskiej kolumnie bocznej.",
    },
    {
      // i18nStringArray, NIE stringArray: renderer czyta `items_pl` / `items_en`
      // (z fallbackiem na bezjęzykowe `items` dla treści sprzed migracji).
      // Zapis do gołego `items` przez kontrolkę oznaczał, że ręczne pozycje
      // nigdy nie trafiały do widgetu.
      key: "items",
      type: "i18nStringArray",
      label: "Własne pozycje",
      hint: "Puste = nagłówki H2 i H3 strony. Własne pozycje wpisz po jednej w wierszu; „-- ” na początku robi podpunkt, a „#kotwica | Tekst” prowadzi do wskazanego miejsca.",
    },
  ],
  "hot-topic-bar": [
    { key: "badge", type: "i18nText", label: "Etykieta" },
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "href", type: "url", label: "Link" },
    {
      key: "iconName",
      type: "icon",
      label: "Ikona",
    },
  ],
  "dark-featured-card": [
    { key: "badge", type: "i18nText", label: "Etykieta" },
    { key: "title", type: "i18nText", label: "Tytuł" },
    { key: "excerpt", type: "i18nText", label: "Zajawka" },
    { key: "image", type: "image", label: "Obraz" },
    {
      key: "imageHover",
      type: "select",
      default: "zoom-in",
      label: "Obraz po najechaniu",
      options: [
        { value: "zoom-in", label: "przybliżenie" },
        { value: "zoom-out", label: "oddalenie" },
        { value: "fade", label: "przyciemnienie" },
        { value: "brighten", label: "rozjaśnienie" },
        { value: "tilt", label: "lekkie przechylenie" },
        { value: "none", label: "bez zmiany" },
      ],
      tab: "style",
    },
    { key: "href", type: "url", label: "Link" },
    {
      key: "badgeVariant",
      type: "select",
      default: "solid-red",
      label: "Wariant",
      options: [
        { value: "solid-red", label: "pełny czerwony" },
        { value: "solid-brand", label: "pełny w kolorze marki" },
        { value: "solid-dark", label: "pełny ciemny" },
        { value: "outline", label: "obrys" },
        { value: "ghost", label: "półprzezroczysty" },
        { value: "gradient", label: "gradient" },
      ],
      tab: "style",
      group: "Etykieta",
    },
    {
      key: "badgeSize",
      type: "select",
      default: "xs",
      label: "Rozmiar",
      options: [
        { value: "xs", label: "mały" },
        { value: "sm", label: "średni" },
        { value: "md", label: "duży" },
      ],
      tab: "style",
      group: "Etykieta",
    },
    {
      key: "badgeRadius",
      type: "select",
      default: "lg",
      label: "Zaokrąglenie",
      options: [
        { value: "none", label: "brak" },
        { value: "sm", label: "małe (2 px)" },
        { value: "md", label: "średnie (4 px)" },
        { value: "lg", label: "standardowe (6 px)" },
        { value: "full", label: "pełne" },
      ],
      tab: "style",
      group: "Etykieta",
    },
    {
      key: "badgeBg",
      type: "color",
      label: "Kolor tła",
      hint: "Własny kolor zastępuje kolor wariantu.",
      tab: "style",
      group: "Etykieta",
    },
    { key: "badgeText", type: "color", label: "Kolor tekstu", tab: "style", group: "Etykieta" },
  ],
  "social-icons": SOCIAL_ICONS_SCHEMA,

  "trending-now": [
    {
      key: "badge",
      type: "i18nText",
      label: "Etykieta",
      placeholder: "Warte przeczytania / Worth reading",
    },
    { key: "limit", type: "number", label: "Liczba wpisów", min: 3, max: 30, default: 10 },
    {
      key: "intervalSec",
      type: "number",
      label: "Co ile sekund zmieniać wpis",
      min: 2,
      max: 60,
      default: 5,
    },
    {
      key: "pauseOnHover",
      type: "select",
      default: "true",
      label: "Zatrzymuj po najechaniu",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
    },
    {
      key: "showIndex",
      type: "select",
      default: "true",
      label: "Pokaż numery",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
    },
    // `showAuthor` NIE jest polem schematu: widoczność autora ma wspólna
    // kontrolka `AuthorDisplayControl` (jak `post-meta`). Osobny select był
    // drugim źródłem prawdy - widok gasił autora, którego panel pokazywał.
    // Rezolwer nadal czyta ten klucz z dokumentów sprzed ujednolicenia.
    {
      key: "categoriesCsv",
      type: "categories",
      label: "Kategorie",
    },
    {
      key: "uniqueOnPage",
      type: "select",
      default: "false",
      label: "Nie powtarzaj wpisów",
      options: [
        { value: "false", label: "nie" },
        { value: "true", label: "tak" },
      ],
      hint: "Pomija wpisy, które pokazały już wcześniejsze widgety na tej stronie.",
    },
  ],

  // `rated-list` has its own custom list editor in WidgetProperties.tsx.
  "news-ticker": [
    {
      key: "badge",
      type: "i18nText",
      label: "Etykieta",
      placeholder: "Najnowsze / Latest",
    },
    {
      key: "direction",
      type: "select",
      default: "vertical",
      label: "Przewijanie",
      options: [
        { value: "vertical", label: "pionowo, po jednym wpisie" },
        { value: "horizontal", label: "poziomo, bez przerwy" },
      ],
    },
    { key: "limit", type: "number", label: "Liczba wpisów", min: 3, max: 30, default: 10 },
    {
      key: "speedSeconds",
      type: "number",
      label: "Czas całego przebiegu (s)",
      min: 10,
      max: 180,
      hint: "Im więcej, tym wolniej.",
      default: 40,
    },
    {
      key: "pauseOnHover",
      type: "select",
      default: "true",
      label: "Zatrzymuj po najechaniu",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
    },
    {
      key: "separator",
      type: "text",
      label: "Znak między wpisami",
      placeholder: "•",
      // Układ pionowy pokazuje jeden wpis naraz - nie ma czego rozdzielać.
      visibleWhen: (c) => c.direction === "horizontal",
    },
    {
      key: "categoriesCsv",
      type: "categories",
      label: "Kategorie",
    },
    {
      key: "uniqueOnPage",
      type: "select",
      default: "false",
      label: "Nie powtarzaj wpisów",
      options: [
        { value: "false", label: "nie" },
        { value: "true", label: "tak" },
      ],
      hint: "Pomija wpisy, które pokazały już wcześniejsze widgety na tej stronie.",
    },
  ],
  "podcast-latest": [
    {
      key: "variant",
      type: "select",
      default: "grid",
      label: "Wariant",
      options: [
        { value: "grid", label: "Siatka" },
        { value: "list", label: "Lista" },
        { value: "featured", label: "Wyróżniony odcinek" },
      ],
      tab: "style",
    },
    { key: "limit", type: "number", label: "Liczba odcinków", min: 1, max: 24, default: 4 },
    {
      key: "columns",
      type: "number",
      label: "Liczba kolumn",
      hint: "Na telefonie zawsze jedna, na tablecie najwyżej dwie.",
      min: 1,
      max: 4,
      visibleWhen: (c) => (c.variant || "grid") === "grid",
      tab: "style",
      default: 2,
    },
    {
      key: "showPlayer",
      type: "select",
      default: "true",
      label: "Pokaż odtwarzacz",
      options: [
        { value: "true", label: "tak" },
        { value: "false", label: "nie" },
      ],
      visibleWhen: (c) => c.variant !== "list",
    },
  ],
  "web-stories-carousel": [
    {
      key: "variant",
      type: "select",
      default: "carousel",
      label: "Wariant",
      options: [
        { value: "carousel", label: "Karuzela" },
        { value: "grid", label: "Siatka" },
      ],
      tab: "style",
    },
    { key: "limit", type: "number", label: "Liczba historii", min: 2, max: 20, default: 8 },
    {
      key: "aspect",
      type: "select",
      default: "9/16",
      label: "Proporcje",
      options: [
        { value: "9/16", label: "Pionowy 9:16" },
        { value: "3/4", label: "3:4" },
        { value: "1/1", label: "Kwadrat" },
      ],
      tab: "style",
    },
  ],
  "join-us": JOIN_US_SCHEMA,

  "customize-interests": [
    {
      key: "variant",
      type: "select",
      default: "full",
      label: "Wariant",
      options: [
        { value: "full", label: "pełny" },
        { value: "compact", label: "kompaktowy" },
      ],
      tab: "style",
    },
    {
      key: "showHeader",
      type: "select",
      default: "1",
      label: "Pokaż nagłówek",
      options: [
        { value: "1", label: "tak" },
        { value: "0", label: "nie" },
      ],
    },
  ],
  "contact-form": CONTACT_FORM_SCHEMA,

  // ---------------------------------------------------------------------------
  // Widgety dynamiczne (kontekst wpisu / archiwum).
  //
  // Do tej pory ŻADEN z nich nie miał schematu, więc panel właściwości pokazywał
  // "Brak edytowalnych pól dla tego widgetu", a defaulty z rejestru (tag, wariant,
  // separator, limit...) były nieosiągalne z UI. Wszystkie przełączniki są typu
  // `bool` (prawdziwe true/false); czytelnicy i tak przechodzą przez `asBool`,
  // więc treść zapisana wcześniej jako "0"/"1" znaczy dalej to samo.
  // ---------------------------------------------------------------------------
  "post-title": [
    {
      key: "tag",
      type: "select",
      label: "Poziom",
      hint: POST_CTX_HINT,
      options: ["h1", "h2", "h3", "h4", "h5", "h6", "p"].map((v) => ({ value: v })),
      default: "h1",
    },
    { key: "linkToPost", type: "bool", label: "Tytuł prowadzi do wpisu", default: false },
    { key: "fallback", type: "i18nText", label: "Tekst, gdy wpis nie ma tytułu" },
  ],
  "post-meta": [
    // `showAuthor` NIE jest polem schematu: widoczność (i rozmiar) autora ma
    // wspólną kontrolkę `AuthorDisplayControl`, dorysowaną przez panel dla
    // każdego widgetu z bylinem. Rezolwer nadal czyta ten klucz z dokumentów
    // sprzed ujednolicenia - patrz `@/lib/builder/authorDisplay`.
    { key: "showCategory", type: "bool", label: "Pokaż kategorię", default: true },
    { key: "showDate", type: "bool", label: "Pokaż datę", default: true },
    {
      key: "dateFormat",
      type: "select",
      label: "Zapis daty",
      options: [
        { value: "long", label: "pełna data" },
        { value: "short", label: "krótka data" },
        { value: "relative", label: "ile czasu temu" },
      ],
      default: "long",
      visibleWhen: (c) => asBool(c.showDate, true),
    },
    { key: "showReadingTime", type: "bool", label: "Pokaż czas czytania", default: true },
    {
      key: "showViews",
      type: "bool",
      label: "Pokaż liczbę wyświetleń",
      default: false,
      hint: "W edytorze widać liczbę przykładową.",
    },
    { key: "separator", type: "text", label: "Znak między pozycjami", placeholder: " · " },
  ],
  "post-tags-dyn": [
    {
      key: "variant",
      type: "select",
      label: "Wariant",
      hint: POST_CTX_HINT,
      options: [
        { value: "pill", label: "z tłem" },
        { value: "outline", label: "z obramowaniem" },
        { value: "text", label: "sam tekst" },
      ],
      default: "pill",
      tab: "style",
    },
    { key: "showLabel", type: "bool", label: "Pokaż etykietę", default: true },
    {
      key: "label",
      type: "i18nText",
      label: "Etykieta",
      visibleWhen: (c) => asBool(c.showLabel, true),
    },
  ],
  "post-categories-dyn": [
    {
      key: "variant",
      type: "select",
      label: "Wariant",
      hint: POST_CTX_HINT,
      options: [
        { value: "pill", label: "z tłem" },
        { value: "outline", label: "z obramowaniem" },
        { value: "text", label: "sam tekst" },
      ],
      default: "pill",
      tab: "style",
    },
    {
      key: "limit",
      type: "number",
      label: "Ile kategorii (0 = wszystkie)",
      min: 0,
      max: 20,
      default: 0,
    },
  ],
  "post-author-card": [
    {
      key: "variant",
      type: "select",
      label: "Wariant",
      hint: POST_CTX_HINT,
      options: [
        { value: "card", label: "karta" },
        { value: "inline", label: "w jednym wierszu" },
        { value: "centered", label: "wyśrodkowany" },
      ],
      default: "card",
      tab: "style",
    },
    // `showAvatar` przeszło do wspólnej kontrolki autora (oś „Zdjęcie autora”).
    // Rezolwer czyta stary klucz jako wartość domyślną tej osi.
    { key: "showBio", type: "bool", label: "Pokaż opis osoby", default: true },
    {
      key: "showSocial",
      type: "bool",
      label: "Pokaż profile społecznościowe",
      default: true,
      visibleWhen: (c) => c.variant !== "inline",
    },
  ],
  "post-breadcrumbs": [
    {
      key: "showHome",
      type: "bool",
      label: "Zacznij od strony głównej",
      default: true,
      hint: POST_CTX_HINT,
    },
    {
      key: "home",
      type: "i18nText",
      label: "Nazwa strony głównej",
      visibleWhen: (c) => asBool(c.showHome, true),
    },
    {
      key: "separator",
      type: "select",
      label: "Znak między pozycjami",
      options: [
        { value: "/", label: "ukośnik" },
        { value: ">", label: "strzałka" },
      ],
      default: "/",
    },
  ],
  "post-cover": [
    {
      key: "aspect",
      type: "select",
      label: "Proporcje",
      hint: POST_CTX_HINT,
      options: ["16/9", "4/3", "3/2", "1/1", "21/9"].map((v) => ({
        value: v,
        label: v.replace("/", ":"),
      })),
      default: "16/9",
      tab: "style",
    },
    { key: "rounded", type: "bool", label: "Zaokrąglone rogi", default: true, tab: "style" },
    { key: "showCaption", type: "bool", label: "Pokaż podpis", default: false },
    {
      key: "caption",
      type: "i18nText",
      label: "Podpis",
      visibleWhen: (c) => asBool(c.showCaption, false),
    },
  ],
  "post-excerpt": [
    {
      key: "maxChars",
      type: "number",
      label: "Najwięcej znaków (0 = bez limitu)",
      min: 0,
      max: 2000,
      default: 240,
      hint: POST_CTX_HINT,
    },
  ],
  "archive-title": [
    {
      key: "showDescription",
      type: "bool",
      label: "Pokaż opis",
      default: true,
      hint: "Widget pokazuje dane otwartej kategorii albo tagu. Na innych stronach jest ukryty.",
    },
    { key: "showCount", type: "bool", label: "Pokaż liczbę wpisów", default: true },
  ],
  "login-form": LOGIN_FORM_SCHEMA,
  "register-form": REGISTER_FORM_SCHEMA,
  "lost-password-form": LOST_PASSWORD_FORM_SCHEMA,
  "reset-password-form": RESET_PASSWORD_FORM_SCHEMA,
  "tailored-must-reads": [
    {
      key: "label",
      type: "i18nText",
      label: "Tytuł",
      hint: "{name} wstawia imię w wołaczu (Igor → Igorze), a {name.nominative} w mianowniku.",
    },
    {
      key: "fallback",
      type: "i18nText",
      label: "Tytuł dla niezalogowanych",
    },
    { key: "kicker", type: "i18nText", label: "Napis nad tytułem" },
    // Przełączniki jako prawdziwe booleany: string "0" jest w JS prawdziwy, więc
    // select "1"/"0" gubił wyłączone ustawienia. Czytelnicy używają `asBool`,
    // więc treść zapisana wcześniej jako "0"/"1" działa dalej.
    { key: "showKicker", type: "bool", label: "Pokaż napis nad tytułem", default: true },
    { key: "showExcerpt", type: "bool", label: "Pokaż zajawkę", default: true },
    // Autor: wspólna kontrolka panelu (widoczność nazwiska i zdjęcia osobno +
    // oba rozmiary). Klucz `showAuthor` zostaje czytany jako wartość historyczna.
    { key: "limit", type: "number", label: "Liczba wpisów", min: 1, max: 9, default: 3 },
    {
      key: "columns",
      type: "select",
      label: "Liczba kolumn",
      hint: "Na telefonie zawsze jedna, na tablecie najwyżej dwie.",
      options: [
        { value: "1", label: "1" },
        { value: "2", label: "2" },
        { value: "3", label: "3" },
        { value: "4", label: "4" },
      ],
      default: "3",
      tab: "style",
    },
    {
      key: "audience",
      type: "select",
      label: "Kto widzi widget",
      hint: "Polecane wpisy wynikają z zainteresowań, obserwowanych tematów i historii czytania.",
      options: [
        { value: "auth", label: "tylko zalogowani (zalecane)" },
        { value: "all", label: "wszyscy (goście widzą najnowsze wpisy)" },
        { value: "guest", label: "tylko niezalogowani" },
      ],
      default: "auth",
    },
  ],
};
