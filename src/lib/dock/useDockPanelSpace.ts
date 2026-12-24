// Wysokość tego, co stoi NAD paskiem doku (otwarty panel, dymki rozmów, pole
// wiadomości), publikowana na `<html>`. Toasty (`ui/sonner.tsx`) dodają ją do
// `--mbb-reserve`, więc stają wyżej, zamiast to zasłaniać.
import { useEffect, type RefObject } from "react";

/**
 * Panel i dymki nigdy nie są na ekranie razem, więc zmienna ma jednego
 * właściciela naraz. `gap` to odstęp węzła od paska.
 */
export function useDockPanelSpace(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  gap = 0,
): void {
  useBottomSpace(ref, active, "--wd-panel-space", gap);
}

/**
 * `--chat-composer-space` jest osobną zmienną, bo `--wd-panel-space` czytają też
 * odstępy list i przyciski, których pole wiadomości nie zasłania.
 */
export function useBottomSpace(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  property: "--wd-panel-space" | "--chat-composer-space",
  gap = 0,
): void {
  useEffect(() => {
    const node = ref.current;
    if (!active || !node) return;
    const root = document.documentElement;
    const publish = () => {
      // Zero to węzeł schowany klasą (dymki na szerokim ekranie).
      const height = node.offsetHeight;
      if (height > 0) root.style.setProperty(property, `${height + gap}px`);
      else root.style.removeProperty(property);
    };
    publish();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    observer?.observe(node);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(property);
    };
  }, [ref, active, property, gap]);
}
