// Napisy na rysunku bez nachodzenia na siebie i bez ucinania na krawędzi:
// nazwy, liczby osi wartości, punkty. (Oś KATEGORII ma drabinę w `labels.ts`.)
import { CATEGORY_LABEL_MAX_WIDTH, MIN_INNER_W, PAD_SIDE } from "./geometry";
import { visibleIndices } from "./labels";

/**
 * Najszersza kolumna nazw przy lewej krawędzi. W wąskiej kolumnie strony sufit
 * jest niższy, bo pełny wypychał cały rysunek poza kartę.
 */
export function labelColumnMax(width: number): number {
  return Math.min(CATEGORY_LABEL_MAX_WIDTH, width - PAD_SIDE - MIN_INNER_W);
}

/**
 * Prawy margines osi, której ostatnia liczba stoi ŚRODKIEM na końcu pola: połowa
 * liczby ma się zmieścić w rysunku, bo pobrany obraz ucina to, co wystaje.
 * W kolumnie węższej niż telefon pole ma pierwszeństwo.
 */
export function lastTickPad(tickWidth: number, width: number): number {
  return Math.max(PAD_SIDE, Math.min(tickWidth / 2, width / 10));
}

/** Napis skrócony wielokropkiem do `room` pikseli; pełny podaje wtedy render. */
export function clipToWidth(text: string, room: number, measure: (text: string) => number): string {
  if (measure(text) <= room) return text;
  let n = text.length - 1;
  while (n > 1 && measure(`${text.slice(0, n)}…`) > room) n -= 1;
  return `${text.slice(0, n).trimEnd()}…`;
}

/**
 * Napisy osi ze skróconymi skrajnymi. Te dwa niosą zakres osi, więc stoją oba: gdy razem
 * nie mieszczą się w `room`, skracany jest dłuższy, a gdy oba są długie - oba do połowy.
 */
export function clipEnds(
  labels: readonly string[],
  room: number,
  measure: (text: string) => number,
): string[] {
  const out = [...labels];
  const last = out.length - 1;
  if (last < 1) return out.map((label) => clipToWidth(label, room, measure));
  const [a, b] = [measure(out[0]), measure(out[last])];
  if (a + b > room) {
    out[0] = clipToWidth(out[0], Math.max(room / 2, room - b), measure);
    out[last] = clipToWidth(out[last], Math.max(room / 2, room - a), measure);
  }
  return out;
}

/**
 * Nazwa pod osią, wyśrodkowana na `x`, z `half` pikselami na każdą stronę. Przy
 * krawędzi rysunku odsuwa się od niej, zamiast za nią wyjść, a skracana jest
 * dopiero wtedy, gdy i tam się nie mieści.
 */
export function axisName(
  name: string,
  { x, half, width }: { x: number; half: number; width: number },
  measure: (text: string) => number,
): { text: string; x: number } {
  const text = clipToWidth(name, Math.min(half, x) + Math.min(half, width - x), measure);
  const reach = measure(text) / 2;
  return { text, x: Math.max(reach, Math.min(width - reach, x)) };
}

/** Prześwit, przy którym dwa napisy obok siebie nie czytają się jak jeden. */
const GAP_PX = 4;

/**
 * Liczby osi, które mieszczą się obok siebie na odcinku `span`. W wąskiej
 * kolumnie zostaje co n-ta, ale skrajne zawsze, bo niosą zakres osi; gdy nawet
 * one się nie mieszczą, zostaje sam początek.
 */
export function spacedTicks(
  ticks: readonly number[],
  labelWidth: (tick: number) => number,
  span: number,
): number[] {
  const widest = Math.max(0, ...ticks.map(labelWidth));
  const step = Math.ceil(((widest + GAP_PX) * (ticks.length - 1)) / span);
  if (step >= ticks.length) return ticks.slice(0, 1);
  return visibleIndices(ticks.length, step).map((i) => ticks[i]);
}

/** Prostokąt w pikselach rysunku. */
export interface LabelBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Miejsce napisu: `y` to jego ŚRODEK w pionie, korektę linii pisma dokłada render. */
export interface LabelPlace {
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
}

interface Obstacles {
  /** Pole rysunku: napis poza nie nie wychodzi. */
  plot: LabelBox;
  /** Na tym napis nie stanie nigdy. */
  busy: readonly LabelBox[];
  /** Tego omija, dopóki ma inne wolne miejsce. */
  avoid: readonly LabelBox[];
}

export const hits = (a: LabelBox, others: readonly LabelBox[]): boolean =>
  others.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);

/** Odcinek jako ciąg małych prostokątów - przeszkoda dla napisów. */
export function segmentBoxes(line: { x1: number; y1: number; x2: number; y2: number }): LabelBox[] {
  const count = Math.ceil(Math.hypot(line.x2 - line.x1, line.y2 - line.y1) / 6);
  const at = (i: number): [number, number] => [
    line.x1 + ((line.x2 - line.x1) * i) / count,
    line.y1 + ((line.y2 - line.y1) * i) / count,
  ];
  return Array.from({ length: count }, (_, i) => {
    const [ax, ay] = at(i);
    const [bx, by] = at(i + 1);
    return {
      left: Math.min(ax, bx),
      right: Math.max(ax, bx),
      top: Math.min(ay, by),
      bottom: Math.max(ay, by),
    };
  });
}

/** Obok kropki stojącej na skraju pola napis wystaje za nie o piksel - tyle wolno. */
const EDGE_SLACK_PX = 1.5;

/** Pierwsze wolne z podanych miejsc razem z zajętym prostokątem albo `null`. */
export function placeLabel(
  places: readonly LabelPlace[],
  { width, height }: { width: number; height: number },
  { plot, busy, avoid }: Obstacles,
): (LabelPlace & { box: LabelBox }) | null {
  const free = places
    .map((place) => {
      const left = place.x - { start: 0, middle: width / 2, end: width }[place.anchor];
      const top = place.y - height / 2;
      return { ...place, box: { left, right: left + width, top, bottom: top + height } };
    })
    .filter(
      ({ box }) =>
        box.left >= plot.left - EDGE_SLACK_PX &&
        box.right <= plot.right + EDGE_SLACK_PX &&
        box.top >= plot.top - EDGE_SLACK_PX &&
        box.bottom <= plot.bottom + EDGE_SLACK_PX &&
        !hits(box, busy),
    );
  return free.find(({ box }) => !hits(box, avoid)) ?? free[0] ?? null;
}

/**
 * Miejsce nazwy każdego punktu. Punkt nie ma osi kategorii, więc jego nazwa może
 * stać tylko przy nim: po prawej, po lewej, nad albo pod kropką - w tej
 * kolejności, `offset` od środka kropki. Miejsce, z którego bliżej do cudzej
 * kropki, odpada, bo nazwa podpisałaby sąsiada. Gdy nie zostaje żadne, nazwy na
 * rysunku nie ma: jest w dymku i w tabeli danych. Kolejność punktów to
 * pierwszeństwo.
 */
export function placePointLabels(
  points: readonly { x: number; y: number; width: number }[],
  { offset, height, plot, busy, avoid }: Obstacles & { offset: number; height: number },
): (LabelPlace | null)[] {
  const taken = [...busy];
  return points.map((point) => {
    if (point.width <= 0) return null;
    const { x, y } = point;
    const width = point.width + GAP_PX;
    // Nad kropką i pod nią nazwa przy brzegu przesuwa się do środka pola.
    const middle = Math.min(plot.right - width / 2, Math.max(plot.left + width / 2, x));
    const places: LabelPlace[] = [
      { x: x + offset, y, anchor: "start" },
      { x: x - offset, y, anchor: "end" },
      { x: middle, y: y - offset - height / 2, anchor: "middle" },
      { x: middle, y: y + offset + height / 2, anchor: "middle" },
    ];
    const place = placeLabel(
      places.filter((p) => {
        const far = (dot: { x: number; y: number }) => Math.hypot(dot.x - p.x, dot.y - p.y);
        return points.every((other) => far(other) >= far(point));
      }),
      { width, height },
      { plot, busy: taken, avoid },
    );
    if (place) taken.push(place.box);
    return place;
  });
}
