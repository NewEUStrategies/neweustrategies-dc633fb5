// Widget view helpers: style/frame computation + content getters.
import type { CSSProperties } from "react";
import type {
  WidgetNode,
  WidgetContent,
  CommonStyle,
  AdvancedSettings,
  Device,
  Mode,
  WidgetTypography,
} from "@/lib/builder/types";
import { ownOnDevice, valueOnDevice } from "@/lib/builder/deviceValue";
import { pickShared } from "@/lib/builder/themed";
import { resolveColorForMode } from "@/lib/builder/autoInvertColor";

// Default width: widgets fill the full column width unless an explicit width
// is set or the widget type is intrinsic (image/icon/button/spacer/divider).
export const DEFAULT_WIDGET_WIDTH_BY_DEVICE: Record<Device, string> = {
  desktop: "100%",
  tablet: "100%",
  mobile: "100%",
};
export const AUTO_SIZE_WIDGETS = new Set(["image", "icon", "button", "spacer", "divider"]);
/**
 * Treść widgetu jest domyślnie wyśrodkowana i tak szeroka, jak wymaga. Te typy
 * wypełniają kolumnę, bo:
 *  - akordeon, zakładki, metodologia, formularz krokowy i umawianie spotkań zmieniały
 *    szerokość w użyciu, a mapa korytarzy mierzy ramkę, która sama czeka na mapę;
 *  - siatki kafelków z szerokości kolumny liczą, ile kafelków się w niej mieści;
 *  - pozostałe nie mają własnej szerokości (kadr o proporcjach, siatka
 *    `minmax(0, 1fr)`, przewijany rząd, wykres, diagram albo karuzela, które mierzą
 *    swoje miejsce). Mapa, galeria, okładka wpisu, karta osoby i karuzele zwijały się
 *    do zera, a film z YouTube do domyślnych 300 px ramki.
 */
export const FILL_COLUMN_WIDGETS: ReadonlySet<string> = new Set([
  "accordion",
  "chart",
  "circular-carousel",
  "data-map",
  "event-list",
  "event-schedule",
  "event-sponsors",
  "feature-corridor-map",
  "feature-methodology",
  "feature-network",
  "feature-sankey",
  "gallery",
  "interactive-circle",
  "map",
  "meeting-booking",
  "onboarding-form",
  "podcast-latest",
  "post-cover",
  "post-list",
  "pricing",
  "progress-carousel",
  "speakers",
  "tabs",
  "tailored-must-reads",
  "team-member",
  "team-member-grid",
  "video",
  "web-stories-carousel",
  "world-map",
]);
/**
 * Widgety z własną ramką, siatką albo listą. Bez wybranego wyrównania zajmują całą kolumnę.
 * Zwinięte do najdłuższego napisu dawały w sąsiednich kolumnach kafelki nierównej szerokości,
 * a wezwanie do działania nie miało czym oddalić przycisku od tekstu. Wyrównanie wybrane
 * w widgecie albo w kolumnie dalej zwęża je do treści i przesuwa.
 */
export const WIDE_UNLESS_ALIGNED_WIDGETS: ReadonlySet<string> = new Set([
  "club-card",
  "club-hub",
  "club-threads",
  "contact",
  "contact-form",
  "cta",
  "dark-featured-card",
  "donations",
  "feature-compare",
  "feature-indicator",
  "feature-risk-matrix",
  "feature-sources",
  "feature-timeline",
  "hot-topic-bar",
  "join-us",
  "post-author-card",
  "purchase-confirmation",
  "rated-list",
  "testimonial",
]);
/** Kadr bierze szerokość z ramki, a wysokość z własnych proporcji. */
export const MEDIA_WIDGETS: ReadonlySet<string> = new Set([
  "image",
  "slider",
  "video",
  "gallery",
  "map",
]);
/**
 * Treść zostaje na całą szerokość ramki także po wybraniu „Wyrównania
 * zawartości”, więc to ustawienie przesuwa w niej najwyżej napisy.
 */
export const keepsFullWidth = (type: string): boolean =>
  MEDIA_WIDGETS.has(type) ||
  FILL_COLUMN_WIDGETS.has(type) ||
  type === "search-button" ||
  type === "divider" ||
  type === "spacer";
export const COMPACT_WIDGET_MIN_HEIGHT = 0;
export const COMPACT_ICON_BOX_SIZE = 40;
export const COMPACT_WIDGET_TYPES = new Set([
  "social-icons",
  "lang-switcher",
  "theme-toggle",
  "account-link",
  "nav-link",
  "mega-menu",
  "menu",
  "newsletter",
]);

/** Odstępy i wyrównanie panel ustawia naraz na wszystkich urządzeniach. */
const pick = <T>(
  rv: { desktop?: T; tablet?: T; mobile?: T } | undefined,
  device: Device,
): T | undefined => {
  if (!rv) return undefined;
  return rv[device] ?? rv.desktop ?? rv.tablet ?? rv.mobile;
};

export const styleToCSS = (
  s: CommonStyle | undefined,
  device: Device,
  mode: Mode = "light",
): CSSProperties => {
  if (!s) return {};
  // Layout properties (padding, margin, sizes, typography metrics, radii,
  // border widths, opacity) must NOT change when toggling light/dark - only
  // colors do. We collapse themed values to a single shared value by
  // preferring light and falling back to dark.
  const css: CSSProperties = {};
  const bgColor = resolveColorForMode(s.bgColor, mode);
  if (bgColor) css.background = bgColor;
  const textColor = resolveColorForMode(s.textColor, mode);
  if (textColor) css.color = textColor;
  const padding = pick(pickShared(s.padding), device);
  if (padding) css.padding = padding;
  const margin = pick(pickShared(s.margin), device);
  if (margin) css.margin = margin;
  const align = pick(s.align, device);
  if (align) css.textAlign = align;
  const borderRadius = pickShared(s.borderRadius);
  if (borderRadius) css.borderRadius = borderRadius;
  if (s.maxWidth) css.maxWidth = s.maxWidth;
  if (s.minHeight) css.minHeight = s.minHeight;
  const borderStyle = pickShared(s.borderStyle);
  if (borderStyle && borderStyle !== "none") {
    css.borderStyle = borderStyle;
    css.borderWidth = pickShared(s.borderWidth) || "1px";
    const borderColor = resolveColorForMode(s.borderColor, mode);
    if (borderColor) css.borderColor = borderColor;
  }
  const boxShadow = pickShared(s.boxShadow);
  if (boxShadow) css.boxShadow = boxShadow;
  if (typeof s.opacity === "number") css.opacity = s.opacity;
  const t = pickShared<WidgetTypography>(s.typography);
  if (t) {
    if (t.fontFamily) css.fontFamily = t.fontFamily;
    // Do not set the title font-size on the widget wrapper. Post widgets map
    // title/description sizes to `.cms-post-title` / `.cms-post-excerpt` via
    // scoped CSS in WidgetView, while non-post text also gets descendant rules.
    // A wrapper-level fontSize made the cascade ambiguous and duplicated the
    // source of truth.
    if (t.fontWeight) css.fontWeight = t.fontWeight;
    if (t.fontStyle) css.fontStyle = t.fontStyle;
    if (t.lineHeight) css.lineHeight = t.lineHeight;
    if (t.letterSpacing) css.letterSpacing = t.letterSpacing;
    if (t.textTransform) css.textTransform = t.textTransform;
    if (t.textDecoration) css.textDecoration = t.textDecoration;
  }
  return css;
};

// Re-export so consumers don't need a separate import.
type ResponsiveSizeValue = number | "auto" | `${number}%`;
type ResponsiveSize =
  | ResponsiveSizeValue
  | {
      desktop?: ResponsiveSizeValue;
      tablet?: ResponsiveSizeValue;
      mobile?: ResponsiveSizeValue;
    }
  | undefined;

/** Wysokość widgetu na urządzeniu: piksele albo „auto" (tyle, ile treść). */
export function widgetHeightOnDevice(
  value: ResponsiveSize,
  device: Device,
): number | "auto" | undefined {
  const height = valueOnDevice(value, device);
  return typeof height === "number" || height === "auto" ? height : undefined;
}

function toCssSize(value: ResponsiveSizeValue | undefined): string | number | undefined {
  if (value === undefined) return undefined;
  return value === "auto" ? "auto" : value;
}

export const getWidgetFrameStyle = (
  node: WidgetNode,
  device: Device = "desktop",
): CSSProperties => {
  const adv = node.advanced as
    { width?: ResponsiveSize; height?: ResponsiveSize; layout?: "block" | "inline" } | undefined;
  const wRaw = valueOnDevice(adv?.width, device);
  // Image widgets that declare an aspect ratio derive height from width;
  // an explicit advanced.height would clip the aspect-ratio wrapper and hide
  // the picture. Ratio wins - see WidgetProperties disabled height notice.
  const imageRatio =
    node.type === "image" ? (node.content?.ratio as string | undefined) : undefined;
  const ratioOwnsHeight = !!imageRatio && imageRatio !== "auto";
  const hRaw = ratioOwnsHeight ? undefined : widgetHeightOnDevice(adv?.height, device);

  const isInline = adv?.layout === "inline";
  const shouldAlwaysFillColumn = node.type === "post-list" || node.type === "carousel";
  // Structural widgets (divider/spacer) describe horizontal space in the
  // column and must always visualise their intrinsic width regardless of the
  // widget's horizontal anchor / inline layout. Otherwise centering a divider
  // collapses the outer frame to shrink-to-content and the rendered widget
  // ends up ~70px wide instead of the section's real width.
  const isStructuralWidthWidget = node.type === "divider" || node.type === "spacer";

  const style: CSSProperties = {
    width: "100%",
    minWidth: 0,
    maxWidth: "100%",
    boxSizing: "border-box",
  };

  const sj = node.style?.selfJustify;
  const saRaw = node.style?.selfAlign;
  // Default: no per-widget vertical anchor - column-level verticalAlign decides.
  const sa = !saRaw || saRaw === "auto" ? undefined : saRaw;
  const horizontalAnchored = !isStructuralWidthWidget && sj && sj !== "auto";

  // When user anchors the widget horizontally OR opted into inline flow, it
  // must shrink to its content so siblings can sit next to it.
  // Exception: the search widget always fills the full column width.
  const isSearch = node.type === "search-button";
  const shrinkToContent =
    !isSearch &&
    !shouldAlwaysFillColumn &&
    !isStructuralWidthWidget &&
    (horizontalAnchored || isInline);

  const sliderShouldFill =
    node.type === "slider" && wRaw === undefined && !node.style?.maxWidth && !shrinkToContent;
  const searchShouldFill = isSearch && wRaw === undefined;
  const w =
    sliderShouldFill || searchShouldFill
      ? "100%"
      : (toCssSize(wRaw) ??
        node.style?.maxWidth ??
        (shrinkToContent ? "auto" : DEFAULT_WIDGET_WIDTH_BY_DEVICE[device]));
  // On narrow viewports clamp pixel widths so widgets shrink with the column.
  if (device !== "desktop" && typeof w === "number") {
    style.width = `min(100%, ${w}px)`;
  } else if (device !== "desktop" && typeof w === "string" && /\d(px|rem|em)$/.test(w)) {
    style.width = `min(100%, ${w})`;
  } else {
    style.width = w;
  }
  if (isInline && wRaw === undefined && !node.style?.maxWidth && !isSearch) {
    style.flex = "0 0 auto";
  }
  if (sliderShouldFill || searchShouldFill) {
    style.flexBasis = "100%";
  }
  if (shouldAlwaysFillColumn && wRaw === undefined && !node.style?.maxWidth) {
    style.width = "100%";
    style.maxWidth = "100%";
    style.flexBasis = "100%";
  }

  if (hRaw !== undefined) {
    style.height = toCssSize(hRaw);
  } else if (node.style?.minHeight) {
    style.minHeight = node.style.minHeight;
  }
  // No default min-height - widgets hug their content.

  // Horizontal alignment (cross axis in a flex-col column).
  if (horizontalAnchored) {
    style.alignSelf = sj === "start" ? "flex-start" : sj === "end" ? "flex-end" : "center";
  }

  // Vertical alignment inside the column (uses auto margins so it works in
  // flex-col regardless of the column's align-items setting).
  if (sa) {
    if (sa === "stretch") {
      style.alignSelf = horizontalAnchored ? style.alignSelf : "stretch";
      // A height selected in the widget panel is authoritative. Previously
      // stretch silently replaced it with auto, so the document changed but
      // the canvas did not.
      if (hRaw === undefined) {
        style.flexGrow = 1;
        style.height = "auto";
      } else {
        style.flexGrow = 0;
        style.flexShrink = 0;
      }
    } else if (sa === "center") {
      style.marginTop = "auto";
      style.marginBottom = "auto";
    } else if (sa === "end") {
      style.marginTop = "auto";
      style.marginBottom = 0;
    } else if (sa === "start") {
      style.marginTop = 0;
      style.marginBottom = "auto";
    }
  }

  return style;
};

/**
 * Widgety, których treść ma własną szerokość, więc ramka może się do niej
 * zwinąć. Reszta (karuzela, mapa, siatka wpisów) bierze szerokość od ramki
 * i po zwinięciu zniknęłaby ze strony.
 */
export const FIT_CONTENT_WIDGETS: ReadonlySet<string> = new Set([
  "heading",
  "animated-heading",
  "text",
  "text-rotate",
  "counter",
  "button",
  "icon",
  "nav-link",
  "account-link",
  "social-icons",
  "lang-switcher",
  "theme-toggle",
]);

/**
 * Szerokość i położenie w poziomie widgetu stojącego we własnym wierszu
 * kolumny. Marginesy `auto`, nie `align-self`: arkusz telefonu wymusza na
 * ramkach `align-self: stretch`. Treść w pełnej ramce stoi domyślnie na środku,
 * więc „do lewej" też zwija ramkę do treści. Węższa ramka bez własnego wyboru
 * słucha wyrównania kolumny.
 */
export function blockFrameHorizontal(
  node: WidgetNode,
  width: CSSProperties["width"],
): CSSProperties {
  const justify = node.style?.selfJustify;
  const anchored = justify === "start" || justify === "center" || justify === "end";
  const wrapped =
    width === "auto" &&
    FIT_CONTENT_WIDGETS.has(node.type) &&
    (anchored || node.advanced?.width !== undefined);
  const css: CSSProperties = { width: width === "auto" ? "100%" : width };
  if (wrapped) css.width = "fit-content";
  if (css.width === "100%") return { ...css, alignSelf: "stretch", justifySelf: "stretch" };
  css.alignSelf = undefined;
  if (justify === "center" || justify === "end") css.marginLeft = "auto";
  if (justify === "start" || justify === "center") css.marginRight = "auto";
  return css;
}

/**
 * Szerokość ramki we własnym wierszu wybrana osobno dla telefonu. Arkusz
 * telefonu rozciąga takie ramki na całą kolumnę i ustępuje tylko jej. Idzie
 * zmienną CSS, bo pierwszy widok z serwera zna wyłącznie komputer.
 */
export function phoneFrameWidth(node: WidgetNode): CSSProperties["width"] {
  if (ownOnDevice(node.advanced?.width, "mobile") === undefined) return undefined;
  const { width } = blockFrameHorizontal(node, getWidgetFrameStyle(node, "mobile").width);
  return width === "100%" ? undefined : width;
}

export const hiddenOnDevice = (a: AdvancedSettings | undefined, device: Device): boolean =>
  Boolean(a?.hideOn?.[device]);

// -------- content getters --------

/** Shared UI language for widget renderers. */
export type Lang = "pl" | "en";

export function getStr(c: WidgetContent, k: string): string {
  const v = c[k];
  return typeof v === "string" ? v : "";
}

export function getNum(c: WidgetContent, k: string, dflt: number): number {
  const v = c[k];
  return typeof v === "number" ? v : dflt;
}

export function getBool(c: WidgetContent, k: string, dflt = false): boolean {
  const v = c[k];
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const normalized = v.trim().toLowerCase();
    if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
    if (normalized === "false" || normalized === "0" || normalized === "no") return false;
  }
  if (typeof v === "number") {
    if (v === 1) return true;
    if (v === 0) return false;
  }
  return dflt;
}

export function getStrArr(c: WidgetContent, k: string): string[] {
  const v = c[k];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** Etykieta, z którą powstaje widget „Newsletter" w wariantach z ikoną. */
export const NEWSLETTER_ICON_LABEL = { pl: "Zapisz się", en: "Subscribe" } as const;

export { normalizeNewsletterVariant } from "@/lib/builder/newsletterVariant";
