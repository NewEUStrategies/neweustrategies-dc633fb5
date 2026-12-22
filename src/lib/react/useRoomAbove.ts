// Ile miejsca ma warstwa otwierana W GÓRĘ od pola, zanim utnie ją przodek
// z `overflow` albo zakryje przyklejony nagłówek strony.
//
// Pole czatu stoi na dole okna o zmiennej wysokości (telefon z klawiaturą,
// szuflada doku), więc stała wysokość listy raz by się mieściła, a raz traciła
// górne pozycje. Pomiar leci przed malowaniem.
//
// Pole w środku strony (`orBelow`) ma dwie strony do wyboru: warstwa staje pod
// nim, a przechodzi nad nie dopiero, gdy na dole brakuje miejsca.
import { useCallback, useState } from "react";

/** Odstęp warstwy od pola i od krawędzi cięcia. */
const GAP = 8;
const CLIPS = /auto|scroll|hidden|clip/;
/** Tyle wystarcza całej warstwie (`max-h-64`) - dalej nie szukamy lepszej strony. */
const ENOUGH = 256;

/** Pas okna, w którym warstwę widać: bez nagłówka strony i paska członka. */
function visibleBand(element: HTMLElement): { top: number; bottom: number } {
  const viewport = window.visualViewport;
  let top = viewport?.offsetTop ?? 0;
  let bottom = viewport ? top + viewport.height : window.innerHeight;
  let fixed = false;
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.position === "fixed") fixed = true;
    if (node !== document.body && node !== document.documentElement) {
      // Stopka strony maluje się nad wszystkim, co wystaje z `<main>` - poza warstwą
      // `fixed`, której układ strony już nie przycina.
      if (CLIPS.test(style.overflowY) || (node.tagName === "MAIN" && !fixed)) {
        const box = node.getBoundingClientRect();
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
      }
    }
  }
  if (fixed) return { top, bottom };
  const root = getComputedStyle(document.documentElement);
  const px = (name: string) => Number.parseFloat(root.getPropertyValue(name)) || 0;
  return {
    top: Math.max(top, px("--sticky-header-h")),
    bottom: Math.min(bottom, window.innerHeight - px("--mbb-space")),
  };
}

/**
 * Ref warstwy ustawionej bezwzględnie przy swoim `offsetParent`, jej wysokość
 * maksymalna w pikselach (null, dopóki warstwa nie ma jeszcze pomiaru) i to,
 * czy ma stanąć nad nim.
 */
export function useRoomAbove(
  enabled: boolean,
  orBelow = false,
): [(node: HTMLElement | null) => (() => void) | undefined, number | null, boolean] {
  const [room, setRoom] = useState<number | null>(null);
  const [above, setAbove] = useState(!orBelow);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node || !enabled) return undefined;
      const measure = () => {
        const anchor = node.offsetParent ?? node.parentElement;
        if (!anchor) return;
        const box = anchor.getBoundingClientRect();
        const band = visibleBand(node);
        const up = box.top - band.top - GAP;
        const down = band.bottom - box.bottom - GAP;
        const flip = !orBelow || (down < ENOUGH && up > down);
        setAbove(flip);
        setRoom(Math.max(0, Math.floor(flip ? up : down)));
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
    [enabled, orBelow],
  );
  return [ref, room, above];
}
