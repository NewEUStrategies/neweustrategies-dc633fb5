// Położenie obrazu w kadrze (`object-position`) jako dwie liczby w procentach.
// Dawne pole tekstowe przyjmowało też słowa CSS („top left", „center 30%").

const WORDS: Readonly<Record<string, number>> = {
  left: 0,
  top: 0,
  center: 50,
  right: 100,
  bottom: 100,
};
const VERTICAL: ReadonlySet<string> = new Set(["top", "bottom"]);
const HORIZONTAL: ReadonlySet<string> = new Set(["left", "right"]);

export interface FocalPoint {
  x: number;
  y: number;
}

const percent = (token: string | undefined): number => {
  if (token === undefined) return 50;
  const value = WORDS[token] ?? (/^-?[\d.]+%$/.test(token) ? Number.parseFloat(token) : 50);
  return Math.min(100, Math.max(0, value));
};

/** Pusta albo nieczytelna wartość = środek, tak jak rysuje przeglądarka. */
export function parseObjectPosition(value: string): FocalPoint {
  const [first, second] = value.trim().toLowerCase().split(/\s+/);
  const swapped = VERTICAL.has(first ?? "") || HORIZONTAL.has(second ?? "");
  return swapped
    ? { x: percent(second), y: percent(first) }
    : { x: percent(first || undefined), y: percent(second) };
}

export const objectPosition = ({ x, y }: FocalPoint): string => `${x}% ${y}%`;
