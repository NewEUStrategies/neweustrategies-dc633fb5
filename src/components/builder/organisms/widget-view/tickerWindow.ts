// Wspólne części pasków „Pasek wiadomości" i „Warte przeczytania": tor z wpisami jedzie
// w oknie na jeden wpis.
import type { CSSProperties, FocusEvent } from "react";

export const TICKER_BADGE_BG =
  "linear-gradient(135deg, var(--brand), color-mix(in oklab, var(--brand) 65%, white))";

/** Numer z tytułem stoją zawsze w pierwszym wierszu, więc zawija się tylko autor. */
export const TICKER_TITLE_BOX: CSSProperties = { flex: "1 1 12rem" };

/**
 * Tor staje, gdy jest w nim ognisko klawiatury albo czytelnik prosi o mniej ruchu. W drugim
 * wypadku okno się przewija, bo inaczej kolejne wpisy byłyby nieosiągalne.
 */
export const tickerStillCss = (root: string) =>
  `${root} :focus-within[style*="animation"]{animation:none !important}` +
  "@media (prefers-reduced-motion:reduce){" +
  `${root} [style*="animation"]{animation:none !important}` +
  `${root} [style*="animation"] [aria-hidden][inert],${root} a[aria-hidden]{display:none}` +
  `${root}>:last-child{overflow:auto}}`;

/** Przeglądarka przewija okno do wpisu z ogniskiem. Po jego wyjściu tor rusza znowu od początku. */
export const rewindTicker = (e: FocusEvent<HTMLElement>) => {
  if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.scrollTo(0, 0);
};
