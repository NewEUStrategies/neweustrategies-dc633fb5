// Ile miejsca ma warstwa otwierana W GÓRĘ od pola, zanim utnie ją przodek
// z `overflow` albo zakryje przyklejony nagłówek strony.
//
// Pole czatu stoi na dole okna o zmiennej wysokości (telefon z klawiaturą,
// szuflada doku), więc stała wysokość listy raz by się mieściła, a raz traciła
// górne pozycje. Pomiar leci przed malowaniem.
import { useCallback, useState } from "react";

/** Odstęp warstwy od pola i od krawędzi cięcia. */
const GAP = 8;
const CLIPS = /auto|scroll|hidden|clip/;

function visibleTop(element: HTMLElement): number {
  let top = window.visualViewport?.offsetTop ?? 0;
  let fixed = false;
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.position === "fixed") fixed = true;
    if (node !== document.body && node !== document.documentElement) {
      if (CLIPS.test(style.overflowY)) top = Math.max(top, node.getBoundingClientRect().top);
    }
  }
  if (fixed) return top;
  const header = getComputedStyle(document.documentElement).getPropertyValue("--sticky-header-h");
  return Math.max(top, Number.parseFloat(header) || 0);
}

/**
 * Ref warstwy ustawionej bezwzględnie nad swoim `offsetParent` i jej wysokość
 * maksymalna w pikselach (null, dopóki warstwa nie ma jeszcze pomiaru).
 */
export function useRoomAbove(
  enabled: boolean,
): [(node: HTMLElement | null) => (() => void) | undefined, number | null] {
  const [room, setRoom] = useState<number | null>(null);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node || !enabled) return undefined;
      const measure = () => {
        const anchor = node.offsetParent ?? node.parentElement;
        if (!anchor) return;
        const above = anchor.getBoundingClientRect().top - visibleTop(node) - GAP;
        setRoom(Math.max(0, Math.floor(above)));
      };
      measure();
      // Klawiatura iOS zmienia tylko `visualViewport`, a rosnące pole - tylko
      // własną wysokość.
      const viewport = window.visualViewport;
      const observer = new ResizeObserver(measure);
      if (node.offsetParent) observer.observe(node.offsetParent);
      window.addEventListener("resize", measure);
      window.addEventListener("scroll", measure, { passive: true });
      viewport?.addEventListener("resize", measure);
      return () => {
        observer.disconnect();
        window.removeEventListener("resize", measure);
        window.removeEventListener("scroll", measure);
        viewport?.removeEventListener("resize", measure);
      };
    },
    [enabled],
  );
  return [ref, room];
}
