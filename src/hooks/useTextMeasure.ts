// Szerokość napisów w czcionce elementu. Na serwerze i w pierwszej klatce to podany szacunek (HTML
// musi być ten sam po obu stronach), po zamontowaniu pomiar kanwą, ponowiony, gdy czcionka strony
// wczyta się później.
import { useEffect, useMemo, useState, type RefObject } from "react";
import { measureLabelWidth } from "@/lib/charts/measureText";

export function useTextMeasure(
  ref: RefObject<Element | null>,
  size: number,
  weight: number,
  estimate: (text: string) => number,
): (text: string) => number {
  const [font, setFont] = useState<{ family: string } | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () => {
      if (alive && ref.current) setFont({ family: getComputedStyle(ref.current).fontFamily });
    };
    read();
    if (document.fonts?.status === "loading") void document.fonts.ready.then(read);
    return () => {
      alive = false;
    };
  }, [ref]);
  return useMemo(() => {
    const known = new Map<string, number>();
    return (text) => {
      let width = known.get(text);
      if (width === undefined) {
        const measured = font && measureLabelWidth(text, size, weight, font.family || undefined);
        width = measured ?? estimate(text);
        known.set(text, width);
      }
      return width;
    };
  }, [font, size, weight, estimate]);
}
