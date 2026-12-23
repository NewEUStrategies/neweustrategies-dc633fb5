// Treść widgetu „slider” -> konfiguracja `SliderRender`.
//
// JEDNO mapowanie dla każdego źródła slajdów (własne, z powiązanym wpisem,
// najnowsze wpisy) i dla podglądu w panelu. Osobne kopie w rendererze gubiły
// powiązany wpis, kategorię, autora i całą sekcję „Wyświetlanie” we własnych
// slajdach, choć panel je zapisywał.
//
// Import wartości wyłącznie z `sliderOptions`; `sliderVariants` tylko jako typ,
// żeby renderer slidera został w leniwym chunku.
import { asBool, asNum, asNumInRange, asOneOf, asStr } from "@/lib/content-model/contentValue";
import { resolveAuthorDisplay } from "@/lib/builder/authorDisplay";
import {
  NAV_ARROW_VARIANT_VALUES,
  NAV_BG_STYLES,
  NAV_POSITIONS,
  SLIDER_RATIOS,
  SLIDER_ROUNDED_VALUES,
  SLIDER_VARIANT_VALUES,
} from "@/lib/builder/sliderOptions";
import type { SliderConfig, SliderItem } from "@/lib/builder/sliderVariants";
import type { WidgetContent, WidgetTypography } from "@/lib/builder/types";

/** Slajd zapisany w dokumencie, ze wszystkimi polami, które zna panel. */
export function storedSlide(raw: Record<string, unknown>): SliderItem {
  return {
    image: asStr(raw.image),
    postId: asStr(raw.postId) || undefined,
    title_pl: asStr(raw.title_pl),
    title_en: asStr(raw.title_en),
    subtitle_pl: asStr(raw.subtitle_pl),
    subtitle_en: asStr(raw.subtitle_en),
    href: asStr(raw.href),
    cta_pl: asStr(raw.cta_pl),
    cta_en: asStr(raw.cta_en),
    category_pl: asStr(raw.category_pl),
    category_en: asStr(raw.category_en),
    categoryColor: asStr(raw.categoryColor),
    author: asStr(raw.author),
    // Awatar i slug autora nie mają własnych kontrolek (pochodzą z podpiętego
    // wpisu), ale muszą przetrwać mapowanie - inaczej każda edycja slajdu
    // kasowała je z dokumentu.
    authorAvatar: asStr(raw.authorAvatar),
    authorSlug: asStr(raw.authorSlug),
    readTime: asStr(raw.readTime),
  };
}

/** Slajdy z dokumentu; wpisy niebędące obiektem (import, ręczny JSON) wypadają. */
export function storedSlides(c: WidgetContent): SliderItem[] {
  return (Array.isArray(c.items) ? (c.items as unknown[]) : [])
    .filter(
      (x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x),
    )
    .map(storedSlide);
}

/** „Nie ustawiono” (globalny default) to co innego niż „ustawiono na 0/fałsz”. */
function isSet(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

const optionalNum = (value: unknown): number | undefined =>
  isSet(value) ? asNum(value, 0) : undefined;

export function sliderConfig(
  c: WidgetContent,
  lang: "pl" | "en",
  items: SliderItem[],
  typography?: WidgetTypography,
): SliderConfig {
  // Prezentacja autora rozstrzygana wspólnym rezolwerem (`authorDisplay`),
  // ten sam kontrakt co w post-liście, liście z oceną i metadanych wpisu.
  const author = resolveAuthorDisplay(c, lang);
  return {
    variant: asOneOf(c.variant, SLIDER_VARIANT_VALUES, "editorial-hero"),
    ratio: asOneOf(c.ratio, SLIDER_RATIOS, "16/9"),
    // Jawna wartość z inspektora wygrywa; brak = globalny default karuzeli
    // (Motyw -> Karuzele), rozstrzygany w SliderRender.
    autoplay: isSet(c.autoplay) ? asBool(c.autoplay, true) : undefined,
    intervalMs: isSet(c.intervalMs) ? asNum(c.intervalMs, 4500) : undefined,
    rounded: asOneOf(c.rounded, SLIDER_ROUNDED_VALUES, "md"),
    overlayOpacity: asNumInRange(c.overlayOpacity, 0.45, 0, 1),
    columns: Math.round(asNumInRange(c.columns, 3, 1, 4)) as 1 | 2 | 3 | 4,
    titleSizePx: optionalNum(c.titleSizePx),
    titleWeight: optionalNum(c.titleWeight),
    subtitleSizePx: optionalNum(c.subtitleSizePx),
    subtitleWeight: optionalNum(c.subtitleWeight),
    navSizePx: isSet(c.navSizePx) ? asNumInRange(c.navSizePx, 52, 28, 96) : undefined,
    navRoundedPx: isSet(c.navRoundedPx) ? asNum(c.navRoundedPx, 999) : undefined,
    navBgColor: asStr(c.navBgColor) || undefined,
    navArrowColor: asStr(c.navArrowColor) || undefined,
    navBgStyle: asOneOf(c.navBgStyle, NAV_BG_STYLES, "glass"),
    navPosition: asOneOf(c.navPosition, NAV_POSITIONS, "mid"),
    navArrowVariant: asOneOf(c.navArrowVariant, NAV_ARROW_VARIANT_VALUES, "chevron"),
    navArrowStroke: isSet(c.navArrowStroke)
      ? asNumInRange(c.navArrowStroke, 2.25, 0.5, 4)
      : undefined,
    typography,
    showExcerpt: asBool(c.showExcerpt, true),
    showCover: asBool(c.showCover, true),
    showTitle: asBool(c.showTitle, true),
    // Obie osie widoczności i oba rozmiary jadą do renderera JUŻ rozstrzygnięte
    // - `SliderRender` nie może dojść do innego wyniku niż kanwa i panel.
    showAuthor: author.visible,
    showAuthorName: author.showName,
    showAuthorAvatar: author.showAvatar,
    authorLabel_pl: asStr(c.authorLabel_pl),
    authorLabel_en: asStr(c.authorLabel_en),
    authorSizePx: author.nameSizePx,
    authorSizeRelativeToTitle: author.relativeToTitle,
    authorAvatarSizePx: author.avatarSizePx,
    authorAvatarSizeExact: author.avatarSizeExact,
    items,
  };
}
