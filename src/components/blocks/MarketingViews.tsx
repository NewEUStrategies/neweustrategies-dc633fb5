// Publiczne renderery dla Phase 4 batch 11 (sekcje marketingowe).

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { Json } from "@/lib/blocks/types";
import { linkHref } from "@/lib/content/linkAddress";
import { AppLink } from "@/components/atoms/AppLink";
import { DeferredFrame } from "@/components/atoms/DeferredFrame";
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { useMotionGate } from "@/lib/performance/motionGate";
import { safeImageUrl } from "@/lib/sanitize";
import { CAROUSEL_INTERVAL_RANGE, clampAnimationMs } from "@/lib/blocks/animationRanges";
import { MapPin, Pause, Play } from "lucide-react";
import { BlockSliderArrow } from "./BlockSliderArrow";
import "@/lib/i18n-public";

/** Język treści bloku - napisy interfejsu i ARIA idą w nim, nie w języku panelu. */
type Lang = "pl" | "en";

// ===== Hero =====

type HeroAlign = "left" | "center";
type HeroHeight = "sm" | "md" | "lg" | "screen";

const HERO_HEIGHT_CLS: Record<HeroHeight, string> = {
  sm: "min-h-[320px]",
  md: "min-h-[480px] md:min-h-[560px]",
  lg: "min-h-[600px] md:min-h-[720px]",
  screen: "min-h-[80vh] md:min-h-[90vh]",
};

interface HeroProps {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  bgImage?: string;
  ctaLabel?: string;
  ctaHref?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  align?: HeroAlign;
  height?: HeroHeight;
  overlay?: number;
  cls?: string;
}

export function HeroView({
  eyebrow,
  title,
  subtitle,
  bgImage,
  ctaLabel,
  ctaHref,
  secondaryLabel,
  secondaryHref,
  align = "center",
  height = "md",
  overlay = 40,
  cls,
}: HeroProps) {
  // Schemat ograniczony przez safeImageUrl, a wartość cytowana (jak `cover`
  // w rendererze) - z cudzysłowem zakodowanym, żeby `");position:fixed` nie
  // stał się drugą deklaracją stylu w HTML z serwera.
  const bg = safeImageUrl(bgImage).replace(/["\\\n\r]/g, encodeURIComponent);
  if (![bg, eyebrow, title, subtitle, ctaLabel, secondaryLabel].some(Boolean)) return null;
  const isCenter = align === "center";
  const ov = Math.max(0, Math.min(90, overlay));
  return (
    <section
      className={[
        // `flex`: warstwa treści ma wysokość całej sekcji także wtedy, gdy ta
        // wynika z `min-height` - procent wysokości się do niej nie liczy.
        "relative flex overflow-hidden rounded-2xl",
        HERO_HEIGHT_CLS[height],
        bg ? "bg-cover bg-center" : "bg-gradient-to-br from-primary/15 via-background to-muted",
        cls ?? "",
      ].join(" ")}
      style={bg ? { backgroundImage: `url("${bg}")` } : undefined}
    >
      {bg ? (
        <div className="absolute inset-0 bg-black" style={{ opacity: ov / 100 }} aria-hidden />
      ) : null}
      <div
        className={[
          "relative w-full p-6 md:p-12 flex flex-col justify-center",
          isCenter ? "items-center text-center" : "items-start text-left",
        ].join(" ")}
      >
        <div className={`max-w-3xl ${isCenter ? "mx-auto" : ""} space-y-4`}>
          {eyebrow ? (
            <div
              className={[
                "inline-block px-3 py-1 rounded-[6px] text-xs font-semibold uppercase tracking-wide",
                bg ? "bg-white/10 text-white backdrop-blur" : "bg-primary/10 text-primary",
              ].join(" ")}
            >
              {eyebrow}
            </div>
          ) : null}
          {/* H2: H1 strony to tytuł wpisu. */}
          {title ? (
            <h2
              className={[
                "font-serif text-3xl md:text-5xl lg:text-6xl font-bold leading-tight",
                bg ? "text-white" : "text-foreground",
              ].join(" ")}
            >
              {title}
            </h2>
          ) : null}
          {subtitle ? (
            <p
              className={[
                "text-base md:text-lg leading-relaxed whitespace-pre-line",
                bg ? "text-white/90" : "text-muted-foreground",
              ].join(" ")}
            >
              {subtitle}
            </p>
          ) : null}
          {ctaLabel || secondaryLabel ? (
            <div className={`flex flex-wrap gap-3 ${isCenter ? "justify-center" : ""} pt-2`}>
              {ctaLabel && ctaHref ? (
                <AppLink
                  href={ctaHref}
                  className="border border-transparent inline-flex items-center justify-center px-5 py-3 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
                >
                  {ctaLabel}
                </AppLink>
              ) : null}
              {secondaryLabel && secondaryHref ? (
                <AppLink
                  href={secondaryHref}
                  className={[
                    "cms-button inline-flex items-center justify-center px-5 py-3 rounded-lg border text-sm font-semibold transition-colors",
                    bg
                      ? "border-white/30 text-white hover:bg-white/10"
                      : "border-border text-foreground hover:bg-muted",
                  ].join(" ")}
                >
                  {secondaryLabel}
                </AppLink>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

// ===== CTA Section =====

type CtaVariant = "primary" | "muted" | "gradient" | "outline";

const CTA_CONTAINER: Record<CtaVariant, string> = {
  primary: "bg-brand text-brand-foreground",
  muted: "bg-muted text-foreground",
  gradient: "bg-brand text-brand-foreground",
  outline: "border-2 border-primary text-foreground",
};

/** Jaśnieje (w ciemnym motywie ciemnieje) ku tłu strony; ciemny napis pozostaje czytelny. */
const CTA_GRADIENT: CSSProperties = {
  backgroundImage:
    "linear-gradient(to bottom right, transparent, color-mix(in oklab, var(--background) 30%, transparent))",
};

const CTA_BUTTON: Record<CtaVariant, string> = {
  primary: "bg-white text-brand-foreground hover:bg-white/90",
  muted: "bg-primary text-primary-foreground hover:bg-primary/90",
  gradient: "bg-white text-brand-foreground hover:bg-white/90",
  outline: "bg-primary text-primary-foreground hover:bg-primary/90",
};

interface CtaSectionProps {
  title?: string;
  description?: string;
  ctaLabel?: string;
  ctaHref?: string;
  variant?: CtaVariant;
  cls?: string;
}

export function CtaSectionView({
  title,
  description,
  ctaLabel,
  ctaHref,
  variant = "primary",
  cls,
}: CtaSectionProps) {
  const hasButton = ctaLabel && ctaHref;
  if (!title && !description && !hasButton) return null;
  return (
    <section
      className={[
        "rounded-2xl p-8 md:p-12 text-center flex flex-col items-center gap-4",
        CTA_CONTAINER[variant],
        cls ?? "",
      ].join(" ")}
      style={variant === "gradient" ? CTA_GRADIENT : undefined}
      data-own-color={variant === "primary" || variant === "gradient" ? "" : undefined}
    >
      {title ? <h2 className="font-serif text-2xl md:text-3xl font-bold">{title}</h2> : null}
      {description ? (
        <p className="max-w-2xl text-sm md:text-base opacity-90 whitespace-pre-line">
          {description}
        </p>
      ) : null}
      {hasButton ? (
        <AppLink
          href={ctaHref}
          className={[
            "cms-button mt-2 inline-flex items-center justify-center px-6 py-3 rounded-lg text-sm font-semibold transition-colors",
            CTA_BUTTON[variant],
          ].join(" ")}
        >
          {ctaLabel}
        </AppLink>
      ) : null}
    </section>
  );
}

// ===== Image Carousel =====

interface SlideLite {
  url: string;
  alt: string;
  caption: string;
  href: string;
}

const ASPECT_CLS: Record<string, string> = {
  "16:9": "aspect-[16/9]",
  "4:3": "aspect-[4/3]",
  "1:1": "aspect-square",
  "21:9": "aspect-[21/9]",
};

/**
 * Podpis na zdjęciu karuzeli. Długi zostawia boki strzałkom i na telefonie maleje. Na zdjęciu
 * węższym niż 16rem strzałki zabierałyby mu dwie trzecie miejsca, więc zostają same kropki.
 */
const CAROUSEL_CSS = `[data-image-carousel]{container-type:inline-size}
@container (max-width:32rem){
[data-caption=long]{padding-inline:3.5rem;padding-top:.5rem;font-size:min(max(.75rem,3vw),var(--tt-fs-sm,.875rem))!important}}
@container (max-width:16rem){
[data-image-carousel] .eh-slider-arrow{display:none}
[data-caption]{padding-inline:.75rem;padding-top:.5rem;font-size:.75rem!important}}`;

/** Pole slajdu jako tekst: napis albo liczba; obiekt z importu to brak wartości. */
function slideText(v: Json | undefined): string {
  if (typeof v === "string") return v;
  return typeof v === "number" && Number.isFinite(v) ? String(v) : "";
}

interface CarouselProps {
  items?: Json[];
  autoplay?: boolean;
  interval?: number;
  aspect?: string;
  lang?: Lang;
  cls?: string;
}

export function ImageCarouselView({
  items,
  autoplay,
  interval = CAROUSEL_INTERVAL_RANGE.fallback,
  aspect = "16:9",
  lang = "pl",
  cls,
}: CarouselProps) {
  const { t } = useTranslation();
  const parsed: SlideLite[] = useMemo(() => {
    if (!Array.isArray(items)) return [];
    return items
      .map((i) => {
        const o = (i && typeof i === "object" && !Array.isArray(i) ? i : {}) as Record<
          string,
          Json
        >;
        return {
          url: slideText(o.url),
          alt: slideText(o.alt),
          caption: slideText(o.caption),
          href: linkHref(o.href),
        };
      })
      .filter((s) => s.url.length > 0);
  }, [items]);
  const [rawIdx, setIdx] = useState(0);
  // Zatrzymanie przyciskiem trwa, a mysz i fokus wstrzymują tylko na chwilę.
  const [stopped, setStopped] = useState(false);
  const [held, setHeld] = useState(false);
  const total = parsed.length;
  // Lista skrócona w podglądzie na żywo nie może zostawić indeksu poza nią.
  const idx = total > 0 ? rawIdx % total : 0;

  const go = useCallback(
    (d: number) => {
      if (total === 0) return;
      setIdx((cur) => (cur + d + total) % total);
    },
    [total],
  );

  // Zakres pola edytora (1,5-20 s) obowiązuje też dane z importu i API.
  // Domykanie tylko od dołu przepuszczało interwał ponad 2^31-1 ms, który
  // przeglądarka odpala NATYCHMIAST (karuzela skakała w pętli), oraz `NaN`.
  const intervalMs = clampAnimationMs(interval, CAROUSEL_INTERVAL_RANGE);

  // Dopiero podpis dłuższy niż wiersz telefonu sięga strzałek w połowie zdjęcia.
  const longCaption = total > 1 && parsed.some((s) => s.caption.length > 30);

  // Bramka ruchu (P3.5): automat rusza dopiero po pierwszej interakcji albo w
  // punkcie ciszy strony - pierwszy przeskok = otwarcie + pełny interwał.
  const automatic = Boolean(autoplay) && total > 1;
  const motion = useMotionGate(automatic);
  const running = automatic && motion && !stopped && !held;
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setIdx((cur) => (cur + 1) % total), intervalMs);
    return () => window.clearInterval(t);
  }, [running, intervalMs, total]);

  if (total === 0) return null;
  const aspectCls = ASPECT_CLS[aspect] ?? ASPECT_CLS["16:9"];

  return (
    <div
      data-image-carousel=""
      className={`eh-block-slider relative overflow-hidden rounded-2xl ${cls ?? ""}`}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      role="region"
      aria-roledescription={t("blocksUi.carouselRole", { lng: lang })}
    >
      <WidgetStyleSheet name="nes-image-carousel" css={CAROUSEL_CSS} />
      <div className={`relative w-full ${aspectCls} bg-muted`}>
        {parsed.map((s, i) => {
          const visible = i === idx;
          const inner = (
            <>
              <img
                src={s.url}
                alt={s.alt}
                loading={i === 0 ? "eager" : "lazy"}
                className="w-full h-full object-cover"
              />
              {s.caption ? (
                <div
                  data-caption={longCaption ? "long" : ""}
                  className={`absolute inset-x-0 bottom-0 flex max-h-full flex-col bg-gradient-to-t from-black/70 to-transparent p-4 text-sm text-white ${total > 1 ? "pb-6" : ""}`}
                >
                  <div className="overflow-y-auto">{s.caption}</div>
                </div>
              ) : null}
            </>
          );
          return (
            <div
              key={i}
              // `inert`: link niewidocznego slajdu nie przyjmuje fokusu.
              inert={!visible}
              className={[
                "absolute inset-0 transition-opacity duration-500",
                visible ? "opacity-100" : "opacity-0 pointer-events-none",
              ].join(" ")}
            >
              {s.href ? (
                <AppLink href={s.href} className="block w-full h-full">
                  {inner}
                </AppLink>
              ) : (
                inner
              )}
            </div>
          );
        })}
      </div>
      {total > 1 ? (
        <>
          {/* Wspólny kąt i geometria sliderów; strzałka leży na ZDJĘCIU, więc
              powierzchnia „media" (jasny kąt na półprzezroczystej czerni). */}
          <BlockSliderArrow
            side="left"
            surface="media"
            label={t("blocksUi.carouselPrevious", { lng: lang })}
            onClick={() => go(-1)}
            className="absolute left-3 top-1/2 -translate-y-1/2"
          />
          <BlockSliderArrow
            side="right"
            surface="media"
            label={t("blocksUi.carouselNext", { lng: lang })}
            onClick={() => go(1)}
            className="absolute right-3 top-1/2 -translate-y-1/2"
          />
          {/* Kropka ma 6 px, ale pole dotyku 24 px (WCAG 2.5.8). `w-6`, bo `min-width` zeruje
              na telefonie arkusz artykułu i kropki zlewały się ze sobą. */}
          <div className="absolute bottom-1 left-1/2 flex max-w-full -translate-x-1/2 items-center">
            {parsed.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIdx(i)}
                aria-label={t("blocksUi.carouselSlide", { lng: lang, n: i + 1 })}
                aria-current={i === idx}
                className="group/dot flex h-6 w-6 items-center justify-center"
              >
                <span
                  className={[
                    "h-1.5 rounded-full transition-all",
                    i === idx ? "w-6 bg-white" : "w-1.5 bg-white/50 group-hover/dot:bg-white/80",
                  ].join(" ")}
                />
              </button>
            ))}
          </div>
          {automatic ? (
            <button
              type="button"
              onClick={() => setStopped((now) => !now)}
              aria-label={t(stopped ? "blocksUi.carouselPlay" : "blocksUi.carouselPause", {
                lng: lang,
              })}
              className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-[6px] bg-black/40 text-white hover:bg-black/60"
            >
              {stopped ? (
                <Play className="h-4 w-4" aria-hidden />
              ) : (
                <Pause className="h-4 w-4" aria-hidden />
              )}
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

// ===== Map (OpenStreetMap iframe, no API key) =====

interface MapProps {
  lat?: number;
  lng?: number;
  zoom?: number;
  height?: number;
  label?: string;
  lang?: Lang;
  cls?: string;
}

export function MapView({
  lat = 52.2297,
  lng = 21.0122,
  zoom = 13,
  height = 360,
  label,
  lang = "pl",
  cls,
}: MapProps) {
  const { t } = useTranslation();
  // OSM "export" embed - safe, no API key. bbox = ~0.01 degrees around point per zoom level.
  const span = Math.max(0.0008, 0.5 / Math.pow(1.6, Math.max(1, Math.min(18, zoom)) - 1));
  const bbox = `${(lng - span).toFixed(5)},${(lat - span).toFixed(5)},${(lng + span).toFixed(5)},${(lat + span).toFixed(5)}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`;
  const linkHref = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=${zoom}/${lat}/${lng}`;
  return (
    <figure className={`rounded-2xl overflow-hidden border border-border bg-card ${cls ?? ""}`}>
      {/* Deferred mount: the OSM subframe boots its own document + JS, so it
          only mounts when the reader scrolls near. The wrapper reserves the
          exact final height - zero layout shift. */}
      <DeferredFrame
        title={label || t("blocksUi.mapTitle", { lng: lang })}
        src={src}
        referrerPolicy="no-referrer-when-downgrade"
        style={{ height: `${Math.max(160, Math.min(800, height))}px` }}
        placeholder={<MapPin className="h-6 w-6" aria-hidden />}
      />
      <figcaption className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5" aria-hidden />
          {label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`}
        </span>
        <a
          href={linkHref}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          {t("blocksUi.mapOpen", { lng: lang })}
        </a>
      </figcaption>
    </figure>
  );
}
