import { useState, type ImgHTMLAttributes, type CSSProperties } from "react";
import {
  buildTransformedImageUrl,
  buildImageSrcSet,
  renderedMediaUrl,
  RESPONSIVE_WIDTHS,
} from "@/lib/cropSizes";
import type { IntrinsicSize } from "@/lib/media/intrinsicSize";
import { replayImageError } from "@/lib/media/replayImageError";

export type HoverEffect = "none" | "zoom" | "fade" | "slide";

type OptimizedImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "loading" | "decoding"> & {
  src: string;
  alt: string;
  /**
   * `width` + `height` WYMUSZAJĄ proporcję układu: oprócz atrybutów dają
   * inline `aspect-ratio` na obrazie, zaślepce błędu i opakowaniu efektu hover.
   */
  width?: number;
  height?: number;
  /**
   * Naturalny rozmiar PLIKU: wyłącznie atrybuty `width`/`height`, bez żadnego
   * CSS. Przeglądarka rezerwuje z nich pole przed pobraniem (`aspect-ratio:
   * auto W / H`), a po pobraniu wygrywa realna proporcja pliku, więc wartość
   * nieaktualna nie zniekształca obrazu trwale i nie nadpisuje klas proporcji
   * (np. `aspect-square`). Jawne `width`/`height` mają pierwszeństwo.
   */
  intrinsicSize?: IntrinsicSize | null;
  priority?: boolean;
  aspectRatio?: number;
  fadeIn?: boolean;
  /** Optional hover effect (wraps img in overflow-hidden container). */
  hoverEffect?: HoverEffect;
  /** Optional crop preset - applies Supabase image transform. */
  crop?: { width: number; height: number; resize?: "cover" | "contain" | "fill" };
  /**
   * Opt into a responsive srcSet of width-scaled variants (Supabase storage
   * images only). Mutually exclusive with `crop`. Pair with `sizes` to tell the
   * browser how wide the image renders so it can pick the smallest sufficient
   * candidate - a real bandwidth/LCP win on cards and covers.
   */
  responsive?: boolean;
  responsiveWidths?: readonly number[];
  sizes?: string;
  /** Auto sizes require a reserved image box. Natural-ratio images need
   * explicit sizes so size containment does not replace their intrinsic ratio. */
  autoSizes?: boolean;
  quality?: number;
};

/**
 * Atom: <OptimizedImage>
 * - Native lazy loading + async decoding (below-the-fold by default).
 * - `priority` opts into eager + high fetch priority for LCP candidates.
 * - Reserves layout via `aspectRatio` to prevent CLS.
 * - Subtle fade-in on load to avoid layout pop.
 * - Optional `hoverEffect` ("zoom" | "fade" | "slide") wraps the img.
 * - Optional `crop` applies Supabase storage image transform.
 */
export function OptimizedImage({
  src,
  alt,
  width,
  height,
  intrinsicSize,
  priority = false,
  aspectRatio,
  fadeIn = true,
  hoverEffect = "none",
  crop,
  responsive = false,
  responsiveWidths = RESPONSIVE_WIDTHS,
  sizes,
  autoSizes = true,
  quality,
  className,
  style,
  onLoad,
  onError,
  ...rest
}: OptimizedImageProps) {
  const [errored, setErrored] = useState(false);

  const ratio = aspectRatio ?? (width && height ? width / height : undefined);

  // Responsive srcSet only when opted-in, no fixed crop, and the source is a
  // transformable storage URL (else "" -> we omit srcSet, no broken candidates).
  const srcSet = !crop && responsive ? buildImageSrcSet(src, responsiveWidths, quality) : "";
  // `src` względny tylko obok względnego `srcSet` domyślnej drabiny (P3.2a/P4.2):
  // bez `srcSet` kluczem preloadu jest `src`, a trasy preloadują go absolutnie.
  const finalSrc = crop
    ? buildTransformedImageUrl(src, crop)
    : srcSet && responsiveWidths === RESPONSIVE_WIDTHS
      ? renderedMediaUrl(src)
      : src;

  const computedStyle: CSSProperties = {
    ...(ratio ? { aspectRatio: String(ratio) } : null),
    ...style,
  };

  // Gentle entrance fade via a pure-CSS class (see styles.css `.oi-fade-in`),
  // NOT a React `opacity: loaded ? 1 : 0` flag. The image is visible the moment
  // the browser paints it and never waits for hydration - on a hard refresh
  // images appear progressively as they decode instead of flashing in all at
  // once after the JS bundle runs. Priority (LCP) images skip the fade so their
  // first paint is instant.
  const fadeClass = fadeIn && !priority ? "oi-fade-in" : "";
  const hoverClass = hoverEffect === "none" ? "" : "oi-img";
  const imgClassName = [className, hoverClass, fadeClass].filter(Boolean).join(" ") || undefined;

  if (errored || !finalSrc) {
    // Obraz dekoracyjny (`alt=""` albo jawne `aria-hidden`) zostaje dekoracją
    // także po błędzie. Wcześniej zaślepka zawsze była `role="img"` z pustą
    // etykietą: ukryty pas okładki klubu stawał się po 404 nienazwanym
    // obrazem w drzewie dostępności (axe: role-img-alt).
    const decorative = alt === "" || rest["aria-hidden"] === true || rest["aria-hidden"] === "true";
    return (
      <span
        {...(decorative ? { "aria-hidden": true } : { "aria-label": alt, role: "img" })}
        className={`inline-flex items-center justify-center bg-muted/40 text-muted-foreground ${className ?? ""}`}
        style={{ ...(ratio ? { aspectRatio: String(ratio) } : null), ...style }}
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      </span>
    );
  }

  const imgEl = (
    <img
      {...rest}
      ref={replayImageError}
      src={finalSrc}
      srcSet={srcSet || undefined}
      // `sizes` bez `srcset` nic nie robi (P3.2a) - same bajty w HTML-u.
      sizes={srcSet ? `${!priority && autoSizes ? "auto, " : ""}${sizes ?? "100vw"}` : undefined}
      alt={alt}
      width={width ?? intrinsicSize?.width}
      height={height ?? intrinsicSize?.height}
      loading={priority ? "eager" : "lazy"}
      // async także dla priority: sync potrafi blokować główny wątek na czas
      // dekodowania hero-coveru; eager + fetchPriority=high w pełni ustawiają
      // priorytet sieciowy, a async pozwala malować resztę strony równolegle.
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
      className={imgClassName}
      style={computedStyle}
      onLoad={onLoad}
      onError={(event) => {
        const beforeFallback = event.currentTarget.currentSrc || event.currentTarget.src;
        onError?.(event);
        const afterFallback = event.currentTarget.currentSrc || event.currentTarget.src;
        if (afterFallback && afterFallback !== beforeFallback) return;
        if (typeof console !== "undefined") {
          console.warn("[OptimizedImage] failed to load", finalSrc);
        }
        setErrored(true);
      }}
    />
  );

  if (hoverEffect === "none") return imgEl;

  // Hover effects need a containing element. CSS in styles.css ships defaults;
  // here we set inline class hooks the consumer's CSS layer can target.
  return (
    <span
      className={`oi-wrap oi-hover-${hoverEffect} block overflow-hidden`}
      style={ratio ? { aspectRatio: String(ratio) } : undefined}
    >
      {imgEl}
    </span>
  );
}
