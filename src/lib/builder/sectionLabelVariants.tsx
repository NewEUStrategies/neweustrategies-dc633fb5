// Shared variants for the "section-label" widget.
// Used by both the live renderer (WidgetView) and the visual picker (WidgetProperties).
import * as React from "react";
import { AppLink } from "@/components/atoms/AppLink";
import { autoInvertColor } from "@/lib/builder/autoInvertColor";
import { linkHref } from "@/lib/content/linkAddress";
import { asBool } from "@/lib/content-model/contentValue";
import { besideText } from "@/lib/content-model/tileGrid";
import { useMotionGate } from "@/lib/performance/motionGate";
import type { WidgetNode } from "@/lib/builder/types";

export type SectionLabelVariant =
  | "left-bar"
  | "left-border"
  | "small-corners"
  | "only-text"
  | "badge-filled"
  | "centered-rule"
  | "centered-short-rule"
  | "filled-bar"
  | "centered-underline"
  | "slanted-ribbon-rule"
  | "double-rule-centered"
  | "editorial-index"
  | "double-deck-masthead"
  | "bracket-label"
  | "kicker-tag-rule"
  | "stacked-serif-lede"
  | "dotted-leader"
  | "numbered-rail"
  | "split-rule-duo"
  | "ticker-strip"
  | "underline-sweep"
  | "kinetic-signal-notch";

export const SECTION_LABEL_VARIANTS: { value: SectionLabelVariant; label: string }[] = [
  { value: "kinetic-signal-notch", label: "Kinetic Signal Notch" },
  { value: "left-bar", label: "Pionowy pasek" },
  { value: "left-border", label: "Lewa krawędź" },
  { value: "small-corners", label: "Narożniki" },
  { value: "only-text", label: "Tylko tekst" },
  { value: "badge-filled", label: "Pełne tło" },
  { value: "centered-rule", label: "Na środku, z linią" },
  { value: "centered-short-rule", label: "Na środku, z krótkimi liniami" },
  { value: "filled-bar", label: "Pełny pasek" },
  { value: "centered-underline", label: "Na środku, z podkreśleniem" },
  { value: "slanted-ribbon-rule", label: "Ukośna wstęga z linią" },
  { value: "double-rule-centered", label: "Między dwiema liniami" },
  { value: "editorial-index", label: "Numer i tytuł" },
  { value: "double-deck-masthead", label: "Kategoria nad tytułem" },
  { value: "bracket-label", label: "Tytuł w nawiasach" },
  { value: "kicker-tag-rule", label: "Kategoria w ramce" },
  { value: "stacked-serif-lede", label: "Tytuł z podtytułem" },
  { value: "dotted-leader", label: "Kropki do linku" },
  { value: "numbered-rail", label: "Duży numer" },
  { value: "split-rule-duo", label: "Dwie etykiety z kreską" },
  { value: "ticker-strip", label: "Pasek z pulsującą kropką" },
  { value: "underline-sweep", label: "Animowane podkreślenie" },
];

// ---- Typografia konfigurowalna (numer / kategoria / tytuł) ----
export type SectionLabelFont = "inherit" | "display" | "serif" | "sans" | "mono";

export const SECTION_LABEL_FONTS: { value: SectionLabelFont; label: string }[] = [
  { value: "inherit", label: "z wariantu" },
  { value: "display", label: "nagłówkowy" },
  { value: "sans", label: "bezszeryfowy" },
  { value: "serif", label: "szeryfowy" },
  { value: "mono", label: "o stałej szerokości znaków" },
];

export function resolveFontFamily(font?: string): string | undefined {
  switch (font) {
    case "display":
      return 'var(--font-display, "Red Hat Display", system-ui, sans-serif)';
    case "serif":
      return '"Iowan Old Style", "Palatino Linotype", Georgia, "Times New Roman", serif';
    case "sans":
      return "var(--font-sans, system-ui, -apple-system, sans-serif)";
    case "mono":
      return 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace';
    default:
      return undefined;
  }
}

export type SectionLabelArrow = "arrow" | "chevron" | "long" | "none";

export const SECTION_LABEL_ARROWS: { value: SectionLabelArrow; label: string }[] = [
  { value: "arrow", label: "ukośna ↗" },
  { value: "chevron", label: "kątowa ›" },
  { value: "long", label: "długa ⟶" },
  { value: "none", label: "brak" },
];

export function arrowGlyph(kind?: string): string {
  switch (kind) {
    case "chevron":
      return "›";
    case "long":
      return "⟶";
    case "none":
      return "";
    default:
      return "→";
  }
}

// Nowoczesna, prosta strzałka akcji - sam kąt („>" / „<") bez ogonka. Kreska
// jest celowo cieńsza niż litery (0,85 px; 0,7 px w wąskiej kolumnie) i liczona
// w pikselach ekranu (non-scaling-stroke), więc nie grubieje wraz z czcionką.
// Wysokość w em minus 1 px trzyma znak w pasie x-height - linia bazowej liter,
// a kolor dziedziczy z currentColor (ten sam co tekst akcji).
// Premium strzałka "↗" (north-east) dla akcji "więcej" w widgetach: cienka
// linia ukośna i otwarty narożnik, kreska liczona w pikselach ekranu.
export function NorthEastArrow({ isSm, className }: { isSm: boolean; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth={isSm ? 0.8 : 1}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ width: "calc(0.75em - 1px)", height: "calc(0.75em - 1px)" }}
      className={className}
    >
      <path d="M2.2 7.8 7.8 2.2M3.6 2.2h4.2v4.2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function AngleChevron({
  side,
  isSm,
  className,
}: {
  side: "left" | "right";
  isSm: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 11 10"
      fill="none"
      stroke="currentColor"
      strokeWidth={isSm ? 0.7 : 0.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ width: "calc(0.85em - 1px)", height: "calc(0.75em - 1px)" }}
      className={className}
    >
      {/* Ramiona cofnięte od krawędzi pola, żeby znak nigdy się nie uciął.
          Kąt celowo otwarty (~77°), a nie ostry szpic - tak jest subtelniejszy. */}
      <polyline
        points={side === "left" ? "7.5 1.8 3.5 5 7.5 8.2" : "3.5 1.8 7.5 5 3.5 8.2"}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// Resolve preset color names to CSS color values (also supports raw hex/oklch).
export function resolveAccentColor(color?: string): string {
  if (!color) return "#FA9346";
  if (
    color.startsWith("#") ||
    color.startsWith("oklch") ||
    color.startsWith("hsl") ||
    color.startsWith("rgb") ||
    color.startsWith("var(")
  ) {
    return color;
  }
  switch (color) {
    case "amber":
      return "#F8B632";
    case "gold":
      return "#FECA62";
    case "sky":
      return "#63B2F2";
    case "green":
      return "#81D365";
    case "red":
      return "#F24343";
    case "ivory":
      return "#F8F6F4";
    case "crimson":
      return "#CD393B";
    case "navy":
      return "#01112F";
    case "ink":
      return "#141313";
    // Legacy aliases (kept for existing content)
    case "military":
      return "#CD393B";
    case "finance":
      return "#81D365";
    case "diplomacy":
      return "#01112F";
    case "transport":
      return "#F8B632";
    case "cyber":
      return "#63B2F2";
    case "neutral":
      return "#141313";
    case "brand":
    default:
      return "#FA9346";
  }
}
// Content -> render props. Jedno źródło prawdy dla runtime (SimpleWidgets)
// i preview (SectionLabelEditor / tile w wariancie picker). Runtime podaje
// `theme` żeby akcent auto-inwertował się w dark; preview zostawia jasny.
// `overrides` pozwala nadpisać etykietę i akcję (preview używa "Sekcja" /
// tłumaczenia "więcej" gdy content jest pusty).
export interface SectionLabelContentProps {
  label: string;
  action?: string;
  href?: string;
  accent: string;
  variant: SectionLabelVariant;
  labelColor?: string;
  labelSize?: string;
  actionColor?: string;
  actionSize?: string;
  // Warianty 13/14
  indexNumber?: string;
  category?: string;
  showRule?: boolean;
  numberFont?: string;
  numberSize?: string;
  categoryFont?: string;
  categorySize?: string;
  titleFont?: string;
  arrow?: string;
  gapX?: string;
  gapY?: string;
}

export function readSectionLabelProps(
  c: WidgetNode["content"],
  lang: "pl" | "en",
  opts: { theme?: "light" | "dark"; labelFallback?: string; actionFallback?: string } = {},
): SectionLabelContentProps {
  const str = (k: string): string => {
    const v = c[k];
    return typeof v === "string" ? v : "";
  };
  const label = str(`label_${lang}`) || str("label_pl") || opts.labelFallback || "Sekcja";
  const actionRaw = str(`action_${lang}`) || str("action_pl") || opts.actionFallback || "";
  const href = linkHref(c.href);
  const variant = (str("variant") || "kinetic-signal-notch") as SectionLabelVariant;
  const customAccent = str("accentColor");
  const colorBase = customAccent || str("color") || "brand";
  const accent =
    str("accentColorDark") === "var(--nes-kinetic-signal)"
      ? `var(--nes-kinetic-signal, ${resolveAccentColor(colorBase)})`
      : opts.theme === "dark" && str("accentColorDark")
        ? str("accentColorDark")
        : resolveAccentColor(
            opts.theme === "dark" ? autoInvertColor(colorBase, "dark") : colorBase,
          );
  const showAction = asBool(c.showAction, true);
  return {
    label,
    action: showAction && actionRaw ? actionRaw : undefined,
    href: href || undefined,
    accent,
    variant,
    labelColor: str("labelColor") || undefined,
    labelSize: str("labelSize") || undefined,
    actionColor: str("actionColor") || undefined,
    actionSize: str("actionSize") || undefined,
    indexNumber: str("indexNumber") || undefined,
    category: str(`category_${lang}`) || str("category_pl") || undefined,
    // Kinetic Signal Notch (23) nie ma podkreślenia pod etykietą: linia pod
    // rzędem jest wyłączona dopóki ktoś nie włączy „Pokaż linię" w panelu.
    // Pozostałe warianty zachowują dotychczasowy domysł (linia włączona).
    showRule: asBool(c.showRule, variant !== "kinetic-signal-notch"),
    numberFont: str("numberFont") || undefined,
    numberSize: str("numberSize") || undefined,
    categoryFont: str("categoryFont") || undefined,
    categorySize: str("categorySize") || undefined,
    titleFont: str("titleFont") || undefined,
    arrow: str("arrow") || undefined,
    gapX: str("gapX") || undefined,
    gapY: str("gapY") || undefined,
  };
}

interface RenderProps {
  label: string;
  action?: string;
  href?: string;
  accent: string; // resolved CSS color
  variant: SectionLabelVariant;
  size?: "sm" | "md"; // sm = preview tile, md = real
  labelColor?: string; // override label text color
  labelSize?: string; // override label font-size (e.g. "14px", "1rem")
  actionColor?: string; // override action ("więcej") color
  actionSize?: string; // override action font-size
  indexNumber?: string;
  category?: string;
  showRule?: boolean;
  numberFont?: string;
  numberSize?: string;
  categoryFont?: string;
  categorySize?: string;
  titleFont?: string;
  arrow?: string;
  /** Odstęp poziomy między elementami (numer/kreska/tytuł/akcja). */
  gapX?: string;
  /** Odstęp pionowy między linią a tekstem (rytm bloku). */
  gapY?: string;
}

/** Inline styl z dopuszczoną zmienną CSS akcentu (bez `any`). */
type AccentVarStyle = React.CSSProperties & { "--nes-accent"?: string };

export function SectionLabelRender({
  label,
  action,
  href,
  accent,
  variant,
  size = "md",
  labelColor,
  labelSize,
  actionColor,
  actionSize,
  indexNumber,
  category,
  showRule = true,
  numberFont,
  numberSize,
  categoryFont,
  categorySize,
  titleFont,
  arrow,
  gapX,
  gapY,
}: RenderProps) {
  const isSm = size === "sm";
  // Tytuł etykiety to natywny `h2`: karty pod nią mają `h3`, strona jeden `h1`,
  // a walidator HTML liczy wyłącznie h1-h6 (rola ARIA dawała „h3 po h1" i
  // „sekcja bez nagłówka"). Miniatury panelu (`sm`) i puste etykiety zostają
  // `span`/`div`. Bez zmiany wyglądu:
  //  - `cms-sl` wyłącza tytuł z typografii nagłówków (styles.css, admin-styles.css,
  //    most kolorów globalnych, interlinia motywu, kolor nagłówków sekcji);
  //  - `h2` nie może stać w `span` (treść frazowa), więc opakowania tytułu są
  //    wtedy `div` - wszystkie są elementami flex albo mają klasę `display`;
  //  - tytuł, który był `span` w kontekście liniowym, dostaje `inline`.
  const heading = !isSm && Boolean(label);
  const Title = heading ? "h2" : "span";
  const TitleBlock = heading ? "h2" : "div";
  const Wrap = heading ? "div" : "span";
  const sl = heading ? " cms-sl" : "";
  // `badge-filled`/`slanted-ribbon-rule`: światło tytułu pochodzi z opakowania
  // (`tracking-wider` w em OPAKOWANIA), a `span` opakowania brał rozmiar ogólny
  // typografii widgetu (`fs`) - `div` już nie. Przy `fs` tytuł ma ten rozmiar,
  // więc liczy światło sam; bez `fs` `--wt-fs` jest puste, deklaracja nieważna
  // i światło dziedziczy z opakowania jak dawniej.
  const fsTracking: React.CSSProperties | undefined = heading
    ? { letterSpacing: "calc(var(--tracking-wider) + 0*var(--wt-fs))" }
    : undefined;
  const textCls = isSm
    ? "text-[9px] font-bold uppercase tracking-wider"
    : "font-display text-[11px] sm:text-xs font-bold uppercase tracking-wider";
  const actionCls = isSm
    ? "text-[8px] text-muted-foreground"
    : "text-xs text-muted-foreground hover:opacity-80 transition";
  // Margins between widgets are owned by the column gap (see BuilderRenderer)
  // so each section-label sits flush with its slot - no per-variant mb-* that
  // would double the spacing on top of the column gap.
  const wrapperBase = isSm ? "mb-1" : "";
  // Wiersz, który nie mieści się w kolumnie, schodzi do kolejnej linii zamiast
  // ucinać tytuł. Miniatura w panelu ma zawsze jedną linię.
  const wraps = isSm ? "" : "flex-wrap";
  const titleFit = isSm ? "truncate" : "break-words";

  const glyph = arrowGlyph(arrow);
  // Odstępy konfigurowalne; wartości domyślne trzymają kompaktowy rytm.
  const gapXPx = gapX || (isSm ? "6px" : "16px");
  const gapYPx = gapY || (isSm ? "2px" : "6px");
  const rowGap = `6px ${gapXPx}`;
  const titleFamily = resolveFontFamily(titleFont);

  const labelStyle: React.CSSProperties = {};
  if (labelColor) labelStyle.color = labelColor;
  if (labelSize && !isSm) labelStyle.fontSize = labelSize;
  if (titleFamily) labelStyle.fontFamily = titleFamily;

  const actionStyle: React.CSSProperties = {};
  if (actionColor) actionStyle.color = actionColor;
  if (actionSize && !isSm) actionStyle.fontSize = actionSize;

  // Strzałka akcji: domyślnie nowoczesny, prosty kąt ">" bez ogonka - cienki
  // SVG (wspólny `AngleChevron`, ten sam znak co w wariancie kinetic).
  // Tekstowe glify zostają tylko dla wyraźnie wybranych opcji "chevron" (›)
  // i "long" (⟶); "none" zdejmuje znak całkowicie.
  const arrowMark =
    glyph === "" ? null : arrow === "chevron" || arrow === "long" ? (
      <span aria-hidden className="leading-none">
        {glyph}
      </span>
    ) : (
      <NorthEastArrow
        isSm={isSm}
        className="shrink-0 transition-transform duration-300 motion-reduce:transition-none group-hover/link:-translate-y-px group-hover/link:translate-x-px"
      />
    );

  const ActionEl = action ? (
    href && !isSm ? (
      <AppLink
        data-description-root
        href={href}
        className={`${actionCls} inline-flex min-w-0 items-center gap-[0.15em] shrink-0`}
        style={{ color: actionColor || accent, ...actionStyle }}
      >
        <span className="min-w-0">{action}</span>
        {arrowMark}
      </AppLink>
    ) : (
      <span
        data-description-root
        className={`${actionCls} inline-flex min-w-0 items-center gap-[0.15em] shrink-0`}
        style={actionStyle}
      >
        <span className="min-w-0">{action}</span>
        {arrowMark}
      </span>
    )
  ) : null;

  // `inline`: w `small-corners` i `only-text` tytuł stoi w linii opakowania
  // (wysokość wiersza liczy rozpórka rodzica); w pozostałych jest elementem flex.
  const inlineTitle = variant === "small-corners" || variant === "only-text";
  const labelEl = (
    <Title
      data-title-root
      className={`${textCls} min-w-0${heading && inlineTitle ? " inline" : ""}${sl}`}
      style={labelStyle}
    >
      {label}
    </Title>
  );
  const padY = isSm ? "py-1" : "py-2";

  // Common row wrapper - every variant must be width-fluid and never overflow.
  const rowBase = `flex items-center justify-between gap-2 w-full min-w-0 ${wrapperBase} ${padY}`;

  switch (variant) {
    case "left-bar":
      return (
        <div className={`${rowBase} border-b border-border`}>
          <Wrap className="inline-flex items-center gap-2 min-w-0 flex-1">
            <span
              className={
                isSm ? "inline-block w-[3px] h-3 shrink-0" : "inline-block w-1 h-5 shrink-0"
              }
              style={{ background: accent }}
            />
            {labelEl}
          </Wrap>
          {ActionEl}
        </div>
      );
    case "left-border":
      return (
        <div
          className={`${rowBase} pl-2`}
          style={{ borderLeft: `${isSm ? 3 : 5}px solid ${accent}` }}
        >
          {labelEl}
          {ActionEl}
        </div>
      );
    case "small-corners":
      return (
        <div className={rowBase}>
          <Wrap
            className={`${isSm ? "relative px-1.5 py-0.5" : "relative px-2 py-1"} min-w-0 max-w-full`}
          >
            <Corners accent={accent} sm={isSm} />
            {labelEl}
          </Wrap>
          {ActionEl}
        </div>
      );
    case "only-text":
      return (
        <div className={rowBase}>
          <Wrap className="min-w-0 flex-1" style={{ color: accent }}>
            {labelEl}
          </Wrap>
          {ActionEl}
        </div>
      );
    case "badge-filled": {
      const cutW = isSm ? 10 : 22;
      const padR = isSm ? 14 : 32;
      return (
        <div
          className={`flex ${wraps} items-stretch justify-between gap-2 w-full min-w-0 ${wrapperBase}`}
        >
          <Wrap
            className={`${isSm ? "inline-flex items-center pl-2 py-0.5 text-[9px] max-w-[80%]" : "inline-flex items-center pl-4 py-2 font-display text-xs sm:text-sm"} font-bold uppercase tracking-wider min-w-0`}
            style={{
              background: accent,
              color: labelColor || contrastOn(accent),
              clipPath: `polygon(0 0, 100% 0, calc(100% - ${cutW}px) 100%, 0 100%)`,
              paddingRight: `${padR}px`,
              ...(labelSize && !isSm ? { fontSize: labelSize } : {}),
            }}
          >
            <Title data-title-root className={`break-words${sl}`} style={fsTracking}>
              {label}
            </Title>
          </Wrap>
          <span className="flex items-center min-w-0 shrink">{ActionEl}</span>
        </div>
      );
    }

    case "centered-rule":
      return (
        <div className={`${wrapperBase} ${padY} text-center w-full min-w-0`}>
          <div className="flex items-center justify-center gap-3 min-w-0">
            <span className="flex-1 h-px bg-border min-w-[12px]" />
            <Title
              data-title-root
              className={`${isSm ? "text-[10px]" : "font-display text-sm sm:text-lg"} font-semibold tracking-tight max-w-[70%]${sl}`}
              style={labelStyle}
            >
              {label}
            </Title>
            <span className="flex-1 h-px bg-border min-w-[12px]" />
          </div>
          {ActionEl && (
            <div data-typography-gap-target className="mt-1">
              {ActionEl}
            </div>
          )}
        </div>
      );
    case "centered-short-rule":
      return (
        <div className={`${wrapperBase} ${padY} text-center w-full min-w-0`}>
          <div className="flex items-center justify-center gap-3 min-w-0">
            <span
              className={isSm ? "inline-block h-[2px] w-4" : "inline-block h-[2px] w-6 sm:w-10"}
              style={{ background: accent, flexShrink: isSm ? 0 : 999 }}
            />
            <Title
              data-title-root
              className={`${isSm ? "text-[10px]" : "font-display text-sm sm:text-lg"} font-semibold tracking-tight max-w-[70%]${sl}`}
              style={labelStyle}
            >
              {label}
            </Title>
            <span
              className={isSm ? "inline-block h-[2px] w-4" : "inline-block h-[2px] w-6 sm:w-10"}
              style={{ background: accent, flexShrink: isSm ? 0 : 999 }}
            />
          </div>
          {ActionEl && (
            <div
              data-description-root
              data-typography-gap-target
              className={`${isSm ? "mt-0.5 text-[8px]" : "mt-1 text-xs"} text-muted-foreground`}
              style={actionStyle}
            >
              {ActionEl}
            </div>
          )}
        </div>
      );
    case "filled-bar": {
      const fg = labelColor || contrastOn(accent);
      const padCls = isSm ? "px-2 py-1" : "px-3 sm:px-4 py-2 sm:py-3";
      const labelCls = isSm
        ? "text-[9px] font-bold uppercase tracking-wider"
        : "font-display text-[11px] sm:text-xs font-bold uppercase tracking-wider";
      const actCls = isSm
        ? "text-[8px] font-medium shrink-0"
        : "text-xs sm:text-sm font-medium hover:opacity-80 transition shrink-0";
      return (
        <div
          className={`${wrapperBase} flex ${wraps} items-center justify-between gap-2 w-full min-w-0 ${padCls}`}
          style={{ background: accent, color: fg }}
        >
          <Title
            data-title-root
            className={`${labelCls} min-w-0${sl}`}
            style={{
              ...(isSm ? { flex: 1 } : besideText("8rem")),
              ...(labelSize && !isSm ? { fontSize: labelSize } : {}),
            }}
          >
            {label}
          </Title>
          {action &&
            (href && !isSm ? (
              <AppLink
                data-description-root
                href={href}
                className={actCls}
                style={{
                  color: actionColor || fg,
                  ...(actionSize && !isSm ? { fontSize: actionSize } : {}),
                }}
              >
                {glyph ? `${action} ${glyph}` : action}
              </AppLink>
            ) : (
              <span
                data-description-root
                className={actCls}
                style={{
                  color: actionColor || fg,
                  ...(actionSize && !isSm ? { fontSize: actionSize } : {}),
                }}
              >
                {glyph ? `${action} ${glyph}` : action}
              </span>
            ))}
        </div>
      );
    }
    case "centered-underline":
      return (
        <div className={`${wrapperBase} ${padY} text-center border-b border-border w-full min-w-0`}>
          <Title
            data-title-root
            className={`${isSm ? "text-[10px]" : "font-display text-sm sm:text-lg"} font-semibold tracking-tight inline-block max-w-full${sl}`}
            style={labelStyle}
          >
            {label}
          </Title>
          {ActionEl && (
            <div data-typography-gap-target className={`${isSm ? "mt-0.5" : "mt-1"}`}>
              {ActionEl}
            </div>
          )}
        </div>
      );
    case "slanted-ribbon-rule": {
      const fg = labelColor || contrastOn(accent);
      const cutW = isSm ? 10 : 28;
      const lineH = isSm ? 2 : 2;
      const ribbonPadX = isSm ? "pl-1.5" : "pl-3";
      const ribbonPadY = isSm ? "py-0.5" : "py-1";
      const labelCls = isSm
        ? "text-[9px] font-bold uppercase tracking-wider"
        : "font-display text-[11px] sm:text-xs font-bold uppercase tracking-wider";
      const actCls = isSm
        ? "text-[8px] font-medium text-foreground/80"
        : "text-[11px] sm:text-xs font-medium text-foreground/80 hover:opacity-80 transition";
      return (
        <div className={`${wrapperBase} w-full min-w-0`}>
          {/* W wąskiej kolumnie akcja wchodzi nad wstęgę, bo wstęga ma stać na linii. */}
          <div
            className="relative flex items-center gap-2 w-full min-w-0 overflow-visible"
            style={isSm ? undefined : { flexWrap: "wrap-reverse" }}
          >
            <Wrap
              className={`relative z-10 inline-flex items-center flex-none max-w-full ${ribbonPadX} ${ribbonPadY} ${labelCls}`}
              style={{
                background: accent,
                color: fg,
                clipPath: `polygon(0 0, calc(100% - ${cutW}px) 0, 100% 100%, 0 100%)`,
                paddingRight: `${cutW + (isSm ? 4 : 14)}px`,
                ...(labelSize && !isSm ? { fontSize: labelSize } : {}),
              }}
            >
              <Title
                data-title-root
                className={`block break-words whitespace-normal${sl}`}
                style={fsTracking}
              >
                {label}
              </Title>
            </Wrap>
            {action && (
              <span
                className="relative z-10 ml-auto flex items-center min-w-0 shrink-0"
                style={{ paddingLeft: isSm ? 4 : 12, paddingRight: isSm ? 4 : 8 }}
              >
                {href && !isSm ? (
                  <AppLink
                    data-description-root
                    href={href}
                    className={actCls}
                    style={{
                      color: actionColor,
                      ...(actionSize && !isSm ? { fontSize: actionSize } : {}),
                    }}
                  >
                    {action}
                  </AppLink>
                ) : (
                  <span
                    data-description-root
                    className={actCls}
                    style={{
                      color: actionColor,
                      ...(actionSize && !isSm ? { fontSize: actionSize } : {}),
                    }}
                  >
                    {action}
                  </span>
                )}
              </span>
            )}
          </div>
          <span
            aria-hidden
            className="block w-full pointer-events-none"
            style={{ height: `${lineH}px`, background: accent, marginTop: `-${lineH}px` }}
          />
        </div>
      );
    }

    case "double-rule-centered": {
      // Wycentrowany tytuł z dwiema subtelnymi liniami: cienka akcentowa nad,
      // jeszcze cieńsza neutralna pod. Inspirowane prasowymi nagłówkami.
      const titleCls = isSm
        ? "text-[10px] font-semibold tracking-tight"
        : "font-display text-sm sm:text-lg font-semibold tracking-tight inline-block max-w-full";
      const padBlock = isSm ? "py-1.5" : "py-3 sm:py-4";
      return (
        <div className={`${wrapperBase} w-full min-w-0 text-center`}>
          <span
            aria-hidden
            className="block w-full"
            style={{ height: 1, background: accent, opacity: 0.85 }}
          />
          <div className={`${padBlock} px-2`}>
            <Title data-title-root className={`${titleCls}${sl}`} style={labelStyle}>
              {label}
            </Title>
            {ActionEl && (
              <div data-typography-gap-target className={`${isSm ? "mt-0.5" : "mt-1"}`}>
                {ActionEl}
              </div>
            )}
          </div>
          <span
            aria-hidden
            className="block w-full"
            style={{ height: 1, background: accent, opacity: 0.85 }}
          />
        </div>
      );
    }

    case "editorial-index": {
      // Wzorzec redakcyjny (FT Lex): duży, jasny numer w szeryfowej antykwie,
      // pionowa kreska rozdzielająca i szeryfowy tytuł. Kompaktowo - bez
      // dodatkowej linii pod spodem (opcjonalna przez `showRule`).
      const num = indexNumber || "01";
      // Domyślny krój = Red Hat Display (font widgetu). Szeryf tylko wtedy,
      // gdy użytkownik wybierze go w ustawieniach widgetu.
      const numStyle: React.CSSProperties = {
        color: accent,
        opacity: 0.35,
        lineHeight: 0.9,
      };
      const numFamily = resolveFontFamily(numberFont);
      if (numFamily) numStyle.fontFamily = numFamily;
      if (!isSm && numberSize) numStyle.fontSize = numberSize;
      const titleStyle: React.CSSProperties = { ...labelStyle };
      const titleCls = isSm
        ? "text-[11px] tracking-tight"
        : "text-xl sm:text-3xl tracking-tight leading-none";

      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <div className={`flex ${wraps} items-center min-w-0`} style={{ gap: rowGap }}>
            <span
              aria-hidden
              className={`${isSm ? "text-[18px]" : "text-4xl sm:text-6xl"} tabular-nums shrink-0`}
              style={numStyle}
            >
              {num}
            </span>
            {/* Kreska stoi przy tytule, więc schodzi razem z nim pod numer. */}
            <Wrap
              className="flex min-w-0 items-center self-stretch"
              style={{ gap: gapXPx, ...(isSm ? {} : besideText("11rem")) }}
            >
              <span
                aria-hidden
                className="shrink-0 self-stretch"
                style={{ width: 1, background: "currentColor", opacity: 0.18 }}
              />
              <Title
                data-title-root
                className={`${titleCls} min-w-0 break-words${sl}`}
                style={titleStyle}
              >
                {label}
              </Title>
            </Wrap>
            {ActionEl && <span className="ml-auto shrink-0 pl-2">{ActionEl}</span>}
          </div>
          {showRule && (
            <span
              aria-hidden
              className="block w-full"
              style={{ height: 1, background: "currentColor", opacity: 0.18, marginTop: gapYPx }}
            />
          )}
        </div>
      );
    }

    case "double-deck-masthead": {
      // Masthead: cienka linia akcentowa NAD blokiem, mała kategoria (kicker)
      // i tytuł w foncie widgetu (domyślnie Red Hat Display).
      const kicker = category || "";
      const catStyle: React.CSSProperties = { color: accent };
      const catFamily = resolveFontFamily(categoryFont);
      if (catFamily) catStyle.fontFamily = catFamily;
      if (!isSm && categorySize) catStyle.fontSize = categorySize;
      const titleStyle: React.CSSProperties = { ...labelStyle };

      const titleCls = isSm
        ? "text-[12px] tracking-tight"
        : "text-xl sm:text-3xl tracking-tight leading-none";
      return (
        <div className={`${wrapperBase} w-full min-w-0`}>
          {showRule && (
            <span
              aria-hidden
              className="block w-full"
              style={{ height: isSm ? 1 : 1.5, background: accent, marginBottom: gapYPx }}
            />
          )}
          <div className="flex items-end justify-between min-w-0" style={{ gap: gapXPx }}>
            <div className="min-w-0">
              {kicker && (
                <div
                  className={`${isSm ? "text-[7px]" : "text-[10px] sm:text-[11px]"} font-bold uppercase tracking-[0.18em]`}
                  style={catStyle}
                >
                  {kicker}
                </div>
              )}
              <TitleBlock
                data-title-root
                className={`${titleCls} break-words${sl}`}
                style={{ marginTop: gapYPx, ...titleStyle }}
              >
                {label}
              </TitleBlock>
            </div>
            {ActionEl && <span className="shrink-0">{ActionEl}</span>}
          </div>
        </div>
      );
    }

    case "bracket-label": {
      // Redakcyjny "bracket": cienkie nawiasy w akcencie, optycznie
      // wyrównane do linii bazowej tytułu, i dwutonowa hairline - krótki
      // segment akcentowy prowadzi w neutralną kreskę na pełną szerokość.
      const bracketCls = isSm ? "text-[13px]" : "text-xl sm:text-[28px]";
      const titleCls = isSm
        ? "text-[11px] tracking-[-0.01em]"
        : "font-display text-base sm:text-xl tracking-[-0.015em]";
      const bracketStyle: React.CSSProperties = {
        color: accent,
        fontWeight: 300,
        lineHeight: 1,
        transform: `translateY(${isSm ? "0.5px" : "1px"})`,
      };
      const bracketGap = isSm ? 3 : 6;
      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <div className="flex items-baseline justify-between min-w-0" style={{ gap: gapXPx }}>
            <Wrap className="inline-flex items-baseline min-w-0" style={{ gap: bracketGap }}>
              <span aria-hidden className={bracketCls} style={bracketStyle}>
                [
              </span>
              <Title
                data-title-root
                className={`${titleCls} font-semibold min-w-0 break-words${sl}`}
                style={labelStyle}
              >
                {label}
              </Title>
              <span aria-hidden className={bracketCls} style={bracketStyle}>
                ]
              </span>
            </Wrap>
            {ActionEl}
          </div>
          {showRule && (
            <span
              aria-hidden
              className="flex w-full items-stretch overflow-hidden"
              style={{ height: 1, marginTop: gapYPx }}
            >
              <span style={{ width: isSm ? 18 : 44, background: accent, flex: "0 0 auto" }} />
              <span className="flex-1" style={{ background: "currentColor", opacity: 0.16 }} />
            </span>
          )}
        </div>
      );
    }

    case "kicker-tag-rule": {
      // Politico-style kicker: pełny tag w akcencie z ostrymi rogami, tytuł
      // w kolorze tekstu i hairline, ktora wygasza sie w kierunku akcji.
      const tag = category || "";
      const tagStyle: React.CSSProperties = {
        background: accent,
        color: contrastOn(accent),
        lineHeight: 1,
      };
      const tagFamily = resolveFontFamily(categoryFont);
      if (tagFamily) tagStyle.fontFamily = tagFamily;
      if (!isSm && categorySize) tagStyle.fontSize = categorySize;
      const titleCls = isSm
        ? "text-[10px] font-bold uppercase tracking-[0.1em]"
        : "font-display text-[12px] sm:text-[13px] font-bold uppercase tracking-[0.13em]";
      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <div className={`flex ${wraps} items-center min-w-0`} style={{ gap: rowGap }}>
            {tag && (
              <span
                className={`${isSm ? "px-1 py-[2px] text-[7px]" : "px-2 py-[5px] text-[10px]"} font-bold uppercase tracking-[0.16em] shrink-0`}
                style={tagStyle}
              >
                {tag}
              </span>
            )}
            <Title
              data-title-root
              className={`${titleCls} min-w-0 shrink ${titleFit}${sl}`}
              style={labelStyle}
            >
              {label}
            </Title>
            {showRule && (
              <span
                aria-hidden
                className="flex-1 min-w-[16px]"
                style={{
                  height: 1,
                  background: `linear-gradient(to right, color-mix(in oklab, ${accent} 55%, transparent), transparent)`,
                }}
              />
            )}
            {ActionEl}
          </div>
        </div>
      );
    }

    case "stacked-serif-lede": {
      // Dwupoziomowy blok redakcyjny: krótki znacznik akcentowy, tytuł
      // i jednolinijkowy dek o kontrolowanej mierze (max ~64 znaki).
      const dek = category || "";
      const dekStyle: React.CSSProperties = { maxWidth: "64ch" };
      const dekFamily = resolveFontFamily(categoryFont);
      if (dekFamily) dekStyle.fontFamily = dekFamily;
      if (!isSm && categorySize) dekStyle.fontSize = categorySize;
      const titleCls = isSm
        ? "text-[12px] tracking-[-0.015em] leading-tight"
        : "text-xl sm:text-[32px] tracking-[-0.02em] leading-[1.08]";
      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <span
            aria-hidden
            className="block"
            style={{
              width: isSm ? 16 : 32,
              height: isSm ? 2 : 3,
              background: accent,
              marginBottom: gapYPx,
            }}
          />
          <div className="flex items-end justify-between min-w-0" style={{ gap: gapXPx }}>
            <div className="min-w-0">
              <TitleBlock
                data-title-root
                className={`${titleCls} font-semibold break-words text-balance${sl}`}
                style={labelStyle}
              >
                {label}
              </TitleBlock>
              {dek && (
                <div
                  className={`${isSm ? "text-[8px]" : "text-xs sm:text-sm"} text-muted-foreground leading-snug`}
                  style={{ marginTop: gapYPx, ...dekStyle }}
                >
                  {dek}
                </div>
              )}
            </div>
            {ActionEl}
          </div>
          {showRule && (
            <span
              aria-hidden
              className="block w-full"
              style={{
                height: 1,
                background: "currentColor",
                opacity: 0.16,
                marginTop: gapYPx,
              }}
            />
          )}
        </div>
      );
    }

    case "dotted-leader": {
      // Indeks spisu treści: tytuł, precyzyjne kropki (radial-gradient, nie
      // border-dotted - równy raster) i akcja jak numer strony.
      const dotSize = isSm ? 1.5 : 2;
      const dotGap = isSm ? 4 : 6;
      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <div className={`flex ${wraps} items-baseline min-w-0`} style={{ gap: rowGap }}>
            <Wrap className="flex min-w-0 items-baseline" style={{ gap: gapXPx }}>
              {indexNumber && (
                <span
                  aria-hidden
                  className={`${isSm ? "text-[8px]" : "text-[11px]"} tabular-nums font-bold shrink-0`}
                  style={{
                    color: accent,
                    ...(numberSize && !isSm ? { fontSize: numberSize } : {}),
                  }}
                >
                  {indexNumber}
                </span>
              )}
              <Title
                data-title-root
                className={`${textCls} min-w-0 ${titleFit}${sl}`}
                style={labelStyle}
              >
                {label}
              </Title>
            </Wrap>
            <span
              aria-hidden
              className="flex-1 min-w-[16px] self-center"
              style={{
                height: dotSize,
                backgroundImage: `radial-gradient(circle, color-mix(in oklab, ${accent} 70%, transparent) ${dotSize / 2}px, transparent ${dotSize / 2}px)`,
                backgroundSize: `${dotGap}px ${dotSize}px`,
                backgroundRepeat: "repeat-x",
                backgroundPosition: "left center",
              }}
            />
            {ActionEl}
          </div>
        </div>
      );
    }

    case "numbered-rail": {
      // Rail: pionowa kreska akcentowa, nad nią numer w wersalikach i tytuł.
      // Zamiast wyblakłej cyfry w tle - czytelna, precyzyjna hierarchia.
      const num = indexNumber || "01";
      const numStyle: React.CSSProperties = { color: accent, lineHeight: 1 };
      const numFamily = resolveFontFamily(numberFont);
      if (numFamily) numStyle.fontFamily = numFamily;
      if (!isSm && numberSize) numStyle.fontSize = numberSize;
      const titleCls = isSm
        ? "text-[11px] tracking-[-0.01em]"
        : "font-display text-lg sm:text-2xl tracking-[-0.015em] leading-tight";
      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <div className="flex items-stretch min-w-0" style={{ gap: gapXPx }}>
            <span
              aria-hidden
              className="shrink-0 self-stretch"
              style={{ width: isSm ? 2 : 3, background: accent }}
            />
            <div
              className={`flex ${wraps} min-w-0 flex-1 items-center justify-between`}
              style={{ gap: rowGap }}
            >
              <div className="min-w-0" style={isSm ? { flex: 1 } : besideText("9rem")}>
                <div
                  aria-hidden
                  className={`${isSm ? "text-[7px]" : "text-[10px]"} font-bold uppercase tracking-[0.22em] tabular-nums`}
                  style={numStyle}
                >
                  {num}
                </div>
                <TitleBlock
                  data-title-root
                  className={`${titleCls} font-semibold break-words${sl}`}
                  style={{ marginTop: gapYPx, ...labelStyle }}
                >
                  {label}
                </TitleBlock>
              </div>
              {ActionEl}
            </div>
          </div>
          {showRule && (
            <span
              aria-hidden
              className="block w-full"
              style={{
                height: 1,
                background: "currentColor",
                opacity: 0.16,
                marginTop: gapYPx,
              }}
            />
          )}
        </div>
      );
    }

    case "split-rule-duo": {
      // Dwie etykiety w jednym rzędzie: tytuł w pełnym kontraście, druga
      // etykieta stonowana, rozdzielone pionową kreską w akcencie.
      const second = category || "";
      const secondStyle: React.CSSProperties = { opacity: 0.85 };
      const secondFamily = resolveFontFamily(categoryFont);
      if (secondFamily) secondStyle.fontFamily = secondFamily;
      if (!isSm && categorySize) secondStyle.fontSize = categorySize;
      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <div className={`flex ${wraps} items-center min-w-0`} style={{ gap: rowGap }}>
            <Wrap className={`inline-flex ${wraps} items-center min-w-0`} style={{ gap: rowGap }}>
              <Title
                data-title-root
                className={`${textCls} min-w-0 ${titleFit}${sl}`}
                style={labelStyle}
              >
                {label}
              </Title>
              {second && (
                <span className="inline-flex min-w-0 items-center" style={{ gap: gapXPx }}>
                  <span
                    aria-hidden
                    className={`${isSm ? "h-2.5" : "h-3.5"} shrink-0`}
                    style={{ width: 2, background: accent }}
                  />
                  <span
                    className={`${textCls} min-w-0 ${titleFit} text-muted-foreground`}
                    style={secondStyle}
                  >
                    {second}
                  </span>
                </span>
              )}
            </Wrap>
            {showRule && (
              <span
                aria-hidden
                className="flex-1 min-w-[16px]"
                style={{ height: 1, background: "currentColor", opacity: 0.16 }}
              />
            )}
            {ActionEl}
          </div>
        </div>
      );
    }

    case "ticker-strip": {
      // Pasek "na żywo": lewa krawędź w akcencie, tło wygasające w prawo,
      // pulsująca kropka z halo. Tekst monospace-owo rozstrzelony.
      const stripCls = isSm ? "px-2 py-1 gap-1.5" : "px-3 py-2 gap-2";
      const dot = isSm ? 5 : 7;
      return (
        <div
          className={`${wrapperBase} flex ${wraps} items-center justify-between w-full min-w-0 ${stripCls}`}
          style={{
            background: `linear-gradient(to right, color-mix(in oklab, ${accent} 16%, transparent), transparent)`,
            borderLeft: `${isSm ? 2 : 3}px solid ${accent}`,
          }}
        >
          <Wrap className="inline-flex items-center min-w-0" style={{ gap: gapXPx }}>
            <TickerStripPulse accent={accent} dot={dot} />
            <Title
              data-title-root
              className={`${isSm ? "text-[9px]" : "text-[11px] sm:text-xs"} font-bold uppercase tracking-[0.2em] min-w-0 ${titleFit}${sl}`}
              style={{ color: accent, ...labelStyle }}
            >
              {label}
            </Title>
          </Wrap>
          {ActionEl}
        </div>
      );
    }

    case "underline-sweep": {
      // Podkreślenie 2px z gradientem, animowane od lewej; szerokość
      // dopasowana do tekstu, nie do kolumny.
      const titleCls = isSm
        ? "text-[11px] tracking-[-0.01em]"
        : "font-display text-base sm:text-xl tracking-[-0.015em]";
      return (
        <div className={`${wrapperBase} w-full min-w-0 ${padY}`}>
          <div className="flex items-end justify-between min-w-0" style={{ gap: gapXPx }}>
            <Wrap className="inline-block min-w-0">
              {/* `inline`: tytuł stoi w linii opakowania `inline-block`. */}
              <Title
                data-title-root
                className={`${titleCls} font-semibold break-words${heading ? " inline cms-sl" : ""}`}
                style={labelStyle}
              >
                {label}
              </Title>
              <span
                aria-hidden
                className="block nes-underline-sweep"
                style={{
                  height: 2,
                  background: `linear-gradient(to right, ${accent}, color-mix(in oklab, ${accent} 20%, transparent))`,
                  marginTop: gapYPx,
                }}
              />
            </Wrap>
            {ActionEl}
          </div>
        </div>
      );
    }

    case "kinetic-signal-notch": {
      // Kinetic Signal Notch (23): wiersz sygnalu - trzy rowne paski i tytul
      // inline; akcja ("wiecej") unosi sie nad nimi, wyrownana do lewej, mala,
      // minuskulowa i szaro-pastelowa, z cienkim chevronem bez obudowy. Kolor
      // akcji w hoverze bierze sie z inline zmiennej --nes-accent (akcent
      // liczony jest w JS, wiec nie ma dla niego klasy); sama akcja stylowana
      // jest przez `.nes-kinetic-action` w styles.css.
      const barH = isSm ? 2 : 3;
      // Kreski w spoczynku sa identyczne: ta sama szerokosc (16 px / 10 px) i
      // ta sama wysokosc. Po rozsunieciu (hover) szerokosci sa juz rozne -
      // najdluzszy pasek przyrasta o 5 px (do 21 px), srodkowy zostaje w
      // srodku tej skali, a najkrotszy o 2 px, wiec caly wiersz zyskuje 10 px.
      // Wysokosc przyrostu nie zmienia sie nigdy, a krzywa w styles.css nie
      // wyskokuje poza szerokosc docelowa.
      const barW = isSm ? "w-2.5" : "w-4";
      const barGrows: ReadonlyArray<string> = isSm
        ? ["group-hover:w-[12px]", "group-hover:w-[13px]", "group-hover:w-[11px]"]
        : ["group-hover:w-[19px]", "group-hover:w-[21px]", "group-hover:w-[18px]"];
      const bars = ["lead", "mid", "tail"] as const;
      // Hover przesuwa caly tytul wraz z sygnalem, nigdy nie rozciaga liter.
      const titleCls = isSm
        ? "text-[8px] font-black uppercase tracking-normal"
        : "font-display text-[12px] font-black uppercase tracking-normal";
      // Akcja: mala, minuskulowa, w stonowanej szaro-pastelowej szarosci
      // (kolor bazowy z `.nes-kinetic-action` w styles.css).
      // Rozmiar akcji zabezpieczony w CSS (Theme Design force rozmiar opisu) -
      // klasy zostaja tylko jako fallback poza widzetem. Akcja NIE jest
      // pogrubiona (font-normal), a jej rozmiar to 11 px (9 px w wezkiej
      // kolumnie) - o 1 px wiecej niz wczesniej.
      const actCls = isSm ? "text-[9px] font-normal" : "text-[11px] font-normal";
      const actionStyleVars: AccentVarStyle = { "--nes-accent": accent };
      if (actionColor) actionStyleVars.color = actionColor;
      if (actionSize && !isSm) actionStyleVars.fontSize = actionSize;

      // Chevron ">" tylko po prawej stronie akcji - czysty kat bez ogonka
      // (zadnej poziomej linii strzalki). Dyskretny ruch na zewnatrz w
      // hoverze. Geometria i kreska zyvia we wspolnym `AngleChevron` (ten sam
      // znak co domyslna strzalka akcji w pozostalych wariantach).
      const chevronSvg = (side: "left" | "right"): React.ReactNode => (
        <NorthEastArrow
          isSm={isSm}
          className={`shrink-0 transition-transform duration-300 motion-reduce:transition-none ${
            side === "left"
              ? ""
              : "group-hover/link:-translate-y-px group-hover/link:translate-x-px"
          }`}
        />
      );

      // Tekstowy glif (chevron ›/dluga strzalka) zostaje tylko po prawej -
      // ">" dotyczy domyslnego chevrona wektorowego; "none" zdejmuje znak.
      const useChevronMark = glyph !== "" && arrow !== "chevron" && arrow !== "long";
      const arrowVisual =
        glyph === "" ? null : arrow === "chevron" || arrow === "long" ? (
          <span
            aria-hidden
            data-typography-exempt
            className="leading-none transition-transform duration-300 motion-reduce:transition-none group-hover/link:translate-x-0.5"
          >
            {glyph}
          </span>
        ) : null;

      // `data-typography-exempt` zdejmuje z wnetrza akcji globalna typografie
      // Theme Designu (gaiaz `:is(p, span, a, ...)` z ~0-8-0 + !important),
      // zeby „wiecej" nie dziedziczylo pogrubienia opisu.
      const actionInner = (
        <span className="inline-flex items-center gap-[0.08em]" data-typography-exempt>
          <span className="min-w-0" data-typography-exempt>
            {action}
          </span>
          {arrowVisual ?? (useChevronMark ? chevronSvg("right") : null)}
        </span>
      );

      // Bez podkreslenia i bez wewnetrznego paddingu - caly oddech nad wierszem
      // kresek sterowany jest jednym `marginBottom` nizej.
      const actionCls = `group/link nes-kinetic-action inline-flex min-w-0 items-center whitespace-nowrap ${actCls}`;

      // „Usuń obszar bezpieczny z góry": akcja ma zaczynać się dokładnie na górnym
      // brzegu widgetu, więc górny padding jest zerowy - zostaje tylko oddech na dole.
      const kineticPad = "pb-0";

      return (
        <div className={`${wrapperBase} nes-kinetic-shell group w-full min-w-0 ${kineticPad}`}>
          {action ? (
            <div
              className="flex w-full min-w-0 justify-start"
              style={{ marginBottom: isSm ? "3px" : "2px" }}
            >
              {href && !isSm ? (
                <AppLink
                  data-description-root
                  data-typography-exempt
                  href={href}
                  className={actionCls}
                  style={actionStyleVars}
                >
                  {actionInner}
                </AppLink>
              ) : (
                <span
                  data-description-root
                  data-typography-exempt
                  className={actionCls}
                  style={actionStyleVars}
                >
                  {actionInner}
                </span>
              )}
            </div>
          ) : null}
          <div
            className={`nes-kinetic-row flex w-full min-w-0 items-center ${showRule ? "border-b border-border" : ""}`}
            style={{ gap: gapXPx, paddingBottom: "2px" }}
          >
            <span
              aria-hidden
              className="inline-flex shrink-0 flex-col"
              style={{ gap: isSm ? "3px" : "5px" }}
            >
              {bars.map((bar, barIndex) => (
                <span
                  key={bar}
                  className={`nes-kinetic-bar shrink-0 rounded-full ${barW} ${barGrows[barIndex] ?? barW}`}
                  style={{
                    height: barH,
                    minHeight: barH,
                    maxHeight: barH,
                    background: accent,
                    transitionDelay: "0ms",
                  }}
                />
              ))}
            </span>
            <Title
              data-title-root
              className={`${titleCls} shrink-0 whitespace-nowrap${sl}`}
              style={labelStyle}
            >
              {label}
            </Title>
          </div>
        </div>
      );
    }
  }
}

/**
 * Pulsująca kropka „na żywo" wariantu Ticker Strip (21). Puls i halo to
 * nieskończone animacje z arkusza (`.nes-ticker-dot`/`.nes-ticker-halo`)
 * obecne w HTML z SSR, więc stoją (`data-motion-loop`) do otwarcia bramki
 * ruchu (P3.5: pierwsza interakcja albo punkt ciszy); hook uzbraja bramkę
 * także na stronie bez innych konsumentów.
 */
function TickerStripPulse({ accent, dot }: { accent: string; dot: number }) {
  useMotionGate();
  return (
    <span
      aria-hidden
      className="relative shrink-0 inline-flex items-center justify-center"
      style={{ width: dot * 2, height: dot * 2 }}
    >
      <span
        data-motion-loop=""
        className="absolute inset-0 rounded-full nes-ticker-halo"
        style={{ background: `color-mix(in oklab, ${accent} 35%, transparent)` }}
      />
      <span
        data-motion-loop=""
        className="relative rounded-full nes-ticker-dot"
        style={{ width: dot, height: dot, background: accent }}
      />
    </span>
  );
}

function Corners({ accent, sm }: { accent: string; sm: boolean }) {
  const s = sm ? 4 : 8;
  const w = sm ? 1.5 : 2;
  const base: React.CSSProperties = {
    position: "absolute",
    width: s,
    height: s,
    borderColor: accent,
    borderStyle: "solid",
  };
  return (
    <>
      <span style={{ ...base, top: 0, left: 0, borderWidth: `${w}px 0 0 ${w}px` }} />
      <span style={{ ...base, top: 0, right: 0, borderWidth: `${w}px ${w}px 0 0` }} />
      <span style={{ ...base, bottom: 0, left: 0, borderWidth: `0 0 ${w}px ${w}px` }} />
      <span style={{ ...base, bottom: 0, right: 0, borderWidth: `0 ${w}px ${w}px 0` }} />
    </>
  );
}

function contrastOn(color: string): string {
  if (color.startsWith("#")) {
    const hex = color.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split("")
            .map((ch) => ch + ch)
            .join("")
        : hex;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 160 ? "#0a0a0a" : "#ffffff";
  }
  return "#ffffff";
}

/**
 * Kompletny widok widgetu "section-label" (odczyt propsów + render) za jedną
 * granicą modułu - konsumowany przez lazyWidgets. SimpleWidgets renderował
 * dotąd ten moduł statycznie (readSectionLabelProps + SectionLabelRender),
 * przez co 21 wariantów etykiety (~39 kB źródeł) jechało w chunku wejściowym
 * KAŻDEJ strony. Etykieta sekcji nie jest widgetem chrome - SSR wypełnia
 * granicę Suspense, a chunk dogrzewa warmWidgetChunks (główna ścieżka
 * czytelnicza: etykiety sekcji na stronie głównej).
 */
export function SectionLabelWidgetView({
  content,
  lang,
  theme,
}: {
  content: WidgetNode["content"];
  lang: "pl" | "en";
  theme: "light" | "dark";
}) {
  const props = readSectionLabelProps(content, lang, { theme });
  return <SectionLabelRender {...props} />;
}
