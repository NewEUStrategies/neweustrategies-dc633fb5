// Szerokość dowolnego napisu na rysunku, bezpieczna dla hydratacji.
//
// Na serwerze i w pierwszym renderze szacunek, po zamontowaniu pomiar kanwą,
// ponowiony, gdy czcionki wczytają się później.
import { useEffect, useMemo, useState } from "react";
import { estimateLabelWidth, measureLabelWidth, resolveChartFontFamily } from "./measureText";

export type TextWidth = (text: string, fontSize: number, fontWeight?: number) => number;

export function useTextWidth(): TextWidth {
  const [pass, setPass] = useState(0);
  useEffect(() => {
    let alive = true;
    setPass(1);
    if (document.fonts?.status === "loading")
      void document.fonts.ready.then(() => alive && setPass(2)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return useMemo<TextWidth>(() => {
    if (pass === 0) return estimateLabelWidth;
    const family = resolveChartFontFamily();
    // Liczby na wykresach mają cyfry jednakowej szerokości (`tabular-nums`),
    // a kanwa zna tylko proporcjonalne, w których „1" jest o połowę węższa.
    // Szerokość cyfry tabelarycznej ma ósemka.
    return (text, fontSize, fontWeight) =>
      measureLabelWidth(text.replace(/\d/g, "8"), fontSize, fontWeight, family) ??
      estimateLabelWidth(text, fontSize);
  }, [pass]);
}
