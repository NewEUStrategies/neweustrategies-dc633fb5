// Animated heading widget - separate from the regular "heading" widget.
// Two modes:
//  • highlight: a single emphasized phrase with an SVG shape drawn over/under
//    it (underline, circle, curly, zigzag, diagonal, strike, x, double, …).
//  • rotate: cycles through a list of words in the highlighted spot.
// Colors are split into two: `color` (static text - non-animated) and
// `accentColor` (animated text + the shape stroke - duo tone).
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useHydrated } from "@tanstack/react-router";
import { hardenStyleCss } from "@/lib/sanitize";
import { prefersReducedMotion } from "@/lib/a11y/reducedMotion";
import { useMotionGate } from "@/lib/performance/motionGate";
import { asOneOf } from "@/lib/content-model/contentValue";

export type AnimatedHeadingMode = "highlight" | "rotate" | "hover-underline" | "hover-allsides";

export type AnimatedHeadingShape =
  | "none"
  | "underline"
  | "double-underline"
  | "squiggle"
  | "scribble"
  | "curly"
  | "zigzag"
  | "circle"
  | "diagonal"
  | "strike"
  | "x"
  | "double-strike"
  | "framed"
  | "hover-line-1"
  | "hover-line-2"
  | "hover-line-3"
  | "hover-line-4"
  | "hover-line-5"
  | "hover-line-6"
  | "hover-line-7"
  | "hover-line-8"
  | "hover-allsides-1"
  | "hover-allsides-2"
  | "hover-allsides-3"
  | "hover-allsides-4"
  | "hover-allsides-5"
  | "hover-allsides-6"
  | "hover-allsides-7"
  | "hover-allsides-8";

export const ANIMATED_SHAPES: { value: AnimatedHeadingShape; label: string }[] = [
  { value: "none", label: "Brak" },
  { value: "underline", label: "Podkreślenie" },
  { value: "double-underline", label: "Podwójne podkreślenie" },
  { value: "squiggle", label: "Squiggle (hero)" },
  { value: "scribble", label: "Odręczne podkreślenie" },
  { value: "curly", label: "Falisty" },
  { value: "zigzag", label: "Zygzak" },
  { value: "circle", label: "Okrąg" },
  { value: "diagonal", label: "Ukośny" },
  { value: "strike", label: "Przekreślenie" },
  { value: "double-strike", label: "Podwójne przekreślenie" },
  { value: "x", label: "X" },
  { value: "framed", label: "Ramka" },
  { value: "hover-line-1", label: "Hover: rozwijana ze środka" },
  { value: "hover-line-2", label: "Hover: ze środka w 2 strony" },
  { value: "hover-line-3", label: "Hover: od krawędzi do środka" },
  { value: "hover-line-4", label: "Hover: skok w bok" },
  { value: "hover-line-5", label: "Hover: punkt + linia" },
  { value: "hover-line-6", label: "Hover: dwa segmenty" },
  { value: "hover-line-7", label: "Hover: sprężyna" },
  { value: "hover-line-8", label: "Hover: snap środek" },
  { value: "hover-allsides-1", label: "Allsides: rogi po przekątnej" },
  { value: "hover-allsides-2", label: "Allsides: z dwóch rogów" },
  { value: "hover-allsides-3", label: "Allsides: ze środka boków" },
  { value: "hover-allsides-4", label: "Allsides: spiralnie" },
  { value: "hover-allsides-5", label: "Allsides: skręt naprzemienny" },
  { value: "hover-allsides-6", label: "Allsides: 4 rogi (krótkie)" },
  { value: "hover-allsides-7", label: "Allsides: dół + prawo" },
  { value: "hover-allsides-8", label: "Allsides: rogi-segmenty" },
];

const ANIMATED_SHAPE_VALUES: readonly AnimatedHeadingShape[] = ANIMATED_SHAPES.map((s) => s.value);

/**
 * Kształt do narysowania z zapisu treści. `shape` przychodzi z JSON-a (starsze
 * rewizje, import, szablony), więc bywa napisem spoza katalogu albo nie-napisem
 * - `switch` w `ShapeSvg` nie rysował wtedy niczego, a panel nie zaznaczał
 * żadnego kafelka. Spoza katalogu = kształt domyślny trybu, ten sam, który panel
 * wstawia przy przełączeniu trybu (pierwszy z rodziny hover, inaczej
 * podkreślenie). Wspólne dla renderera i panelu: panel pokazuje, co narysuje strona.
 */
export function resolveAnimatedHeadingShape(shape: unknown, mode: unknown): AnimatedHeadingShape {
  const fallback: AnimatedHeadingShape =
    mode === "hover-underline"
      ? "hover-line-1"
      : mode === "hover-allsides"
        ? "hover-allsides-1"
        : "underline";
  return asOneOf(shape, ANIMATED_SHAPE_VALUES, fallback);
}

// GEOMETRIA efektów hover NIE stoi w arkuszach niżej, tylko w atrybucie `style`
// segmentu (`hoverPadding` w `AnimatedHeadingRender`): `position: relative`
// i `inline-block` segment ma tam od zawsze, a odstęp ramki allsides (8px)
// i miejsce na kreskę podkreślenia (1px) jadą z nimi w HTML-u serwera. Arkusze
// niosą wyłącznie malowanie (tła, maski, przejścia, kursor), które nie przesuwa
// układu, więc mogą dojść dopiero po hydratacji (komentarz przy `hoverSheet`).
const HOVER_LINE_CSS = `
.ah-hu { cursor: pointer; }
.ah-hu-1 { background: linear-gradient(currentColor 0 0) var(--p,50%) 100%/var(--d,10%) var(--cms-underline-thickness, 2px) no-repeat; transition: .3s, background-position .3s .3s; }
.ah-hu-1:hover { --d:100%; --p:0%; transition: .3s, background-size .3s .3s; }
.ah-hu-2 { background: linear-gradient(currentColor 0 0) left var(--p,50%) bottom 0/var(--d,10%) var(--cms-underline-thickness, 2px) no-repeat, linear-gradient(currentColor 0 0) right var(--p,50%) bottom 0/var(--d,10%) var(--cms-underline-thickness, 2px) no-repeat; transition: .3s, background-position .3s .3s; }
.ah-hu-2:hover { --d:50%; --p:50.1%; transition: cubic-bezier(0,500,1,500) .3s, background-size .3s .3s; }
.ah-hu-3 { background: linear-gradient(currentColor 0 0) left var(--p,50%) bottom 0/var(--d,10%) var(--cms-underline-thickness, 2px) no-repeat, linear-gradient(currentColor 0 0) right var(--p,50%) bottom 0/var(--d,10%) var(--cms-underline-thickness, 2px) no-repeat; transition: .3s, background-position .3s .3s; }
.ah-hu-3:hover { --d:100%; --p:100%; transition: .3s, background-size .3s .3s; }
.ah-hu-4 { background: linear-gradient(currentColor 0 0) var(--p,50%) 100%/var(--d,10%) var(--cms-underline-thickness, 2px) no-repeat; transition: .3s, background-position 0s; }
.ah-hu-4:hover { --d:100%; --p:0%; transition: .3s, background-size .3s .3s; }
.ah-hu-5 { background: linear-gradient(currentColor 0 0) calc(50% + 10px) 100%/20px var(--cms-underline-thickness, 2px) no-repeat, linear-gradient(90deg, transparent calc(100% - 20px), currentColor 0) 0 100%/var(--d,50%) var(--cms-underline-thickness, 2px) no-repeat; transition: .3s; }
.ah-hu-5:hover { --d:0%; background-position: calc(50% + 0px) 100%, 0 100%; transition: .3s cubic-bezier(0,-5,1,-5), background-size .3s .3s; }
.ah-hu-6 { background: linear-gradient(currentColor 0 0) left var(--p,50%) bottom 0/var(--d,20px) var(--cms-underline-thickness, 2px) no-repeat, linear-gradient(currentColor 0 0) right var(--p,50%) bottom 0/var(--d,20px) var(--cms-underline-thickness, 2px) no-repeat; transition: .3s, background-position 0s; }
.ah-hu-6:hover { --d:100%; --p:100%; transition: .3s, background-size .3s .3s; }
.ah-hu-7 { background: linear-gradient(currentColor 0 0) -20% 100%/var(--p,10%) var(--cms-underline-thickness, 2px) no-repeat; transition: .5s .3s cubic-bezier(0,1.25,1,1.8), background-size .3s; }
.ah-hu-7:hover { background-position: 50% 100%; --p:50%; transition: .5s cubic-bezier(0,1.25,1,1.8), background-size .2s .7s; }
.ah-hu-8 { background: linear-gradient(currentColor 0 0) bottom/var(--p,10%) var(--cms-underline-thickness, 2px) no-repeat; transition: 0s; }
.ah-hu-8:hover { --p:10.1%; transition: .5s cubic-bezier(0,800,1,800); }
`;

/**
 * Odstęp segmentu w trybie hover - GEOMETRIA efektu w znacznikach od pierwszego
 * HTML-a serwera, nie w arkuszu. Ramka allsides rysuje `::before` z `inset: 0`
 * wokół tekstu, więc potrzebuje 8px z każdej strony; podkreślenie tła siedzi
 * na dolnej krawędzi i potrzebuje 1px pod tekstem. Gdy odstęp przychodził
 * z arkuszem po hydratacji, nagłówek rósł o 16px na oczach (CLS, test boot-home).
 * Wartości są wspólne dla jasnego i ciemnego motywu (AGENTS.md: motyw zmienia
 * wyłącznie kolory).
 */
const HOVER_ALLSIDES_PADDING = "8px";
const HOVER_LINE_PADDING = "0 0 1px";

// Ramka rysowana JEDNYM pudełkiem z prawdziwym `border`, a odsłaniana maską.
// Wcześniej każdy bok był osobnym gradientem tła - przy ułamkowej wysokości
// tekstu poziome i pionowe kreski trafiały na różne piksele i „przecinały się"
// w rogach. Border jednego elementu ma zawsze idealny, zeszlifowany narożnik
// 90 stopni, a maska tylko odsłania kolejne fragmenty tej samej ramki.
const HOVER_ALLSIDES_CSS = `
.ah-as { cursor: pointer; --ah-bw: var(--cms-underline-thickness, 2px); --ah-t: 0.3s; }
.ah-as::before {
  content: "";
  position: absolute;
  inset: 0;
  border: var(--ah-bw) solid currentColor;
  pointer-events: none;
  transform: translateZ(0);
  will-change: mask-size, mask-position;
  contain: paint;
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  transition:
    -webkit-mask-size var(--ah-t) ease-out,
    mask-size var(--ah-t) ease-out,
    -webkit-mask-position var(--ah-t) ease-out,
    mask-position var(--ah-t) ease-out;
}
.allsides-1::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: 100% 0, 0 0, 0 100%, 100% 100%;
  mask-position: 100% 0, 0 0, 0 100%, 100% 100%;
  -webkit-mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
  mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
}
.allsides-1:hover::before { --d: 100%; }
.allsides-2::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: 0 0, 0 0, 100% 100%, 100% 100%;
  mask-position: 0 0, 0 0, 100% 100%, 100% 100%;
  -webkit-mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
  mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
}
.allsides-2:hover::before { --d: 100%; }
.allsides-3::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: 50% 0, 0 50%, 50% 100%, 100% 50%;
  mask-position: 50% 0, 0 50%, 50% 100%, 100% 50%;
  -webkit-mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
  mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
}
.allsides-3:hover::before { --d: 100%; }
.allsides-4::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: var(--p, 100%) 0, 0 var(--p, 100%), var(--p, 100%) 100%, 100% var(--p, 100%);
  mask-position: var(--p, 100%) 0, 0 var(--p, 100%), var(--p, 100%) 100%, 100% var(--p, 100%);
  -webkit-mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
  mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
}
.allsides-4:hover::before { --d: 100%; --p: 0%; }
/* Warianty 4 i 5: pozycja przeskakuje natychmiast po dorysowaniu boku
   (tak jak w oryginale: background-position 0s .5s), nie animuje się. */
.allsides-4::before, .allsides-5::before {
  transition:
    -webkit-mask-size var(--ah-t) ease-out,
    mask-size var(--ah-t) ease-out,
    -webkit-mask-position 0s var(--ah-t),
    mask-position 0s var(--ah-t);
}
.allsides-5::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: 0 0, 0 0, var(--p, 100%) 100%, 100% var(--p, 100%);
  mask-position: 0 0, 0 0, var(--p, 100%) 100%, 100% var(--p, 100%);
  -webkit-mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
  mask-size: var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--d, 0) var(--ah-bw), var(--ah-bw) var(--d, 0);
}
.allsides-5:hover::before { --d: 100%; --p: 0%; }
.allsides-6::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: 0 0, 0 100%, 100% 0, 100% 100%;
  mask-position: 0 0, 0 100%, 100% 0, 100% 100%;
  -webkit-mask-size: var(--d, 0) var(--d, 0);
  mask-size: var(--d, 0) var(--d, 0);
}
.allsides-6:hover::before { --d: 20px; }
.allsides-7::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: 0 100%, 0 100%, 100% 100%, 100% 100%;
  mask-position: 0 100%, 0 100%, 100% 100%, 100% 100%;
  -webkit-mask-size: var(--p, 50%) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--p, 50%) var(--ah-bw), var(--ah-bw) var(--d, 0);
  mask-size: var(--p, 50%) var(--ah-bw), var(--ah-bw) var(--d, 0), var(--p, 50%) var(--ah-bw), var(--ah-bw) var(--d, 0);
}
.allsides-7:hover::before { --d: 100%; --p: 100%; }
/* Wariant 8: cztery oderwane segmenty (2 poziome 20x3, 2 pionowe 3x20)
   wędrują - bez rozciągania - do przeciwległych rogów i tam się łączą.
   Wszystkie animują pozycję w tym samym czasie. */
.allsides-8::before {
  -webkit-mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0), linear-gradient(#000 0 0);
  -webkit-mask-position: 0 100%, 0 100%, 100% 0, 100% 0;
  mask-position: 0 100%, 0 100%, 100% 0, 100% 0;
  -webkit-mask-size: 20px var(--ah-bw), var(--ah-bw) 20px, 20px var(--ah-bw), var(--ah-bw) 20px;
  mask-size: 20px var(--ah-bw), var(--ah-bw) 20px, 20px var(--ah-bw), var(--ah-bw) 20px;
}
.allsides-8:hover::before {
  -webkit-mask-position: 100% 100%, 0 0, 0 0, 100% 100%;
  mask-position: 100% 100%, 0 0, 0 0, 100% 100%;
}

`;

export const ANIMATED_MODES: { value: AnimatedHeadingMode; label: string }[] = [
  { value: "highlight", label: "Wyróżnione słowo" },
  { value: "rotate", label: "Rotujące słowa" },
  { value: "hover-underline", label: "Hover - podkreślenie" },
  { value: "hover-allsides", label: "Hover - ramka (allsides)" },
];

export interface AnimatedHeadingConfig {
  mode?: AnimatedHeadingMode;
  shape?: AnimatedHeadingShape;
  // STATIC (non-animated) text
  textBefore?: string;
  textAfter?: string;
  // ANIMATED text - used when mode = "highlight"
  highlight?: string;
  // ANIMATED text - used when mode = "rotate" (one word per line)
  rotateWords?: string[];
  // Duo-tone colors
  color?: string; // static text color (textBefore + textAfter)
  accentColor?: string; // animated text color + shape stroke
  // Animation timing
  durationMs?: number; // shape draw duration / per-word rotate duration
  delayMs?: number; // initial delay
  loop?: boolean; // for shape: replay; for rotate: cycle infinitely
  tag?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
  align?: "left" | "center" | "right";
  // Hiperłącza per segment nagłówka (własny URL lub encja platformy:
  // wpis, strona, kategoria, tag, plik mediów).
  /** Link obejmujący cały nagłówek - wyklucza linki per segment. */
  linkWhole?: AnimatedHeadingLink;
  linkBefore?: AnimatedHeadingLink;
  linkHighlight?: AnimatedHeadingLink;
  linkAfter?: AnimatedHeadingLink;
}

/**
 * Animated shapes are a decorative brand accent, not body copy. Keep the
 * luminous brand orange in both themes instead of replacing it with the
 * darker light-mode text ink.
 */
export function animatedHeadingAccent(color: string | undefined): string {
  return !color || /^(?:#FA9346|#FA9346|var\(--(?:brand|primary)\))$/i.test(color.trim())
    ? "var(--widget-orange-accent)"
    : color;
}

export interface AnimatedHeadingLink {
  href: string;
  target?: "_self" | "_blank";
  rel?: string;
  ariaLabel?: string;
}

const shapeStroke: Record<AnimatedHeadingShape, number> = {
  none: 0,
  underline: 3,
  "double-underline": 4,
  squiggle: 2.5,
  scribble: 4,
  curly: 1.75,
  zigzag: 1.75,
  circle: 3,
  diagonal: 3,
  strike: 3,
  "double-strike": 2.5,
  x: 3,
  framed: 3,
  "hover-line-1": 0,
  "hover-line-2": 0,
  "hover-line-3": 0,
  "hover-line-4": 0,
  "hover-line-5": 0,
  "hover-line-6": 0,
  "hover-line-7": 0,
  "hover-line-8": 0,
  "hover-allsides-1": 0,
  "hover-allsides-2": 0,
  "hover-allsides-3": 0,
  "hover-allsides-4": 0,
  "hover-allsides-5": 0,
  "hover-allsides-6": 0,
  "hover-allsides-7": 0,
  "hover-allsides-8": 0,
};

// Rough path lengths (user-units) used to drive stroke-dashoffset animation.
// Must be >= actual rendered path length so the line starts hidden.
const shapePathLen: Record<AnimatedHeadingShape, number> = {
  none: 0,
  underline: 220,
  "double-underline": 460,
  squiggle: 520,
  scribble: 240,
  curly: 440,
  zigzag: 320,
  circle: 520,
  diagonal: 220,
  strike: 220,
  "double-strike": 440,
  x: 440,
  framed: 460,
  "hover-line-1": 0,
  "hover-line-2": 0,
  "hover-line-3": 0,
  "hover-line-4": 0,
  "hover-line-5": 0,
  "hover-line-6": 0,
  "hover-line-7": 0,
  "hover-line-8": 0,
  "hover-allsides-1": 0,
  "hover-allsides-2": 0,
  "hover-allsides-3": 0,
  "hover-allsides-4": 0,
  "hover-allsides-5": 0,
  "hover-allsides-6": 0,
  "hover-allsides-7": 0,
  "hover-allsides-8": 0,
};

/**
 * Kształt rysowany pod/na wyróżnieniu. `loop` - cykl rysuj/trzymaj/wygaś/pauza
 * w nieskończoność; bez niego jedno rysowanie, które zostaje (`forwards`).
 *
 * `resumeAtMs` (bramka ruchu, P3.5): pętla zastępuje gałąź `forwards`, która
 * biegła do otwarcia bramki, więc startuje w TEJ SAMEJ fazie - `resumeAtMs`
 * to czas od startu tamtej animacji (z opóźnieniem `delayMs`). Pierwszy
 * odcinek obu gałęzi jest identyczny (ten sam czas i krzywa rysowania), więc
 * opóźnienie pętli `delayMs - resumeAtMs`, przycięte do końca rysowania,
 * daje dokładnie tę klatkę, która stoi na ekranie: kształt narysowany wznawia
 * się od stanu „narysowany", a przerwany w połowie - rysuje się dalej (bez
 * skoku do pełnej długości). Nazwy klatek pętli są inne niż gałęzi
 * `forwards`: zmiana samego czasu trwania zachowałaby czas startu animacji z
 * pierwszego malowania i kształt przeskoczyłby w losową fazę cyklu.
 */
function ShapeSvg({
  shape,
  color,
  durationMs,
  delayMs,
  loop,
  resumeAtMs = null,
  animKey,
}: {
  shape: AnimatedHeadingShape;
  color: string;
  durationMs: number;
  delayMs: number;
  loop: boolean;
  resumeAtMs?: number | null;
  animKey: string | number;
}) {
  // Opóźnienie pętli: od zera (`delayMs`) albo wznowienie w fazie gałęzi
  // `forwards` (najdalej w stanie „narysowany" po `drawMs`).
  const loopDelayFor = (drawMs: number) =>
    `${resumeAtMs === null ? delayMs : Math.round(delayMs - Math.min(resumeAtMs, delayMs + drawMs))}ms`;
  if (shape === "none") return null;
  if (shape.startsWith("hover-line-")) return null;
  if (shape.startsWith("hover-allsides-")) return null;

  // Special case: hand-drawn scribble - two slightly curvy underlines drawn
  // sequentially (second shorter, slightly offset), mimicking a marker.
  if (shape === "scribble") {
    const halfDur = Math.max(200, Math.round(durationMs * 0.55));
    const drawDur = halfDur * 2;
    const holdMs = 1400;
    const fadeMs = 600;
    const pauseMs = 800;
    const totalDur = loop ? drawDur + holdMs + fadeMs + pauseMs : drawDur;
    const len1 = 210;
    const len2 = 150;
    const loopTag = loop ? "loop-" : "";
    const animA = `aHead-scribbleA-${loopTag}${animKey}`;
    const animB = `aHead-scribbleB-${loopTag}${animKey}`;
    const loopDelay = loopDelayFor(drawDur);
    const aHalf = (halfDur / totalDur) * 100;
    const aDrawEnd = (drawDur / totalDur) * 100;
    const aHoldEnd = ((drawDur + holdMs) / totalDur) * 100;
    const aFadeEnd = ((drawDur + holdMs + fadeMs) / totalDur) * 100;
    const css2 = loop
      ? `
      @keyframes ${animA} {
        0%   { stroke-dashoffset: ${len1}; opacity: 1; }
        ${aHalf.toFixed(2)}% { stroke-dashoffset: 0; opacity: 1; }
        ${aHoldEnd.toFixed(2)}% { stroke-dashoffset: 0; opacity: 1; }
        ${aFadeEnd.toFixed(2)}% { stroke-dashoffset: 0; opacity: 0; }
        100% { stroke-dashoffset: ${len1}; opacity: 0; }
      }
      @keyframes ${animB} {
        0%   { stroke-dashoffset: ${len2}; opacity: 1; }
        ${aHalf.toFixed(2)}% { stroke-dashoffset: ${len2}; opacity: 1; }
        ${aDrawEnd.toFixed(2)}% { stroke-dashoffset: 0; opacity: 1; }
        ${aHoldEnd.toFixed(2)}% { stroke-dashoffset: 0; opacity: 1; }
        ${aFadeEnd.toFixed(2)}% { stroke-dashoffset: 0; opacity: 0; }
        100% { stroke-dashoffset: ${len2}; opacity: 0; }
      }
      .ahead-scribbleA-${animKey} {
        stroke-dasharray: ${len1};
        stroke-dashoffset: ${len1};
        animation: ${animA} ${totalDur}ms ${loopDelay} infinite ease-out;
      }
      .ahead-scribbleB-${animKey} {
        stroke-dasharray: ${len2};
        stroke-dashoffset: ${len2};
        animation: ${animB} ${totalDur}ms ${loopDelay} infinite ease-out;
      }
    `
      : `
      @keyframes ${animA} {
        0%   { stroke-dashoffset: ${len1}; }
        ${aHalf.toFixed(2)}% { stroke-dashoffset: 0; }
        100% { stroke-dashoffset: 0; }
      }
      @keyframes ${animB} {
        0%   { stroke-dashoffset: ${len2}; }
        ${aHalf.toFixed(2)}% { stroke-dashoffset: ${len2}; }
        100% { stroke-dashoffset: 0; }
      }
      .ahead-scribbleA-${animKey} {
        stroke-dasharray: ${len1};
        stroke-dashoffset: ${len1};
        animation: ${animA} ${totalDur}ms ${delayMs}ms 1 forwards ease-out;
      }
      .ahead-scribbleB-${animKey} {
        stroke-dasharray: ${len2};
        stroke-dashoffset: ${len2};
        animation: ${animB} ${totalDur}ms ${delayMs}ms 1 forwards ease-out;
      }
    `;
    const positionScribble: CSSProperties = {
      position: "absolute",
      left: 0,
      right: 0,
      top: "100%",
      width: "100%",
      height: "0.65em",
      marginTop: "-0.12em",
      pointerEvents: "none",
      zIndex: 0,
      overflow: "visible",
    };
    return (
      <>
        <style>{hardenStyleCss(css2)}</style>
        <svg viewBox="0 0 200 20" preserveAspectRatio="none" style={positionScribble}>
          <g
            fill="none"
            stroke={color}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          >
            <path className={`ahead-scribbleA-${animKey}`} d="M3 8 Q 60 4 110 7 T 197 9" />
            <path className={`ahead-scribbleB-${animKey}`} d="M18 15 Q 70 12 120 14 T 175 15" />
          </g>
        </svg>
      </>
    );
  }

  const stroke = shapeStroke[shape];
  const len = shapePathLen[shape];
  const delay = `${delayMs}ms`;
  const animName = loop ? `aHead-loop-${animKey}` : `aHead-draw-${animKey}`;
  const loopDelay = loopDelayFor(durationMs);

  // Cycle: draw → hold → fade-out → pause → repeat (when loop is true).
  // Single-shot: draw and stay (forwards).
  const holdMs = 1400;
  const fadeMs = 600;
  const pauseMs = 800;
  const cycleMs = durationMs + holdMs + fadeMs + pauseMs;
  const drawEnd = (durationMs / cycleMs) * 100;
  const holdEnd = ((durationMs + holdMs) / cycleMs) * 100;
  const fadeEnd = ((durationMs + holdMs + fadeMs) / cycleMs) * 100;

  const css = loop
    ? `
    @keyframes ${animName} {
      0%                       { stroke-dashoffset: ${len}; opacity: 1; }
      ${drawEnd.toFixed(2)}%   { stroke-dashoffset: 0;     opacity: 1; }
      ${holdEnd.toFixed(2)}%   { stroke-dashoffset: 0;     opacity: 1; }
      ${fadeEnd.toFixed(2)}%   { stroke-dashoffset: 0;     opacity: 0; }
      100%                     { stroke-dashoffset: ${len}; opacity: 0; }
    }
    .ahead-path-${animKey} {
      stroke-dasharray: ${len};
      stroke-dashoffset: ${len};
      animation: ${animName} ${cycleMs}ms ${loopDelay} infinite ease-in-out;
    }
  `
    : `
    @keyframes ${animName} {
      from { stroke-dashoffset: ${len}; }
      to   { stroke-dashoffset: 0; }
    }
    .ahead-path-${animKey} {
      stroke-dasharray: ${len};
      stroke-dashoffset: ${len};
      animation: ${animName} ${durationMs}ms ${delay} 1 forwards ease-in-out;
    }
  `;

  // Underline-family viewBox is taller and paths sit lower so they read well
  // even when squeezed into a short overlay band.
  let viewBox = "0 0 200 22";
  let body: React.ReactNode = null;
  switch (shape) {
    case "underline":
      viewBox = "0 0 200 10";
      body = <path d="M2 6 Q 100 2 198 6" />;
      break;
    case "double-underline":
      viewBox = "0 0 200 16";
      body = (
        <>
          <path d="M2 5 Q 100 1 198 5" />
          <path d="M3 12 Q 100 9 197 12" />
        </>
      );
      break;
    case "squiggle":
      // Hero-style hand-drawn squiggle underline (Chakra "H1 With Squiggle" look)
      viewBox = "0 0 200 14";
      body = (
        <path d="M2 9 C 14 3, 26 3, 38 9 S 62 15, 74 9 S 98 3, 110 9 S 134 15, 146 9 S 170 3, 182 9 S 198 12, 198 9" />
      );
      break;
    case "curly":
      viewBox = "0 0 200 10";
      body = <path d="M2 5 q 12.5 -3 25 0 t 25 0 t 25 0 t 25 0 t 25 0 t 25 0 t 25 0 t 23 0" />;
      break;
    case "zigzag":
      viewBox = "0 0 200 10";
      body = (
        <path d="M2 8 L 22 4 L 42 8 L 62 4 L 82 8 L 102 4 L 122 8 L 142 4 L 162 8 L 182 4 L 198 8" />
      );
      break;
    case "circle":
      body = (
        <path d="M100 4 C 30 4, 4 12, 4 11.5 C 4 19, 30 19.5, 100 19.5 C 170 19.5, 196 19, 196 11.5 C 196 4, 170 4, 100 4 Z" />
      );
      break;
    case "diagonal":
      body = <path d="M2 19 L 198 4" />;
      break;
    case "strike":
      body = <path d="M2 11 L 198 11" />;
      break;
    case "double-strike":
      body = (
        <>
          <path d="M2 8 L 198 8" />
          <path d="M2 14 L 198 14" />
        </>
      );
      break;
    case "x":
      body = (
        <>
          <path d="M2 2 L 198 20" />
          <path d="M198 2 L 2 20" />
        </>
      );
      break;
    case "framed":
      body = <rect x="2" y="2" width="196" height="18" fill="none" />;
      break;
    default:
      return null;
  }

  const isUnderlineLike =
    shape === "underline" ||
    shape === "double-underline" ||
    shape === "squiggle" ||
    shape === "curly" ||
    shape === "zigzag";

  const position: CSSProperties =
    shape === "circle" || shape === "framed" || shape === "x"
      ? {
          position: "absolute",
          inset: "-6% -4%",
          width: "108%",
          height: "112%",
          pointerEvents: "none",
          zIndex: 0,
          overflow: "visible",
        }
      : shape === "strike" || shape === "double-strike" || shape === "diagonal"
        ? {
            position: "absolute",
            left: 0,
            right: 0,
            top: "45%",
            width: "100%",
            height: "0.5em",
            pointerEvents: "none",
            zIndex: 0,
            overflow: "visible",
          }
        : {
            position: "absolute",
            left: 0,
            right: 0,
            top: "100%",
            width: "100%",
            height: isUnderlineLike ? "0.55em" : "0.4em",
            marginTop: isUnderlineLike ? "-0.1em" : "-0.05em",
            pointerEvents: "none",
            zIndex: 0,
            overflow: "visible",
          };

  return (
    <>
      <style>{hardenStyleCss(css)}</style>
      <svg viewBox={viewBox} preserveAspectRatio="none" style={position}>
        <g
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          className={`ahead-path-${animKey}`}
        >
          {body}
        </g>
      </svg>
    </>
  );
}

/**
 * Owija segment nagłówka w link, gdy autor ustawił hiperłącze. Link
 * dziedziczy kolor i dekoracje segmentu (żeby animacje kształtu i duo-tone
 * pozostały nietknięte), a `rel` jest uzupełniany dla `target="_blank"`.
 */
function SegmentLink({
  link,
  preview,
  children,
}: {
  link: AnimatedHeadingLink | undefined;
  preview?: boolean;
  children: React.ReactNode;
}) {
  if (!link?.href) return <>{children}</>;
  if (preview) return <>{children}</>;
  const target = link.target === "_blank" ? "_blank" : undefined;
  const rel = [link.rel, target ? "noopener noreferrer" : ""].filter(Boolean).join(" ").trim();
  return (
    <a
      href={link.href}
      target={target}
      rel={rel || undefined}
      aria-label={link.ariaLabel || undefined}
      style={{ color: "inherit", textDecoration: "inherit" }}
    >
      {children}
    </a>
  );
}

/**
 * Czas (ms) od startu jednorazowego rysowania kształtu (gałąź `forwards`,
 * razem z opóźnieniem), odczytany z animacji CSS w poddrzewie. Animacja
 * zakończona trzyma czas końca. Bez `getAnimations` (stare przeglądarki,
 * jsdom) albo bez animacji (np. reduced motion) - `Infinity`, czyli
 * „narysowany"; animacja jeszcze nierozpoczęta - 0.
 */
function shapeElapsedMs(host: Element | null): number {
  const animation = host
    ?.getAnimations?.({ subtree: true })
    .find((a) => "animationName" in a && String(a.animationName).startsWith("aHead-"));
  if (!animation) return Number.POSITIVE_INFINITY;
  return typeof animation.currentTime === "number" ? animation.currentTime : 0;
}

export function AnimatedHeadingRender({
  config,
  preview = false,
}: {
  config: AnimatedHeadingConfig;
  preview?: boolean;
}) {
  const mode = config.mode ?? "highlight";
  const shape = resolveAnimatedHeadingShape(config.shape, mode);
  const Tag = (config.tag ?? "h2") as React.ElementType;
  const align = config.align ?? "left";

  const color = config.color || "currentColor";
  const accent = animatedHeadingAccent(config.accentColor);

  const durationMs = Math.max(300, config.durationMs ?? 1600);
  const delayMs = Math.max(0, config.delayMs ?? 200);
  const loop = config.loop !== false;

  const words = (config.rotateWords ?? []).filter((w) => w && w.trim().length > 0);
  const [wIdx, setWIdx] = useState(0);
  useEffect(() => {
    setWIdx(0);
  }, [words.length, mode]);
  // BRAMKA RUCHU (P3.5): rotacja słów i pętla kształtu ruszają dopiero po
  // pierwszej interakcji albo w punkcie ciszy strony. Do tego czasu kształt
  // rysuje się raz i zostaje (gałąź `forwards`), a pierwsza zmiana słowa
  // przychodzi pełny interwał po otwarciu. `prefers-reduced-motion`: bez
  // rotacji (czytane w efekcie, nie w renderze).
  const rotates = mode === "rotate" && !preview && words.length > 1;
  const shapeLoops = mode !== "rotate" && loop;
  const motion = useMotionGate(rotates || shapeLoops);
  // Pętla, która zastępuje gałąź `forwards` biegnącą przed otwarciem, wznawia
  // się w jej fazie: czas od startu rysowania czytany z animacji w chwili
  // otwarcia (wczesne otwarcie - w trakcie rysowania - nie skacze do pełnej
  // kreski). Do odczytu pętla czeka na gałęzi `forwards`. Nagłówek
  // zamontowany już po otwarciu rysuje pętlę od zera.
  const [resumes] = useState(!motion);
  const shapeHostRef = useRef<HTMLSpanElement | null>(null);
  const [resumeAtMs, setResumeAtMs] = useState<number | null>(null);
  useEffect(() => {
    if (!(resumes && shapeLoops && motion)) return;
    // ODCZYT PO KLATCE, nie w efekcie. Bramka otwiera się przy pierwszej interakcji (albo
    // w punkcie ciszy), a efekt aktualizacji z dyskretnego zdarzenia React wykonuje jeszcze
    // w zadaniu tej interakcji - `getAnimations({ subtree: true })` wymuszał tam pełne
    // przeliczenie stylu dokumentu (63 ms przy CPU x4 na `/`, profil 2026-10-17), czyli
    // wprost w INP pierwszej interakcji. W zadaniu po pierwszej klatce (rAF, potem
    // `setTimeout(0)` - wzór z loadera bootu) styl jest już czysty i odczyt nic nie wymusza.
    // Pętla czeka do odczytu na gałęzi `forwards` (jak dotąd), o jedną klatkę dłużej.
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => setResumeAtMs(shapeElapsedMs(shapeHostRef.current)), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [resumes, shapeLoops, motion]);
  useEffect(() => {
    if (!rotates || !motion || prefersReducedMotion()) return;
    const t = window.setInterval(() => setWIdx((i) => (i + 1) % words.length), durationMs + 600);
    return () => window.clearInterval(t);
  }, [rotates, motion, words.length, durationMs]);

  // Re-key the shape animation when the rotating word changes so the SVG
  // re-draws for each new word.
  // Czas i pętla stoją w regułach `@keyframes`, a te są globalne dla strony:
  // bez identyfikatora egzemplarza ostatni nagłówek narzucał tempo wszystkim.
  const instanceId = useId().replace(/[^\w-]/g, "");
  const wordKey = mode === "rotate" ? `r-${wIdx}` : "h-0";
  const animKey = `${wordKey}-${instanceId}`;

  const animatedText = mode === "rotate" ? (words[wIdx] ?? "") : (config.highlight ?? "");

  const isUnderlineLike =
    shape === "underline" ||
    shape === "double-underline" ||
    shape === "squiggle" ||
    shape === "curly" ||
    shape === "zigzag";
  const needsFrame = shape === "circle" || shape === "framed" || shape === "x";
  const isHoverLine = shape.startsWith("hover-line-");
  const isHoverAllsides = shape.startsWith("hover-allsides-");
  const hoverClass = isHoverLine
    ? `ah-hu ah-hu-${shape.slice("hover-line-".length)}`
    : isHoverAllsides
      ? `ah-as allsides-${shape.slice("hover-allsides-".length)}`
      : "";

  // Odstęp efektu hover w atrybucie `style` (komentarz przy stałych `HOVER_*_PADDING`).
  const hoverPadding = isHoverLine
    ? HOVER_LINE_PADDING
    : isHoverAllsides
      ? HOVER_ALLSIDES_PADDING
      : undefined;

  // Arkusz efektu hover jako ZASÓB React 19 (`<style href precedence>`, jak
  // `nes-slider-shared-v1` slidera: raz na dokument, w `<head>`, nigdy wewnątrz
  // `<h*>`), ale renderowany DOPIERO PO HYDRATACJI (`useHydrated`). W HTML-u
  // serwera arkusz allsides (6,5 KB, w tym komentarze) przewracał bramkę wagi
  // dokumentu `/` (first-visit.yml: `headRawBytes` 30 156 B przy progu 23 921,
  // `inlineStyleBytes`, `inlineCssCommentBytes`), a reguły jednego wariantu po
  // minifikacji (~1,1 KB) też nie mieszczą się w zapasie `<head>` (470 B).
  // Przesunięcie układu nie wraca: geometrię (`hoverPadding`) niesie atrybut
  // `style` od pierwszego HTML-a, a arkusz dokłada wyłącznie malowanie (maski,
  // tła, spoczynkowy znacznik części wariantów) i reakcję na hover. Przy
  // nawigacji klienckiej `useHydrated` zwraca `true` od pierwszego renderu,
  // więc arkusz jest od razu.
  const hydrated = useHydrated();
  const hoverSheet = !hydrated ? null : isHoverLine ? (
    <style href="ah-hover-line-v1" precedence="builder">
      {HOVER_LINE_CSS}
    </style>
  ) : isHoverAllsides ? (
    <style href="ah-hover-allsides-v1" precedence="builder">
      {HOVER_ALLSIDES_CSS}
    </style>
  ) : null;

  const whole = config.linkWhole;
  const segment = (link: AnimatedHeadingLink | undefined) => (whole?.href ? undefined : link);

  const body = (
    <>
      {config.textBefore ? (
        <span>
          <SegmentLink link={segment(config.linkBefore)} preview={preview}>
            {config.textBefore}
          </SegmentLink>
          {config.textBefore.endsWith(" ") ? "" : " "}
        </span>
      ) : null}
      <span
        key={wordKey}
        ref={shapeHostRef}
        className={hoverClass}
        style={{
          position: "relative",
          display: "inline-block",
          color: accent,
          padding: shape === "circle" || shape === "framed" ? "0 .2em" : hoverPadding,
        }}
      >
        <span style={{ position: "relative", zIndex: 1 }}>
          <SegmentLink link={segment(config.linkHighlight)} preview={preview}>
            {animatedText || (preview ? "wyróżnione" : "")}
          </SegmentLink>
        </span>
        <ShapeSvg
          shape={shape}
          color={accent}
          durationMs={durationMs}
          delayMs={delayMs}
          loop={shapeLoops && motion && (!resumes || resumeAtMs !== null)}
          resumeAtMs={resumes ? resumeAtMs : null}
          animKey={animKey}
        />
      </span>
      {config.textAfter ? (
        <span>
          {config.textAfter.startsWith(" ") ? "" : " "}
          <SegmentLink link={segment(config.linkAfter)} preview={preview}>
            {config.textAfter}
          </SegmentLink>
        </span>
      ) : null}
    </>
  );

  return (
    <>
      {hoverSheet}
      <Tag
        data-title-root
        data-typography-role="title"
        className="font-display text-3xl md:text-4xl leading-tight"
        style={{
          color,
          textAlign: align,
          margin: 0,
          paddingBottom: isUnderlineLike ? "0.45em" : needsFrame ? "0.25em" : undefined,
          paddingTop: needsFrame ? "0.15em" : undefined,
        }}
      >
        <SegmentLink link={whole} preview={preview}>
          {body}
        </SegmentLink>
      </Tag>
    </>
  );
}
