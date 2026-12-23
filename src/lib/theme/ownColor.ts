import type { CSSProperties } from "react";

/**
 * Kolor tekstu kontenera z atrybutem `data-own-color` (reguła w `styles.css`).
 * Zmienna niesie go także do tytułu w odnośniku, który sam z siebie dziedziczy
 * kolor linków.
 */
export const ownColor = (color: string): CSSProperties =>
  ({ color, "--own-color": color }) as CSSProperties;
