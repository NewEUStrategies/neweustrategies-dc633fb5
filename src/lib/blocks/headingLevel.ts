/** H1 to tytuł wpisu, więc nagłówki treści zaczynają się od H2. */
export const HEADING_LEVELS = [2, 3, 4, 5] as const;

export type HeadingLevel = (typeof HEADING_LEVELS)[number];

/**
 * Poziom, na którym nagłówek jest na stronie - ten sam w edytorze, w treści
 * i w spisie treści. Import potrafi zapisać `1`, ułamek albo tekst.
 */
export function headingLevel(stored: unknown): HeadingLevel {
  const level = Math.round(Number(stored ?? 2)) || 2;
  return Math.min(5, Math.max(2, level)) as HeadingLevel;
}
