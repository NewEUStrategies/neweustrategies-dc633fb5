// Pola panelu widgetu „Ikony social". Jedna sieć = jeden zwijany wiersz: adres,
// napis (tylko w układzie listy) i kolor ikony.
//
// Klucze czyta `SimpleWidgets` (adresy, `cta…`, `color…`), a gradient i kolor
// ikony po najechaniu maluje arkusz z `socialHover.ts`.
import type { SchemaField } from "./schemas";

type Content = Record<string, unknown>;

const isList = (c: Content): boolean => c.layout === "list";
const usesOwnLinks = (c: Content): boolean => c.linksSource !== "global";
/** Newsletter stoi obok sieci w OBU układach, dopóki ktoś go nie wyłączy. */
const showsNewsletter = (c: Content): boolean => c.showNewsletter !== "0";

const ICON_COLOR_HINT = "Puste = jak w polu „Kolory ikon”.";

interface Network {
  /** Końcówka kluczy `cta…` i `color…`; mała litera daje klucz adresu. */
  key: string;
  name: string;
  address: string;
  cta: string;
  legacyKeys?: ReadonlyArray<string>;
}

const NETWORKS: ReadonlyArray<Network> = [
  { key: "Facebook", name: "Facebook", address: "https://facebook.com/…", cta: "Polub to" },
  {
    key: "X",
    name: "X",
    address: "https://x.com/…",
    cta: "Obserwuj",
    // Dawna nazwa sieci - starsze dokumenty trzymają pod nią adres.
    legacyKeys: ["twitter"],
  },
  { key: "Youtube", name: "YouTube", address: "https://youtube.com/…", cta: "Subskrybuj" },
  { key: "Instagram", name: "Instagram", address: "https://instagram.com/…", cta: "Obserwuj" },
  { key: "Linkedin", name: "LinkedIn", address: "https://linkedin.com/in/…", cta: "Obserwuj" },
  { key: "Spotify", name: "Spotify", address: "https://open.spotify.com/…", cta: "Obserwuj" },
];

const PROFILES = "Profile";

const networkFields = ({
  key,
  name,
  address,
  cta,
  legacyKeys,
}: Network): ReadonlyArray<SchemaField> => [
  {
    key: key.toLowerCase(),
    legacyKeys,
    type: "url",
    address: "external",
    label: "Adres",
    placeholder: address,
    group: PROFILES,
    row: name,
    visibleWhen: (c) => usesOwnLinks(c),
  },
  {
    key: `cta${key}`,
    type: "i18nText",
    label: "Napis po prawej",
    placeholder: cta,
    group: PROFILES,
    row: name,
    visibleWhen: (c) => c.layout === "list",
  },
  {
    key: `color${key}`,
    type: "color",
    label: "Kolor ikony",
    hint: ICON_COLOR_HINT,
    group: PROFILES,
    row: name,
  },
];

export const SOCIAL_ICONS_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "linksSource",
    type: "select",
    default: "auto",
    label: "Adresy profili",
    options: [
      { value: "auto", label: "wpisane tutaj, a puste z opcji motywu" },
      { value: "global", label: "z opcji motywu" },
      { value: "own", label: "tylko wpisane tutaj" },
    ],
    hint: "Wspólne adresy ustawia się raz w Wygląd → Opcje motywu → Ikony social.",
  },
  {
    key: "layout",
    type: "select",
    tab: "style",
    default: "row",
    label: "Układ",
    options: [
      { value: "row", label: "ikony w rzędzie" },
      { value: "list", label: "lista z nazwami" },
    ],
  },
  {
    key: "showEmpty",
    type: "select",
    default: "hide",
    label: "Pokaż ikony bez adresu",
    options: [
      { value: "hide", label: "nie" },
      { value: "show", label: "tak" },
    ],
    hint: "Są wyszarzone i nie da się ich kliknąć.",
  },
  ...NETWORKS.flatMap(networkFields),
  {
    key: "showNewsletter",
    type: "select",
    default: "1",
    label: "Pokaż newsletter",
    options: [
      { value: "1", label: "tak" },
      { value: "0", label: "nie" },
    ],
    group: PROFILES,
    row: "Newsletter",
    rowRole: "show",
  },
  {
    key: "newsletterUrl",
    type: "url",
    label: "Adres",
    placeholder: "/dolacz-do-newslettera",
    group: PROFILES,
    row: "Newsletter",
    visibleWhen: (c) => showsNewsletter(c),
  },
  {
    key: "ctaNewsletter",
    type: "i18nText",
    label: "Napis po prawej",
    placeholder: "Subskrybuj",
    group: PROFILES,
    row: "Newsletter",
    visibleWhen: (c) => isList(c) && showsNewsletter(c),
  },
  {
    key: "colorNewsletter",
    type: "color",
    label: "Kolor ikony",
    hint: ICON_COLOR_HINT,
    group: PROFILES,
    row: "Newsletter",
    visibleWhen: (c) => showsNewsletter(c),
  },
  {
    key: "size",
    type: "number",
    label: "Rozmiar ikony (px)",
    default: 14,
    min: 10,
    max: 64,
    tab: "style",
  },
  {
    key: "gap",
    type: "number",
    label: "Odstęp między ikonami (px)",
    default: 4,
    min: 0,
    max: 32,
    tab: "style",
  },
  {
    key: "colorMode",
    type: "select",
    default: "inherit",
    label: "Kolory ikon",
    options: [
      { value: "inherit", label: "jak tekst" },
      { value: "brand", label: "kolor główny" },
      { value: "official", label: "kolory sieci" },
      { value: "dark", label: "czarne" },
      { value: "light", label: "białe" },
      { value: "custom", label: "własny kolor" },
    ],
    tab: "style",
  },
  {
    key: "customColor",
    type: "color",
    label: "Własny kolor ikon",
    tab: "style",
    visibleWhen: (c) => c.colorMode === "custom",
  },
  {
    key: "bgMode",
    type: "select",
    default: "none",
    label: "Tło ikon",
    options: [
      { value: "none", label: "brak" },
      { value: "subtle", label: "delikatne" },
      { value: "brand", label: "kolor główny" },
      { value: "official", label: "kolory sieci" },
      { value: "contrast", label: "kontrastowe" },
      { value: "custom", label: "własny kolor" },
    ],
    tab: "style",
  },
  {
    key: "customBgColor",
    type: "color",
    label: "Własny kolor tła",
    tab: "style",
    visibleWhen: (c) => c.bgMode === "custom",
  },
  {
    key: "shape",
    type: "select",
    default: "lg",
    label: "Zaokrąglenie",
    options: [
      { value: "none", label: "brak" },
      { value: "sm", label: "małe (2 px)" },
      { value: "md", label: "średnie (4 px)" },
      { value: "lg", label: "standardowe (6 px)" },
      { value: "full", label: "koło" },
      // Rysuje to samo co „none"; starsze widgety mogą mieć taki zapis.
      { value: "square", label: "brak", retired: true },
    ],
    tab: "style",
  },
  {
    key: "rowHover",
    type: "select",
    default: "brand",
    label: "Podświetlenie",
    options: [
      { value: "brand", label: "kolory sieci" },
      { value: "house", label: "kolor serwisu" },
      { value: "soft", label: "delikatne" },
      { value: "outline", label: "samo obramowanie" },
      { value: "custom", label: "własny kolor" },
      { value: "none", label: "brak" },
    ],
    tab: "style",
    group: "Po najechaniu",
  },
  {
    key: "rowHoverColor",
    type: "color",
    label: "Własny kolor podświetlenia",
    hint: "Kolor napisu dobiera się sam, żeby był czytelny.",
    tab: "style",
    group: "Po najechaniu",
    visibleWhen: (c) => c.rowHover === "custom",
  },
  {
    key: "newsletterTone",
    type: "select",
    default: "amber",
    label: "Odcień koloru serwisu",
    options: [
      { value: "amber", label: "bursztyn" },
      { value: "cognac", label: "koniak" },
      { value: "ember", label: "żar" },
      { value: "sunset", label: "zachód słońca" },
    ],
    tab: "style",
    group: "Po najechaniu",
    // Newsletter nie ma koloru obcej sieci, więc i przy „kolory sieci" bierze
    // kolor serwisu.
    visibleWhen: (c) =>
      c.rowHover === "house" ||
      ((!c.rowHover || c.rowHover === "brand") && c.showNewsletter !== "0"),
  },
  {
    key: "hoverIconMode",
    type: "select",
    default: "auto",
    label: "Kolor ikony",
    options: [
      { value: "auto", label: "dobrany do tła" },
      { value: "light", label: "biały" },
      { value: "brand", label: "kolor główny" },
      { value: "official", label: "kolory sieci" },
      { value: "keep", label: "bez zmiany" },
      { value: "custom", label: "własny kolor" },
    ],
    tab: "style",
    group: "Po najechaniu",
  },
  {
    key: "hoverIconColor",
    type: "color",
    label: "Własny kolor ikony",
    tab: "style",
    group: "Po najechaniu",
    visibleWhen: (c) => c.hoverIconMode === "custom",
  },
];
