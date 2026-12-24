// Wysokość tego, co stoi NAD paskiem doku (otwarty panel albo dymki rozmów),
// publikowana na `<html>`. Toasty (`ui/sonner.tsx`) dodają ją do
// `--mbb-reserve`, więc stają wyżej, zamiast zasłaniać panel albo dymki.
import { useEffect, type RefObject } from "react";

const PANEL_SPACE_PROP = "--wd-panel-space";

/**
 * Panel i dymki nigdy nie są na ekranie razem, więc zmienna ma jednego
 * właściciela naraz. `gap` to odstęp węzła od paska.
 */
export function useDockPanelSpace(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  gap = 0,
): void {
  useEffect(() => {
    const node = ref.current;
    if (!active || !node) return;
    const root = document.documentElement;
    const publish = () => {
      // Zero to węzeł schowany klasą (dymki na szerokim ekranie).
      const height = node.offsetHeight;
      if (height > 0) root.style.setProperty(PANEL_SPACE_PROP, `${height + gap}px`);
      else root.style.removeProperty(PANEL_SPACE_PROP);
    };
    publish();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    observer?.observe(node);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(PANEL_SPACE_PROP);
    };
  }, [ref, active, gap]);
}
