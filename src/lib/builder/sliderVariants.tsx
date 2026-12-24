import { useBuilderImageSlot } from "./imageSlotContext";
// Slider widget - styled variants. Self-contained renderer (no external slider
// library). Variants share data resolution (post bindings, fallback covers,
// autoplay, drag), and each variant renders the slides differently.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import { AngleChevron } from "./sectionLabelVariants";
import { safeImageUrl, safeUrl } from "@/lib/sanitize";
import { profileHref } from "@/lib/profile/profileHref";
import { localizedPath } from "@/lib/i18n/localePath";
import { buildImageSrcSet, buildTransformedImageUrl, renderedMediaUrl } from "@/lib/cropSizes";
import { SLIDER_FULL_BLEED_SIZES, sliderImageSizes } from "./sliderSizes";
import { useResolvedPostRefs } from "./contentRefs";
import { sliderFallbackImagesQueryOptions } from "@/lib/builder/sliderFallbackQuery";
import { CAROUSEL_DEFAULTS, useCarouselDefaults } from "@/lib/theme/carouselDefaults";
import { prefersReducedMotion } from "@/lib/a11y/reducedMotion";
import { useMotionGate } from "@/lib/performance/motionGate";
import { useIsomorphicLayoutEffect } from "@/lib/react/useIsomorphicLayoutEffect";
import { AppLink, toClientHref } from "@/components/atoms/AppLink";
import { useRouter } from "@tanstack/react-router";
import {
  asBool,
  asNum,
  asNumInRange,
  asOneOf,
  asStr,
  pickI18n,
} from "@/lib/content-model/contentValue";
import {
  NAV_ARROW_VARIANT_VALUES,
  NAV_BG_STYLES,
  NAV_POSITIONS,
  SLIDER_RATIOS,
  SLIDER_ROUNDED_VALUES,
  SLIDER_VARIANT_VALUES,
  type NavArrowVariant,
  type NavBgStyle,
  type NavPosition,
  type SliderAuthorDisplay,
  type SliderRatio,
  type SliderRounded,
  type SliderVariant,
} from "./sliderOptions";
import type { WidgetTypography } from "./types";
import type { LcpImage } from "./aboveFold";
import {
  authorDisplayWithoutTitle,
  hasAuthorByline,
  resolveAuthorDisplay,
  type AuthorDisplay,
} from "./authorDisplay";
import { AuthorByline } from "@/components/molecules/AuthorByline";
import { Button } from "@/components/ui/button";

// Katalogi i zbiory wartości mieszkają w `sliderOptions` (moduł bez runtime'u
// Reacta), żeby miejsca wywołania mogły zawężać treść widgetu bez wciągania
// tego renderera do głównego bundla. Re-eksport utrzymuje stare importy.
export {
  NAV_ARROW_VARIANTS,
  NAV_ARROW_VARIANT_VALUES,
  NAV_BG_STYLES,
  NAV_POSITIONS,
  SLIDER_AUTHOR_DISPLAYS,
  SLIDER_RATIOS,
  SLIDER_ROUNDED_VALUES,
  SLIDER_VARIANTS,
  SLIDER_VARIANT_VALUES,
} from "./sliderOptions";
export type {
  NavArrowVariant,
  NavBgStyle,
  NavPosition,
  SliderAuthorDisplay,
  SliderRatio,
  SliderRounded,
  SliderVariant,
} from "./sliderOptions";

/** Typ (nie interface) świadomie: dzięki temu slajd ma niejawną sygnaturę
 *  indeksu i można go czytać helperami z `contentValue` (pickI18n). */
export type SliderItem = {
  image: string;
  /** Optional bound post - cover/title/href become live unless overridden. */
  postId?: string;
  title_pl?: string;
  title_en?: string;
  subtitle_pl?: string;
  subtitle_en?: string;
  href?: string;
  category_pl?: string;
  category_en?: string;
  categoryColor?: string;
  author?: string;
  authorAvatar?: string;
  authorSlug?: string;
  readTime?: string;
};

export interface SliderConfig {
  variant?: SliderVariant;
  items: SliderItem[];
  ratio?: SliderRatio;
  /** Brak wartości = globalny default karuzeli (Motyw -> Karuzele). */
  autoplay?: boolean;
  /** Brak wartości = globalny default karuzeli (Motyw -> Karuzele). */
  intervalMs?: number;
  /** Pauza autoplay przy najechaniu; brak wartości = globalny default. */
  pauseOnHover?: boolean;
  /** Zapętlenie autoplay po ostatnim slajdzie; brak wartości = globalny default. */
  loop?: boolean;
  /** Czas przejścia ślizgu (ms); brak wartości = globalny default. */
  speedMs?: number;
  rounded?: SliderRounded;
  overlayOpacity?: number;
  titleSizePx?: number;
  titleWeight?: number;
  subtitleSizePx?: number;
  subtitleWeight?: number;
  /** Show excerpt/subtitle below the title. Default: true. */
  showExcerpt?: boolean;
  /** Show author avatar + name below the title. Default: true. */
  showAuthor?: boolean;
  /** Show cover image on each slide. Default: true. */
  showCover?: boolean;
  /** Show slide title (h3). Default: true. */
  showTitle?: boolean;
  /** KANONICZNE osie widoczności - chowane niezależnie od siebie. */
  showAuthorName?: boolean;
  showAuthorAvatar?: boolean;
  /** HISTORYCZNY trójstan. avatar = zdjęcie+nazwisko, label = "Autor: Nazwisko",
   *  none = ukryj. Czytany wyłącznie jako wartość domyślna dwóch osi wyżej. */
  authorDisplay?: SliderAuthorDisplay;
  /** HISTORYCZNA para z `showAuthorAvatar` (patrz `resolveAuthorDisplay`). */
  showAuthorLabel?: boolean;
  /** Optional i18n override for the label prefix in authorDisplay='label'. */
  authorLabel_pl?: string;
  authorLabel_en?: string;
  /** Rozmiar czcionki imienia i nazwiska autora (px). Domyślnie 12. */
  authorSizePx?: number;
  authorSizeRelativeToTitle?: boolean;
  /** Rozmiar zdjęcia autora (px). Domyślnie 20, niezależny od czcionki. */
  authorAvatarSizePx?: number;
  /** Rozmiar zdjęcia wpisany w panelu - dosłowny także na desktopie. */
  authorAvatarSizeExact?: boolean;

  typography?: WidgetTypography;
  /** Number of cards visible per row (only multi-card variant). 1-4, default 3. */
  columns?: 1 | 2 | 3 | 4;
  /** Navigation-button styling (side arrows). */
  navSizePx?: number;
  navRoundedPx?: number;
  navBgColor?: string;
  navArrowColor?: string;
  navBgStyle?: NavBgStyle;
  navPosition?: NavPosition;
  navArrowVariant?: NavArrowVariant;
  /** Arrow stroke thickness override (0.5..4). Ignored for filled variants (caret). */
  navArrowStroke?: number;
}

export interface NavStyleResolved {
  sizePx: number;
  radiusCss: string;
  bgColor: string;
  arrowColor: string;
  bgStyle: NavBgStyle;
  position: NavPosition;
  arrowVariant: NavArrowVariant;
  arrowStroke: number;
}

function resolveNavStyle(cfg: SliderConfig): NavStyleResolved {
  const sizePx = asNumInRange(cfg.navSizePx, 52, 28, 96);
  const radiusRaw = asNum(cfg.navRoundedPx, 999);
  const radiusCss = radiusRaw >= 999 ? "9999px" : `${Math.max(0, radiusRaw)}px`;
  const arrowStroke = asNumInRange(cfg.navArrowStroke, 2.25, 0.5, 4);
  return {
    sizePx,
    radiusCss,
    bgColor: asStr(cfg.navBgColor) || "#ffffff",
    arrowColor: asStr(cfg.navArrowColor) || "#ffffff",
    bgStyle: asOneOf(cfg.navBgStyle, NAV_BG_STYLES, "glass"),
    position: asOneOf(cfg.navPosition, NAV_POSITIONS, "mid"),
    arrowVariant: asOneOf(cfg.navArrowVariant, NAV_ARROW_VARIANT_VALUES, "chevron"),
    arrowStroke,
  };
}

const radiusMap: Record<NonNullable<SliderConfig["rounded"]>, string> = {
  none: "0px",
  sm: "4px",
  md: "8px",
  lg: "16px",
  xl: "24px",
  full: "9999px",
};

const SLIDER_IMAGE_PLACEHOLDER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    // Ikona w całości wewnątrz ramki: góry kończą się na jej dolnej krawędzi.
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 75" preserveAspectRatio="xMidYMid meet"><rect width="100" height="75" fill="hsl(30 8% 88%)"/><g fill="none" stroke="hsl(30 5% 58%)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><rect x="36" y="25.5" width="28" height="24" rx="2.5"/><circle cx="44" cy="33" r="2.4"/><path d="M36.6 47 46 38.5l5.5 5 4.5-4 7.4 7"/></g></svg>',
  );

interface RenderProps {
  config: SliderConfig;
  lang: "pl" | "en";
  preview?: boolean;
  /**
   * Kandydat LCP strony (P1.4, `LcpImage`). Cztery stany, celowo:
   *  - `true`    - widget wskazany przez `lcpCandidates`: slajd 0 eager +
   *                fetchpriority=high + `data-lcp-candidate`,
   *  - `"eager"` - pierwsza sekcja renderu czysto klienckiego właściciela
   *                (nawigacja SPA): slajd 0 eager/high BEZ znacznika,
   *  - `false`   - każdy inny slider w rendererze buildera: wszystkie slajdy
   *                leniwe (dawniej slajd 0 był High bezwarunkowo - 4 z 9 obrazów
   *                High na fixture `/` to były slidery spod zgięcia),
   *  - brak      - render poza rendererem buildera (podgląd w panelu slidera,
   *                testy jednostkowe): zachowanie historyczne, slajd 0 eager/high
   *                BEZ znacznika, bo tu nie ma właściciela strony.
   */
  lcp?: LcpImage;
}

interface ResilientSliderImageProps {
  src: string;
  fallbackSrc?: string;
  placeholderSrc: string;
  active: boolean;
  onBrokenSource: (src: string) => void;
  priority?: boolean;
  /** `<img>` kandydata LCP strony - znacznik `data-lcp-candidate` (P1.4). */
  lcpCandidate?: boolean;
  /** `sizes` responsywnych kandydatów - wariant przekazuje wartość ze
   *  wspólnego modułu sliderSizes, tego samego, z którego budowany jest
   *  preload LCP (bajtowa zgodność `<img sizes>` z `imagesizes` preloadu). */
  sizes?: string;
  /** Override layout className (default: absolute fill cover). */
  className?: string;
  /** Optional inline style overrides merged after the hidden-slide opacity. */
  style?: CSSProperties;
  /** Force visibility (skip the fade-via-opacity behaviour). */
  alwaysVisible?: boolean;
}

function ResilientSliderImage({
  src,
  fallbackSrc,
  placeholderSrc,
  active,
  onBrokenSource,
  priority = false,
  lcpCandidate = false,
  sizes = SLIDER_FULL_BLEED_SIZES,
  className,
  style,
  alwaysVisible = false,
}: ResilientSliderImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  // Opacity does not stop native lazy loading for stacked slides. Only give
  // the browser a real URL after this slide has first become visible. Keep
  // previously shown images mounted so crossfades and backwards navigation work.
  // Stan startowy zależy wyłącznie od `active`/`alwaysVisible` (slajd 0 po obu
  // stronach), więc SSR i pierwszy render klienta są identyczne.
  const shown = active || alwaysVisible;
  const [requested, setRequested] = useState(shown);
  const shouldLoad = shown || requested;
  // Pierwsze pokazanie montuje świeży `<img>` z `opacity:0`; krycie zdejmujemy
  // dopiero po przeliczeniu tego stylu, więc przejście 700 ms z arkusza biegnie
  // jak wtedy, gdy ukryty `<img>` czekał w DOM-ie. Wszystko przed malowaniem.
  useIsomorphicLayoutEffect(() => {
    if (!shown || requested) return;
    const img = imgRef.current;
    // Odczyt wymusza przeliczenie stylu - bez niego przeglądarka od razu
    // zobaczyłaby krycie 1 i pominęła przejście.
    if (img) void getComputedStyle(img).opacity;
    setRequested(true);
  }, [shown, requested]);

  const originalSrc = safeImageUrl(src) || src;
  const fallback = fallbackSrc && fallbackSrc !== originalSrc ? fallbackSrc : placeholderSrc;
  const [displaySrc, setDisplaySrc] = useState(originalSrc || fallback);

  useEffect(() => {
    setDisplaySrc(originalSrc || fallback);
  }, [fallback, originalSrc]);

  useEffect(() => {
    const img = imgRef.current;
    if (!img || !shouldLoad) return;
    if (img.complete && img.naturalWidth === 0) {
      onBrokenSource(originalSrc);
      setDisplaySrc(fallback);
    }
  }, [displaySrc, fallback, onBrokenSource, originalSrc, shouldLoad]);

  const fillClassName =
    className ?? "eh-img absolute inset-0 w-full h-full object-cover widget-media-fg";
  // Dieta znaczników (P2.6, HW-6): przejście siedzi w arkuszu wspólnym
  // (`.eh-slider [data-fill-image]`, ta sama deklaracja), a inline zostaje
  // wyłącznie stan per slajd - `opacity:0` slajdu ukrytego. Widoczny obraz
  // nie ma atrybutu `style` (krycie 1 to wartość początkowa), więc
  // 152 B × 21 obrazów znika z dokumentu.
  const hiddenStyle: CSSProperties = { opacity: 0, ...style };
  if (!shouldLoad) {
    // Slajd jeszcze niepokazany: pusty `<span>` zamiast `<img>` bez src/srcset
    // (błąd walidatora HTML). Te same klasy i krycie trzymają pudełko
    // (absolute inset-0) i kolejność warstw stosu; bez atrybutów pobierania
    // znacznik jest krótszy, a żądanie sieciowe startuje dopiero z `<img>`.
    return (
      <span aria-hidden="true" data-fill-image className={fillClassName} style={hiddenStyle} />
    );
  }

  const visible = alwaysVisible || (active && requested);
  // Responsive candidates for Supabase-storage covers: hero sliders previously
  // downloaded the full-resolution original on every device - the single
  // biggest LCP cost on slider homepages. buildImageSrcSet returns "" for
  // non-transformable (external/fallback) URLs, so those keep plain `src`.
  const srcSet = buildImageSrcSet(displaySrc);
  return (
    <img
      ref={imgRef}
      // Atrybut względny obok względnego `srcSet` (P3.2a/P4.2); stan (`displaySrc`,
      // `originalSrc`, `onBrokenSource`) zostaje absolutny.
      src={srcSet ? renderedMediaUrl(displaySrc) : displaySrc}
      srcSet={srcSet || undefined}
      sizes={srcSet ? `${priority ? "" : "auto, "}${sizes}` : undefined}
      alt=""
      draggable={false}
      data-fill-image
      data-lcp-candidate={lcpCandidate ? "" : undefined}
      loading={priority ? "eager" : "lazy"}
      // "low" dostaje już pokazany, a teraz ukryty slajd stosu - zdejmuje go
      // z drogi prawdziwego kandydata LCP (slajd aktywny). Deterministyczne
      // dla SSR/hydratacji: obie strony renderują idx=0 jako aktywny.
      fetchPriority={priority && active ? "high" : active ? "auto" : "low"}
      decoding="async"
      className={fillClassName}
      style={visible ? style : hiddenStyle}
      onError={(e) => {
        onBrokenSource(originalSrc);
        const nextSrc = displaySrc !== fallback ? fallback : placeholderSrc;
        e.currentTarget.onerror = null;
        setDisplaySrc(nextSrc);
      }}
    />
  );
}

// ------------------------------------------------------------------
// Shared helpers
// ------------------------------------------------------------------

const TITLE_MAX = 220;
const EXCERPT_MAX = 160;
const truncate = (s: string, max: number) =>
  s.length > max ? s.slice(0, Math.max(0, max - 1)).trimEnd() + "…" : s;

/** Odstęp kart karuzeli multi-card: jedno źródło dla szerokości karty
 * (arkusz wspólny) i przesunięcia toru (`MultiCardVariant`). */
const MULTI_CARD_GAP_PX = 16;

/** Przesunięcie toru multi-card: krok = szerokość karty + odstęp, czyli
 *  (100% + odstęp) / kolumny, plus bieżący gest. Jedno źródło dla renderu
 *  (gest 0) i zapisu w trakcie przeciągania (`paintDrag`). */
function multiCardTrackTransform(idx: number, dragDx: number): string {
  return `translateX(calc(${-idx} * (100% + ${MULTI_CARD_GAP_PX}px) / var(--eh-visible-columns) + ${dragDx}px))`;
}

/** Warstwa obrazów kadru podąża za palcem z 35% ruchu; w spoczynku - bez
 *  transformacji (pusty napis zdejmuje deklarację inline). */
function dragLayerTransform(dragDx: number): string {
  return dragDx ? `translate3d(${dragDx * 0.35}px, 0, 0)` : "";
}

// DIETA ZNACZNIKÓW (P2.6, HW-6). Dwie deklaracje, które każdy slajd niósł
// dotąd w `style=""`, żyją tu - w arkuszu wysyłanym RAZ na dokument:
//  * przejście obrazu `[data-fill-image]` - ta sama deklaracja co dawny inline
//    (z `--eh-scale-easing`, więc najechanie wjeżdża ease-out, a zjazd
//    ease-in); arkusz jest niewarstwowy (0,2,0), więc klasa Tailwinda z
//    `@layer utilities` przegrałaby z nim i po cichu zmieniła easing;
//  * szerokość karty multi-card (110 B × 20 na produkcji) - klucz to istniejąca
//    klasa `eh-multi-card-item`; zależność od arkusza już była
//    (`--eh-visible-columns` i `flex` karty żyją tylko tutaj).
// `prefers-reduced-motion`: inline wygrywał dotąd z `transition: none`, więc
// użytkownik z ograniczonym ruchem widział przenikanie slajdów (skala i tak
// stoi na 1). Reguła zachowuje to zachowanie co do deklaracji - zamiana
// inline → arkusz nie zmienia niczego, co widać.
const SHARED_STYLES = /* @nes-static-css */ `
.eh-slider[data-variant="multi-card"] { container-type: inline-size; }
.eh-multi-track { --eh-visible-columns: var(--eh-columns, 3); }
@container (max-width: 1024px) {
  .eh-multi-track { --eh-visible-columns: min(2, var(--eh-columns, 3)); }
}
@container (max-width: 640px) {
  .eh-multi-track { --eh-visible-columns: 1; }
}

/* Stała wysokość bloku tytułu - widget nie zmienia wymiaru między slajdami.
   Osobna rezerwa pod dekorację jest krytyczna: bez niej overflow obcina dolne
   piksele podkreślenia ostatniej z 3 linii i optycznie zmienia jego grubość. */
.eh-slider .eh-title-clamp {
  display: block;
  overflow: hidden;
  padding-bottom: var(--cms-underline-thickness, 2px);
}
/* Uwaga: NIE uzywamy -webkit-box na tytule - blokifikuje inline span
   .cms-title-underline, przez co podkreslenie przestaje byc liczone
   per linia. Zamiast tego blok + stala wysokosc 3 linii. */
.eh-slider .eh-title-clamp > * {
  display: block;
  overflow: hidden;
  height: calc(3 * 1.25em + var(--cms-underline-thickness, 2px));
  height: calc(3lh + var(--cms-underline-thickness, 2px));
}
/* Excerpt block: always reserve 2 lines so the widget height stays stable. */
.eh-slider .eh-clamp-2.cms-post-excerpt { height: calc(2 * 1.5em); height: 2lh; }
.eh-slider .eh-clamp-3.cms-post-excerpt { height: calc(3 * 1.5em); height: 3lh; }
.eh-slider .eh-img { transform: none; transform-origin: center center; }
.eh-slider:hover .eh-img { transform: none; }
.eh-slider .eh-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.eh-slider .eh-clamp-3 { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
/* Mobile: tytuł musi być widoczny w całości - blok rośnie zamiast ucinać,
   wyrazy nie są dzielone myślnikiem. */
@media (max-width: 767px) {
  .eh-slider .eh-title-clamp > * {
    height: auto !important;
    min-height: calc(2 * 1.25em);
    min-height: 2lh;
    overflow: visible !important;
  }
  .eh-slider .cms-post-title {
    display: block !important;
    -webkit-line-clamp: unset !important;
    overflow: visible !important;
    overflow-wrap: break-word;
    word-break: normal;
    hyphens: manual;
    -webkit-hyphens: manual;
    text-wrap: pretty;
  }
}
[data-device="mobile"] .eh-slider .eh-title-clamp > * {
  height: auto !important;
  overflow: visible !important;
}
[data-device="mobile"] .eh-slider .cms-post-title {
  display: block !important;
  -webkit-line-clamp: unset !important;
  overflow: visible !important;
  hyphens: manual;
  -webkit-hyphens: manual;
  text-wrap: pretty;
}
/* Cover image toggle: hide media on all variants, keep overlay text + author. */
.eh-slider[data-hide-cover="true"] .eh-img,
.eh-slider[data-hide-cover="true"] .eh-hover-zoom,
.eh-slider[data-hide-cover="true"] .eh-card-media img,
.eh-slider[data-hide-cover="true"] [data-thumb-strip] img { visibility: hidden; }
.eh-slider[data-hide-cover="true"] .eh-card-media,
.eh-slider[data-hide-cover="true"] [data-thumb-strip] button { background: var(--muted); }

/* Side arrow buttons - base (position + transitions). Visual style comes from
   .eh-nav-<variant> modifier + inline CSS vars (--nav-bg / --nav-arrow / --nav-size / --nav-radius). */
.eh-slider .eh-side-nav {
  position: absolute; z-index: 5;
  display: inline-flex; align-items: center; justify-content: center;
  width: var(--nav-size, 52px); height: var(--nav-size, 52px);
  border-radius: var(--nav-radius, 9999px);
  color: var(--nav-arrow, #fff);
  border: 1.5px solid transparent;
  cursor: pointer; opacity: 1;
  transition: background 180ms ease, transform 180ms ease, border-color 180ms ease, box-shadow 180ms ease, filter 180ms ease;
}
@media (max-width: 767px) { .eh-slider .eh-side-nav { width: calc(var(--nav-size, 52px) - 8px); height: calc(var(--nav-size, 52px) - 8px); } }
.eh-slider .eh-side-nav:focus-visible { outline: 2px solid var(--nav-arrow, #fff); outline-offset: 2px; }

/* Positioning presets (transform is set inline so hover can compose scale) */
.eh-slider .eh-side-nav[data-pos="mid"].eh-prev,
.eh-slider .eh-side-nav[data-pos="mid-outside"].eh-prev { top: 50%; }
.eh-slider .eh-side-nav[data-pos="mid"].eh-next,
.eh-slider .eh-side-nav[data-pos="mid-outside"].eh-next { top: 50%; }
.eh-slider .eh-side-nav[data-pos="mid"].eh-prev { left: 16px; right: auto; }
.eh-slider .eh-side-nav[data-pos="mid"].eh-next { right: 16px; left: auto; }
.eh-slider .eh-side-nav[data-pos="mid-outside"].eh-prev { left: -28px; right: auto; }
.eh-slider .eh-side-nav[data-pos="mid-outside"].eh-next { right: -28px; left: auto; }
@media (max-width: 767px) {
  .eh-slider .eh-side-nav[data-pos="mid-outside"].eh-prev { left: 8px; }
  .eh-slider .eh-side-nav[data-pos="mid-outside"].eh-next { right: 8px; }
}
.eh-slider .eh-side-nav[data-pos="bottom"] { top: auto; bottom: 16px; transform: none; }
.eh-slider .eh-side-nav[data-pos="bottom"].eh-prev { left: auto; right: calc(24px + var(--nav-size, 52px)); }
.eh-slider .eh-side-nav[data-pos="bottom"].eh-next { right: 16px; left: auto; }
.eh-slider .eh-side-nav[data-pos="top"] { top: 16px; bottom: auto; transform: none; }
.eh-slider .eh-side-nav[data-pos="top"].eh-prev { left: auto; right: calc(24px + var(--nav-size, 52px)); }
.eh-slider .eh-side-nav[data-pos="top"].eh-next { right: 16px; left: auto; }

/* Style variants */
.eh-slider .eh-side-nav.eh-nav-glass {
  background: color-mix(in oklab, var(--nav-bg, #ffffff) 18%, transparent);
  border-color: color-mix(in oklab, var(--nav-bg, #ffffff) 40%, transparent);
  backdrop-filter: blur(16px) saturate(140%);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  box-shadow: 0 8px 32px -6px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.25);
}
.eh-slider .eh-side-nav.eh-nav-glass:hover { background: color-mix(in oklab, var(--nav-bg, #ffffff) 32%, transparent); border-color: color-mix(in oklab, var(--nav-bg, #ffffff) 60%, transparent); }
.eh-slider .eh-side-nav.eh-nav-solid { background: var(--nav-bg, #141414); }
.eh-slider .eh-side-nav.eh-nav-solid:hover { background: color-mix(in oklab, var(--nav-bg, #141414) 85%, #fff 15%); }
.eh-slider .eh-side-nav.eh-nav-outline { background: transparent; border: 2px solid var(--nav-bg, #ffffff); }
.eh-slider .eh-side-nav.eh-nav-outline:hover { background: color-mix(in oklab, var(--nav-bg, #ffffff) 15%, transparent); }
.eh-slider .eh-side-nav.eh-nav-soft {
  background: color-mix(in oklab, var(--nav-bg, #ffffff) 22%, transparent);
  border-color: color-mix(in oklab, var(--nav-bg, #ffffff) 35%, transparent);
  backdrop-filter: blur(6px);
}
.eh-slider .eh-side-nav.eh-nav-soft:hover { background: color-mix(in oklab, var(--nav-bg, #ffffff) 38%, transparent); }
.eh-slider .eh-side-nav.eh-nav-gradient {
  background: linear-gradient(135deg, var(--nav-bg, #141414), color-mix(in oklab, var(--nav-bg, #141414) 55%, #000 45%));
}
.eh-slider .eh-side-nav.eh-nav-gradient:hover { filter: brightness(1.12); }
.eh-slider .eh-side-nav.eh-nav-shadow {
  background: var(--nav-bg, #ffffff);
  box-shadow: 0 16px 40px -10px rgba(0,0,0,0.55), 0 6px 14px -4px rgba(0,0,0,0.35);
}
.eh-slider .eh-side-nav.eh-nav-shadow:hover { box-shadow: 0 22px 50px -8px rgba(0,0,0,0.6), 0 8px 18px -4px rgba(0,0,0,0.4); }

/* Hover scale composes with position transform via .eh-hover-scale wrapper trick: apply via inline style */
.eh-slider .eh-side-nav[data-pos="mid"]:hover,
.eh-slider .eh-side-nav[data-pos="mid-outside"]:hover { transform: translateY(-50%) scale(1.08); }
.eh-slider .eh-side-nav[data-pos="bottom"]:hover,
.eh-slider .eh-side-nav[data-pos="top"]:hover { transform: scale(1.08); }
.eh-slider .eh-side-nav[data-pos="mid"],
.eh-slider .eh-side-nav[data-pos="mid-outside"] { transform: translateY(-50%); }

.eh-slider .eh-drag-surface { cursor: grab; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
.eh-slider .eh-drag-surface.is-dragging { cursor: grabbing; }
.eh-slider .eh-drag-surface.is-dragging img { pointer-events: none; }

/* Smooth hover zoom inside every slider image container. */
.eh-slider [data-fill-image] {
  --eh-scale: 1;
  --eh-transition-duration: 450ms;
  --eh-scale-easing: ease-in;
  scale: var(--eh-scale);
  transition: opacity 700ms cubic-bezier(.22,.61,.36,1), scale var(--eh-transition-duration, 1100ms) var(--eh-scale-easing, ease-in-out);
  transform-origin: center center;
  /* Bez stalego will-change/backface-visibility: trwale promowana warstwa
     jest rasteryzowana raz i skalowana, przez co zdjecia i tekst wygladaja
     miekko. Warstwe tworzymy dopiero na hover/focus, w trakcie animacji. */
}
.eh-slider *:hover > [data-fill-image],
.eh-slider *:focus-within > [data-fill-image] {
  --eh-scale: 1.1;
  --eh-scale-easing: ease-out;
  will-change: scale;
}
@media (prefers-reduced-motion: reduce) {
  .eh-slider [data-fill-image] { transition: opacity 700ms cubic-bezier(.22,.61,.36,1); }
  .eh-slider *:hover > [data-fill-image] { --eh-scale: 1; }
}




/* Multi-card carousel track */
.eh-slider .eh-track { display: flex; gap: 16px; transition: transform var(--eh-speed, 480ms) cubic-bezier(.22,.61,.36,1); }
.eh-slider .eh-track.is-dragging, .eh-slider .eh-track.is-animating { will-change: transform; }
.eh-slider .eh-track.is-dragging { transition: none; }
.eh-slider .eh-card { flex: 0 0 auto; }
.eh-slider .eh-multi-card-item { width: calc((100% - (var(--eh-visible-columns) - 1) * ${MULTI_CARD_GAP_PX}px) / var(--eh-visible-columns)); }
/* A fixed builder height resizes the complete carousel rather than cropping it.
   The card copy and controls retain their intrinsic size while the media area
   grows/shrinks to consume the remaining height. */
[data-widget-explicit-height="true"] .eh-slider { height: 100%; min-height: 0; }
[data-widget-explicit-height="true"] .eh-slider > .eh-multi-card { height: 100%; min-height: 0; display: flex; flex-direction: column; }
[data-widget-explicit-height="true"] .eh-slider .eh-multi-surface { flex: 1 1 auto; min-height: 0; }
[data-widget-explicit-height="true"] .eh-slider .eh-multi-track,
[data-widget-explicit-height="true"] .eh-slider .eh-multi-card-item { height: 100%; min-height: 0; }
[data-widget-explicit-height="true"] .eh-slider .eh-multi-card-item { display: flex; flex-direction: column; }
/* Media zawsze zajmuje co najmniej 60% wysokości karty i nigdy nie zanika -
   dzięki temu przy zmniejszaniu widgetu cover skaluje się responsywnie
   (object-fit: cover), a tekst poniżej przycina się zamiast wypychać obraz. */
[data-widget-explicit-height="true"] .eh-slider .eh-card-media-link { flex: 1 1 60%; min-height: 96px; display: block; }
[data-widget-explicit-height="true"] .eh-slider .eh-card-media { height: 100%; min-height: 96px; aspect-ratio: auto !important; }
[data-widget-explicit-height="true"] .eh-slider .eh-card-content { flex: 0 1 auto; min-height: 0; overflow: hidden; }
[data-widget-explicit-height="true"] .eh-slider .eh-card-media img,
[data-widget-explicit-height="true"] .eh-slider .eh-card-media .eh-hover-zoom { width: 100%; height: 100%; object-fit: cover; }
/* Liczbę kolumn na węższych szerokościach liczy JS (effectiveSliderColumns)
   z szerokości KONTENERA - szerokość karty i przesunięcie toru muszą wynikać
   z tej samej wartości, inaczej na telefonie slajdy rozjeżdżają się z kropkami. */

/* Typografia instancji: wartość w stylu korzenia, klasa-znacznik tylko przy
   ustawionej wartości (bez niej reguła nie pasuje - nigdy var() bez definicji).
   Korzeń (0,4,0) + cel = (0,5,0) z !important, jak dawny arkusz instancji:
   bije szablon i generator typografii widgetu na klasie (0,4,0), przegrywa
   z ich gałęzią nagłówków (0,5,1). Tytuł czyta --abl-title-fs - tę samą
   zmienną bierze szacunek bylinu „tytuł minus 2 px” (styles.css). */
.eh-t.eh-t.eh-t.eh-t .cms-post-title { font-size: var(--abl-title-fs)!important; }
.eh-d.eh-d.eh-d.eh-d .cms-post-excerpt { font-size: var(--eh-d)!important; }
.eh-g.eh-g.eh-g.eh-g [data-eh-gap] { margin-top: var(--eh-g)!important; }
`;

/**
 * Rozmiary mobilne instancji (`eh-tm`, `eh-dm`): osobny zasób `precedence`,
 * montowany tylko przez slider, który je ma - strona bez nich nie płaci
 * bajtami `<head>`. React układa zasoby jednej precedencji w kolejności
 * napotkania, a każdy slider montuje najpierw `nes-slider-shared-v1`, więc
 * reguły mobilne stoją po desktopowych i wygrywają remis (0,5,0).
 * Napis już zwarty (wtyczka `staticCssPlugin` minifikuje jeden literał modułu).
 */
const MOBILE_TYPOGRAPHY_STYLES =
  // Telefon: `--abl-title-fs` z `!important` bije zmienną ze stylu korzenia,
  // więc rozmiar mobilny biorą tytuł i szacunek bylinu.
  "@media (max-width: 767px){" +
  ".eh-tm{--abl-title-fs:var(--eh-tm)!important}" +
  ".eh-tm.eh-tm.eh-tm.eh-tm .cms-post-title{font-size:var(--eh-tm)!important}" +
  ".eh-dm.eh-dm.eh-dm.eh-dm .cms-post-excerpt{font-size:var(--eh-dm)!important}}" +
  // Kanwa i renderer symulują telefon atrybutem (0,7,0); szacunek bylinu bez
  // zmian, bo kanwa mierzy tytuł przed malowaniem.
  ":is([data-builder-renderer],[data-visual-canvas])[data-device=mobile] .eh-tm.eh-tm.eh-tm.eh-tm .cms-post-title{font-size:var(--eh-tm)!important}" +
  ":is([data-builder-renderer],[data-visual-canvas])[data-device=mobile] .eh-dm.eh-dm.eh-dm.eh-dm .cms-post-excerpt{font-size:var(--eh-dm)!important}";

interface NavArrowsProps {
  prevLabel: string;
  nextLabel: string;
  onPrev: () => void;
  onNext: () => void;
  nav: NavStyleResolved;
}
function NavArrows({ prevLabel, nextLabel, onPrev, onNext, nav }: NavArrowsProps) {
  const cssVars: CSSProperties = {
    ["--nav-bg" as string]: nav.bgColor,
    ["--nav-arrow" as string]: nav.arrowColor,
    ["--nav-size" as string]: `${nav.sizePx}px`,
    ["--nav-radius" as string]: nav.radiusCss,
  };
  const cls = `eh-side-nav eh-nav-${nav.bgStyle} eh-slider-arrow`;
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        data-typography-exempt
        type="button"
        aria-label={prevLabel}
        data-pos={nav.position}
        onClick={(e) => {
          e.stopPropagation();
          onPrev();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className={`${cls} eh-prev`}
        style={cssVars}
      >
        <AngleChevron side="left" isSm={false} />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        data-typography-exempt
        type="button"
        aria-label={nextLabel}
        data-pos={nav.position}
        onClick={(e) => {
          e.stopPropagation();
          onNext();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className={`${cls} eh-next`}
        style={cssVars}
      >
        <AngleChevron side="right" isSm={false} />
      </Button>
    </>
  );
}

/**
 * KROPKI PAGINACJI KOMPOZYTOROWO (P2.6, css:C9). Dawniej `transition-all` z
 * przełączaniem `w-2 h-2` ↔ `w-2.5 h-2.5` i koloru tła: każda zmiana slajdu
 * (także autoplay) animowała `width`/`height`/`background-color` na głównym
 * wątku, a audyt `non-composited-animations` wskazywał kropki. Teraz kropka ma
 * STAŁE pudełko 10 px, a nieaktywna jest pomniejszona `scale(.8)` (= 8 px, jak
 * dawne `w-2`) i przygaszona `opacity` (= dawna alfa tła: `/25` → `opacity-25`,
 * `/50` → `opacity-50`; pojedynczy pełny kolor bez dzieci daje ten sam piksel).
 * Animują się wyłącznie `transform` i `opacity`, które kompozytor prowadzi sam.
 *
 * Pomniejszenie idzie właściwością `transform`, a nie klasą skali Tailwinda:
 * w Tailwind 4 klasy skali piszą osobną właściwość `scale`, której
 * `transition-[transform,opacity]` nie obejmuje (kropka przeskakiwałaby bez
 * animacji). Klasa przejścia już jest w arkuszu; nowa jest tylko jedna krótka
 * reguła `transform`. (Nazwy klasy skali z wartością arbitralną celowo nie ma
 * w tym komentarzu: skaner Tailwinda czyta też komentarze i wygenerowałby ją.)
 *
 * Kropka siedzi wyśrodkowana w przycisku `h-8 w-12`, więc rozmiar jej pudełka
 * nie wpływa na układ.
 */

interface DotsNavProps {
  lang: "pl" | "en";
  count: number;
  active: number;
  onSelect: (i: number) => void;
  onPrev?: () => void;
  onNext?: () => void;
  compact?: boolean;
}
function DotsNav({ lang, count, active, onSelect, onPrev, onNext, compact = false }: DotsNavProps) {
  if (count <= 1) return null;
  return (
    <div className={`flex min-w-0 items-center justify-center gap-2 ${compact ? "mt-2" : "mt-3"}`}>
      {onPrev && (
        <Button
          variant="ghost"
          size="icon"
          type="button"
          aria-label={lang === "en" ? "Previous slide" : "Poprzedni slajd"}
          title={lang === "en" ? "Previous slide" : "Poprzedni slajd"}
          onClick={onPrev}
          data-typography-exempt
          className="eh-slider-arrow shrink-0 motion-reduce:transition-none"
        >
          <AngleChevron side="left" isSm={false} />
        </Button>
      )}
      {/* Kreski w jednym rzędzie: na wąskim ekranie zwężają się zamiast zawijać,
          więc strzałki stoją zawsze na ich osi. */}
      <div className="flex min-w-0 items-center justify-center">
        {Array.from({ length: count }).map((_, i) => (
          <Button
            variant="ghost"
            size={null}
            key={i}
            type="button"
            aria-label={`${lang === "en" ? "Slide" : "Slajd"} ${i + 1}`}
            title={`${lang === "en" ? "Slide" : "Slajd"} ${i + 1}`}
            aria-current={i === active ? "true" : undefined}
            onClick={() => onSelect(i)}
            className="group h-8 w-12 min-w-0 pointer-coarse:min-h-11 hover:bg-transparent"
          >
            <span
              aria-hidden="true"
              className={`mx-1 h-1 w-full rounded-full bg-foreground transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none ${i === active ? "opacity-100 [transform:scaleX(1)]" : "opacity-35 [transform:scaleX(.4)] group-hover:opacity-60"}`}
            />
          </Button>
        ))}
      </div>
      {onNext && (
        <Button
          variant="ghost"
          size="icon"
          type="button"
          aria-label={lang === "en" ? "Next slide" : "Następny slajd"}
          title={lang === "en" ? "Next slide" : "Następny slajd"}
          onClick={onNext}
          data-typography-exempt
          className="eh-slider-arrow shrink-0 motion-reduce:transition-none"
        >
          <AngleChevron side="right" isSm={false} />
        </Button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Main render: shared state + variant routing
// ------------------------------------------------------------------

export function SliderRender({ config, lang, preview = false, lcp }: RenderProps) {
  const imageSlot = useBuilderImageSlot();
  const rawItems = useMemo(() => config.items || [], [config.items]);
  const postIds = useMemo(
    () => rawItems.map((it) => (it && it.postId ? it.postId : null)),
    [rawItems],
  );
  const refMap = useResolvedPostRefs(postIds, lang);
  const resolvedItems = useMemo<SliderItem[]>(
    () =>
      rawItems.map((it) => {
        if (!it || !it.postId) return it;
        const ref = refMap.get(it.postId);
        if (!ref) return it;
        const pickStr = (cur: string | undefined, live: string): string =>
          cur && cur.trim() !== "" ? cur : live;
        const titleKey = `title_${lang}` as const;
        const subKey = `subtitle_${lang}` as const;
        return {
          ...it,
          image: pickStr(it.image, ref.cover),
          href: pickStr(it.href, ref.href),
          author: pickStr(it.author, ref.authorName),
          authorAvatar: pickStr(it.authorAvatar, ref.authorAvatar),
          authorSlug: pickStr(it.authorSlug, ref.authorSlug),
          [titleKey]: pickStr(it[titleKey], ref.title),
          [subKey]: pickStr(it[subKey], ref.excerpt),
        };
      }),

    [rawItems, refMap, lang],
  );

  const fallbackCount = Math.max(3, rawItems.length || 3);
  const { data: fallbackImages = [] } = useQuery(sliderFallbackImagesQueryOptions(fallbackCount));
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(() => new Set());
  const markImageFailed = useMemo(
    () => (src: string) => {
      if (!src) return;
      setFailedImages((prev) => {
        if (prev.has(src)) return prev;
        const next = new Set(prev);
        next.add(src);
        return next;
      });
    },
    [],
  );
  const items = resolvedItems
    .filter((it): it is SliderItem => Boolean(it))
    .map((it, i) => {
      const safe = safeImageUrl(it.image);
      return {
        ...it,
        image:
          !safe || failedImages.has(safe)
            ? fallbackImages[i % Math.max(1, fallbackImages.length)] || SLIDER_IMAGE_PLACEHOLDER
            : safe,
      };
    })
    .filter((it) => it.image);

  // Globalne defaulty karuzeli (Motyw -> Karuzele): obowiązują wszędzie tam,
  // gdzie widget nie nadpisał wartości per-slider. Bez wpisu w site_settings
  // (i podczas SSR przed hydracją) obowiązuje CAROUSEL_DEFAULTS - zachowanie
  // identyczne z dawnymi stałymi, a autoplay i tak startuje dopiero w efekcie.
  const { data: globalCarousel } = useCarouselDefaults();
  const carouselG = globalCarousel ?? CAROUSEL_DEFAULTS;
  // Każde ustawienie przechodzi przez contentValue: konfiguracja slidera
  // przychodzi z trzech niezależnych źródeł (panel, defaulty palety, starsze
  // rewizje dokumentów), więc "3" musi znaczyć 3, a "0" musi znaczyć fałsz.
  const variant = asOneOf(config.variant, SLIDER_VARIANT_VALUES, "editorial-hero");
  // Ta sama wartość domyślna co panel (`SliderEditor`) i oba miejsca wywołania
  // (`SimpleWidgets`, `PostsSliderWidget`): zaznaczone w panelu = narysowane.
  const ratio = asOneOf(config.ratio, SLIDER_RATIOS, "16/9");
  const autoplay = asBool(config.autoplay, carouselG.autoplay);
  const intervalMs = Math.max(1500, asNum(config.intervalMs, carouselG.intervalMs));
  const pauseOnHover = asBool(config.pauseOnHover, carouselG.pauseOnHover);
  const loopSlides = asBool(config.loop, carouselG.loop);
  const speedMs = asNumInRange(config.speedMs, carouselG.speedMs, 100, 3000);
  const rounded = radiusMap[asOneOf(config.rounded, SLIDER_ROUNDED_VALUES, "md")];
  const overlayOpacity = asNumInRange(config.overlayOpacity, 0.45, 0, 1);
  const titleSize = config.typography?.fontSize?.desktop;
  const descSize = config.typography?.descriptionFontSize?.desktop;
  const sharedTypography: CSSProperties = {
    ...(config.typography?.fontFamily ? { fontFamily: config.typography.fontFamily } : {}),
    ...(config.typography?.fontStyle ? { fontStyle: config.typography.fontStyle } : {}),
    ...(config.typography?.fontWeight
      ? { fontWeight: config.typography.fontWeight as CSSProperties["fontWeight"] }
      : {}),
    ...(config.typography?.lineHeight ? { lineHeight: config.typography.lineHeight } : {}),
    ...(config.typography?.letterSpacing ? { letterSpacing: config.typography.letterSpacing } : {}),
    ...(config.typography?.textAlign
      ? { textAlign: config.typography.textAlign as CSSProperties["textAlign"] }
      : {}),
    ...(config.typography?.textTransform ? { textTransform: config.typography.textTransform } : {}),
    ...(config.typography?.textDecoration
      ? { textDecoration: config.typography.textDecoration }
      : {}),
  };
  const titleSizePx = asNum(config.titleSizePx, 0);
  const titleWeight = asNum(config.titleWeight, 0);
  const subtitleSizePx = asNum(config.subtitleSizePx, 0);
  const subtitleWeight = asNum(config.subtitleWeight, 0);
  const titleDescriptionGapPx = asNum(config.typography?.titleDescriptionGapPx, -1);
  const titleStyle: CSSProperties = {
    ...sharedTypography,
    ...(titleSize
      ? { fontSize: titleSize }
      : titleSizePx > 0
        ? { fontSize: `${titleSizePx}px`, lineHeight: 1.15 }
        : {}),
    ...(!config.typography?.fontWeight && titleWeight > 0 ? { fontWeight: titleWeight } : {}),
  };
  const subtitleStyle: CSSProperties = {
    ...sharedTypography,
    ...(descSize
      ? { fontSize: descSize }
      : subtitleSizePx > 0
        ? { fontSize: `${subtitleSizePx}px`, lineHeight: 1.5 }
        : {}),
    ...(!config.typography?.fontWeight && subtitleWeight > 0 ? { fontWeight: subtitleWeight } : {}),
    ...(titleDescriptionGapPx >= 0 ? { marginTop: `${titleDescriptionGapPx}px` } : {}),
  };

  // Rozstrzygnięte wartości typografii jadą jako zmienne w stylu korzenia,
  // a klasy-znaczniki włączają statyczne reguły (0,5,0) z `!important`
  // (`SHARED_STYLES`, `MOBILE_TYPOGRAPHY_STYLES`). Sam inline-style przegrywa
  // z regułami `!important`, które `WidgetView` generuje dla `.cms-post-title`
  // / `.cms-post-excerpt`, więc bez nich rozmiar tytułu, rozmiar opisu
  // i odstęp tytuł-opis potrafiły nie ruszać podglądu.
  const cssLen = (value: string | number | undefined): string | undefined => {
    if (value === undefined || value === "") return undefined;
    // Panel wpisuje "26" albo "26px"; twarde odsiewanie znaków, które mogłyby
    // rozerwać deklarację/regułę (ten sam kontrakt co `typographyCss`).
    const raw = String(value).trim();
    if (!raw) return undefined;
    // Biała lista: liczba + opcjonalna jednostka. Cokolwiek innego (próba
    // wstrzyknięcia deklaracji/reguły) jest odrzucane, nie "czyszczone".
    const m = /^(\d+(?:\.\d+)?)(px|rem|em|%|pt|vw|vh)?$/.exec(raw);
    if (!m) return undefined;
    return `${m[1]}${m[2] ?? "px"}`;
  };
  const resolvedTitleFs = cssLen(titleSize) ?? (titleSizePx > 0 ? `${titleSizePx}px` : undefined);
  const resolvedDescFs =
    cssLen(descSize) ?? (subtitleSizePx > 0 ? `${subtitleSizePx}px` : undefined);
  // Osobne wartości mobilne (panel: sekcja "Mobile") - tylko gdy różnią się od
  // desktopowych, więc na telefonie tytuł może mieć np. 26px zamiast 34px.
  const resolvedTitleFsMobile = cssLen(config.typography?.fontSize?.mobile);
  const resolvedDescFsMobile = cssLen(config.typography?.descriptionFontSize?.mobile);
  const resolvedGap = titleDescriptionGapPx >= 0 ? `${titleDescriptionGapPx}px` : undefined;
  // Klasa i zmienna wyłącznie dla ustawionej wartości: bez znacznika reguła nie
  // pasuje, więc kaskada jest taka jak bez wartości. Tytuł idzie zmienną
  // `--abl-title-fs`, z której szacunek bylinu „tytuł minus 2 px” (`styles.css`)
  // liczy rozmiar przed pomiarem - HTML z serwera ma rozmiar, który pomiar
  // potwierdzi. Reguły bylinu ustawiające zmienną na nim samym (skala H3,
  // `tfs` widgetu) wygrywają z dziedziczeniem, jak dawniej z `:where()`.
  const typographyClasses: string[] = [];
  const typographyVars: Record<string, string> = {};
  const typographyValue = (marker: string, name: string, value: string | undefined) => {
    if (!value) return;
    typographyClasses.push(marker);
    typographyVars[name] = value;
  };
  typographyValue("eh-t", "--abl-title-fs", resolvedTitleFs);
  typographyValue("eh-d", "--eh-d", resolvedDescFs);
  typographyValue("eh-g", "--eh-g", resolvedGap);
  typographyValue(
    "eh-tm",
    "--eh-tm",
    resolvedTitleFsMobile !== resolvedTitleFs ? resolvedTitleFsMobile : undefined,
  );
  typographyValue(
    "eh-dm",
    "--eh-dm",
    resolvedDescFsMobile !== resolvedDescFs ? resolvedDescFsMobile : undefined,
  );
  const hasMobileTypography = "--eh-tm" in typographyVars || "--eh-dm" in typographyVars;

  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [items.length]);
  const configuredColumns = Math.round(asNumInRange(config.columns, 3, 1, 4)) as 1 | 2 | 3 | 4;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const columns = useContainerColumns(
    rootRef,
    configuredColumns,
    variant === "multi-card",
    items.length,
  );
  const visibleCount = variant === "multi-card" ? columns : 1;
  const stepCount = Math.max(1, items.length - (variant === "multi-card" ? visibleCount - 1 : 0));
  // Pauza autoplay pod kursorem (globalny default z możliwością nadpisania);
  // dotyczy tylko automatu - ręczna nawigacja działa zawsze.
  const [hovered, setHovered] = useState(false);
  // BRAMKA RUCHU (P3.5): automat startuje dopiero po pierwszej interakcji
  // albo w punkcie ciszy strony, więc pierwszy przeskok = otwarcie + PEŁNY
  // interwał. Hero strony głównej przeskakiwał ~4,5 s po montażu, w środku
  // śladu Lighthouse'a (Speed Index). `prefers-reduced-motion`: bez automatu
  // (czytane w efekcie, nie w renderze); ręczna nawigacja działa zawsze.
  const autoplayWanted = !preview && autoplay && items.length > 1;
  const motion = useMotionGate(autoplayWanted);
  useEffect(() => {
    if (!autoplayWanted || !motion || prefersReducedMotion()) return;
    if (pauseOnHover && hovered) return;
    const t = window.setInterval(
      () =>
        setIdx((i) => {
          const next = i + 1;
          // Bez pętli automat zatrzymuje się na ostatnim kroku; strzałki
          // i przeciąganie nadal zawijają (standardowe zachowanie sliderów).
          if (next >= stepCount) return loopSlides ? 0 : i;
          return next;
        }),
      intervalMs,
    );
    return () => window.clearInterval(t);
  }, [autoplayWanted, motion, intervalMs, stepCount, pauseOnHover, hovered, loopSlides]);

  const dragRef = useRef<{ startX: number; lastX: number; pointerId: number; active: boolean }>({
    startX: 0,
    lastX: 0,
    pointerId: -1,
    active: false,
  });
  // Element, który podąża za palcem: warstwa obrazów kadru albo tor kart.
  // Przesunięcie gestu NIE jest stanem Reacta - `setState` na każdym
  // `pointermove` przebudowywał całe drzewo wariantu (wszystkie slajdy i
  // karty, arkusz instancji) z częstotliwością wskaźnika. Ruch pisze wprost
  // w styl tego elementu; render zostaje na początku i końcu gestu.
  const dragLayerRef = useRef<HTMLDivElement | null>(null);
  const [, force] = useState(0);

  // Hooks nawigacji PRZED wczesnym returnem pustego slidera - React wymaga
  // identycznej kolejności hooków w kazdym renderze (rules-of-hooks).
  const router = useRouter({ warn: false });
  const { t } = useTranslation();

  if (items.length === 0) {
    return (
      <CanvasHint
        className="flex w-full items-center justify-center"
        style={{ aspectRatio: ratio.replace("/", " / "), borderRadius: rounded }}
      >
        {t("builder.canvasHint.sliderEmpty")}
      </CanvasHint>
    );
  }

  const safeIdx = Math.min(Math.max(0, idx), Math.max(0, stepCount - 1));
  const go = (delta: number) => setIdx((i) => (i + delta + stepCount) % stepCount);

  const aspectStyle: CSSProperties = {
    aspectRatio: ratio.replace("/", " / "),
    width: "100%",
    minHeight: 0,
  };
  const SWIPE_THRESHOLD = 48;
  // Render rysuje warstwę zawsze z gestem 0, a React dotyka DOM-u tylko przy
  // zmianie propsu - koniec gestu poniżej progu (albo anulowanie) nie zmienia
  // niczego w renderze, więc pozycję spoczynku przywraca `paintDrag(0)`.
  const paintDrag = (dx: number) => {
    const layer = dragLayerRef.current;
    if (!layer) return;
    layer.style.transform =
      variant === "multi-card" ? multiCardTrackTransform(safeIdx, dx) : dragLayerTransform(dx);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (preview || items.length < 2) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragRef.current = { startX: e.clientX, lastX: e.clientX, pointerId: e.pointerId, active: true };
    force((n) => n + 1);
    // NOTE: nie wolno tutaj setPointerCapture - gdyby drag-surface przechwyciła
    // pointer od razu, click trafiałby w kontener zamiast w <a> pod spodem
    // (multi-card / split / cinematic mają linki wewnątrz drag-surface).
    // Przechwycenie robimy dopiero po realnym ruchu w onPointerMove.
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    d.lastX = e.clientX;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 4) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    }
    paintDrag(dx);
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    const dx = d.lastX - d.startX;
    dragRef.current = { ...d, active: false };
    // Ten sam takt co render zdejmujący `is-dragging`: przeglądarka widzi
    // przesunięcie -> spoczynek (albo nowy slajd) z przywróconym przejściem.
    paintDrag(0);
    force((n) => n + 1);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    if (Math.abs(dx) >= SWIPE_THRESHOLD) go(dx < 0 ? 1 : -1);
  };

  // Build slide click navigation helper used across variants.
  // Client-side (TanStack Router) for internal links -> no full reload, keeps
  // header/menu mounted; window.open for external. Skipped in preview mode
  // AND when rendered inside the actual editing canvas so editing clicks don't
  // leave it. Public BuilderRenderer uses data-builder-renderer="true", so that
  // marker must never be treated as an editor-only signal.
  const navigateTo = (href?: string) => {
    if (!href || preview) return;
    if (
      rootRef.current?.closest(
        '[data-visual-canvas], [data-builder-renderer="widget-props-preview"]',
      )
    )
      return;
    if (href.startsWith("http://") || href.startsWith("https://")) {
      const client = toClientHref(href);
      if (client && router) {
        void router.navigate({ to: client } as never);
      } else {
        window.open(href, "_blank", "noopener,noreferrer");
      }
      return;
    }
    const client = toClientHref(href) ?? href;
    if (router) {
      void router.navigate({ to: client } as never);
    } else {
      window.location.assign(href);
    }
  };

  const nav = resolveNavStyle(config);
  const showExcerpt = asBool(config.showExcerpt, true);
  const showCover = asBool(config.showCover, true);
  const showTitle = asBool(config.showTitle, true);
  // Prezentacja autora: ten sam rezolwer, co w post-liście, liście z oceną i
  // metadanych wpisu. Slider miał wcześniej WŁASNĄ kopię tej reguły, więc
  // „schowaj samo zdjęcie" i domyślne 12/20 px żyły w dwóch miejscach naraz.
  // Slajd bez tytułu nie ma czego mierzyć - rozmiar z panelu już w HTML-u
  // z serwera (tryb „tytuł minus 2 px” działa tylko obok tytułu slajdu).
  const resolvedAuthor = resolveAuthorDisplay(config, lang);
  const author = showTitle ? resolvedAuthor : authorDisplayWithoutTitle(resolvedAuthor);
  const showAuthor = author.visible;
  const authorStyle: CSSProperties = { fontSize: `${author.nameSizePx}px`, lineHeight: 1.35 };

  const sharedProps = {
    // Patrz `RenderProps.lcp`: brak i "eager" = slajd 0 High bez znacznika, `false` = leniwie.
    firstSlidePriority: lcp !== false,
    firstSlideLcpCandidate: lcp === true,
    items,
    safeIdx,
    setIdx,
    go,
    lang,
    preview,
    titleStyle,
    subtitleStyle,
    rounded,
    ratio,
    aspectStyle,
    overlayOpacity,
    fallbackImages,
    markImageFailed,
    dragRef,
    dragLayerRef,
    onPointerDown,
    onPointerMove,
    endDrag,
    navigateTo,
    columns,
    imageSizes: sliderImageSizes(variant, configuredColumns, imageSlot),
    nav,
    showExcerpt,
    showAuthor,
    showTitle,
    author,
    authorStyle,
  };

  return (
    <div
      ref={rootRef}
      className={["w-full h-full min-h-0 eh-slider", ...typographyClasses].join(" ")}
      data-variant={variant}
      data-hide-cover={showCover ? undefined : "true"}
      data-show-title={showTitle ? "true" : "false"}
      data-author-display={author.mode}
      style={
        {
          "--eh-speed": `${speedMs}ms`,
          "--eh-columns": configuredColumns,
          ...typographyVars,
        } as CSSProperties
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Immutable React stylesheet resources: shared across slider instances,
          SSR streams and client navigation; React hoists them to <head>.
          Instance values live in the root style above, not in body CSS. */}
      <style href="nes-slider-shared-v1" precedence="builder">
        {SHARED_STYLES}
      </style>
      {hasMobileTypography && (
        <style href="nes-slider-m-v1" precedence="builder">
          {MOBILE_TYPOGRAPHY_STYLES}
        </style>
      )}
      {variant === "multi-card" && <MultiCardVariant {...sharedProps} />}
      {variant === "cinematic-overlay" && <CinematicOverlayVariant {...sharedProps} />}
      {variant === "split-feature" && <SplitFeatureVariant {...sharedProps} />}
      {variant === "minimal-strip" && <MinimalStripVariant {...sharedProps} />}
      {variant === "editorial-hero" && <EditorialHeroVariant {...sharedProps} />}
    </div>
  );
}

// ------------------------------------------------------------------
// Variant: Editorial Hero (existing - large image, centered text below)
// ------------------------------------------------------------------

type VariantProps = {
  /** Slajd/karta 0 eager + fetchpriority=high (kandydat LCP albo render poza builderem). */
  firstSlidePriority: boolean;
  /** Slajd/karta 0 niesie `data-lcp-candidate` (tylko kandydat wskazany przez właściciela). */
  firstSlideLcpCandidate: boolean;
  items: SliderItem[];
  safeIdx: number;
  setIdx: (n: number) => void;
  go: (d: number) => void;
  lang: "pl" | "en";
  preview: boolean;
  titleStyle: CSSProperties;
  subtitleStyle: CSSProperties;
  rounded: string;
  ratio: string;
  aspectStyle: CSSProperties;
  overlayOpacity: number;
  fallbackImages: string[];
  markImageFailed: (src: string) => void;
  dragRef: React.MutableRefObject<{
    startX: number;
    lastX: number;
    pointerId: number;
    active: boolean;
  }>;
  /** Element podążający za palcem (warstwa kadru albo tor kart) - gest pisze
   *  w jego styl z pominięciem Reacta, render daje mu pozycję spoczynku. */
  dragLayerRef: React.RefObject<HTMLDivElement | null>;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  endDrag: (e: React.PointerEvent<HTMLDivElement>) => void;
  navigateTo: (href?: string) => void;
  columns: 1 | 2 | 3 | 4;
  imageSizes: string;
  nav: NavStyleResolved;
  showExcerpt: boolean;
  showAuthor: boolean;
  showTitle: boolean;
  /** Rozstrzygnięta prezentacja autora - wspólna dla wszystkich wariantów. */
  author: AuthorDisplay;
  /** Styl wiersza metadanych (rozmiar czcionki autora). */
  authorStyle: CSSProperties;
};

function pickSlideStrings(it: SliderItem, lang: "pl" | "en") {
  // pickI18n = żądany język -> PL -> EN. Ten sam łańcuch dla tytułu, zajawki
  // i kategorii, więc slajd wypełniony tylko po angielsku nie znika w PL.
  const rawTitle = pickI18n(it, "title", lang);
  const rawSub = pickI18n(it, "subtitle", lang);
  const cat = pickI18n(it, "category", lang);
  return {
    title: truncate(rawTitle, TITLE_MAX),
    sub: truncate(rawSub, EXCERPT_MAX),
    cat,
    // Wartość zastępcza "" (nie domyślne "#"): brak bezpiecznego adresu ma
    // znaczyć brak odnośnika, a nie `<a href="#">` i przystanek fokusu.
    href: safeUrl(asStr(it.href), "") || undefined,
    catColor: asStr(it.categoryColor) || "#ef6c2e",
  };
}

/**
 * Profil autora slajdu: zakodowany slug (`profileHref`) i prefiks języka
 * treści (`localizedPath`) - te same pomocniki co reszta aplikacji, więc byline
 * na stronie EN nie prowadzi do profilu PL, a slug ze znakami specjalnymi nie
 * rozcina ścieżki. Własny `href` slajdu idzie osobno (`pickSlideStrings`) i
 * zostaje taki, jak go wpisał redaktor. Bez sluga - brak odnośnika.
 */
function authorProfilePath(slug: string | undefined, lang: "pl" | "en"): string | null {
  return slug ? localizedPath(profileHref({ slug, isAuthor: true }), lang) : null;
}

function EditorialHeroVariant(p: VariantProps) {
  const cur = p.items[p.safeIdx] ?? p.items[0];
  const { title, sub, cat, href, catColor } = pickSlideStrings(cur, p.lang);
  return (
    <>
      <div
        data-widget-media
        className={`relative w-full overflow-hidden bg-muted/40 eh-drag-surface ${p.dragRef.current.active ? "is-dragging" : ""} ${href ? "cursor-pointer" : ""}`}
        style={{ ...p.aspectStyle, borderRadius: p.rounded }}
        onPointerDown={p.onPointerDown}
        onPointerMove={p.onPointerMove}
        onPointerUp={p.endDrag}
        onPointerCancel={p.endDrag}
      >
        <div
          className="pointer-events-none absolute inset-0"
          ref={p.dragLayerRef}
          style={{
            transition: p.dragRef.current.active
              ? "none"
              : "transform 320ms cubic-bezier(.22,.61,.36,1)",
          }}
        >
          {p.items.map((it, i) => (
            <ResilientSliderImage
              key={i}
              src={safeImageUrl(it.image) || it.image}
              fallbackSrc={p.fallbackImages[i % Math.max(1, p.fallbackImages.length)]}
              placeholderSrc={SLIDER_IMAGE_PLACEHOLDER}
              active={i === p.safeIdx}
              priority={p.firstSlidePriority && i === 0}
              lcpCandidate={p.firstSlideLcpCandidate && i === 0}
              sizes={p.imageSizes}
              onBrokenSource={p.markImageFailed}
            />
          ))}
        </div>
        {href && (
          <AppLink
            href={href}
            aria-label={title}
            className="absolute inset-0 z-[1]"
            onClick={(e) => {
              const moved = Math.abs(p.dragRef.current.lastX - p.dragRef.current.startX) > 5;
              if (moved || p.preview || e.currentTarget.closest("[data-visual-canvas]")) {
                e.preventDefault();
              }
            }}
          />
        )}
        {p.items.length > 1 && (
          <NavArrows
            prevLabel={p.lang === "en" ? "Previous slide" : "Poprzedni slajd"}
            nextLabel={p.lang === "en" ? "Next slide" : "Następny slajd"}
            onPrev={() => p.go(-1)}
            onNext={() => p.go(1)}
            nav={p.nav}
          />
        )}
        {cat && (
          <div className="absolute left-1/2 -translate-x-1/2 -bottom-3 z-10">
            <span
              className="inline-block px-4 py-1.5 text-[11px] md:text-xs font-bold uppercase tracking-wider text-white shadow-md"
              style={{ background: catColor, borderRadius: 6 }}
            >
              {cat}
            </span>
          </div>
        )}
      </div>

      <div
        className="px-4 pt-8 pb-2 text-center"
        data-author-title-scope={p.showAuthor ? "" : undefined}
      >
        {p.showTitle &&
          (href ? (
            <AppLink href={href} className="inline-block w-full">
              <div className="eh-title-clamp">
                <h3
                  className="cms-post-title cms-post-title--delegated text-foreground"
                  style={p.titleStyle}
                >
                  <span className="cms-title-underline">{title || "\u00A0"}</span>
                </h3>
              </div>
            </AppLink>
          ) : (
            <div className="eh-title-clamp">
              <h3
                className="cms-post-title cms-post-title--delegated text-foreground"
                style={p.titleStyle}
              >
                <span className="cms-title-underline">{title || "\u00A0"}</span>
              </h3>
            </div>
          ))}
        {p.showExcerpt &&
          p.items.some((it) => Boolean(pickI18n(it, "subtitle", p.lang))) &&
          (href ? (
            <AppLink href={href} className="block">
              <p
                data-eh-gap
                className="cms-post-excerpt eh-clamp-2 mt-4 text-muted-foreground max-w-3xl mx-auto"
                style={p.subtitleStyle}
              >
                {sub || "\u00A0"}
              </p>
            </AppLink>
          ) : (
            <p
              data-eh-gap
              className="cms-post-excerpt eh-clamp-2 mt-4 text-muted-foreground max-w-3xl mx-auto"
              style={p.subtitleStyle}
            >
              {sub || "\u00A0"}
            </p>
          ))}
        {(p.items.some((it) => hasAuthorByline(it.author, p.author)) ||
          p.items.some((it) => Boolean(it.readTime))) && (
          <div
            className="mt-4 flex min-h-[20px] items-center justify-center gap-2 text-muted-foreground"
            style={p.authorStyle}
          >
            {hasAuthorByline(cur.author, p.author) && (
              <AuthorByline
                name={cur.author}
                avatarUrl={cur.authorAvatar}
                href={authorProfilePath(cur.authorSlug, p.lang)}
                display={p.author}
                tone="default"
                onClick={(e) => e.stopPropagation()}
              />
            )}
            {hasAuthorByline(cur.author, p.author) && cur.readTime && (
              <span className="opacity-50">|</span>
            )}
            {cur.readTime && (
              <span className="inline-flex items-center gap-1">⏱ {cur.readTime}</span>
            )}
          </div>
        )}
      </div>

      <DotsNav
        lang={p.lang}
        count={p.items.length}
        active={p.safeIdx}
        onSelect={p.setIdx}
        onPrev={() => p.go(-1)}
        onNext={() => p.go(1)}
      />
    </>
  );
}

// ------------------------------------------------------------------
// Variant: Multi-card carousel (3-up, 2-up on tablet, 1-up on mobile)
// ------------------------------------------------------------------

/** Kolumny karuzeli dla danej szerokości kontenera (null = jeszcze nie zmierzono). */
export function effectiveSliderColumns(
  configured: 1 | 2 | 3 | 4,
  width: number | null,
): 1 | 2 | 3 | 4 {
  if (width === null || width <= 0) return configured;
  if (width <= 640) return 1;
  if (width <= 1024) return configured > 2 ? 2 : configured;
  return configured;
}

function useContainerColumns(
  ref: React.RefObject<HTMLDivElement | null>,
  configured: 1 | 2 | 3 | 4,
  enabled: boolean,
  remeasureKey: number,
): 1 | 2 | 3 | 4 {
  // CSS container queries already size the cards before hydration. Only the
  // multi-card navigation needs a matching column count in JS. Store the
  // breakpoint, not every pixel of width, to avoid rerendering slide trees
  // while the container resizes within the same layout.
  const [columnLimit, setColumnLimit] = useState<1 | 2 | 3 | 4 | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    let measuredLimit: 1 | 2 | 3 | 4 | null = null;
    const measure = (width: number) => {
      const next = effectiveSliderColumns(4, width);
      if (next === measuredLimit) return;
      measuredLimit = next;
      setColumnLimit(next);
    };
    if (typeof ResizeObserver === "undefined") {
      measure(el.getBoundingClientRect().width);
      return;
    }
    const ro = new ResizeObserver(([entry]) => {
      if (entry) measure(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, enabled, remeasureKey]);
  return enabled ? (Math.min(configured, columnLimit ?? configured) as 1 | 2 | 3 | 4) : configured;
}

function MultiCardVariant(p: VariantProps) {
  // Card has its own ratio - use 4/3 visual ratio per slide image.
  const dragging = p.dragRef.current.active;
  const gapPx = MULTI_CARD_GAP_PX;
  // Szerokość karty (100% - (cols - 1) * gap) / cols siedzi w arkuszu wspólnym
  // pod `.eh-multi-card-item` (P2.6) - inline zostaje tylko przesunięcie toru,
  // w renderze zawsze w spoczynku; gest dopisuje się poza Reactem (`paintDrag`).
  const trackTransform = multiCardTrackTransform(p.safeIdx, 0);
  return (
    <div className="relative eh-multi-card">
      <div
        className={`overflow-hidden eh-drag-surface eh-multi-surface ${dragging ? "is-dragging" : ""}`}
        onPointerDown={p.onPointerDown}
        onPointerMove={p.onPointerMove}
        onPointerUp={p.endDrag}
        onPointerCancel={p.endDrag}
      >
        <div
          ref={p.dragLayerRef}
          className={`eh-track eh-multi-track ${dragging ? "is-dragging" : ""}`}
          style={{ transform: trackTransform, gap: `${gapPx}px` }}
        >
          {p.items.map((it, i) => {
            const { title, sub, cat, href, catColor } = pickSlideStrings(it, p.lang);
            return (
              <article
                key={i}
                className="eh-card eh-multi-card-item group"
                data-author-title-scope={p.showAuthor ? "" : undefined}
              >
                {(() => {
                  const media = (
                    <div
                      className={`relative overflow-hidden bg-muted eh-card-media ${href ? "cursor-pointer" : ""}`}
                      style={{ aspectRatio: "4 / 3", borderRadius: p.rounded }}
                      onClick={(e) => {
                        const d = p.dragRef.current;
                        if (Math.abs(d.lastX - d.startX) > 5) {
                          e.preventDefault();
                          e.stopPropagation();
                        }
                      }}
                    >
                      <ResilientSliderImage
                        src={safeImageUrl(it.image) || it.image}
                        fallbackSrc={p.fallbackImages[i % Math.max(1, p.fallbackImages.length)]}
                        placeholderSrc={SLIDER_IMAGE_PLACEHOLDER}
                        active
                        alwaysVisible
                        // Pierwsza karta jest obrazem LCP tego wariantu, gdy
                        // widget jest kandydatem strony (P1.4) - wtedy eager +
                        // high; w każdym innym miejscu strony leniwie.
                        priority={p.firstSlidePriority && i === 0}
                        lcpCandidate={p.firstSlideLcpCandidate && i === 0}
                        sizes={p.imageSizes}
                        onBrokenSource={p.markImageFailed}
                        className="eh-hover-zoom absolute inset-0 w-full h-full object-cover"
                      />

                      {cat && (
                        <span
                          className="absolute left-3 top-3 inline-block px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow"
                          style={{ background: catColor, borderRadius: 6 }}
                        >
                          {cat}
                        </span>
                      )}
                    </div>
                  );
                  return href ? (
                    <AppLink href={href} aria-label={title} className="block eh-card-media-link">
                      {media}
                    </AppLink>
                  ) : (
                    media
                  );
                })()}
                <div className="pt-3 pb-1 px-1 eh-card-content">
                  {p.showTitle &&
                    (href ? (
                      <AppLink href={href} className="block">
                        <h3
                          className="cms-post-title cms-post-title--delegated text-foreground line-clamp-2"
                          style={p.titleStyle}
                        >
                          <span className="cms-title-underline">{title || "\u00A0"}</span>
                        </h3>
                      </AppLink>
                    ) : (
                      <h3
                        className="cms-post-title cms-post-title--delegated text-foreground line-clamp-2"
                        style={p.titleStyle}
                      >
                        <span className="cms-title-underline">{title || "\u00A0"}</span>
                      </h3>
                    ))}
                  {p.showExcerpt &&
                    sub &&
                    (href ? (
                      <AppLink href={href} className="block">
                        <p
                          data-eh-gap
                          className="cms-post-excerpt eh-clamp-2 mt-1.5 text-muted-foreground"
                          style={p.subtitleStyle}
                        >
                          {sub}
                        </p>
                      </AppLink>
                    ) : (
                      <p
                        data-eh-gap
                        className="cms-post-excerpt eh-clamp-2 mt-1.5 text-muted-foreground"
                        style={p.subtitleStyle}
                      >
                        {sub}
                      </p>
                    ))}
                  {(hasAuthorByline(it.author, p.author) || it.readTime) && (
                    <div
                      className="mt-2 flex items-center gap-2 text-muted-foreground"
                      style={p.authorStyle}
                    >
                      {hasAuthorByline(it.author, p.author) && (
                        <AuthorByline
                          name={it.author}
                          avatarUrl={it.authorAvatar}
                          href={authorProfilePath(it.authorSlug, p.lang)}
                          display={p.author}
                          tone="default"
                          onClick={(e) => e.stopPropagation()}
                        />
                      )}
                      {hasAuthorByline(it.author, p.author) && it.readTime && (
                        <span className="opacity-50">·</span>
                      )}
                      {it.readTime && <span>⏱ {it.readTime}</span>}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
      <DotsNav
        lang={p.lang}
        count={Math.max(1, p.items.length - (p.columns - 1))}
        active={p.safeIdx}
        onSelect={p.setIdx}
        onPrev={() => p.go(-1)}
        onNext={() => p.go(1)}
      />
    </div>
  );
}

// ------------------------------------------------------------------
// Variant: Cinematic overlay (full-bleed image, gradient + text bottom-left)
// ------------------------------------------------------------------

function CinematicOverlayVariant(p: VariantProps) {
  const cur = p.items[p.safeIdx] ?? p.items[0];
  const { title, sub, cat, href, catColor } = pickSlideStrings(cur, p.lang);
  return (
    <>
      <div
        data-widget-media
        className={`relative w-full overflow-hidden bg-black eh-drag-surface ${p.dragRef.current.active ? "is-dragging" : ""} ${href ? "cursor-pointer" : ""}`}
        style={{ ...p.aspectStyle, borderRadius: p.rounded }}
        onPointerDown={p.onPointerDown}
        onPointerMove={p.onPointerMove}
        onPointerUp={p.endDrag}
        onPointerCancel={p.endDrag}
        onClick={(e) => {
          const d = p.dragRef.current;
          if (Math.abs(d.lastX - d.startX) > 5) return;
          const t = e.target as HTMLElement;
          if (t.closest(".eh-side-nav")) return;
          p.navigateTo(href);
        }}
      >
        <div
          className="absolute inset-0"
          ref={p.dragLayerRef}
          style={{
            transition: p.dragRef.current.active
              ? "none"
              : "transform 320ms cubic-bezier(.22,.61,.36,1)",
          }}
        >
          {p.items.map((it, i) => (
            <ResilientSliderImage
              key={i}
              src={safeImageUrl(it.image) || it.image}
              fallbackSrc={p.fallbackImages[i % Math.max(1, p.fallbackImages.length)]}
              placeholderSrc={SLIDER_IMAGE_PLACEHOLDER}
              active={i === p.safeIdx}
              priority={p.firstSlidePriority && i === 0}
              lcpCandidate={p.firstSlideLcpCandidate && i === 0}
              sizes={p.imageSizes}
              onBrokenSource={p.markImageFailed}
            />
          ))}
        </div>
        {/* Gradient */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `linear-gradient(180deg, rgba(0,0,0,${overlayTop(p.overlayOpacity)}) 0%, rgba(0,0,0,0) 35%, rgba(0,0,0,${overlayBottom(p.overlayOpacity)}) 100%)`,
          }}
        />
        {/* Text */}
        <div
          data-own-color=""
          className="absolute inset-x-0 bottom-0 p-5 md:p-8 lg:p-10 text-white"
        >
          {/* Tytuł tego wariantu nie ma klasy `text-*`: bez rozmiaru slidera
              bierze skalę H3 motywu (`h3` - szacunek bylinu w `styles.css`),
              z rozmiarem slidera - jego wartość (`--abl-title-fs` instancji). */}
          <div
            className="max-w-3xl"
            data-author-title-scope={
              p.showAuthor ? (p.titleStyle.fontSize === undefined ? "h3" : "") : undefined
            }
          >
            {cat && (
              <span
                className="inline-block mb-3 px-2.5 py-1 text-[10px] md:text-xs font-bold uppercase tracking-wider shadow"
                style={{ background: catColor, borderRadius: 6 }}
              >
                {cat}
              </span>
            )}
            {p.showTitle && (
              <h3
                className="cms-post-title cms-post-title--delegated drop-shadow"
                style={p.titleStyle}
              >
                <span className="cms-title-underline">{title || "\u00A0"}</span>
              </h3>
            )}
            {p.showExcerpt && sub && (
              <p
                data-eh-gap
                className="cms-post-excerpt eh-clamp-2 mt-3 text-white/85 max-w-2xl"
                style={p.subtitleStyle}
              >
                {sub}
              </p>
            )}
            {(hasAuthorByline(cur.author, p.author) || cur.readTime) && (
              <div className="mt-3 flex items-center gap-2 text-white/75" style={p.authorStyle}>
                {hasAuthorByline(cur.author, p.author) && (
                  <AuthorByline
                    name={cur.author}
                    avatarUrl={cur.authorAvatar}
                    href={authorProfilePath(cur.authorSlug, p.lang)}
                    display={p.author}
                    tone="onDark"
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
                {hasAuthorByline(cur.author, p.author) && cur.readTime && (
                  <span className="opacity-60">·</span>
                )}
                {cur.readTime && <span>⏱ {cur.readTime}</span>}
              </div>
            )}
          </div>
        </div>
        {p.items.length > 1 && (
          <NavArrows
            prevLabel={p.lang === "en" ? "Previous slide" : "Poprzedni slajd"}
            nextLabel={p.lang === "en" ? "Next slide" : "Następny slajd"}
            onPrev={() => p.go(-1)}
            onNext={() => p.go(1)}
            nav={p.nav}
          />
        )}
        {/* Dots inside */}
        {p.items.length > 1 && (
          <div className="absolute left-1/2 -translate-x-1/2 bottom-2 flex items-center gap-1">
            {p.items.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`${p.lang === "en" ? "Slide" : "Slajd"} ${i + 1}`}
                aria-current={i === p.safeIdx ? "true" : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  p.setIdx(i);
                }}
                className="group inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span
                  aria-hidden="true"
                  // Wskaźnik ujednolicony z DotsNav: krótkie przygaszone kreski
                  // i dłuższa aktywna; kolor biały, bo leży na obrazie.
                  className={`h-1 w-10 rounded-full bg-white transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none ${i === p.safeIdx ? "opacity-100 [transform:scaleX(1)]" : "opacity-35 [transform:scaleX(.4)] group-hover:opacity-60"}`}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function overlayTop(base: number) {
  return Math.min(0.6, base * 0.5);
}
function overlayBottom(base: number) {
  return Math.min(0.95, base + 0.4);
}

// ------------------------------------------------------------------
// Variant: Split Feature (image left, content right)
// ------------------------------------------------------------------

function SplitFeatureVariant(p: VariantProps) {
  const cur = p.items[p.safeIdx] ?? p.items[0];
  const { title, sub, cat, href, catColor } = pickSlideStrings(cur, p.lang);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 items-center">
      <div
        data-widget-media
        className={`relative w-full overflow-hidden bg-muted eh-drag-surface ${p.dragRef.current.active ? "is-dragging" : ""} ${href ? "cursor-pointer" : ""}`}
        style={{ ...p.aspectStyle, borderRadius: p.rounded }}
        onPointerDown={p.onPointerDown}
        onPointerMove={p.onPointerMove}
        onPointerUp={p.endDrag}
        onPointerCancel={p.endDrag}
        onClick={() => {
          const d = p.dragRef.current;
          if (Math.abs(d.lastX - d.startX) > 5) return;
          p.navigateTo(href);
        }}
      >
        <div
          className="absolute inset-0"
          ref={p.dragLayerRef}
          style={{
            transition: p.dragRef.current.active
              ? "none"
              : "transform 320ms cubic-bezier(.22,.61,.36,1)",
          }}
        >
          {p.items.map((it, i) => (
            <ResilientSliderImage
              key={i}
              src={safeImageUrl(it.image) || it.image}
              fallbackSrc={p.fallbackImages[i % Math.max(1, p.fallbackImages.length)]}
              placeholderSrc={SLIDER_IMAGE_PLACEHOLDER}
              active={i === p.safeIdx}
              priority={p.firstSlidePriority && i === 0}
              lcpCandidate={p.firstSlideLcpCandidate && i === 0}
              sizes={p.imageSizes}
              onBrokenSource={p.markImageFailed}
            />
          ))}
        </div>
        {p.items.length > 1 && (
          <NavArrows
            prevLabel={p.lang === "en" ? "Previous slide" : "Poprzedni slajd"}
            nextLabel={p.lang === "en" ? "Next slide" : "Następny slajd"}
            onPrev={() => p.go(-1)}
            onNext={() => p.go(1)}
            nav={p.nav}
          />
        )}
      </div>
      <div className="px-1 md:px-2" data-author-title-scope={p.showAuthor ? "" : undefined}>
        {cat && (
          <span
            className="inline-block mb-3 px-2.5 py-1 text-[10px] md:text-xs font-bold uppercase tracking-wider text-white shadow"
            style={{ background: catColor, borderRadius: 6 }}
          >
            {cat}
          </span>
        )}
        {p.showTitle &&
          (href ? (
            <AppLink href={href} className="block">
              <h3
                className="cms-post-title cms-post-title--delegated text-foreground"
                style={p.titleStyle}
              >
                <span className="cms-title-underline">{title || "\u00A0"}</span>
              </h3>
            </AppLink>
          ) : (
            <h3
              className="cms-post-title cms-post-title--delegated text-foreground"
              style={p.titleStyle}
            >
              <span className="cms-title-underline">{title || "\u00A0"}</span>
            </h3>
          ))}
        {p.showExcerpt &&
          sub &&
          (href ? (
            <AppLink href={href} className="block">
              <p
                data-eh-gap
                className="cms-post-excerpt eh-clamp-3 mt-3 text-muted-foreground"
                style={p.subtitleStyle}
              >
                {sub}
              </p>
            </AppLink>
          ) : (
            <p
              data-eh-gap
              className="cms-post-excerpt eh-clamp-3 mt-3 text-muted-foreground"
              style={p.subtitleStyle}
            >
              {sub}
            </p>
          ))}
        {(hasAuthorByline(cur.author, p.author) || cur.readTime) && (
          <div className="mt-3 flex items-center gap-2 text-muted-foreground" style={p.authorStyle}>
            {hasAuthorByline(cur.author, p.author) && (
              <AuthorByline
                name={cur.author}
                avatarUrl={cur.authorAvatar}
                href={authorProfilePath(cur.authorSlug, p.lang)}
                display={p.author}
                tone="default"
                onClick={(e) => e.stopPropagation()}
              />
            )}
            {hasAuthorByline(cur.author, p.author) && cur.readTime && (
              <span className="opacity-50">·</span>
            )}
            {cur.readTime && <span>⏱ {cur.readTime}</span>}
          </div>
        )}

        <DotsNav
          lang={p.lang}
          count={p.items.length}
          active={p.safeIdx}
          onSelect={p.setIdx}
          onPrev={() => p.go(-1)}
          onNext={() => p.go(1)}
          compact
        />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// Variant: Minimal + thumbnails strip
// ------------------------------------------------------------------

function MinimalStripVariant(p: VariantProps) {
  const cur = p.items[p.safeIdx] ?? p.items[0];
  const { title, sub, cat, href, catColor } = pickSlideStrings(cur, p.lang);
  return (
    <>
      <div
        data-widget-media
        className={`relative w-full overflow-hidden bg-muted eh-drag-surface ${p.dragRef.current.active ? "is-dragging" : ""} ${href ? "cursor-pointer" : ""}`}
        style={{ ...p.aspectStyle, borderRadius: p.rounded }}
        onPointerDown={p.onPointerDown}
        onPointerMove={p.onPointerMove}
        onPointerUp={p.endDrag}
        onPointerCancel={p.endDrag}
        onClick={(e) => {
          const d = p.dragRef.current;
          if (Math.abs(d.lastX - d.startX) > 5) return;
          const t = e.target as HTMLElement;
          if (t.closest(".eh-side-nav") || t.closest("[data-thumb-strip]")) return;
          p.navigateTo(href);
        }}
      >
        <div
          className="absolute inset-0"
          ref={p.dragLayerRef}
          style={{
            transition: p.dragRef.current.active
              ? "none"
              : "transform 320ms cubic-bezier(.22,.61,.36,1)",
          }}
        >
          {p.items.map((it, i) => (
            <ResilientSliderImage
              key={i}
              src={safeImageUrl(it.image) || it.image}
              fallbackSrc={p.fallbackImages[i % Math.max(1, p.fallbackImages.length)]}
              placeholderSrc={SLIDER_IMAGE_PLACEHOLDER}
              active={i === p.safeIdx}
              priority={p.firstSlidePriority && i === 0}
              lcpCandidate={p.firstSlideLcpCandidate && i === 0}
              sizes={p.imageSizes}
              onBrokenSource={p.markImageFailed}
            />
          ))}
        </div>
        {p.items.length > 1 && (
          <NavArrows
            prevLabel={p.lang === "en" ? "Previous slide" : "Poprzedni slajd"}
            nextLabel={p.lang === "en" ? "Next slide" : "Następny slajd"}
            onPrev={() => p.go(-1)}
            onNext={() => p.go(1)}
            nav={p.nav}
          />
        )}
        {/* Bottom caption strip */}
        <div
          data-own-color=""
          className="absolute inset-x-0 bottom-0 p-3 md:p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white"
          data-author-title-scope={p.showAuthor ? "" : undefined}
        >
          {cat && (
            <span
              className="inline-block mb-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
              style={{ background: catColor, borderRadius: 6 }}
            >
              {cat}
            </span>
          )}
          {p.showTitle && (
            <h3
              className="cms-post-title cms-post-title--delegated line-clamp-2"
              style={p.titleStyle}
            >
              <span className="cms-title-underline">{title || "\u00A0"}</span>
            </h3>
          )}
          {p.showExcerpt && sub && (
            <p
              data-eh-gap
              className="cms-post-excerpt mt-1 text-white/85 line-clamp-1"
              style={p.subtitleStyle}
            >
              {sub}
            </p>
          )}
          {/* Wiersz metadanych jak w pozostałych wariantach - inaczej „Pokaż
              autora” i rozmiary bylinu są tu martwymi ustawieniami panelu. */}
          {(hasAuthorByline(cur.author, p.author) || cur.readTime) && (
            <div className="mt-2 flex items-center gap-2 text-white/75" style={p.authorStyle}>
              {hasAuthorByline(cur.author, p.author) && (
                <AuthorByline
                  name={cur.author}
                  avatarUrl={cur.authorAvatar}
                  href={authorProfilePath(cur.authorSlug, p.lang)}
                  display={p.author}
                  tone="onDark"
                  onClick={(e) => e.stopPropagation()}
                />
              )}
              {hasAuthorByline(cur.author, p.author) && cur.readTime && (
                <span className="opacity-60">·</span>
              )}
              {cur.readTime && <span>⏱ {cur.readTime}</span>}
            </div>
          )}
        </div>
      </div>
      {/* Thumbnail strip */}
      {p.items.length > 1 && (
        <div
          data-thumb-strip
          className="mt-3 flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:bg-foreground/20 [&::-webkit-scrollbar-thumb]:rounded-full"
        >
          {p.items.map((it, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${p.lang === "en" ? "Slide" : "Slajd"} ${i + 1}`}
              aria-current={i === p.safeIdx ? "true" : undefined}
              onClick={() => p.setIdx(i)}
              className={`relative shrink-0 overflow-hidden transition-all ${i === p.safeIdx ? "ring-2 ring-foreground" : "ring-1 ring-border opacity-70 hover:opacity-100"}`}
              style={{ width: 96, aspectRatio: "4 / 3", borderRadius: 4 }}
            >
              {/* Miniatura maluje się w polu 96x72 - stały wariant 2x DPR ze
                  Storage zamiast DRUGIEGO pobrania pełnowymiarowego oryginału
                  (główny kadr slajdu używa innego, transformowanego URL-a,
                  więc cache HTTP tych pobrań nie skleja). Dla URL-i spoza
                  Supabase buildTransformedImageUrl dokleja tylko nieszkodliwe
                  parametry w/h. */}
              <img
                src={buildTransformedImageUrl(safeImageUrl(it.image) || it.image, {
                  width: 192,
                  height: 144,
                  resize: "cover",
                })}
                alt=""
                className="absolute inset-0 w-full h-full object-cover"
                loading="lazy"
                decoding="async"
                width={96}
                height={72}
              />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
