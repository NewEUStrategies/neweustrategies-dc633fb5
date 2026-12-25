// Rozmieszczenie nazw miejscowości na mapie świata i na mapie połączeń.
//
// Nazwa ma stały rozmiar w pikselach, a mapa rośnie i maleje razem z kolumną, więc układ dobry
// na pełnej szerokości zlepiał nazwy na telefonie. Serwer nie zna szerokości mapy, dlatego układ
// powstaje osobno dla mapy szerokiej, małej i najmniejszej (`LabelSize`), a w każdym z nich nazwa
// ma jedno miejsce przy swojej kropce i najmniejszą szerokość mapy, przy której się mieści (`from`).
// Poniżej niej pokazuje się po wskazaniu kropki. Mapa rysowana dopiero w przeglądarce podaje
// swoją szerokość wprost. Miejsca i progi trafiają do CSS z tych samych liczb (`LABEL_PLACES_CSS`).
//
// Rachunek jest czysty i zależy tylko od danych, więc serwer i przeglądarka dają ten sam układ.
import { pointPercent, type Point2D, type ResolvedArc, type ViewBox } from "./worldMapGeo";

/** Miejsce nazwy względem kropki: strona świata, a z „2" - o jeden wiersz dalej. */
export type LabelSpot = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "n2" | "s2";

/** Miejscowość na mapie, z nazwą albo bez. */
export interface MapPlace {
  key: string;
  xy: Point2D;
  point: { label?: string; href?: string; avatar?: string; role?: string };
  /** Gdy dwie nazwy się nie mieszczą, ustępuje miejscowość o mniejszej wadze. */
  weight: number;
}

export interface LabelPlace {
  spot: LabelSpot;
  /** Od jakiej szerokości mapy (px) jest miejsce na nazwę: 0 = zawsze, `null` = nigdy. */
  from: number | null;
}

type Range = readonly [min: number, max: number];
type Box = readonly [left: number, top: number, width: number, height: number];

/** Mapa węższa niż tyle pikseli ma mniejsze nazwy, bez roli osoby (`map-labels.css`). */
export const SMALL_MAP = 500;
/** Poniżej tej szerokości, czyli w wąskiej kolumnie, nazwy dostają trzeci układ. */
const TINY_MAP = 230;

const SMALL_CHIP = { name: 10, text: 110, padX: 14, padY: 6, photo: 16 };
const SIZES = {
  wide: { widths: [SMALL_MAP, 1600] as Range, name: 11, text: 150, padX: 18, padY: 8, photo: 20 },
  small: { widths: [TINY_MAP, SMALL_MAP] as Range, ...SMALL_CHIP },
  tiny: { widths: [160, TINY_MAP] as Range, ...SMALL_CHIP },
};
export type LabelSize = keyof typeof SIZES;
export const LABEL_SIZES: readonly LabelSize[] = ["wide", "small", "tiny"];
export type LabelLayout = Record<LabelSize, ReadonlyMap<string, LabelPlace>>;
const ROLE = { font: 9.5, line: 11.4 };
/** Szerokości mapy, od których wolno pokazać nazwę; gęsto tam, gdzie leżą małe mapy. */
const STEPS = [
  170, 180, 190, 200, 210, 220, 240, 260, 280, 300, 320, 340, 360, 400, 440, 560, 640, 720, 800,
  900, 1000, 1200,
];

/** Odstęp nazwy od środka kropki i wysunięcie rogu nazwy. */
const GAP = 9;
const CORNER = 8;
/** Prześwit między nazwami oraz między nazwą a krawędzią mapy. */
const CLEAR = 3;

/**
 * Miejsca od najchętniej wybieranego: dopłata, lewy górny róg nazwy względem kropki i to samo
 * w CSS - przesunięcie nazwy (x, y) oraz kreska do kropki (left, top, width, height).
 */
const SPOTS: ReadonlyArray<
  readonly [
    spot: LabelSpot,
    cost: number,
    at: (w: number, h: number) => readonly [number, number],
    css: string,
  ]
> = [
  ["n", 0, (w, h) => [-w / 2, -GAP - h], "-50%|-100% - 9px|50%|100%|1px|7px"],
  ["s", 0.4, (w) => [-w / 2, GAP], "-50%|9px|50%|-7px|1px|7px"],
  ["e", 0.4, (_, h) => [GAP, -h / 2], "9px|-50%|-7px|50%|7px|1px"],
  ["w", 0.4, (w, h) => [-GAP - w, -h / 2], "-100% - 9px|-50%|100%|50%|7px|1px"],
  ["ne", 0.8, (_, h) => [-CORNER, -GAP - h], "-8px|-100% - 9px|8px|100%|1px|7px"],
  ["nw", 0.8, (w, h) => [CORNER - w, -GAP - h], "8px - 100%|-100% - 9px|100% - 8px|100%|1px|7px"],
  ["se", 0.8, () => [-CORNER, GAP], "-8px|9px|8px|-7px|1px|7px"],
  ["sw", 0.8, (w) => [CORNER - w, GAP], "8px - 100%|9px|100% - 8px|-7px|1px|7px"],
  ["n2", 1.6, (w, h) => [-w / 2, -GAP - 4 - 2 * h], "-50%|-200% - 13px|50%|100%|1px|100% + 11px"],
  ["s2", 1.6, (w, h) => [-w / 2, GAP + 4 + h], "-50%|100% + 13px|50%|-100% - 11px|1px|100% + 11px"],
];

/** Kreska nazwy odsuniętej o wiersz: przechodzi tamtędy, gdzie zwykle stoi nazwa sąsiedniej kropki. */
const farLine = (spot: LabelSpot, h: number): Box | null =>
  spot === "n2" ? [-1, -GAP - 4 - h, 2, h + 4] : spot === "s2" ? [-1, GAP, 2, h + 4] : null;

/** Warunek szerokości mapy: skrajne zakresy obejmują też wszystko, co szersze i węższe. */
const between = (size: LabelSize) => {
  const [min, max] = SIZES[size].widths;
  const from = size === "tiny" ? [] : [`(min-width:${min}px)`];
  const to = size === "wide" ? [] : [`(max-width:${max - 0.02}px)`];
  return `@container nes-map ${[...from, ...to].join(" and ")}`;
};

/** Reguły miejsc i progów, osobno dla każdego rozmiaru mapy. */
export const LABEL_PLACES_CSS = LABEL_SIZES.map((size) => {
  const { widths } = SIZES[size];
  const spots = SPOTS.map(([spot, , , css]) => {
    const names = ["x", "y", "line-x", "line-y", "line-w", "line-h"];
    const vars = css.split("|").map((value, i) => `--nes-map-${names[i]}:calc(${value})`);
    // Kreska, która mimo wszystko przechodzi przez cudzą nazwę, chowa się pod nią.
    if (farLine(spot, 0)) vars.push("z-index:0");
    return `.nes-map-label[data-${size}="${spot}"]{${vars.join(";")}}`;
  });
  const steps = STEPS.filter((step) => step > widths[0] && step < widths[1]).map(
    (step) =>
      `@container nes-map (max-width:${step - 0.02}px){.nes-map-label[data-${size}-from="${step}"]{visibility:hidden}}`,
  );
  return `${between(size)}{${spots.join("")}.nes-map-label[data-${size}-from="hover"]{visibility:hidden}${steps.join("")}}`;
}).join("");

const DOT: Box = [-5, -5, 10, 10];

/** Szerokość litery w częściach rozmiaru pisma: bez pomiaru, z lekkim zapasem. */
const letter = (ch: string) =>
  /[iljłtfrI.,'’-]/.test(ch)
    ? 0.36
    : /[mwMW]/.test(ch)
      ? 0.9
      : ch === ch.toLowerCase()
        ? 0.58
        : 0.7;

/** Szerokość i liczba wierszy tekstu łamanego na słowach. */
function textBox(text: string, font: number, max: number): { width: number; lines: number } {
  const em = (s: string) => [...s].reduce((sum, ch) => sum + letter(ch), 0) * font;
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

function chipSize(point: MapPlace["point"], size: LabelSize): [width: number, height: number] {
  const { name: font, text: max, padX, padY, photo } = SIZES[size];
  const name = textBox(point.label ?? "", font, max);
  const role =
    size === "wide" && point.role ? textBox(point.role, ROLE.font, max) : { width: 0, lines: 0 };
  const text = name.lines * font * 1.25 + role.lines * ROLE.line;
  return [
    Math.max(name.width, role.width) + padX + (point.avatar ? photo + 6 : 0),
    Math.max(text, point.avatar ? photo : 0) + padY,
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

/** Punkty krzywej, które nazwa powinna w miarę możności zostawić odkryte. */
export const curvePoints = (a: Point2D, top: Point2D, b: Point2D): Point2D[] =>
  Array.from({ length: 13 }, (_, i) => {
    const t = (i + 1.5) / 15;
    return {
      x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * top.x + t * t * b.x,
      y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * top.y + t * t * b.y,
    };
  });

export const arcPoints = (arcs: ReadonlyArray<ResolvedArc>): Point2D[] =>
  arcs.flatMap(({ startPoint: a, endPoint: b, lift }) =>
    curvePoints(a, { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - lift }, b),
  );

/**
 * Miejsce każdej nazwy na mapie, w kolejności znaczników. `path` to punkty tras, a `size` - zakres
 * szerokości mapy albo jej dokładna szerokość.
 *
 * Gdy dwie nazwy nie mieszczą się obok siebie, ustępuje miejscowość o mniejszej wadze,
 * a przy równej - późniejsza na liście. Układ zaczyna się od nazw nad kropkami i jest poprawiany,
 * dopóki łączny koszt maleje: najdroższe jest schowanie nazwy i zakrycie cudzej kropki, potem
 * kreska przez cudzą nazwę, zakrycie trasy, a na końcu odejście od miejsca nad kropką.
 */
export function placeLabels(
  markers: ReadonlyArray<MapPlace>,
  path: ReadonlyArray<Point2D>,
  view: ViewBox,
  at: LabelSize | number,
): Map<string, LabelPlace> {
  const width = typeof at === "number" ? at : undefined;
  const size =
    typeof at === "string" ? at : at < TINY_MAP ? "tiny" : at < SMALL_MAP ? "small" : "wide";
  const ratio = view.h / view.w;
  const widths: Range = width ? [width - 1, width] : SIZES[size].widths;
  /** Koszt tego, że do podanej szerokości mapy nazwy albo kropki nie widać. */
  const loss = (upTo: number) =>
    144 * Math.min(1, Math.max(0, upTo - widths[0]) / (widths[1] - widths[0]));
  /** Na tylu pikselach mierzy się zakrycie trasy. */
  const typical = width ?? { wide: 800, small: 320, tiny: 190 }[size];
  // Położenie w ułamkach SZEROKOŚCI mapy, żeby oba kierunki skalowały się jedną liczbą.
  const share2D = (p: Point2D): Point2D => {
    const { left, top } = pointPercent(view, p);
    return { x: left / 100, y: (top / 100) * ratio };
  };
  const items = markers
    .filter((m) => m.point.label)
    .map((marker) => ({ marker, dot: share2D(marker.xy) }))
    .sort((a, b) => b.marker.weight - a.marker.weight);
  const dots = markers.map((m) => share2D(m.xy));
  const routes = path.map(share2D);
  /** Bez nazwy centrali połączeń albo węzła reszta mapy traci sens, więc kosztuje to więcej. */
  const lightest = items.at(-1)?.marker.weight;
  const rank = items.map(({ marker }) => (marker.weight === lightest ? 1 : 3));

  const options = items.map(({ marker, dot }) => {
    const [w, h] = chipSize(marker.point, size);
    return SPOTS.map(([spot, cost, corner]) => {
      const box: Box = [...corner(w, h), w, h];
      const fits = fitsFrom(dot, box, ratio, widths);
      // Nazwa, która czeka na wskazanie kropki, może przykryć inne, ale nie może wyjść poza mapę.
      let extra = cost + 2 * loss(fits);
      for (const d of dots) {
        if (d.x === dot.x && d.y === dot.y) continue;
        extra += loss(overlapUpTo(dot, box, d, DOT, 0, widths));
      }
      for (const p of routes) {
        const x = (p.x - dot.x) * typical - box[0];
        const y = (p.y - dot.y) * typical - box[1];
        if (x > 0 && x < w && y > 0 && y < h) extra += 0.15;
      }
      // Najmniejsza mapa nie rysuje kresek (`map-labels.css`).
      const line = size === "tiny" ? null : farLine(spot, h);
      return { spot, extra, box, line, from: fits };
    });
  });

  // Zderzenia par: od jakiej szerokości mapy dwie nazwy w tych miejscach już się nie stykają.
  const n = items.length;
  const s = SPOTS.length;
  const clash = new Float64Array(n * s * n * s);
  /** To samo dla kreski jednej nazwy i ramki drugiej. */
  const crossed = new Float64Array(n * s * n * s);
  /** Nazwy, które w jakimś miejscu stykają się z daną: tylko one zmieniają jej koszt. */
  const near: number[][] = items.map(() => []);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < i; j++) {
      let touch = false;
      for (let a = 0; a < s; a++)
        for (let b = 0; b < s; b++) {
          const [A, B] = [options[i][a], options[j][b]];
          const [dotA, dotB] = [items[i].dot, items[j].dot];
          const at = (i * s + a) * n * s + j * s + b;
          clash[at] = overlapUpTo(dotA, A.box, dotB, B.box, CLEAR, widths);
          if (A.line) crossed[at] = overlapUpTo(dotA, A.line, dotB, B.box, 0, widths);
          if (B.line)
            crossed[at] = Math.max(crossed[at], overlapUpTo(dotB, B.line, dotA, A.box, 0, widths));
          touch ||= clash[at] > 0 || crossed[at] > 0;
        }
      if (touch) {
        near[i].push(j);
        near[j].push(i);
      }
    }

  const from = (pick: number[], i: number) => {
    let needed = options[i][pick[i]].from;
    for (const j of near[i]) {
      if (j < i) needed = Math.max(needed, clash[(i * s + pick[i]) * n * s + j * s + pick[j]]);
    }
    return needed;
  };
  const costOf = (pick: number[], i: number) => {
    const hidden = loss(from(pick, i));
    let lines = 0;
    for (const j of near[i]) {
      if (j > i) continue;
      lines += Math.max(0, loss(crossed[(i * s + pick[i]) * n * s + j * s + pick[j]]) - hidden);
    }
    return rank[i] * hidden + lines / 4 + options[i][pick[i]].extra;
  };
  /** Poprawia układ po jednej nazwie, zaczynając od `names`; nazwa `held` zostaje na miejscu. */
  const settle = (pick: number[], names: Iterable<number>, held = -1): number => {
    const queue = new Set(names);
    for (let left = 6 * n; left > 0 && queue.size > 0; left--) {
      const [i] = queue;
      queue.delete(i);
      if (i === held) continue;
      const local = () => {
        let sum = costOf(pick, i);
        for (const k of near[i]) if (k > i) sum += costOf(pick, k);
        return sum;
      };
      const before = pick[i];
      let keep = before;
      let least = local();
      for (let a = 0; a < s; a++) {
        pick[i] = a;
        const next = local();
        if (next < least - 1e-9) {
          least = next;
          keep = a;
        }
      }
      pick[i] = keep;
      if (keep !== before) for (const k of near[i]) queue.add(k);
    }
    return pick.reduce((sum, _, i) => sum + costOf(pick, i), 0);
  };

  let best = items.map(() => 0);
  let lowest = settle(best, best.keys());
  // Po jednej nazwie nie da się zamienić miejscami dwóch sąsiadek: ta, która stoi źle, dostaje
  // po kolei każde lepsze dla siebie miejsce, a pozostałe dopasowują się do niej. Prób jest tym
  // mniej, im więcej nazw: rachunek idzie na serwerze i drugi raz w przeglądarce.
  let tries = 700 / n;
  for (let round = 0, changed = true; changed && round < 4; round++) {
    changed = false;
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < s && tries > 0; a++) {
        const own = costOf(best, i);
        if (own < 1) break;
        if (rank[i] * loss(options[i][a].from) + options[i][a].extra >= own) continue;
        tries--;
        const pick = [...best];
        pick[i] = a;
        const sum = settle(pick, near[i], i);
        if (sum < lowest - 1e-9) {
          lowest = sum;
          best = pick;
          changed = true;
        }
      }
    }
  }

  return new Map(
    items.map(({ marker }, i) => {
      const needed = from(best, i);
      const step = STEPS.find((w) => w >= needed && w < widths[1]) ?? null;
      const { spot } = options[i][best[i]];
      return [marker.key, { spot, from: needed <= widths[0] ? 0 : step }];
    }),
  );
}

/** Układ dla mapy, której szerokości jeszcze nie znamy: osobny na każdy rozmiar. */
export const labelLayout = (
  markers: ReadonlyArray<MapPlace>,
  path: ReadonlyArray<Point2D>,
  view: ViewBox,
): LabelLayout => ({
  wide: placeLabels(markers, path, view, "wide"),
  small: placeLabels(markers, path, view, "small"),
  tiny: placeLabels(markers, path, view, "tiny"),
});
