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

/**
 * Pole formularza na `span` z `count` kolumn o odstępie 12 px. Gdy miejsce jest węższe od progu,
 * różnica w `clamp` staje się dodatnia i pole zajmuje cały wiersz.
 */
export const fieldWidth = (span: number, count: number): CSSProperties => ({
  width: `clamp((100% + 12px) * ${(span / count).toFixed(4)} - 12px, (${10 * count + 6}rem - 100%) * 999, 100%)`,
});

/**
 * Tekst obok obrazu albo przycisku. Gdy zostałoby mu mniej niż `min`, przechodzi do własnego
 * wiersza. Krótszy liczy się tyle, ile ma: inaczej schodziłby tam po wybraniu wyrównania, bo
 * ramka zwija się wtedy do treści mimo wolnego miejsca w kolumnie.
 */
export const besideText = (min: string): CSSProperties => ({
  flex: `1 1 ${min}`,
  maxWidth: "max-content",
});

/**
 * Karta o podanej szerokości, a przy 0 na całą kolumnę. Procentów z limitem (`w-full max-w-md`)
 * ramka zwinięta do treści nie ma od czego policzyć, więc wyrównana karta kurczyła się do napisów
 * albo znikała.
 */
export const cardWidth = (width: number | string): CSSProperties => ({
  width: width || "100vw",
  maxWidth: "100%",
});

/** Odstęp w ramce formularza: 16 px w wąskiej kolumnie, 24 px na telefonie, 32 px na stronie. */
export const BOX_PADDING = "clamp(1rem, 6.7%, 2rem)";

/**
 * Tytuł na zdjęciu: H3 motywu, a w kadrze węższym niż około 215 px mniejszy, żeby słowa nie
 * łamały się w połowie. Kadr albo jego przodek musi mieć `container-type: inline-size`.
 */
export const PHOTO_TITLE_SIZE = "min(var(--fs-h3, 26px), 12cqi)";

/** To samo, a na telefonie jedna kolumna i na tablecie najwyżej dwie (`[data-widget-grid]`). */
export const tileGrid = (count: number, min?: number) => ({
  "data-widget-grid": count,
  style: fitColumns(count, min),
});
