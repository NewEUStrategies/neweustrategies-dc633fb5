// Podświetlenie ikon social po najechaniu: paleta gradientów, ton ikony i CSS
// o zasięgu instancji widgetu.
//
// DLACZEGO CSS W <style>, A NIE KLASY TAILWINDA
//  1. Ważność zapisuje się w Tailwindzie 4 SUFIKSEM (wykrzyknik NA KOŃCU klasy arbitralnej). Wariant
//     group-hover z wykrzyknikiem NA POCZĄTKU i kolorem `--sb-fg` (składnia z v3, używana tu wcześniej)
//     nie generowała ŻADNEJ reguły, więc ikona z jawnym kolorem (`colorMode`
//     dark / custom / brand / official) zostawała po najechaniu ciemna także w
//     light mode. Kafelek trzyma kolor w atrybucie `style`, a bez `!important`
//     żadna klasa go nie przebije - stąd reguła w arkuszu, nie w klasie.
//  2. Kolory hovera są USTAWIENIEM redakcji (tonacja, własny kolor). Skaner
//     Tailwinda widzi wyłącznie klasy literalne w źródle, więc wartości z bazy
//     nie da się wyrazić klasą - CSS o zasięgu instancji przyjmuje dowolną
//     wartość przepuszczoną przez `safeWidgetColor`.
//  3. Jedna definicja obsługuje `:hover` i `:focus-visible`, a wymuszony podgląd
//     hovera w panelu buildera (`socialHoverPreviewCss`) powstaje z tego samego
//     arkusza, więc nie może rozjechać się ze stroną publiczną.
//
// BEZPIECZEŃSTWO: do arkusza wchodzą tylko wartości z tabel w tym pliku albo
// kolory przepuszczone przez `safeWidgetColor` (whitelist zapisów CSS), a nazwa
// klasy jest skrótem treści arkusza - nie ma drogi dla treści redakcyjnej.
import { parseColorChannels, safeWidgetColor } from "@/lib/builder/cssColor";
import { CURSOR_ONLY } from "@/lib/builder/hoverCss";
import type { WidgetContent } from "@/lib/builder/types";
import { asOneOf } from "@/lib/content-model/contentValue";

/** Klasy-uchwyty części wiersza. Nie są klasami Tailwinda - celują w nie
 *  wyłącznie reguły z `socialHoverStyle`, zawsze zawężone klasą instancji. */
export const SB_ROW = "sb-row";
export const SB_CHIP = "sb-chip";
export const SB_SEP = "sb-sep";
export const SB_LABEL = "sb-label";
export const SB_CTA = "sb-cta";
/** Kafelek ikony w układzie „rząd" (bez etykiety i CTA). */
export const SB_TILE = "sb-tile";

/** Atrybut, którym panel buildera wymusza stan hovera w podglądzie widgetu. */
export const SOCIAL_HOVER_PREVIEW_ATTR = "data-social-hover-preview";

/** Oficjalne kolory marek - używane przez tryby „oficjalne" (ikona, tło, hover). */
export const SOCIAL_OFFICIAL_COLORS: Readonly<Record<string, string | undefined>> = {
  facebook: "#1877F2",
  x: "#000000",
  youtube: "#FF0000",
  instagram: "#E4405F",
  linkedin: "#0A66C2",
  spotify: "#1DB954",
};

/** Tryby podświetlenia wiersza / kafelka po najechaniu. */
export const SOCIAL_ROW_HOVER_MODES = [
  "brand",
  "house",
  "soft",
  "outline",
  "custom",
  "none",
] as const;
export type SocialRowHover = (typeof SOCIAL_ROW_HOVER_MODES)[number];

/** Ton ikony po najechaniu. */
export const SOCIAL_HOVER_ICON_MODES = [
  "auto",
  "light",
  "brand",
  "official",
  "custom",
  "keep",
] as const;
export type SocialHoverIcon = (typeof SOCIAL_HOVER_ICON_MODES)[number];

/** Tonacje firmowego (pomarańczowego) gradientu. */
export const SOCIAL_HOUSE_TONES = ["amber", "cognac", "ember", "sunset"] as const;
export type SocialHouseTone = (typeof SOCIAL_HOUSE_TONES)[number];

/**
 * Firmowe tonacje gradientu - liczone z tokenu `--brand` (#FA9346), żeby zmiana
 * koloru marki w Opcjach motywu przeszła przez cały zestaw.
 *
 * Każda rampa jest DOMIESZANA ciepłą ciemnością (palona umbra, nie zimna czerń),
 * bo na gradiencie leżą biała etykieta i białe CTA: czysty `--brand` daje z
 * bielą ~2,2:1, a te miksy trzymają >= 4,5:1 na całej długości paska. Rampa
 * jaśnieje przy ikonie i gaśnie po prawej, gdzie siedzi CTA - stąd wrażenie
 * głębi zamiast płaskiej plamy.
 */
export const SOCIAL_HOUSE_GRADIENTS: Readonly<Record<SocialHouseTone, string>> = {
  // Bursztyn - domyślny: najbliżej `--gradient-brand`, ciepły i spokojny.
  amber:
    "linear-gradient(135deg, color-mix(in oklab, var(--brand) 62%, #2B1408) 0%, color-mix(in oklab, var(--brand) 45%, #1D0E06) 54%, color-mix(in oklab, var(--brand) 28%, #150B05) 100%)",
  // Koniak - więcej czerwieni, mniej żółci; cieplejszy „skórzany" ton.
  cognac:
    "linear-gradient(135deg, color-mix(in oklab, var(--brand) 56%, #5C2109) 0%, color-mix(in oklab, var(--brand) 38%, #351206) 55%, color-mix(in oklab, var(--brand) 20%, #1A0A05) 100%)",
  // Żar - najgłębsza rampa, do ciemnych sekcji i stopki.
  ember:
    "linear-gradient(135deg, color-mix(in oklab, var(--brand) 48%, #241008) 0%, color-mix(in oklab, var(--brand) 30%, #170A06) 52%, color-mix(in oklab, var(--brand) 15%, #0E0705) 100%)",
  // Zachód słońca - pomarańcz schodzący w przygaszony burgund.
  sunset:
    "linear-gradient(120deg, color-mix(in oklab, var(--brand) 66%, #33170A) 0%, color-mix(in oklab, var(--brand) 44%, #46161A) 56%, color-mix(in oklab, var(--brand) 22%, #1B0C10) 100%)",
};

/**
 * Gradienty marek zewnętrznych - kolory pochodzą z ich oficjalnych palet, ale
 * rampy są POGŁĘBIONE względem barwy logotypu, bo na nich leży biały tekst
 * (surowy `#1ED760` Spotify daje z bielą 1,7:1). Odcień pozostaje rozpoznawalny,
 * a kontrast wchodzi w AA.
 */
export const SOCIAL_BRAND_GRADIENTS: Readonly<Record<string, string | undefined>> = {
  facebook: "linear-gradient(135deg, #1567D6 0%, #0A3E85 100%)",
  x: "linear-gradient(135deg, #262626 0%, #000000 100%)",
  youtube: "linear-gradient(135deg, #D8221A 0%, #8E0F0A 100%)",
  instagram: "linear-gradient(135deg, #C2551F 0%, #B4225F 48%, #6A2A9C 100%)",
  linkedin: "linear-gradient(135deg, #0A66C2 0%, #013A70 100%)",
  spotify: "linear-gradient(135deg, #0C7A35 0%, #064F20 100%)",
};

/**
 * Warstwa blasku kładziona NAD gradientem - delikatne rozjaśnienie górnej
 * krawędzi. To ona odpowiada za „prestiżowy", a nie plakatowy odbiór paska.
 */
const SHEEN =
  "linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.05) 38%, rgba(255,255,255,0) 62%)";

/** Uniesienie paska - cień pod wierszem, tylko dla trybów z gradientem. */
const LIFT = "0 10px 24px -16px rgba(0,0,0,0.55)";

/** Delikatne podświetlenie tokenem marki (tryb „soft"). */
const SOFT_TINT =
  "linear-gradient(135deg, color-mix(in oklab, var(--brand) 16%, transparent) 0%, color-mix(in oklab, var(--brand) 7%, transparent) 100%)";

/** Ustawienia hovera po normalizacji (kolory już przepuszczone whitelistą). */
export interface SocialHoverPlan {
  readonly mode: SocialRowHover;
  readonly tone: SocialHouseTone;
  readonly iconMode: SocialHoverIcon;
  /** Własny kolor podświetlenia (tryb „custom"); "" = brak. */
  readonly rowColor: string;
  /** Własny kolor ikony po najechaniu (tryb „custom"); "" = brak. */
  readonly iconColor: string;
}

/** Arkusz podświetlenia i klasa kontenera, do której jest zawężony. */
export interface SocialHoverSheet {
  readonly uid: string;
  readonly css: string;
}

/**
 * Ustawienia hovera z treści widgetu. Czytane BEZWARUNKOWO: działają w obu
 * układach, a bramka wierności widzi je w każdej próbce.
 */
export function socialHoverPlan(content: WidgetContent): SocialHoverPlan {
  return {
    mode: asOneOf(content.rowHover, SOCIAL_ROW_HOVER_MODES, "brand"),
    tone: asOneOf(content.newsletterTone, SOCIAL_HOUSE_TONES, "amber"),
    iconMode: asOneOf(content.hoverIconMode, SOCIAL_HOVER_ICON_MODES, "auto"),
    rowColor: safeWidgetColor(content.rowHoverColor),
    iconColor: safeWidgetColor(content.hoverIconColor),
  };
}

/** Czy tryb maluje tło wiersza (a więc korzysta z `--sb-grad`). */
const paintsBackground = (mode: SocialRowHover): boolean =>
  mode === "brand" || mode === "house" || mode === "custom" || mode === "soft";

/** Czy tło jest pełne i głębokie - tylko wtedy dokładamy blask i uniesienie. */
const isDeep = (mode: SocialRowHover): boolean =>
  mode === "brand" || mode === "house" || mode === "custom";

/**
 * Luminancja postrzegana (WCAG relative luminance) dla zapisów, które da się
 * policzyć LOKALNIE, bez layoutu: hex 3/4/6/8, `rgb()`/`rgba()` i `hsl()`/`hsla()`
 * w obu składniach (przecinkowej i ze spacją + `/`), kanały jako liczby lub procenty.
 *
 * `null` (czyli „nie wiem") dla wszystkiego, czego policzyć się NIE DA:
 * `var(--…)`, `currentcolor`, `transparent` oraz przestrzeni percepcyjnych
 * (`hwb`, `oklab`, `oklch`, `lab`, `lch`, `color()`). Zgadywanie ich jasności
 * wymagałoby wartości obliczonej z layoutu, której ten moduł nie widzi.
 *
 * ALFA. Kolor NIEPRZEZROCZYSTY liczymy normalnie (`#ffffffff`, `#ffff`,
 * `rgba(…, 1)`). Kolor półprzezroczysty daje `null`, bo komponuje się z tłem
 * strony, którego ten moduł nie zna - dokładnie z tego samego powodu, dla
 * którego `transparent` nie ma luminancji.
 */
export function luminance(color: string): number | null {
  const rgba = parseColorChannels(color);
  if (!rgba) return null;
  // Zapis odwrotny (`!(a >= 1)`) łapie też NaN, którego `a < 1` by przepuściło.
  if (!(rgba.a >= 1)) return null;
  const lin = [rgba.r, rgba.g, rgba.b].map((channel) => {
    const v = Math.min(Math.max(channel, 0), 255) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** Ciemny tusz treści - token `--background` motywu ciemnego (`styles.css:304`). */
const READABLE_INK = "#141414";

/**
 * Próg jasności tła, powyżej którego czytelniejszy jest ciemny tusz.
 *
 * ZMIERZONE 2026-09-04 (wzór kontrastu WCAG `(L1+0,05)/(L2+0,05)`; podłogę
 * pilnuje `widget-view/__tests__/socialHoverReadableInk.test.tsx`):
 *   L(#ffffff) = 1,000000 ; L(#141414) = 0,00699541
 *   biel trzyma 4,5:1 tylko dla   L(tła) <= 0,183333
 *   #141414 trzyma 4,5:1 tylko dla L(tła) >= 0,206479
 * Te dwa okna SIĘ NIE STYKAJĄ, więc dla TEJ PARY kolorów NIE ISTNIEJE próg,
 * który utrzymałby 4,5:1 na całym zakresie - w paśmie (0,1833 ; 0,2065) żaden
 * z dwóch kolorów nie osiąga AA. Naprawiłby to tusz nie jaśniejszy niż
 * #060606 (wtedy próg 0,1832 domyka obie strony). Nie biorę tej zmiany
 * tutaj, bo #141414 to token palety (`--background` trybu ciemnego), a nie
 * lokalna stała tego modułu - to decyzja o palecie, nie o kontraście.
 *
 * Próg poniżej jest punktem ZRÓWNANIA obu kontrastów, czyli maksymalizuje
 * gwarantowane minimum: `(t+0,05)^2 = 1,05 * (L(#141414)+0,05)` daje
 * t = 0,194633 i podłogę 4,292:1 po OBU stronach.
 * Poprzednia wartość 0,42 dawała bieli na tle o tej jasności 2,234:1 - czyli
 * mniej niż połowę wymagania AA i źródło defektu „biel na bieli".
 */
const READABLE_ON_LUMINANCE_THRESHOLD = 0.1946;

/**
 * Czytelny kolor treści na podanym tle.
 *
 * Tło NIEPOLICZALNE nie dostaje już bieli (to był defekt: `safeWidgetColor`
 * przepuszcza dziesięć zapisów, których stary `luminance` nie umiał, a każdy
 * z nich lądował na `#ffffff` - biały napis na jasnym wierszu). Zamiast tego
 * oddajemy `var(--foreground)`, ten sam token, co gałąź „soft" niżej: jest
 * czytelny na `--background` z definicji, więc jest bezpieczny na tle, którego
 * jasności nie znamy.
 */
export function readableOn(bg: string): string {
  const l = luminance(bg);
  if (l === null) return "var(--foreground)";
  return l > READABLE_ON_LUMINANCE_THRESHOLD ? READABLE_INK : "#ffffff";
}

/** Kolor tekstu wiersza po najechaniu; `undefined` = nie zmieniaj. */
export function socialHoverForeground(plan: SocialHoverPlan): string | undefined {
  switch (plan.mode) {
    case "brand":
    case "house":
      return "#ffffff";
    case "custom":
      return plan.rowColor ? readableOn(plan.rowColor) : "#ffffff";
    case "soft":
      return "var(--foreground)";
    case "outline":
      return "var(--brand-ink, var(--brand))";
    default:
      return undefined;
  }
}

/** Tło (background-image) wiersza danej platformy; `undefined` = brak tła. */
export function socialHoverGradient(plan: SocialHoverPlan, platform: string): string | undefined {
  const house = SOCIAL_HOUSE_GRADIENTS[plan.tone];
  switch (plan.mode) {
    case "brand":
      // Newsletter to NASZA marka, więc bierze firmową tonację, a nie paletę
      // obcego serwisu - dlatego rampa domowa jest tu fallbackiem.
      return SOCIAL_BRAND_GRADIENTS[platform] ?? house;
    case "house":
      return house;
    case "soft":
      return SOFT_TINT;
    case "custom":
      return plan.rowColor
        ? `linear-gradient(135deg, ${plan.rowColor} 0%, color-mix(in oklab, ${plan.rowColor} 72%, #120A06) 100%)`
        : house;
    default:
      return undefined;
  }
}

/** Kolor ikony po najechaniu; `undefined` = zostaw kolor podstawowy. */
export function socialHoverIconColor(plan: SocialHoverPlan, platform: string): string | undefined {
  const darkHoverMode = plan.mode === "brand" || plan.mode === "house" || plan.mode === "custom";
  // Ikona X (Twitter) na ciemnym gradiencie marki MUSI być biała, nawet gdy
  // iconMode zwróciłoby oficjalny kolor (#000000) lub zachowało kolor bazowy.
  // Dotyczy to zarówno układu „rząd", jak i „lista" we wszystkich widgetach
  // social-bar w całej aplikacji.
  if (platform === "x" && darkHoverMode) return "#ffffff";

  switch (plan.iconMode) {
    case "light":
      return "#ffffff";
    case "brand":
      return "var(--brand)";
    case "official":
      return SOCIAL_OFFICIAL_COLORS[platform] ?? "var(--brand)";
    case "custom":
      return plan.iconColor || "#ffffff";
    case "keep":
      return undefined;
    default:
      // „Automatycznie" = dobierz do tła hovera. Na gradiencie marki / firmowym
      // ikona musi być JASNA również w light mode (tego wymaga redakcja), a na
      // delikatnym lub przezroczystym tle bierze ciemniejszy atrament marki.
      if (darkHoverMode) return "#ffffff";
      if (plan.mode === "soft" || plan.mode === "outline") return "var(--brand-ink, var(--brand))";
      return undefined;
  }
}

/** Obramowanie wiersza po najechaniu; `undefined` = bez zmiany. */
function hoverBorder(plan: SocialHoverPlan): string | undefined {
  if (plan.mode === "outline") return "var(--brand)";
  if (plan.mode === "soft") return "color-mix(in oklab, var(--brand) 32%, transparent)";
  if (plan.mode === "none") return undefined;
  return "transparent";
}

/** Skrót FNV-1a - nazwa klasy instancji jest funkcją TREŚCI arkusza, więc dwa
 *  widgety o tej samej konfiguracji dzielą regułę, a różne nigdy nie kolidują. */
function hashCss(css: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < css.length; i += 1) {
    h ^= css.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

const UID = "%U%";

/**
 * Arkusz o zasięgu instancji dla podświetlenia ikon. `null`, gdy ustawienia nie
 * zmieniają niczego po najechaniu (tryb „brak" bez własnego tonu ikony).
 *
 * Zwracana klasa idzie na kontener widgetu; per-wiersz renderer podaje jeszcze
 * `--sb-grad` (gradient platformy) i `--sb-ico-h` (ton ikony platformy).
 */
export function socialHoverStyle(plan: SocialHoverPlan): SocialHoverSheet | null {
  const fg = socialHoverForeground(plan);
  const border = hoverBorder(plan);
  const paintsIcon = socialHoverIconColor(plan, "facebook") !== undefined;
  const paintsRow = plan.mode !== "none";
  if (!paintsRow && !paintsIcon) return null;

  // Wspólne tło wiersza listy i kafelka w układzie „rząd" - inaczej to samo
  // ustawienie działałoby tylko w jednym układzie.
  const surface: string[] = [];
  if (border) surface.push(`border-color:${border}`);
  if (paintsBackground(plan.mode)) {
    // `--sb-grad` przychodzi z wiersza (gradient zależy od platformy). Blask i
    // uniesienie tylko tam, gdzie pod spodem leży pełne, głębokie tło.
    surface.push(
      isDeep(plan.mode)
        ? `background-image:${SHEEN},var(--sb-grad);box-shadow:${LIFT}`
        : "background-image:var(--sb-grad)",
    );
  }

  const paint = (state: string): string => {
    const row = `.${UID} .${SB_ROW}${state}`;
    const tile = `.${UID} .${SB_TILE}${state}`;
    const rules: string[] = [];
    if (surface.length) rules.push(`${row},${tile}{${surface.join(";")}}`);
    if (paintsIcon) {
      // `!important`, bo kafelek trzyma kolor i tło w atrybucie `style` (kolor
      // ikony jest ustawieniem, więc nie da się go wyrazić klasą). Kolor trzeba
      // wymusić również bezpośrednio na SVG: publiczny arkusz ikon nadaje SVG
      // własne `color`, przez co samo białe `color` na wrapperze nie było
      // dziedziczone. To był właściwy powód czarnych ikon w light mode.
      rules.push(
        `${row} .${SB_CHIP},${row} .${SB_CHIP} svg,${tile},${tile} svg{color:var(--sb-ico-h)!important}`,
        `${row} .${SB_CHIP}{background-color:transparent!important}`,
      );
    }
    if (fg) {
      rules.push(
        `${row},${row} .${SB_LABEL},${row} .${SB_CTA}{color:${fg}}`,
        `${row} .${SB_SEP}{background-color:color-mix(in oklab, ${fg} 65%, transparent)}`,
      );
    }
    return rules.join("");
  };

  // Kursor tylko tam, gdzie jest: na dotyku `:hover` zostaje po dotknięciu.
  const body =
    `.${UID} .${SB_ROW},.${UID} .${SB_TILE}{transition:background-image .2s ease,background-color .2s ease,color .18s ease,border-color .18s ease,box-shadow .2s ease}` +
    `${paint(":focus-visible")}${CURSOR_ONLY}{${paint(":hover")}}`;
  const uid = `sbw-${hashCss(body)}`;
  return { uid, css: body.split(UID).join(uid) };
}

/** Podgląd w panelu: arkusz strony bez warunku fokusu, ograniczony do podglądu. */
export function socialHoverPreviewCss({ uid, css }: SocialHoverSheet): string {
  return css
    .replaceAll(":focus-visible", "")
    .replaceAll(`.${uid}`, `[${SOCIAL_HOVER_PREVIEW_ATTR}] .${uid}`);
}
