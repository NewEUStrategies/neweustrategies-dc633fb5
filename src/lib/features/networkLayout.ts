// Układ sieci powiązań: węzły na okręgu, nazwy po jego zewnętrznej stronie.
//
// Okrąg zajmuje miejsce, które zostaje po nazwach, więc nazwa nie wychodzi poza rysunek. Na telefonie
// wydłuża się w pionie, a w szerokiej kolumnie w poziomie. Nazwy po bokach rozsuwają się tylko o tyle,
// ile trzeba, żeby na siebie nie nachodziły. Gdy nazwa odeszłaby od swojego węzła albo na okrąg
// zostałoby za mało miejsca, węzły dostają numery.
import { wrapLabel } from "@/lib/charts/labels";

const PAD = 4;
/** Odstęp napisu od środka węzła. */
const OFFSET = 12;
/** Odstęp między sąsiednimi napisami. */
const BETWEEN = 3;
/** Mniejszy okrąg z nazwami jest gorszy od większego z numerami. */
const MIN_RADIUS = { x: 36, y: 48 };
/** Dalej od węzła nazwa czyta się jak podpis sąsiada. */
const MAX_DISTANCE = 30;

export interface NodeText {
  x: number;
  /** Środek nazwy w pionie. */
  y: number;
  anchor: "start" | "middle" | "end";
  lines: string[];
}

export interface NetworkLayout {
  nodes: { x: number; y: number; text: NodeText | null }[];
  cx: number;
  cy: number;
}

/**
 * Najbliższe życzeniom położenia, między którymi zostają podane odstępy, w granicach od `low` do
 * `high`. Sąsiedzi, którzy się nie mieszczą, dzielą przesunięcie po równo.
 */
function spread(want: number[], gaps: number[], low: number, high: number): number[] {
  const offset: number[] = [];
  want.forEach((_, i) => offset.push(i === 0 ? 0 : offset[i - 1] + gaps[i - 1]));
  const groups: { sum: number; n: number }[] = [];
  want.forEach((at, i) => {
    groups.push({ sum: at - offset[i], n: 1 });
    while (groups.length > 1) {
      const [a, b] = groups.slice(-2);
      if (a.sum / a.n <= b.sum / b.n) break;
      groups.splice(-2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  });
  const top = Math.max(low, high - (offset.at(-1) ?? 0));
  return groups
    .flatMap(({ sum, n }) => Array<number>(n).fill(Math.min(Math.max(sum / n, low), top)))
    .map((at, i) => at + offset[i]);
}

/** Układ dla podanego rozmiaru; `keyed` = numery zamiast nazw. Null, gdy nazwy się nie mieszczą. */
export function networkLayout(
  labels: readonly string[],
  width: number,
  height: number,
  lineHeight: number,
  measure: (text: string) => number,
  keyed: boolean,
): NetworkLayout | null {
  const cx = width / 2;
  const cy = height / 2;
  const word = Math.max(...labels.flatMap((label) => label.split(/\s+/)).map(measure));
  const room = Math.min(width * 0.3, Math.max(width * 0.2, word));
  const texts: { lines: string[]; w: number; h: number; cos: number; sin: number }[] = [];
  for (const [i, label] of labels.entries()) {
    const angle = (i / labels.length) * Math.PI * 2 - Math.PI / 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // Na samej górze i na samym dole nazwa stoi nad albo pod węzłem, wszędzie indziej z boku.
    const space = Math.abs(cos) > 0.01 ? room : width * 0.6;
    const lines = keyed ? [String(i + 1)] : wrapLabel(label, space, measure, 3);
    if (!lines) return null;
    const w = Math.max(...lines.map(measure));
    texts.push({ lines, w, h: lines.length * lineHeight, cos, sin });
  }
  const beside = texts.map((text) => keyed || Math.abs(text.cos) > 0.01);
  const widest = Math.max(0, ...texts.map((text, i) => (beside[i] ? text.w : 0)));
  const tallest = keyed
    ? lineHeight
    : Math.max(0, ...texts.map((text, i) => (beside[i] ? 0 : text.h)));
  const across = cx - PAD - widest - OFFSET;
  const down = cy - PAD - (tallest > 0 ? tallest + OFFSET : lineHeight / 2);
  const stretch = Math.min(3, Math.max(1.6, labels.length / 4));
  const ry = Math.max(12, Math.min(down, across * stretch));
  const rx = Math.max(12, Math.min(across, ry * 1.35));
  const nodes: NetworkLayout["nodes"] = texts.map(({ cos, sin }) => ({
    x: cx + cos * rx,
    y: cy + sin * ry,
    text: null,
  }));

  if (keyed) {
    const at = texts.map(({ lines, w, h, cos, sin }) => ({
      x: cx + cos * (rx + OFFSET - 2 + w / 2),
      y: cy + sin * (ry + OFFSET - 4 + h / 2),
      w,
      lines,
    }));
    const meets = (i: number, k: number) =>
      Math.abs(at[i].x - at[k].x) < (at[i].w + at[k].w) / 2 + BETWEEN &&
      Math.abs(at[i].y - at[k].y) < lineHeight;
    // Bardzo dużo węzłów w małym miejscu: numer ma co n-ty, resztę nazw podaje dymek.
    let every = 1;
    while (at.some((_, i) => i % every === 0 && i + every < at.length && meets(i, i + every)))
      every++;
    for (const [i, { x, y, lines }] of at.entries()) {
      const last = i > 0 && i + every >= at.length;
      if (i % every === 0 && !(last && meets(i, 0)))
        nodes[i].text = { x, y, anchor: "middle", lines };
    }
    return { nodes, cx, cy };
  }

  if (rx < MIN_RADIUS.x || ry < MIN_RADIUS.y) return null;
  const outer = { x: rx + OFFSET, y: ry + OFFSET };
  const boxes: { left: number; right: number; y: number; h: number }[] = [];
  for (const [i, { lines, w, h, sin }] of texts.entries()) {
    if (beside[i]) continue;
    const y = cy + sin * (outer.y + h / 2);
    nodes[i].text = { x: cx, y, anchor: "middle", lines };
    boxes[i] = { left: cx - w / 2, right: cx + w / 2, y, h };
  }
  /** Nazwa z boku mija nazwę nad albo pod okręgiem, jeżeli zaczyna się za nią. */
  const limit = (i: number, end: number) => {
    const centred = texts.find(({ sin }, k) => !beside[k] && sin * end > 0);
    if (!centred || Math.abs(texts[i].cos) * outer.x > centred.w / 2 + OFFSET) return cy - PAD;
    return outer.y - BETWEEN;
  };

  for (const side of [1, -1]) {
    const column = texts
      .map((_, i) => i)
      .filter((i) => beside[i] && texts[i].cos * side > 0)
      .sort((a, b) => texts[a].sin - texts[b].sin);
    if (column.length === 0) continue;
    const tall = column.map((i) => texts[i].h);
    const gaps = column.slice(1).map((_, k) => (tall[k] + tall[k + 1]) / 2 + BETWEEN);
    const low = cy - limit(column[0], -1) + tall[0] / 2;
    const high = cy + limit(column[column.length - 1], 1) - tall[tall.length - 1] / 2;
    if (gaps.reduce((sum, gap) => sum + gap, 0) > high - low) return null;
    // Na wysokości środka okręgu nazwa stoi wprost obok węzła, a bliżej góry i dołu coraz bardziej
    // nad nim albo pod nim. Dzięki temu nie musi odsuwać się w bok, żeby ominąć okrąg.
    const want = column.map((i) => {
      const { sin, h } = texts[i];
      return cy + sin * (outer.y + (Math.abs(sin) * h) / 2);
    });
    const at = spread(want, gaps, low, high);
    for (const [k, i] of column.entries()) {
      const { lines, w, h, cos } = texts[i];
      const near = Math.min(1, Math.max(0, Math.abs(at[k] - cy) - h / 2) / outer.y);
      const x = cx + side * outer.x * Math.max(Math.sqrt(1 - near * near), Math.abs(cos));
      nodes[i].text = { x, y: at[k], anchor: side > 0 ? "start" : "end", lines };
      boxes[i] = {
        left: side > 0 ? x : x - w,
        right: side > 0 ? x + w : x,
        y: at[k],
        h,
      };
    }
  }

  // Nazwa ma stać najbliżej swojego węzła. Inaczej czytałaby się jak podpis sąsiada.
  for (const [i, box] of boxes.entries()) {
    const away = nodes.map(({ x, y }) =>
      Math.hypot(
        Math.max(box.left - x, x - box.right, 0),
        Math.max(Math.abs(y - box.y) - box.h / 2, 0),
      ),
    );
    if (away[i] > MAX_DISTANCE || away.some((far, k) => k !== i && far <= away[i])) return null;
  }
  return { nodes, cx, cy };
}
