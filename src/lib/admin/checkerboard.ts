/** Szachownica pod przezroczystym kolorem albo obrazem (wartość `background`). */
export const checkerboard = (color: string, percent: number, sizePx: number): string =>
  `repeating-conic-gradient(color-mix(in oklab, ${color} ${percent}%, transparent) 0 25%, transparent 0 50%) 0 0 / ${sizePx}px ${sizePx}px`;
