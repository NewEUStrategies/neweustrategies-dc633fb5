// Opcje widgetów z formularzami: newsletter, „Dołącz do nas", kontakt i konto.
//
// Każde pole formularza (imię, telefon, hasło) ma te same ustawienia: czy je
// pokazać, czy jest wymagane, jak się nazywa i co podpowiada. Panel rysuje je
// jako JEDEN zwijany wiersz (`row`), więc nazwy ustawień są krótkie, a szczegóły
// wyłączonego pola nie zajmują miejsca - inaczej lista miała 58 pozycji.
//
// Przełączniki mają dwa zapisy: newsletter, „Dołącz do nas" i kontakt trzymają
// "1"/"0", formularze konta true/false. Każdy formularz czyta swój, więc panel
// go nie zmienia. Nazwy są te same co w CMS Gutenberg (`i18n-block-forms`).
import type { RegistrationFieldKey, RegistrationFieldsApi } from "@/lib/auth/registrationFields";
import { accountHref } from "@/lib/content-model/accountLinks";
import { asBool, asStr } from "@/lib/content-model/contentValue";
// Próg czytelności zgód (RODO art. 7 ust. 2) - to samo minimum co edytor rozmiarów.
import { CONSENT_MIN_FONT_PX } from "@/lib/forms/consentTypography";
import { NEWSLETTER_FALLBACK_VARIANT, newsletterShowsIcon } from "./newsletterVariant";
import type { SchemaField } from "./schemas";

type Content = Record<string, unknown>;
type Extra = Partial<Omit<SchemaField, "key" | "type" | "label">>;
/** Przełącznik w zapisie danego formularza. */
type Toggle = (key: string, label: string, on: boolean, extra?: Extra) => SchemaField;

const digit: Toggle = (key, label, on, extra) => ({
  key,
  type: "select",
  label,
  options: [
    { value: "1", label: "tak" },
    { value: "0", label: "nie" },
  ],
  default: on ? "1" : "0",
  ...extra,
});
const flag: Toggle = (key, label, on, extra) => ({
  key,
  type: "bool",
  label,
  default: on,
  ...extra,
});

const text = (key: string, label: string, extra?: Extra): SchemaField => ({
  key,
  type: "i18nText",
  label,
  ...extra,
});
const size = (key: string, label: string, min: number, max: number): SchemaField => ({
  key,
  type: "number",
  label,
  min,
  max,
});
/** Pusty adres = strona domyślna; panel pokazuje ją w polu. */
const page = (key: string, label: string, placeholder: string, extra?: Extra): SchemaField => ({
  key,
  type: "url",
  label,
  placeholder,
  ...extra,
});

const inGroup = (group: string, fields: readonly SchemaField[]): SchemaField[] =>
  fields.map((field) => ({ ...field, group }));
const capitalized = (key: string): string => `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
/** Ustawienia zakładki „Styl"; bez grupy stoją w sekcji „Wygląd". */
const look = (fields: readonly SchemaField[], group?: string): SchemaField[] =>
  fields.map((field) => ({ ...field, tab: "style", ...(group ? { group } : {}) }));

const FIELDS = "Pola formularza";

/** Dodatkowe pola widgetu; odpowiedzi trafiają do CRM pod nazwą pola (`id`). */
const extraFields: SchemaField = { key: "customFields", type: "formFields", label: "Własne pola" };

interface FormField {
  /** Bez wpisu pole jest zawsze (e-mail, hasło). */
  toggle?: Toggle;
  shown?: boolean;
  required?: boolean;
  /** Który napis czyta formularz; „Dołącz do nas" ma tylko podpowiedź, która staje się etykietą. */
  texts?: "both" | "label" | "prompt";
}

/** Wiersz jednego pola formularza. */
function formField(
  key: string,
  row: string,
  { toggle, shown = true, required = false, texts = "both" }: FormField = {},
): SchemaField[] {
  const name = capitalized(key);
  const fields: SchemaField[] = [];
  if (toggle) {
    fields.push(
      toggle(`show${name}`, "Pokaż pole", shown, { rowRole: "show" }),
      toggle(`require${name}`, "Wymagane", required, { rowRole: "require" }),
    );
  }
  if (texts !== "prompt") fields.push(text(`${key}Label`, "Etykieta"));
  if (texts !== "label") {
    fields.push(text(`${key}Placeholder`, texts === "prompt" ? "Etykieta" : "Podpowiedź w polu"));
  }
  return fields.map((field) => ({ ...field, row }));
}

// --- Newsletter ---------------------------------------------------------------

export const NEWSLETTER_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "variant",
    type: "select",
    tab: "style",
    label: "Wariant",
    options: [
      { value: "icon-only", label: "sama ikona" },
      { value: "icon", label: "ikona + tekst" },
      { value: "inline", label: "formularz bez ramki" },
      { value: "card", label: "formularz w ramce" },
      { value: "minimal", label: "sam odnośnik" },
    ],
    default: NEWSLETTER_FALLBACK_VARIANT,
    hint: "Ikona i odnośnik po kliknięciu otwierają okienko z formularzem.",
  },
  text("title", "Tytuł", {
    hint: "Przy ikonie jest jej etykietą, a w formularzu nagłówkiem. Formularz zaprojektowany w module Newsletter ma własny nagłówek.",
  }),
  text("description", "Opis", { rows: 3, hint: "Puste = opis z ustawień newslettera." }),
  text("cta", "Napis na przycisku"),
  { key: "iconName", type: "icon", label: "Ikona", visibleWhen: newsletterShowsIcon },
  {
    // Kafelek koperty dzieli rysunek i geometrię z widgetem „Ikony social";
    // pozostałe warianty go nie mają.
    key: "size",
    type: "number",
    tab: "style",
    label: "Rozmiar ikony (px)",
    min: 10,
    max: 64,
    default: 14,
    visibleWhen: newsletterShowsIcon,
  },
  // Kolejność pól formularza (`NewsletterForm`). Stanowisko i telefon rysuje bez
  // podpowiedzi, więc panel jej nie proponuje.
  ...inGroup(FIELDS, [
    ...formField("firstName", "Imię", { toggle: digit }),
    ...formField("lastName", "Nazwisko", { toggle: digit }),
    ...formField("company", "Firma", { toggle: digit }),
    ...formField("position", "Stanowisko", { toggle: digit, texts: "label" }),
    ...formField("phone", "Telefon", { toggle: digit, texts: "label" }),
    // Dawne pole „Placeholder pola email" zapisywało `placeholder`; formularz
    // czyta je dalej, gdy nowego nie ma.
    ...formField("email", "E-mail").map((field) =>
      field.key === "emailPlaceholder" ? { ...field, legacyKeys: ["placeholder"] } : field,
    ),
    digit("showInterests", "Wybór zainteresowań", true),
    extraFields,
  ]),
];

// --- Dołącz do nas ------------------------------------------------------------

const joinUsHasPerks = (c: Content): boolean =>
  !["card", "inline"].includes(asStr(c.variant || "split"));
const joinUsHasImage = (c: Content): boolean => c.variant === "split-image";
const joinUsAsksInterests = (c: Content): boolean => asBool(c.showInterests, true);

export const JOIN_US_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "variant",
    type: "select",
    tab: "style",
    default: "split",
    label: "Wariant",
    options: [
      { value: "card", label: "formularz w ramce" },
      { value: "split", label: "korzyści obok formularza" },
      { value: "split-image", label: "obraz i korzyści obok formularza" },
      { value: "inline", label: "formularz bez ramki" },
    ],
  },
  text("title", "Tytuł"),
  text("subtitle", "Podtytuł", { rows: 2 }),
  text("successText", "Wiadomość po wysłaniu"),
  ...inGroup("Korzyści", [
    text("perk1", "Korzyść 1", { visibleWhen: joinUsHasPerks }),
    text("perk2", "Korzyść 2", { visibleWhen: joinUsHasPerks }),
    text("perk3", "Korzyść 3", { visibleWhen: joinUsHasPerks }),
  ]),
  ...inGroup("Obraz", [
    { key: "imageUrl", type: "image", label: "Obraz", visibleWhen: joinUsHasImage },
    // Dwa klucze zamiast pary `_pl`/`_en` - tak czyta je formularz.
    { key: "imageAlt", type: "text", label: "Opis obrazu (PL)", visibleWhen: joinUsHasImage },
    { key: "imageAltEn", type: "text", label: "Opis obrazu (EN)", visibleWhen: joinUsHasImage },
  ]),
  ...look(
    [
      {
        key: "imageFit",
        type: "select",
        default: "cover",
        label: "Dopasowanie obrazu",
        options: [
          { value: "cover", label: "wypełnij kadr (przytnij)" },
          { value: "contain", label: "zmieść w całości" },
        ],
        visibleWhen: joinUsHasImage,
      },
      {
        key: "imagePosition",
        type: "focalPoint",
        imageKey: "imageUrl",
        label: "Punkt, który zostaje w kadrze",
        visibleWhen: joinUsHasImage,
      },
      {
        key: "imageAspect",
        type: "select",
        default: "auto",
        label: "Proporcje",
        options: [
          { value: "auto", label: "jak kolumna obok" },
          { value: "21/9", label: "21:9 (panorama)" },
          { value: "16/9", label: "16:9 (wideo)" },
          { value: "3/2", label: "3:2 (foto)" },
          { value: "4/3", label: "4:3" },
          { value: "1/1", label: "1:1 (kwadrat)" },
          { value: "4/5", label: "4:5 (pion)" },
          { value: "3/4", label: "3:4 (pion)" },
          { value: "2/3", label: "2:3 (pion)" },
          { value: "9/16", label: "9:16 (pion)" },
        ],
        visibleWhen: joinUsHasImage,
      },
      {
        key: "imageOverlay",
        type: "number",
        label: "Przyciemnienie obrazu (%)",
        min: 0,
        max: 100,
        step: 5,
        visibleWhen: joinUsHasImage,
      },
      {
        key: "imageGradient",
        type: "text",
        label: "Tło zamiast obrazu (CSS)",
        placeholder: "linear-gradient(135deg, #01112f, #2563eb)",
        hint: "Widoczne, gdy nie ma obrazu. Puste = gradient w kolorze głównym.",
        visibleWhen: joinUsHasImage,
      },
    ],
    "Obraz",
  ),
  ...inGroup(FIELDS, [
    // Jedno pole na całe nazwisko rysuje się tylko, gdy oba osobne są wyłączone.
    text("namePlaceholder", "Etykieta", {
      row: "Imię i nazwisko",
      visibleWhen: (c) => !asBool(c.showFirstName, false) && !asBool(c.showLastName, false),
    }),
    ...formField("firstName", "Imię", { toggle: digit, shown: false, texts: "prompt" }),
    ...formField("lastName", "Nazwisko", { toggle: digit, shown: false, texts: "prompt" }),
    ...formField("email", "E-mail", { texts: "prompt" }),
    ...formField("position", "Stanowisko", { toggle: digit, shown: false, texts: "prompt" }),
    ...formField("linkedin", "Profil LinkedIn", { toggle: digit, shown: false, texts: "prompt" }),
    ...formField("phone", "Telefon", { toggle: digit, shown: false, texts: "prompt" }),
    ...formField("company", "Firma", { toggle: digit, shown: false, texts: "prompt" }),
    ...formField("country", "Kraj", { toggle: digit, shown: false, texts: "prompt" }),
    extraFields,
  ]),
  ...inGroup("Zainteresowania", [
    digit("showInterests", "Wybór zainteresowań", true),
    text("interestsLabel", "Nagłówek", { visibleWhen: joinUsAsksInterests }),
    {
      key: "interestSlugs",
      type: "topics",
      label: "Tematy do wyboru",
      visibleWhen: joinUsAsksInterests,
    },
    {
      key: "interestsDisplay",
      type: "select",
      default: "droplist",
      label: "Sposób wyboru",
      options: [
        { value: "chips", label: "wszystkie tematy widoczne" },
        { value: "droplist", label: "lista rozwijana" },
      ],
      visibleWhen: joinUsAsksInterests,
    },
    digit("requireInterests", "Wymagaj wyboru", false, {
      hint: "Co najmniej jeden temat.",
      visibleWhen: joinUsAsksInterests,
    }),
  ]),
  ...inGroup("Przycisk i zgoda", [
    text("submitLabel", "Napis na przycisku"),
    text("submittingLabel", "Napis podczas wysyłania"),
    text("consentText", "Treść zgody", {
      rows: 3,
      warning: "newsletterConsentMentionsMeasurement",
    }),
  ]),
  ...look([
    {
      key: "bgLight",
      type: "color",
      label: "Tło (tryb jasny)",
      hint: "Puste = przezroczyste.",
    },
    { key: "bgDark", type: "color", label: "Tło (tryb ciemny)", hint: "Puste = przezroczyste." },
    {
      key: "perkIconColor",
      type: "color",
      label: "Kolor znaku ✓ przy korzyściach",
      hint: "Puste = kolor główny, a na obrazie biały.",
      visibleWhen: joinUsHasPerks,
    },
  ]),
  ...look(
    [
      size("titleSize", "Tytuł (px)", 10, 96),
      size("descriptionSize", "Podtytuł (px)", 8, 48),
      { ...size("perkSize", "Korzyści (px)", 8, 32), visibleWhen: joinUsHasPerks },
      size("iconSize", "Ikony (px)", 8, 40),
      size("labelSize", "Etykiety (px)", 8, 24),
      size("placeholderSize", "Tekst w polach (px)", 8, 24),
      size("buttonSize", "Przycisk (px)", 8, 28),
      size("consentSize", "Zgody (px)", CONSENT_MIN_FONT_PX, 20),
    ],
    "Rozmiary tekstu",
  ),
];

// --- Kontakt ------------------------------------------------------------------

const newsletterLabel = (visibleWhen: SchemaField["visibleWhen"]): SchemaField =>
  text("newsletterLabel", "Treść zapisu do newslettera", {
    rows: 3,
    warning: "newsletterConsentMentionsMeasurement",
    visibleWhen,
  });

export const CONTACT_FORM_SCHEMA: ReadonlyArray<SchemaField> = [
  {
    key: "variant",
    type: "select",
    tab: "style",
    default: "card",
    label: "Wariant",
    options: [
      { value: "card", label: "karta" },
      { value: "flat", label: "bez ramki" },
    ],
  },
  text("title", "Tytuł"),
  text("subtitle", "Podtytuł", { rows: 2 }),
  {
    key: "iconUrl",
    type: "image",
    label: "Ikona nagłówka",
    recommendedSize: () => ({ width: 128, height: 128 }),
  },
  text("successMsg", "Wiadomość po wysłaniu", { placeholder: "Wysłano!" }),
  ...inGroup(FIELDS, [
    ...formField("firstName", "Imię", { toggle: digit, required: true }),
    ...formField("lastName", "Nazwisko", { toggle: digit }),
    ...formField("email", "E-mail"),
    ...formField("phone", "Telefon", { toggle: digit, shown: false }),
    ...formField("company", "Firma", { toggle: digit, shown: false }),
    ...formField("subject", "Temat", { toggle: digit }),
    ...formField("message", "Wiadomość", { toggle: digit, required: true }),
    extraFields,
  ]),
  ...inGroup("Zgoda i newsletter", [
    digit("requireConsent", "Wymagaj zgody", true, {
      hint: "Wiadomość wyśle tylko osoba, która zaznaczy zgodę na kontakt.",
    }),
    text("consentText", "Treść zgody", {
      rows: 3,
      hint: "Link w treści: [tekst linku](https://adres.pl)",
      visibleWhen: (c) => asBool(c.requireConsent, true),
    }),
    digit("showNewsletterOptIn", "Zaproponuj newsletter", false),
    newsletterLabel((c) => asBool(c.showNewsletterOptIn, false)),
  ]),
  text("submitLabel", "Napis na przycisku", { group: "Przycisk" }),
  ...look(
    [
      {
        key: "buttonVariant",
        type: "select",
        default: "solid",
        label: "Wygląd przycisku",
        options: [
          { value: "solid", label: "wypełniony" },
          { value: "outline", label: "z obramowaniem" },
          { value: "ghost", label: "sam tekst" },
          { value: "gradient", label: "gradient" },
        ],
      },
      {
        key: "buttonSize",
        type: "select",
        default: "md",
        label: "Rozmiar przycisku",
        options: [
          { value: "sm", label: "mały" },
          { value: "md", label: "średni" },
          { value: "lg", label: "duży" },
        ],
      },
      {
        key: "buttonPosition",
        type: "select",
        default: "bottom",
        label: "Położenie przycisku",
        options: [
          { value: "bottom", label: "pod formularzem" },
          { value: "inline-right", label: "obok pól" },
        ],
      },
      {
        key: "buttonAlign",
        type: "select",
        default: "left",
        label: "Wyrównanie przycisku",
        options: [
          { value: "left", label: "do lewej" },
          { value: "center", label: "do środka" },
          { value: "right", label: "do prawej" },
          { value: "full", label: "na całą szerokość" },
        ],
        visibleWhen: (c) => (c.buttonPosition || "bottom") === "bottom",
      },
    ],
    "Przycisk",
  ),
  ...look([
    {
      key: "columns",
      type: "select",
      default: "2",
      label: "Liczba kolumn",
      options: [
        { value: "1", label: "1" },
        { value: "2", label: "2" },
        { value: "3", label: "3" },
      ],
    },
    { key: "bgLight", type: "color", label: "Tło (tryb jasny)" },
    { key: "bgDark", type: "color", label: "Tło (tryb ciemny)" },
    {
      key: "bgImage",
      type: "image",
      label: "Obraz w tle",
      recommendedSize: () => ({ width: 1600, height: 900 }),
    },
    {
      key: "bgImageMobile",
      type: "image",
      label: "Obraz w tle na telefonie",
      hint: "Puste = ten sam co na komputerze.",
      recommendedSize: () => ({ width: 800, height: 1000 }),
    },
    {
      key: "bgOverlay",
      type: "number",
      label: "Przyciemnienie obrazu (%)",
      min: 0,
      max: 100,
      step: 5,
      visibleWhen: (c) => Boolean(c.bgImage || c.bgImageMobile),
    },
    { key: "textColor", type: "color", label: "Kolor tekstu" },
    { key: "borderColor", type: "color", label: "Kolor obramowania" },
    { key: "radiusPx", type: "number", label: "Zaokrąglenie (px)", min: 0, max: 64 },
    {
      key: "paddingPx",
      type: "number",
      label: "Odstęp wewnętrzny (px)",
      min: 0,
      max: 96,
      step: 2,
    },
  ]),
  ...look(
    [
      size("titleSize", "Tytuł (px)", 10, 96),
      size("descriptionSize", "Podtytuł (px)", 8, 48),
      size("labelSize", "Etykiety (px)", 8, 24),
      size("placeholderSize", "Tekst w polach (px)", 8, 24),
      size("buttonFontSize", "Przycisk (px)", 8, 28),
      size("consentSize", "Zgody (px)", CONSENT_MIN_FONT_PX, 20),
    ],
    "Rozmiary tekstu",
  ),
];

// --- Konto: logowanie, rejestracja, hasło ----------------------------------------

/** Początek każdego formularza konta: powłoka i napisy. */
const accountTexts: ReadonlyArray<SchemaField> = [
  {
    key: "variant",
    type: "select",
    tab: "style",
    label: "Wariant",
    options: [
      { value: "card", label: "karta" },
      { value: "flat", label: "bez ramki" },
      { value: "inline", label: "dwie kolumny" },
    ],
    default: "card",
  },
  text("title", "Tytuł"),
  text("subtitle", "Podtytuł", { rows: 2 }),
  text("submitLabel", "Napis na przycisku"),
];
const showPassword = flag("showShowPassword", "Przycisk „pokaż hasło”", true);
const googleSignIn = flag("showOAuthGoogle", "Logowanie przez Google", true);
const PAGES = "Powiązane strony";

export const LOGIN_FORM_SCHEMA: ReadonlyArray<SchemaField> = [
  ...accountTexts,
  // Bez własnych pól: logowanie tylko sprawdza tożsamość, więc odpowiedzi nie
  // miałyby dokąd trafić.
  ...inGroup(FIELDS, [
    ...formField("email", "E-mail"),
    ...formField("password", "Hasło"),
    showPassword,
    flag("showForgot", "Link „Nie pamiętam hasła”", true),
    flag("showRegister", "Link do rejestracji", true),
    googleSignIn,
  ]),
  ...inGroup(PAGES, [
    page("redirectTo", "Strona po zalogowaniu", "/"),
    page("registerHref", "Strona rejestracji", accountHref("signup"), {
      visibleWhen: (c) => asBool(c.showRegister, true),
    }),
    page("forgotHref", "Strona odzyskiwania hasła", accountHref("reset"), {
      visibleWhen: (c) => asBool(c.showForgot, true),
    }),
  ]),
];

/** Dawny jeden przełącznik na imię i nazwisko. */
const orShowName = (field: SchemaField): SchemaField =>
  field.rowRole === "show" ? { ...field, legacyKeys: ["showName"] } : field;

export const REGISTER_FORM_SCHEMA: ReadonlyArray<SchemaField> = [
  ...accountTexts,
  ...inGroup(FIELDS, [
    ...formField("firstName", "Imię", { toggle: flag }).map(orShowName),
    ...formField("lastName", "Nazwisko", { toggle: flag }).map(orShowName),
    // E-mail i hasło są konieczne do założenia konta, więc nie mają przełącznika.
    ...formField("email", "E-mail"),
    ...formField("phone", "Telefon", { toggle: flag }),
    ...formField("company", "Firma", { toggle: flag }),
    ...formField("job", "Stanowisko", { toggle: flag }),
    ...formField("linkedin", "Profil LinkedIn", { toggle: flag }),
    ...formField("password", "Hasło"),
    ...formField("passwordConfirm", "Powtórz hasło", { toggle: flag, shown: false }).map((field) =>
      field.rowRole === "show" ? { ...field, legacyKeys: ["showConfirmPassword"] } : field,
    ),
    showPassword,
    googleSignIn,
    extraFields,
  ]),
  ...inGroup("Zgoda i newsletter", [
    flag("requireConsent", "Wymagaj zgody", true),
    text("consentText", "Treść zgody", {
      rows: 3,
      legacyKeys: ["consentLabel"],
      visibleWhen: (c) => asBool(c.requireConsent, true),
    }),
    flag("newsletterOptIn", "Zaproponuj newsletter", true, {
      legacyKeys: ["showNewsletterOptIn"],
    }),
    newsletterLabel((c) => asBool(c.newsletterOptIn ?? c.showNewsletterOptIn, true)),
  ]),
  ...inGroup(PAGES, [
    page("redirectTo", "Strona po rejestracji", "/"),
    page("loginHref", "Strona logowania", "/login"),
  ]),
];

const SITE_FIELDS: Readonly<Record<string, RegistrationFieldKey>> = {
  firstName: "first_name",
  lastName: "last_name",
  email: "email",
  phone: "phone",
  company: "company",
  job: "job",
  linkedin: "linkedin",
};

/**
 * Schemat rejestracji z ustawieniami całej witryny (Strona logowania, Popupy):
 * pole, którego widget nie ustawia, działa tak jak tam - i tak pokazuje je panel.
 */
export function registerFormFields(site: RegistrationFieldsApi): ReadonlyArray<SchemaField> {
  const fromSite = new Map<string, Partial<SchemaField>>(
    Object.entries(SITE_FIELDS).flatMap(([name, key]): Array<[string, Partial<SchemaField>]> => [
      [`show${capitalized(name)}`, { default: site.isEnabled(key) }],
      [`require${capitalized(name)}`, { default: site.isRequired(key) }],
      [`${name}Label`, { placeholder: site.label(key) }],
      [`${name}Placeholder`, { placeholder: site.placeholder(key) }],
    ]),
  );
  return REGISTER_FORM_SCHEMA.map((field) => ({ ...field, ...fromSite.get(field.key) }));
}

export const LOST_PASSWORD_FORM_SCHEMA: ReadonlyArray<SchemaField> = [
  ...accountTexts,
  text("successText", "Wiadomość po wysłaniu"),
  ...inGroup(FIELDS, formField("email", "E-mail")),
  ...inGroup(PAGES, [
    page("redirectTo", "Strona ustawiania hasła", "/reset-password", {
      hint: "Prowadzi na nią link z e-maila. Musi mieć widget „Ustaw nowe hasło”.",
    }),
    page("loginHref", "Strona logowania", "/login"),
  ]),
];

export const RESET_PASSWORD_FORM_SCHEMA: ReadonlyArray<SchemaField> = [
  ...accountTexts,
  text("successText", "Wiadomość po zmianie hasła"),
  ...inGroup(FIELDS, [
    ...formField("password", "Nowe hasło"),
    ...formField("passwordConfirm", "Powtórz nowe hasło", { toggle: flag, required: true }),
    showPassword,
    {
      key: "minLength",
      type: "number",
      label: "Najkrótsze hasło (znaki)",
      min: 6,
      max: 128,
      default: 8,
    },
  ]),
  ...inGroup(PAGES, [page("redirectTo", "Strona po zmianie hasła", "/login")]),
];
