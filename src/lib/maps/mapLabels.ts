// Rozmieszczenie nazw na mapie świata.
//
// Nazwa ma stały rozmiar w pikselach, a mapa rośnie i maleje razem z kolumną, więc układ dobry
// na pełnej szerokości zlepiał nazwy na telefonie. Serwer nie zna szerokości mapy, dlatego każda
// nazwa dostaje JEDNO miejsce przy swojej kropce, wybrane tak, żeby do jak najmniejszej mapy nie
// nachodziła na sąsiadów, oraz najmniejszą szerokość mapy, przy której się mieści (`from`).
// Poniżej niej nazwa pokazuje się po wskazaniu kropki. Miejsca i progi rysuje `world-map.css`.
//
// Rachunek jest czysty i zależy tylko od danych, więc serwer i przeglądarka dają ten sam układ.
import {
  arcLift,
  pointPercent,
  type Point2D,
  type ResolvedArc,
  type ResolvedMarker,
  type ViewBox,
} from "./worldMapGeo";

/** Miejsce nazwy względem kropki: strona świata, a z „2" - o jeden wiersz dalej. */
export type LabelSpot = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "n2" | "s2";

export interface LabelPlace {
  spot: LabelSpot;
  /** Od jakiej szerokości mapy (px) jest miejsce na nazwę: 0 = zawsze, `null` = nigdy. */
  from: number | null;
}

/** Szerokości mapy, od których wolno pokazać nazwę - te same progi stoją w `world-map.css`. */
export const LABEL_STEPS = [240, 320, 400, 500, 640, 800, 1000] as const;

/** Odstęp nazwy od środka kropki i wysunięcie rogu nazwy - jak w `world-map.css`. */
const GAP = 9;
const CORNER = 8;
/** Prześwit między nazwami oraz między nazwą a krawędzią mapy. */
const CLEAR = 3;

type Range = readonly [min: number, max: number];
type Box = readonly [left: number, top: number, width: number, height: number];

/** Dwie wielkości nazwy: na małej mapie jest mniejsza i bez roli (`world-map.css`). */
const COMPACT = { widths: [160, 500] as Range, name: 10, text: 110, padX: 14, padY: 6, photo: 16 };
const FULL = { widths: [500, 1600] as Range, name: 11, text: 150, padX: 18, padY: 8, photo: 20 };
const ROLE = { font: 9.5, line: 11.4 };

/** Miejsca od najchętniej wybieranego: dopłata i lewy górny róg nazwy względem kropki. */
const SPOTS: ReadonlyArray<
  readonly [spot: LabelSpot, cost: number, at: (w: number, h: number) => readonly [number, number]]
> = [
  ["n", 0, (w, h) => [-w / 2, -GAP - h]],
  ["s", 0.4, (w) => [-w / 2, GAP]],
  ["e", 0.4, (_, h) => [GAP, -h / 2]],
  ["w", 0.4, (w, h) => [-GAP - w, -h / 2]],
  ["ne", 0.8, (_, h) => [-CORNER, -GAP - h]],
  ["nw", 0.8, (w, h) => [CORNER - w, -GAP - h]],
  ["se", 0.8, () => [-CORNER, GAP]],
  ["sw", 0.8, (w) => [CORNER - w, GAP]],
  ["n2", 1.6, (w, h) => [-w / 2, -GAP - 4 - 2 * h]],
  ["s2", 1.6, (w, h) => [-w / 2, GAP + 4 + h]],
];

const DOT: Box = [-3, -3, 6, 6];

/** Szerokość i liczba wierszy tekstu łamanego na słowach; bez pomiaru, z lekkim zapasem. */
function textBox(text: string, font: number, max: number): { width: number; lines: number } {
  const em = (s: string) =>
    [...s].reduce((sum, ch) => sum + (ch === ch.toLowerCase() ? 0.55 : 0.72), 0) * font;
  let lines = 0;
  let line = 0;
  let width = 0;
  for (const word of text.trim().split(/\s+/)) {
    const w = em(word);
    if (lines === 0 || line + 0.3 * font + w > max) {
      lines += Math.max(1, Math.ceil(w / max));
      line = w % max || w;
    } else line += 0.3 * font + w;
    width = Math.max(width, w > max ? max : line);
  }
  return { width: lines > 1 ? max : width, lines };
}

function chipSize(point: ResolvedMarker["point"], size: typeof FULL): [number, number] {
  const name = textBox(point.label ?? "", size.name, size.text);
  const role =
    size === FULL && point.role
      ? textBox(point.role, ROLE.font, size.text)
      : { width: 0, lines: 0 };
  const text = name.lines * size.name * 1.25 + role.lines * ROLE.line;
  return [
    Math.max(name.width, role.width) + size.padX + (point.avatar ? size.photo + 6 : 0),
    Math.max(text, point.avatar ? size.photo : 0) + size.padY,
  ];
}

/** Największa szerokość mapy, przy której dwa prostokąty przy swoich kropkach nachodzą na siebie. */
function overlapUpTo(a: Point2D, boxA: Box, b: Point2D, boxB: Box, clear: number, widths: Range) {
  let [lo, hi] = widths;
  for (let k = 0; k < 2; k++) {
    const d = k === 0 ? b.x - a.x : b.y - a.y;
    const min = boxA[k] - boxB[k] - boxB[k + 2] - clear;
    const max = boxA[k] + boxA[k + 2] - boxB[k] + clear;
    if (d === 0) {
      if (min >= 0 || max <= 0) return 0;
      continue;
    }
    lo = Math.max(lo, Math.min(min / d, max / d));
    hi = Math.min(hi, Math.max(min / d, max / d));
  }
  return lo < hi ? hi : 0;
}

/** Najmniejsza szerokość mapy, od której nazwa mieści się w jej ramce (`Infinity` = nigdy). */
function fitsFrom(dot: Point2D, [left, top, w, h]: Box, ratio: number, [min, max]: Range) {
  let from = min;
  for (const [share, inset] of [
    [dot.x, left],
    [1 - dot.x, -left - w],
    [dot.y, top],
    [ratio - dot.y, -top - h],
  ]) {
    const need = CLEAR - inset;
    if (share * max < need) return Infinity;
    if (share > 0) from = Math.max(from, need / share);
  }
  return from;
}

/** Punkty na łukach, które nazwa powinna w miarę możności zostawić odkryte. */
function arcPoints(arcs: ReadonlyArray<ResolvedArc>): Point2D[] {
  return arcs.flatMap(({ startPoint: a, endPoint: b }) => {
    const top = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - arcLift(a, b) };
    return [0.15, 0.3, 0.4, 0.5, 0.6, 0.7, 0.85].map((t) => ({
      x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * top.x + t * t * b.x,
      y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * top.y + t * t * b.y,
    }));
  });
}

/**
 * Miejsce każdej nazwy na mapie, w kolejności znaczników.
 *
 * Gdy dwie nazwy nie mieszczą się obok siebie, ustępuje punkt o mniejszej liczbie połączeń,
 * a przy równej - późniejszy na liście. Układ zaczyna się od nazw nad kropkami i jest poprawiany
 * po jednej, dopóki łączny koszt maleje: najdroższe jest chowanie nazwy na szerszej mapie, potem
 * zakrycie cudzej kropki lub łuku, a na końcu odejście od miejsca nad kropką.
 */
export function placeLabels(
  markers: ReadonlyArray<ResolvedMarker>,
  arcs: ReadonlyArray<ResolvedArc>,
  view: ViewBox,
): Map<string, LabelPlace> {
  const ratio = view.h / view.w;
  // Położenie w ułamkach SZEROKOŚCI mapy, żeby oba kierunki skalowały się jedną liczbą.
  const at = (p: Point2D): Point2D => {
    const { left, top } = pointPercent(view, p);
    return { x: left / 100, y: (top / 100) * ratio };
  };
  const links = (m: ResolvedMarker) =>
    arcs.filter((a) => a.startPoint.x === m.xy.x && a.startPoint.y === m.xy.y).length;
  const items = markers
    .filter((m) => m.point.label)
    .map((m) => ({ marker: m, dot: at(m.xy), links: links(m) }))
    .sort((a, b) => b.links - a.links);
  const dots = markers.map((m) => at(m.xy));
  const path = arcPoints(arcs).map(at);

  const options = items.map(({ marker, dot }) => {
    const sizes = [FULL, COMPACT].map((s) => ({ s, wh: chipSize(marker.point, s) }));
    return SPOTS.map(([spot, cost, corner]) => {
      const boxes = sizes.map(({ s, wh: [w, h] }) => ({
        box: [...corner(w, h), w, h] as Box,
        widths: s.widths,
      }));
      const [full, compact] = boxes.map(({ box, widths }) => fitsFrom(dot, box, ratio, widths));
      const covers = (p: Point2D, box: Box, scale: number) => {
        const x = (p.x - dot.x) * scale - box[0];
        const y = (p.y - dot.y) * scale - box[1];
        return x > 0 && x < box[2] && y > 0 && y < box[3];
      };
      let extra = cost;
      for (const d of dots) {
        if (d.x === dot.x && d.y === dot.y) continue;
        const upTo = boxes.reduce(
          (max, { box, widths }) => Math.max(max, overlapUpTo(dot, box, d, DOT, 0, widths)),
          0,
        );
        extra += upTo / 400;
      }
      for (const p of path) {
        if (covers(p, boxes[0].box, 800)) extra += 0.2;
        if (covers(p, boxes[1].box, 320)) extra += 0.1;
      }
      return { spot, extra, boxes, from: full > FULL.widths[0] ? full : compact };
    });
  });

  // Zderzenia par: od jakiej szerokości mapy dwie nazwy w tych miejscach już się nie stykają.
  const n = items.length;
  const s = SPOTS.length;
  const clash = new Float64Array(n * s * n * s);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < i; j++)
      for (let a = 0; a < s; a++)
        for (let b = 0; b < s; b++) {
          const upTo = (k: number) =>
            overlapUpTo(
              items[i].dot,
              options[i][a].boxes[k].box,
              items[j].dot,
              options[j][b].boxes[k].box,
              CLEAR,
              options[i][a].boxes[k].widths,
            );
          clash[(i * s + a) * n * s + j * s + b] = upTo(0) || upTo(1);
        }

  const from = (pick: number[], i: number) => {
    let width = options[i][pick[i]].from;
    for (let j = 0; j < i; j++) {
      width = Math.max(width, clash[(i * s + pick[i]) * n * s + j * s + pick[j]]);
    }
    return width;
  };
  const cost = (pick: number[]) => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const hidden = Math.max(0, Math.min(from(pick, i), FULL.widths[1]) - COMPACT.widths[0]) / 100;
      sum += hidden * hidden + options[i][pick[i]].extra;
    }
    return sum;
  };
  // Poprawianie po jednej nazwie zależy od układu początkowego, więc startuje z kilku.
  let best: number[] = [];
  let lowest = Infinity;
  for (let start = 0; start < (n > 24 ? 1 : 8); start++) {
    const pick = items.map(() => start);
    let sum = cost(pick);
    for (let round = 0, changed = true; changed && round < 6; round++) {
      changed = false;
      for (let i = 0; i < n; i++) {
        let keep = pick[i];
        for (let a = 0; a < s; a++) {
          pick[i] = a;
          const next = cost(pick);
          if (next < sum - 1e-9) {
            sum = next;
            keep = a;
            changed = true;
          }
        }
        pick[i] = keep;
      }
    }
    if (sum < lowest - 1e-9) {
      lowest = sum;
      best = pick;
    }
  }

  return new Map(
    items.map(({ marker }, i) => {
      const width = from(best, i);
      const step = LABEL_STEPS.find((w) => w >= width) ?? null;
      const { spot } = options[i][best[i]];
      return [marker.key, { spot, from: width <= COMPACT.widths[0] ? 0 : step }];
    }),
  );
}
