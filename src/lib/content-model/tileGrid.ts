import type { CSSProperties } from "react";

/**
 * Siatka kafelków w obu edytorach: najwyżej `count` kolumn, każda co najmniej `min` px. Liczba
 * kolumn zależy od miejsca, w którym stoi siatka, a nie od szerokości ekranu: trzy kolumny
 * w ćwiartce sekcji albo w bloku „Kolumny" ucinały słowa w połowie. Domyślne `min` pozwala
 * zmieścić wybraną liczbę kolumn w kolumnie artykułu, a 1.5rem to największy odstęp tych siatek.
 */
export const fitColumns = (count: number, min = Math.min(176, Math.floor(700 / count))) =>
  ({
    "--tile-min": `${min}px`,
    gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, max(${min}px, 100% / ${count} - 1.5rem)), 1fr))`,
  }) as CSSProperties;

/** To samo, a na telefonie jedna kolumna i na tablecie najwyżej dwie (`[data-widget-grid]`). */
export const tileGrid = (count: number, min?: number) => ({
  "data-widget-grid": count,
  style: fitColumns(count, min),
});
