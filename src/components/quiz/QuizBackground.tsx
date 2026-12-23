// Tło strony /quiz - warianty light/dark reagujące na motyw PLATFORMY
// (klasa `.dark` na <html>).
//
// Optymalizacja ładowania:
//  - SSR renderuje tylko wariant LIGHT (odpowiada preloadowi w head()).
//  - Po hydracji odczytujemy realny motyw i zamieniamy warstwę na DARK
//    dopiero wtedy - dzięki temu użytkownik LIGHT nigdy nie pobiera DARK,
//    a DARK dociąga się jednym żądaniem tylko w razie potrzeby.
//  - Preload właściwego wariantu DARK dokłada inline-script w <head>
//    (patrz QUIZ_BG_PRELOAD_SCRIPT), więc dark-mode dostaje high-priority
//    hint jeszcze przed uruchomieniem Reacta.
//
// Delikatny parallax na scroll respektuje `prefers-reduced-motion`.

import { useEffect, useRef, useState } from "react";

import { url as lightMobileJpgUrl } from "@/assets/quiz/quiz-bg-light-mobile.jpg.asset.json";
import { url as lightDesktopJpgUrl } from "@/assets/quiz/quiz-bg-light-desktop.jpg.asset.json";
import { url as darkMobileJpgUrl } from "@/assets/quiz/quiz-bg-dark-mobile.jpg.asset.json";
import { url as darkDesktopJpgUrl } from "@/assets/quiz/quiz-bg-dark-desktop.jpg.asset.json";
import { url as lightMobileWebpUrl } from "@/assets/quiz/quiz-bg-light-mobile.webp.asset.json";
import { url as lightDesktopWebpUrl } from "@/assets/quiz/quiz-bg-light-desktop.webp.asset.json";
import { url as darkMobileWebpUrl } from "@/assets/quiz/quiz-bg-dark-mobile.webp.asset.json";
import { url as darkDesktopWebpUrl } from "@/assets/quiz/quiz-bg-dark-desktop.webp.asset.json";
import { url as lightMobileAvifUrl } from "@/assets/quiz/quiz-bg-light-mobile.avif.asset.json";
import { url as lightDesktopAvifUrl } from "@/assets/quiz/quiz-bg-light-desktop.avif.asset.json";
import { url as darkMobileAvifUrl } from "@/assets/quiz/quiz-bg-dark-mobile.avif.asset.json";
import { url as darkDesktopAvifUrl } from "@/assets/quiz/quiz-bg-dark-desktop.avif.asset.json";

// Z manifestów importujemy tylko `url` (import nazwany): cztery manifesty AVIF
// dzieli z tym leniwym chunkiem `quizBackgroundPreload.ts` z chunku wejściowego,
// a domyślny import tutaj zmuszał bundler do eksportu z wejścia całych
// obiektów (asset_id, project_id, r2_key, rozmiary, daty).
// Formaty w kolejności negocjacji: AVIF > WebP > JPG (fallback dla <img src>).
const BG = {
  light: {
    mobile: { avif: lightMobileAvifUrl, webp: lightMobileWebpUrl, jpg: lightMobileJpgUrl },
    desktop: { avif: lightDesktopAvifUrl, webp: lightDesktopWebpUrl, jpg: lightDesktopJpgUrl },
  },
  dark: {
    mobile: { avif: darkMobileAvifUrl, webp: darkMobileWebpUrl, jpg: darkMobileJpgUrl },
    desktop: { avif: darkDesktopAvifUrl, webp: darkDesktopWebpUrl, jpg: darkDesktopJpgUrl },
  },
} as const;

const CROWD_FACTOR = 0.18;
const OVERLAY_FACTOR = 0.08;
const OVERLAY_SHIFT = "translate3d(0, var(--quiz-parallax-overlay, 0px), 0)";

/** Mgiełka w kolorze tła, na której czyta się tekst: krycie na środku, w 35%, 65% i na brzegu. */
const veil = (center: number, inner: number, outer: number, edge: number): string => {
  const at = (opacity: number, stop: number) =>
    `color-mix(in oklab, var(--background) ${opacity}%, transparent) ${stop}%`;
  return `radial-gradient(ellipse at top, ${at(center, 0)}, ${at(inner, 35)}, ${at(outer, 65)}, ${at(edge, 100)})`;
};
const LIGHT_VEIL = veil(95, 75, 55, 72);
const DARK_VEIL = veil(96, 82, 68, 85);

type Mode = "light" | "dark";

function readMode(): Mode {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

type BgVariant = (typeof BG)["light"];

function BgPicture({ variant }: { variant: BgVariant }) {
  return (
    <picture
      className="absolute inset-0 -z-20 block transition-opacity duration-500 ease-out will-change-transform"
      style={{ transform: "translate3d(0, var(--quiz-parallax-crowd, 0px), 0)" }}
    >
      {/* AVIF - najlżejszy, najnowsze przeglądarki. Mobile+desktop breakpointy. */}
      <source type="image/avif" media="(max-width: 767px)" srcSet={variant.mobile.avif} />
      <source type="image/avif" media="(min-width: 768px)" srcSet={variant.desktop.avif} />
      {/* WebP - szeroka kompatybilność, mniejsze niż JPG. */}
      <source type="image/webp" media="(max-width: 767px)" srcSet={variant.mobile.webp} />
      <source type="image/webp" media="(min-width: 768px)" srcSet={variant.desktop.webp} />
      {/* JPG - fallback dla najstarszych klientów. */}
      <source media="(max-width: 767px)" srcSet={variant.mobile.jpg} />
      <source media="(min-width: 768px)" srcSet={variant.desktop.jpg} />
      <img
        src={variant.desktop.jpg}
        alt=""
        decoding="async"
        fetchPriority="high"
        className="h-full w-full object-cover object-bottom"
      />
    </picture>
  );
}

export function QuizBackground() {
  const rootRef = useRef<HTMLDivElement>(null);
  // Zawsze startuj "light" po stronie klienta i serwera - zgodnie z ThemeProvider,
  // który świadomie unika mismatchu i przełącza motyw dopiero w efekcie.
  const [mode, setMode] = useState<Mode>("light");

  // Śledź realny motyw po hydracji + reaguj na przełącznik motywu.
  useEffect(() => {
    setMode(readMode());
    const html = document.documentElement;
    const observer = new MutationObserver(() => setMode(readMode()));
    observer.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  // Parallax
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mql.matches) return;

    let rafId = 0;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = window.scrollY || window.pageYOffset || 0;
      root.style.setProperty("--quiz-parallax-crowd", `${y * CROWD_FACTOR}px`);
      root.style.setProperty("--quiz-parallax-overlay", `${y * OVERLAY_FACTOR}px`);
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      rafId = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const isDark = mode === "dark";

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0" aria-hidden="true">
      {/* Warstwa aktywnego motywu - druga wariacja nigdy nie trafia do DOM,
          więc opposite-theme nie generuje żadnych żądań sieciowych. */}
      {isDark ? <BgPicture variant={BG.dark} /> : <BgPicture variant={BG.light} />}

      {/* Overlay LIGHT */}
      <div
        className="absolute inset-0 -z-10 transition-opacity duration-500 ease-out dark:opacity-0 will-change-transform"
        style={{ backgroundImage: LIGHT_VEIL, transform: OVERLAY_SHIFT }}
      />
      {/* Overlay DARK */}
      <div
        className="absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 ease-out dark:opacity-100 will-change-transform"
        style={{ backgroundImage: DARK_VEIL, transform: OVERLAY_SHIFT }}
      />
    </div>
  );
}

// Stałe preloadu dla `head()` trasy mieszkają w `quizBackgroundPreload.ts`
// (shell trasy nie może ciągnąć komponentu i dwunastu manifestów obrazów do
// chunku wejściowego). Re-eksport trzyma dotychczasowe API tego modułu.
export { QUIZ_BG_PRELOAD_LINKS, QUIZ_BG_PRELOAD_SCRIPT } from "./quizBackgroundPreload";
