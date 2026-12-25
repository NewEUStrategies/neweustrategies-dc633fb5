// Układ diagramu przepływów (Sankey): etapy, wysokości węzłów, przebieg pasm i miejsca nazw.
//
// Cały rysunek ma jedną skalę, więc pasmo jest tak samo grube na obu końcach i dokładnie wypełnia
// węzeł. Węzeł zajmuje co najmniej tyle miejsca, ile jego nazwa, dzięki czemu nazwy nie nachodzą na
// siebie także przy przepływach cienkich jak kreska. Gdy brakuje na to wysokości, rysunek rośnie.
import { wrapLabel } from "@/lib/charts/labels";
import { pickBi, type BiText, type FeatureLang, type SankeyFlow } from "./types";

export const NODE_W = 14;
const PAD = 6;
/** Odstęp nazwy od jej węzła i od nazwy zaczynającej się po drugiej stronie pasm. */
const OFFSET = 6;
const BETWEEN = 12;
/** Tyle wysokości zostaje dla różnic między wartościami, gdy resztę zajęły nazwy. */
const VALUE_ROOM = 60;

export interface FlowNode {
  label: string;
  column: number;
  inflow: number;
  outflow: number;
}

export interface FlowGraph {
  nodes: FlowNode[];
  links: { from: number; to: number; value: number }[];
  columns: number;
}

export interface FlowLayout {
  height: number;
  nodes: {
    x: number;
    y: number;
    h: number;
    text: { x: number; end: boolean; lines: string[] };
  }[];
  bands: { d: string; width: number }[];
}

/**
 * Nazwa użyta raz jako cel, a raz jako źródło jest etapem pośrednim i stoi między kolumnami.
 * Obieg zamknięty nie ma kolejności etapów, więc zostają w nim dwie kolumny: źródła i cele.
 */
export function flowGraph(flows: readonly SankeyFlow[], lang: FeatureLang): FlowGraph {
  const graph = staged(collect(flows, lang, true)) ?? collect(flows, lang, false);
  // Kolejność (i numery) od źródeł do celów, a w kolumnie taka, jak w danych.
  const order = graph.nodes.map((_, i) => i);
  order.sort((a, b) => graph.nodes[a].column - graph.nodes[b].column || a - b);
  const place = order.map((_, i) => order.indexOf(i));
  return {
    nodes: order.map((i) => graph.nodes[i]),
    links: graph.links.map(({ from, to, value }) => ({ from: place[from], to: place[to], value })),
    columns: graph.columns,
  };
}

function collect(flows: readonly SankeyFlow[], lang: FeatureLang, joined: boolean): FlowGraph {
  const nodes: FlowNode[] = [];
  const index = new Map<string, number>();
  const at = (name: BiText, column: number) => {
    const key = joined ? name.pl : `${column}${name.pl}`;
    let i = index.get(key);
    if (i === undefined) {
      i = nodes.length;
      index.set(key, i);
      nodes.push({ label: pickBi(name, lang), column, inflow: 0, outflow: 0 });
    }
    return i;
  };
  const links = flows.map((flow) => {
    const from = at(flow.from, 0);
    const to = at(flow.to, 1);
    nodes[from].outflow += flow.value;
    nodes[to].inflow += flow.value;
    return { from, to, value: flow.value };
  });
  return { nodes, links, columns: 2 };
}

/** Kolumna węzła to jego najdłuższa droga od źródeł; null = obieg zamknięty. */
function staged({ nodes, links }: FlowGraph): FlowGraph | null {
  for (const node of nodes) node.column = 0;
  for (let round = 0; round < nodes.length; round++) {
    let moved = false;
    for (const { from, to } of links) {
      if (nodes[to].column > nodes[from].column) continue;
      nodes[to].column = nodes[from].column + 1;
      moved = true;
    }
    if (moved) continue;
    const last = Math.max(...nodes.map((node) => node.column));
    for (const node of nodes) if (node.outflow === 0) node.column = last;
    return { nodes, links, columns: last + 1 };
  }
  return null;
}

/** Układ dla podanej szerokości; `keyed` = numery zamiast nazw. Null, gdy nazwy się nie mieszczą. */
export function flowLayout(
  { nodes, links, columns }: FlowGraph,
  width: number,
  minHeight: number,
  lineHeight: number,
  measure: (text: string) => number,
  keyed: boolean,
): FlowLayout | null {
  const step = (width - NODE_W) / (columns - 1);
  const room = step - NODE_W - 2 * OFFSET;
  const size = nodes.map((node) => Math.max(node.inflow, node.outflow));
  const stacks = Array.from({ length: columns }, (_, c) =>
    nodes.flatMap((node, i) => (node.column === c ? [i] : [])),
  );
  const most = Math.max(...stacks.map((stack) => stack.length));
  const gap = Math.min(10, Math.max(4, 60 / most));
  /** Nazwy, które na swojej wysokości spotykają nazwę z ostatniej kolumny: mieszczą się w połowie. */
  const facing = new Set<number>();

  for (;;) {
    const lines: string[][] = [];
    for (const [i, { label }] of nodes.entries()) {
      const space = facing.has(i) ? (room - BETWEEN) / 2 : room;
      const text = keyed ? [String(i + 1)] : wrapLabel(label, space, measure, 3);
      if (!text) return null;
      lines.push(text);
    }
    const tall = lines.map((text) => text.length * lineHeight);
    const need = (stack: number[], scale: number) =>
      stack.reduce((sum, i) => sum + Math.max(size[i] * scale, tall[i]), gap * (stack.length - 1));
    const height = Math.max(
      minHeight,
      Math.ceil(Math.max(...stacks.map((stack) => need(stack, 0))) + 2 * PAD + VALUE_ROOM),
    );
    const space = height - 2 * PAD;

    let scale = 0;
    let high = space / Math.max(...size);
    for (let i = 0; i < 24; i++) {
      const mid = (scale + high) / 2;
      if (stacks.every((stack) => need(stack, mid) <= space)) scale = mid;
      else high = mid;
    }

    const top: number[] = [];
    for (const stack of stacks) {
      const free = space - need(stack, scale);
      const extra = stack.length > 1 ? Math.min(24, free / (stack.length - 1)) : 0;
      let y = PAD + (free - extra * (stack.length - 1)) / 2;
      for (const i of stack) {
        const slot = Math.max(size[i] * scale, tall[i]);
        top[i] = y + (slot - size[i] * scale) / 2;
        y += slot + gap + extra;
      }
    }

    const middle = (i: number) => top[i] + (size[i] * scale) / 2;
    const wide = lines.map((text) => Math.max(...text.map(measure)));
    const before = facing.size;
    if (!keyed) {
      for (const a of stacks[columns - 2]) {
        for (const b of stacks[columns - 1]) {
          const level = Math.abs(middle(a) - middle(b)) < (tall[a] + tall[b]) / 2;
          if (level && wide[a] + wide[b] + BETWEEN > room) facing.add(a).add(b);
        }
      }
    }
    if (facing.size > before) continue;

    const x = (i: number) => nodes[i].column * step;
    // Pasma przy węźle stoją w kolejności swoich drugich końców, więc nie krzyżują się bez potrzeby.
    const start: number[] = [];
    const finish: number[] = [];
    for (const [ends, own, other] of [
      [start, "from", "to"],
      [finish, "to", "from"],
    ] as const) {
      const used = [...top];
      const order = links.map((_, k) => k);
      order.sort((a, b) => top[links[a][other]] - top[links[b][other]] || a - b);
      for (const k of order) {
        const { value, [own]: i } = links[k];
        ends[k] = used[i] + (value * scale) / 2;
        used[i] += value * scale;
      }
    }
    return {
      height,
      nodes: nodes.map((node, i) => {
        const end = node.column === columns - 1;
        const text = { x: end ? x(i) - OFFSET : x(i) + NODE_W + OFFSET, end, lines: lines[i] };
        return { x: x(i), y: top[i], h: Math.max(2, size[i] * scale), text };
      }),
      bands: links.map(({ from, to, value }, k) => {
        const [x0, x1] = [x(from) + NODE_W, x(to)];
        const mid = ((x0 + x1) / 2).toFixed(1);
        const [y0, y1] = [start[k].toFixed(1), finish[k].toFixed(1)];
        return {
          d: `M${x0.toFixed(1)} ${y0} C${mid} ${y0} ${mid} ${y1} ${x1.toFixed(1)} ${y1}`,
          width: Math.max(1, value * scale),
        };
      }),
    };
  }
}
