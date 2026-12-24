// Computes inline styles + auxiliary DOM (background layers, overlay, dividers,
// scoped typography CSS) for a Section / InnerSection. Shared between the
// builder canvas (live preview) and the public BuilderRenderer so the editor
// always matches the published output.
import type { CSSProperties, ReactElement } from "react";
import type {
  BuilderDocument,
  SectionNode,
  InnerSectionNode,
  Device,
  BackgroundSettings,
  OverlaySettings,
  BorderSettings,
  ShapeDividerSettings,
  TypographySettings,
  SectionLayout,
  BoxSides,
  ColumnsGap,
  VerticalAlign,
  CommonStyle,
} from "./types";
import { safeImageUrl, scopeCustomCss } from "@/lib/sanitizePure";
import { valueOnDevice } from "./deviceValue";
import { CURSOR_ONLY } from "./hoverCss";
import { cssAttributeValue } from "./liveTypography";
import { pickShared } from "./themed";
import { PAGE_FULL_MAX_WIDTH, pageCappedMaxWidth } from "@/lib/layout/pageWidth";

// ---------- responsive helper ----------

/** Odstępy i wyrównanie kolumny panel ustawia naraz na wszystkich urządzeniach. */
const pick = <T,>(
  rv: { desktop?: T; tablet?: T; mobile?: T } | undefined,
  device: Device,
): T | undefined => {
  if (!rv) return undefined;
  return rv[device] ?? rv.desktop ?? rv.tablet ?? rv.mobile;
};

// ---------- layout ----------

const GAP_PX: Record<ColumnsGap, number> = {
  default: 20,
  no: 0,
  narrow: 10,
  extended: 15,
  wide: 30,
  wider: 40,
  custom: 20,
};

const SECTION_SAFE_AREA_PX = 8;
export const INNER_SECTION_SAFE_AREA_PX = 12;
export const COLUMN_SAFE_AREA_PX = 12;

function columnsGapPx(layout?: SectionLayout): number {
  const g = layout?.columnsGap ?? "default";
  if (g === "custom") return layout?.columnsGapCustom ?? 20;
  return GAP_PX[g];
}

const VALIGN_FLEX: Partial<Record<VerticalAlign, CSSProperties>> = {
  top: { alignItems: "flex-start" },
  middle: { alignItems: "center" },
  bottom: { alignItems: "flex-end" },
  "space-between": { alignItems: "stretch", justifyContent: "space-between" },
  "space-around": { alignItems: "stretch", justifyContent: "space-around" },
  "space-evenly": { alignItems: "stretch", justifyContent: "space-evenly" },
};

/**
 * Ujemny margines sekcji rozciągniętej: od środka kolumny treści do krawędzi
 * okna. Gdzie nie ma dokąd wyjść (kanwa, popup, wpis z panelem bocznym),
 * `--nes-stretch` ma 50% i margines wynosi zero.
 */
const STRETCH_MARGIN = "calc(50% - var(--nes-stretch, 50vw))";

/**
 * Styl renderera z sekcją rozciągniętą. Renderer przycina wszystko, co wystaje
 * w poziomie, więc bez tego sekcja wysuwałaby treść poza widoczny obszar.
 */
export function stretchHostStyle(
  doc: BuilderDocument,
  pageContent: boolean,
): CSSProperties | undefined {
  if (!doc.sections.some((section) => section.layout?.stretch)) return undefined;
  if (pageContent) return { overflowX: "visible" };
  const inside: CSSProperties & Record<"--nes-stretch", string> = { "--nes-stretch": "50%" };
  return inside;
}

/** CSS for the wrapper <section>. Stretch, min-height, overflow, vertical align. */
export function sectionWrapperStyle(node: SectionNode | InnerSectionNode): CSSProperties {
  const L = node.layout;
  const css: CSSProperties = {
    position: "relative",
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  };
  if (L?.stretch && node.kind === "section") {
    css.width = "auto";
    css.maxWidth = "none"; // sekcja ma klasę `max-w-full`
    css.marginLeft = STRETCH_MARGIN;
    css.marginRight = STRETCH_MARGIN;
  }
  if (L?.overflow === "hidden") css.overflow = "hidden";
  if (L?.height === "fit-screen") {
    css.minHeight = `${L.heightValue ?? 100}vh`;
  } else if (L?.height === "min-height") {
    css.minHeight = `${L.heightValue ?? 40}px`;
  } else if (L?.height === "fixed") {
    const px = L.heightValue ?? 400;
    css.height = `${px}px`;
    css.minHeight = `${px}px`;
  }
  // "default" → no min-height: section is exactly as tall as its content.
  css.marginTop = `${typeof L?.marginTop === "number" ? L.marginTop : 0}px`;
  css.marginBottom = `${typeof L?.marginBottom === "number" ? L.marginBottom : 0}px`;

  return css;
}

/**
 * Style for the inner container.
 *
 * - `boxed` (default): treść jest ograniczona do `layout.width` (domyślnie 1140px)
 *   i wycentrowana - na szerokich ekranach automatycznie powstają duże marginesy
 *   po lewej i prawej, dokładnie tak jak w Elementorze/Foxiz. Dodatkowo dokładamy
 *   `SECTION_SAFE_AREA_PX` po bokach, żeby na wąskich ekranach (< maxWidth) treść
 *   nie dotykała krawędzi sekcji.
 * - `full`: treść zajmuje całą szerokość RAMY STRONY, tylko bezpieczny padding
 *   boczny.
 *
 * Rama strony (Opcje motywu -> Układ strony, `@/lib/layout/pageWidth`): na
 * desktopie treść sekcji nie jest szersza niż `--nes-page-max-width` - tak jak
 * w Elementorze „Pełna szerokość” oznacza pełną szerokość kontenera motywu.
 * Ogranicza się wyłącznie kontener treści: tło, nakładka i separatory sekcji
 * (warstwy `sectionWrapperStyle`) nadal sięgają krawędzi ekranu, a kolumny są
 * ułamkami siatki, więc węższa rama zachowuje proporcje. Bez zmiennej (telefon,
 * tablet, wyłączony limit, treść wpisu) wynik jest identyczny jak wcześniej.
 * Sekcja rozciągnięta (`layout.stretch`) świadomie wychodzi poza ramę, więc jej
 * treść limitu nie dostaje.
 */
export function sectionContainerStyle(node: SectionNode | InnerSectionNode): CSSProperties {
  const L = node.layout;
  const mode = L?.contentWidth ?? "boxed";
  const pageFramed = !L?.stretch;
  const css: CSSProperties = {
    position: "relative",
    zIndex: 1,
    width: "100%",
    boxSizing: "border-box",
    overflow: "hidden",
    paddingLeft: `${SECTION_SAFE_AREA_PX}px`,
    paddingRight: `${SECTION_SAFE_AREA_PX}px`,
  };
  if (mode === "boxed") {
    const maxW = typeof L?.width === "number" && L.width > 0 ? L.width : 1140;
    css.maxWidth = pageFramed ? pageCappedMaxWidth(maxW) : `${maxW}px`;
    css.marginLeft = "auto";
    css.marginRight = "auto";
  } else if (pageFramed) {
    css.maxWidth = PAGE_FULL_MAX_WIDTH;
    css.marginLeft = "auto";
    css.marginRight = "auto";
  } else {
    css.maxWidth = "100%";
  }
  return css;
}

/** Style for the columns grid container (gap + vertical alignment). */
export function columnsRowStyle(
  node: SectionNode | InnerSectionNode,
  totalSpan: number,
): CSSProperties {
  const gap = columnsGapPx(node.layout);
  const valign = node.layout?.verticalAlign ?? "default";
  const css: CSSProperties & Record<"--builder-col-gap", string> = {
    display: "grid",
    width: "100%",
    minWidth: 0,
    maxWidth: "100%",
    boxSizing: "border-box",
    gridTemplateColumns: `repeat(${totalSpan}, minmax(0, 1fr))`,
    gap: `${gap}px`,
    "--builder-col-gap": `${gap}px`,
  };
  if (valign !== "default") Object.assign(css, VALIGN_FLEX[valign] ?? {});
  return css;
}

// ---------- background ----------

function gradientCss(bg: BackgroundSettings): string | undefined {
  if (bg.type !== "gradient") return undefined;
  const c1 = bg.gradientColor ?? "#3a8bff";
  const c2 = bg.gradientColor2 ?? "transparent";
  const l1 = `${bg.gradientLocation ?? 0}%`;
  const l2 = `${bg.gradientLocation2 ?? 100}%`;
  if (bg.gradientType === "radial") {
    return `radial-gradient(circle, ${c1} ${l1}, ${c2} ${l2})`;
  }
  const angle = bg.gradientAngle ?? 180;
  return `linear-gradient(${angle}deg, ${c1} ${l1}, ${c2} ${l2})`;
}

/** Inline style for an element acting as a single background layer. */
export function backgroundLayerStyle(bg: BackgroundSettings | undefined): CSSProperties {
  if (!bg) return {};
  const css: CSSProperties = {};
  switch (bg.type) {
    case "classic": {
      if (bg.color) css.backgroundColor = bg.color;
      const url = safeImageUrl(bg.imageUrl);
      if (url) {
        css.backgroundImage = `url(${JSON.stringify(url)})`;
        css.backgroundPosition = bg.position ?? "center center";
        css.backgroundRepeat = bg.repeat ?? "no-repeat";
        css.backgroundSize = bg.size ?? "cover";
        css.backgroundAttachment = bg.attachment ?? "scroll";
      }
      break;
    }
    case "gradient": {
      const g = gradientCss(bg);
      if (g) css.backgroundImage = g;
      break;
    }
    case "video":
    case "slideshow":
      if (bg.color) css.backgroundColor = bg.color;
      break;
    default:
      if (bg.color) css.backgroundColor = bg.color;
  }
  return css;
}

/**
 * Tło sekcji po najechaniu. Tło zwykłe jest stylem inline, stąd `!important`.
 * Sam kolor zdejmuje obraz albo gradient spod spodu - inaczej byłby niewidoczny.
 */
export function backgroundHoverCss(scopeId: string, bg: BackgroundSettings | undefined): string {
  if (!bg?.type || bg.type === "none") return "";
  const layer = backgroundLayerStyle(bg);
  if (!layer.backgroundColor && !layer.backgroundImage) return "";
  const rules = [
    layer.backgroundColor && `background-color:${layer.backgroundColor}`,
    `background-image:${layer.backgroundImage ?? "none"}`,
    layer.backgroundPosition && `background-position:${layer.backgroundPosition}`,
    layer.backgroundRepeat && `background-repeat:${layer.backgroundRepeat}`,
    layer.backgroundSize && `background-size:${layer.backgroundSize}`,
    layer.backgroundAttachment && `background-attachment:${layer.backgroundAttachment}`,
  ].filter(Boolean);
  const sel = `[data-sec-id="${cssAttributeValue(scopeId)}"]`;
  return `${sel}{transition:background-color .2s ease-out;}${CURSOR_ONLY}{${sel}:hover{${rules
    .map((rule) => `${rule} !important`)
    .join(";")}}}`;
}

/** Style for the dedicated overlay element placed above background, below content. */
export function overlayLayerStyle(ov: OverlaySettings | undefined): CSSProperties {
  if (!ov || ov.type === "none" || !ov.type) return { display: "none" };
  const css: CSSProperties = {
    position: "absolute",
    inset: 0,
    pointerEvents: "none",
    opacity: ov.opacity ?? 0.5,
    mixBlendMode: (ov.blendMode ?? "normal") as CSSProperties["mixBlendMode"],
    ...backgroundLayerStyle(ov),
  };
  return css;
}

// ---------- border ----------

function sides(v: BoxSides | undefined, unit = "px"): string | undefined {
  if (!v) return undefined;
  const t = v.top ?? 0,
    r = v.right ?? 0,
    b = v.bottom ?? 0,
    l = v.left ?? 0;
  if (!t && !r && !b && !l) return undefined;
  return `${t}${unit} ${r}${unit} ${b}${unit} ${l}${unit}`;
}

/** Zaokrąglenie i cień działają też bez linii - panel pokazuje je zawsze. */
export function borderStyle(b: BorderSettings | undefined): CSSProperties {
  if (!b) return {};
  const css: CSSProperties = {};
  if (b.style && b.style !== "none") {
    css.borderStyle = b.style;
    const w = sides(b.width);
    if (w) css.borderWidth = w;
    if (b.color) css.borderColor = b.color;
  }
  const r = sides(b.radius);
  if (r) css.borderRadius = r;
  if (b.boxShadow) css.boxShadow = b.boxShadow;
  return css;
}

// ---------- shape dividers ----------

/** Raw <path d="..."> for each preset. Authored for a 1000x100 viewBox. */
const SHAPE_PATHS: Record<string, string> = {
  mountains: "M0,100 L0,40 L150,70 L300,20 L500,80 L700,10 L850,60 L1000,30 L1000,100 Z",
  drops: "M0,100 Q125,0 250,100 T500,100 T750,100 T1000,100 Z",
  clouds: "M0,100 C150,0 350,0 500,80 C650,160 850,40 1000,100 L1000,100 L0,100 Z",
  zigzag:
    "M0,100 L100,20 L200,100 L300,20 L400,100 L500,20 L600,100 L700,20 L800,100 L900,20 L1000,100 Z",
  pyramids: "M0,100 L150,30 L300,100 L450,30 L600,100 L750,30 L900,100 L1000,40 L1000,100 Z",
  triangle: "M0,100 L500,0 L1000,100 Z",
  tilt: "M0,100 L1000,0 L1000,100 Z",
  waves: "M0,50 C150,150 350,-50 500,50 C650,150 850,-50 1000,50 L1000,100 L0,100 Z",
  curve: "M0,100 Q500,-50 1000,100 Z",
  split: "M0,100 L450,0 L500,40 L550,0 L1000,100 Z",
  arrow: "M0,100 L450,100 L500,0 L550,100 L1000,100 Z",
  book: "M0,100 C250,0 500,0 500,100 C500,0 750,0 1000,100 Z",
};

interface DividerProps {
  s: ShapeDividerSettings | undefined;
  position: "top" | "bottom";
}

export function ShapeDivider({ s, position }: DividerProps): ReactElement | null {
  if (!s || !s.type || s.type === "none") return null;
  const path = SHAPE_PATHS[s.type];
  if (!path) return null;
  const h = s.height ?? 60;
  const w = Math.max(100, s.width ?? 100);
  const fill = s.color ?? "currentColor";
  const transform: string[] = [];
  if (s.flipH) transform.push("scaleX(-1)");
  if (s.flipV) transform.push("scaleY(-1)");
  const baseStyle: CSSProperties = {
    position: "absolute",
    left: "50%",
    width: `${w}%`,
    height: `${h}px`,
    transform: `translateX(-50%) ${transform.join(" ")}`.trim(),
    pointerEvents: "none",
    zIndex: s.bringToFront ? 2 : 0,
    color: fill,
    lineHeight: 0,
  };
  if (position === "top") baseStyle.top = 0;
  else baseStyle.bottom = 0;
  return (
    <div style={baseStyle} aria-hidden>
      <svg
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        style={{ width: "100%", height: "100%", display: "block" }}
      >
        <path d={path} fill={fill} />
      </svg>
    </div>
  );
}

// ---------- typography ----------

/** Powierzchnie z własnym tłem - ta sama lista co przy `[data-own-color]` w styles.css. */
export const OWN_SURFACE = String.raw`:is([data-own-surface], .builder-search-widget .input-group, .bg-card, .bg-card\/50, .bg-card\/60, .bg-card\/80, .bg-card\/95, .bg-background, .bg-background\/50, .bg-background\/60, .bg-background\/70, .bg-background\/80, .bg-background\/85, .bg-background\/90, .bg-background\/95, .bg-popover, .bg-popover\/95, .bg-foreground)`;

/** Scoped CSS string applied via <style> tag. Targets descendants of the wrapper. */
export function typographyCss(scopeAttr: string, t: TypographySettings | undefined): string {
  if (!t) return "";
  const sel = `[data-sec-id="${scopeAttr}"]`;
  const lines: string[] = [];
  // Etykieta sekcji (`h2.cms-sl`) trzyma kolor dawnego `span`; `:where()` bez wzrostu wagi.
  // Tytuły widgetów i wpisów mają w motywie regułę o większej wadze - do nich
  // kolor dochodzi zmienną. Karta z własnym tłem i element z własnym kolorem
  // tekstu zostają przy swoim.
  if (t.headingColor) {
    lines.push(
      `${sel} :is(h1,h2,h3,h4,h5,h6):where(:not(.cms-sl,${OWN_SURFACE} *,${sel} [data-own-color] *)){color:${t.headingColor};}`,
      `${sel}[data-sec-id]{--own-heading:${t.headingColor};}`,
      `${sel} ${OWN_SURFACE}{--own-heading:initial;}`,
    );
  }
  if (t.textColor) {
    lines.push(`${sel}[data-sec-id]{color:${t.textColor};--own-color:${t.textColor};}`);
  }
  // Te same wyjątki co w regule linków motywu: przycisk trzyma swój kolor.
  const link = `${sel} a:not(.btn,[class*="button"],[class*="bg-brand"],[class*="bg-gradient"])`;
  if (t.linkColor) lines.push(`${link}{color:${t.linkColor};}`);
  if (t.linkHoverColor) {
    lines.push(`${CURSOR_ONLY}{${link}:hover{color:${t.linkHoverColor};}}`);
  }
  return lines.join("\n");
}

export function typographyAlign(t: TypographySettings | undefined, device: Device): CSSProperties {
  const a = valueOnDevice(t?.align, device);
  return a ? { textAlign: a } : {};
}

// ---------- custom CSS ----------

/** Własny CSS sekcji: te same zasady co w widgecie, zasięgiem jest sekcja. */
export function sectionCustomCss(scopeId: string, raw: string | undefined): string {
  const id = cssAttributeValue(scopeId);
  return scopeCustomCss(raw, id).replaceAll(`[data-w-id="${id}"]`, `[data-sec-id="${id}"]`);
}

// ---------- column spacing ----------

/** Odstępy i wyrównanie tekstu kolumny; brak wpisu zostawia układ domyślny. */
export function columnSpacing(
  style: CommonStyle | undefined,
  device: Device,
): Pick<CSSProperties, "padding" | "margin" | "textAlign"> {
  return {
    padding: pick(pickShared(style?.padding), device) || undefined,
    margin: pick(pickShared(style?.margin), device) || undefined,
    textAlign: pick(style?.align, device) || undefined,
  };
}

/**
 * Arkusz telefonu wymusza na kolumnie `padding: 8px` i `width: 100%` przez
 * `!important`, więc odstępy ustawione przez redaktora muszą wygrać regułą
 * o większej wadze. Pusty napis = kolumna bez własnych odstępów.
 */
export function columnSpacingCss(
  columnId: string,
  { padding, margin }: Pick<CSSProperties, "padding" | "margin">,
): string {
  const rules = [
    padding && `padding:${padding} !important`,
    // Kolumna nie ma domyślnego marginesu, więc zapisane zero niczego nie zmienia.
    margin &&
      !/^(0(px)? ?)+$/.test(String(margin)) &&
      `margin:${margin} !important;width:auto !important`,
  ].filter(Boolean);
  if (!rules.length) return "";
  const id = cssAttributeValue(columnId);
  return `[data-builder-renderer] [data-col-id][data-col-id="${id}"]:not([data-column-slot]){${rules.join(";")}}`;
}
