import type { CSSProperties } from "react";
import { readableForeground } from "@/lib/a11y/contrast";

/**
 * Kolor tekstu kontenera z atrybutem `data-own-color` (reguła w `styles.css`).
 * Zmienna niesie go także do tytułu w odnośniku, który sam z siebie dziedziczy
 * kolor linków.
 */
export const ownColor = (color: string): CSSProperties =>
  ({ color, "--own-color": color }) as CSSProperties;

/** Kolor numeru na liście: kolor kontenera, a bez niego „Numeracja list" z Theme Design. */
export const LIST_NUMBER_COLOR = {
  light: "var(--own-color, var(--td-li-light, rgb(35,31,32)))",
  dark: "var(--own-color, var(--td-li-dark, rgb(250,147,70)))",
} as const;

/**
 * Tekst drugoplanowy tam, gdzie widget wymusza schemat jasny albo ciemny: klasa
 * schematu przywraca kolory motywu, a kolor kontenera ma przed nimi pierwszeństwo.
 */
export const OWN_MUTED = "var(--own-muted, var(--muted-foreground))";

/**
 * Tekst na tle powłoki (atrybut `data-own-color`), dla którego redakcja nie wybrała koloru:
 * czarny albo biały, zależnie od tła, osobno w obu motywach. Przezroczyste tło zostawia kolor
 * otoczenia, a takie, którego jasności nie da się policzyć (zmienna, gradient) - kolor strony.
 */
export function surfaceInkCss(scope: string, light: string, dark: string): string {
  const ink = (bg: string) =>
    bg === "transparent" ? "currentcolor" : readableForeground(bg, "var(--page-foreground)");
  return themedCss(
    `${scope}[data-own-color]`,
    `--own-color:${ink(light)};color:var(--own-color);`,
    `--own-color:${ink(dark)};color:var(--own-color);`,
  );
}

/** Reguła dla obu motywów; `.light` na końcu obsługuje jasną kanwę w ciemnym panelu. */
export const themedCss = (scope: string, light: string, dark: string): string =>
  `${scope}{${light}}.dark ${scope}{${dark}}.light ${scope}{${light}}`;
