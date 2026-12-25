// Miejsce dymka przy wskazanym punkcie.
//
// Dymek nigdy nie wychodzi poza rysunek: odbicie w lewo wynika z braku miejsca po prawej, nie ze
// stałego progu szerokości. Na rysunku za wąskim na obie strony staje nad punktem albo pod nim, żeby
// go nie zasłonić; gdy i tam brakuje wysokości, wysuwa się na resztę karty wykresu. Gdy zasłoniłby napisy (`data-tip-avoid`), przechodzi tam, gdzie zasłania najmniej.

/** Margines bezpieczeństwa od krawędzi rysunku, w px. */
export const EDGE_PAD = 4;
/** Odsunięcie dymka od punktu, w px. */
const ANCHOR_GAP = 12;

export interface TipBox {
  left: number;
  top: number;
  w: number;
  h: number;
  /** Przygaszony napis wolno zasłonić prędzej niż pozostałe. */
  dim?: boolean;
}

interface TipAnchor {
  x: number;
  y: number;
  /** Rozmiar dymka. */
  w: number;
  h: number;
  /** Rozmiar rysunku. */
  width: number;
  height: number;
  /** Miejsce w karcie wykresu nad rysunkiem i pod nim. */
  above?: number;
  below?: number;
}

const shared = (a: TipBox, b: TipBox) =>
  Math.max(0, Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top));

export function tooltipPlace(
  { x, y, w, h, width, height, above = 0, below = 0 }: TipAnchor,
  labels: readonly TipBox[] = [],
): { left: number; top: number } {
  const across = (left: number) =>
    Math.min(Math.max(left, EDGE_PAD), Math.max(width - w - EDGE_PAD, EDGE_PAD));
  const down = (top: number) =>
    Math.min(Math.max(top, EDGE_PAD), Math.max(height - h - EDGE_PAD, EDGE_PAD));

  let left = x + ANCHOR_GAP;
  if (left + w > width - EDGE_PAD) left = x - ANCHOR_GAP - w;
  left = across(left);
  let top = down(y - h / 2);
  if (left < x + ANCHOR_GAP && left + w > x - ANCHOR_GAP) {
    left = Math.max(EDGE_PAD, Math.min(x - w / 2, width - w - EDGE_PAD));
    const over = y - h - ANCHOR_GAP;
    const under = y + ANCHOR_GAP;
    const fits = (at: number, up: number, low: number) =>
      at >= EDGE_PAD - up && at + h <= height + low - EDGE_PAD;
    top =
      [over, under].find((at) => fits(at, 0, 0)) ??
      [under, over].find((at) => fits(at, above, below)) ??
      down(y > height / 2 ? over : under);
  }
  let best = { left, top };

  const cost = (at: { left: number; top: number }) =>
    labels.reduce((sum, label) => sum + shared({ ...at, w, h }, label) * (label.dim ? 0.2 : 1), 0);
  let lowest = cost(best);
  if (lowest === 0) return best;
  for (const gap of [ANCHOR_GAP, 3 * ANCHOR_GAP, 6 * ANCHOR_GAP]) {
    const [before, after] = [
      { left: x - gap - w, top: y - gap - h },
      { left: x + gap, top: y + gap },
    ];
    for (const at of [
      { left: after.left, top: y - h / 2 },
      { left: before.left, top: y - h / 2 },
      { left: x - w / 2, top: before.top },
      { left: x - w / 2, top: after.top },
      { left: after.left, top: before.top },
      { left: after.left, top: after.top },
      { left: before.left, top: before.top },
      { left: before.left, top: after.top },
    ]) {
      const place = { left: across(at.left), top: down(at.top) };
      // Dosunięcie do krawędzi nie może położyć dymka na wskazanym punkcie.
      if (shared({ ...place, w, h }, { left: x - 2, top: y - 2, w: 4, h: 4 }) > 0) continue;
      // Odejście od punktu kosztuje tyle, co zasłonięcie skrawka nazwy.
      const next = cost(place) + 4 * (gap - ANCHOR_GAP);
      if (next < lowest) {
        lowest = next;
        best = place;
      }
    }
  }
  return best;
}
