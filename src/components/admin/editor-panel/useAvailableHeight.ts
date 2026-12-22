// Wysokość panelu = miejsce od jego górnej krawędzi do dołu widocznego obszaru.
//
// Stałe `max-height: 100vh - margines` działa dopiero po przewinięciu strony:
// na jej początku nad edytorem stoi nagłówek i pasek narzędzi, więc dół panelu
// (a z nim „Struktura") wypadał pod krawędź okna i redaktor nie wiedział, że
// tam jest. Pomiar idzie wprost do zmiennej CSS - przewijanie nie wywołuje
// renderu Reacta.
import { useLayoutEffect, type RefObject } from "react";

const MIN_HEIGHT = 320;
const BOTTOM_GAP = 12;

/** Najbliższy przodek, który sam się przewija (np. okno dialogowe edytora). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

export function useAvailableHeight(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const scroller = scrollParent(el);
    let frame = 0;
    const measure = () => {
      frame = 0;
      const bottom = Math.min(
        window.innerHeight,
        scroller?.getBoundingClientRect().bottom || window.innerHeight,
      );
      const top = Math.max(0, el.getBoundingClientRect().top);
      const height = Math.max(MIN_HEIGHT, Math.floor(bottom - top - BOTTOM_GAP));
      el.style.setProperty("--editor-panel-h", `${height}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    // `capture` - przewijać może się okno albo dowolny kontener nad edytorem.
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    const observer = new ResizeObserver(schedule);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
  }, [ref, active]);
}
