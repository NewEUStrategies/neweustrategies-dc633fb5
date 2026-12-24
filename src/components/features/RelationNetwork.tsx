// Sieć powiązań: węzły na okręgu, powiązania jako łuki wygięte ku środkowi, grubość = siła, kolor
// węzła = grupa. Położenia wynikają z kolejności węzłów (`networkLayout`), więc serwer i przeglądarka
// rysują to samo, bez symulacji. Wskazany węzeł zostawia czytelne tylko swoje powiązania i podaje je
// w dymku; komplet powiązań niesie też tabela pod rysunkiem.
import { useMemo, useRef } from "react";
import type { RelationNetworkConfig, FeatureLang } from "@/lib/features/types";
import { pickBi } from "@/lib/features/types";
import { networkLayout } from "@/lib/features/networkLayout";
import {
  estimateText,
  LINE_HEIGHT,
  STEPS,
  stepOf,
  TEXT_SIZE,
  TEXT_WEIGHT,
} from "@/lib/features/diagramSteps";
import { useContainerWidth } from "@/hooks/useContainerWidth";
import { useRevealOnScroll, revealClassName } from "@/hooks/useRevealOnScroll";
import { useTextMeasure } from "@/hooks/useTextMeasure";
import { MovingMapTooltip } from "@/components/charts/MovingMapTooltip";
import { DiagramBox, DiagramText } from "./DiagramBox";
import { useMarks } from "./useMarks";
import { FeatureFrame, FeatureDataTable, FEATURE_TABLE_CLS } from "./FeatureFrame";

const L = {
  pl: {
    empty: "Brak powiązań do wyświetlenia.",
    name: "Sieć powiązań",
    a: "Węzeł A",
    b: "Węzeł B",
    strength: "Siła",
    relation: "Relacja",
    other: "Pozostałe",
    more: "Kolejne powiązania",
    data: "Pokaż powiązania",
  },
  en: {
    empty: "No relations to display.",
    name: "Relations network",
    a: "Node A",
    b: "Node B",
    strength: "Strength",
    relation: "Relation",
    other: "Other",
    more: "More relations",
    data: "Show relations",
  },
} as const;

/** Węzeł bez grupy: wyraźnie jaśniejszy od napisów, a na karcie co najmniej 3:1. */
const NEUTRAL = "color-mix(in oklab, var(--foreground) 45%, var(--card))";
/** Tyle powiązań węzła podaje dymek w szerokim i wąskim miejscu; komplet jest w tabeli. */
const TIP_RELATIONS = { wide: 6, narrow: 4 };

interface Props {
  config: RelationNetworkConfig;
  lang: FeatureLang;
  className?: string;
}

export function RelationNetwork(props: Props) {
  if (props.config.edges.length > 0) return <Network {...props} />;
  return (
    <div
      className={`not-prose my-6 rounded-2xl border border-dashed border-border bg-muted/20 p-6 text-center text-sm text-muted-foreground ${props.className ?? ""}`}
    >
      {L[props.lang].empty}
    </div>
  );
}

function Network({ config, lang, className }: Props) {
  const t = L[lang];
  const root = useRef<HTMLDivElement>(null);
  const { ref: box, width } = useContainerWidth<HTMLDivElement>(720);
  const { ref: revealRef, state } = useRevealOnScroll<HTMLDivElement>(config.animate);
  const measure = useTextMeasure(box, TEXT_SIZE, TEXT_WEIGHT, estimateText);
  const { mark, tooltip, follow, point, onClick } = useMarks(root, box);

  const { names, edges, groups, groupOf } = useMemo(() => {
    const index = new Map<string, number>();
    const names: string[] = [];
    const at = (name: { pl: string; en: string }) => {
      let i = index.get(name.pl);
      if (i === undefined) {
        i = names.length;
        index.set(name.pl, i);
        names.push(pickBi(name, lang));
      }
      return i;
    };
    const edges = config.edges.map((edge) => ({
      a: at(edge.a),
      b: at(edge.b),
      strength: edge.strength,
      label: pickBi(edge.label, lang),
    }));
    const groups = new Map<string, string>();
    const groupOf = new Map<number, string>();
    for (const { node, group } of config.groups) {
      const i = index.get(node.pl);
      if (i === undefined) continue;
      groups.set(group.pl, pickBi(group, lang));
      groupOf.set(i, group.pl);
    }
    return { names, edges, groups, groupOf };
  }, [config.edges, config.groups, lang]);

  // Nazwy, jeżeli mieszczą się już na początku przedziału szerokości, inaczej numery i lista. Rysunek
  // ma wysokość z panelu, a w wąskim miejscu najwyżej taką, jaką okrąg umie wypełnić.
  const plans = useMemo(
    () =>
      STEPS.map((from) => {
        const tall = Math.min(config.height, from * 1.25);
        const keyed = !networkLayout(names, from, tall, LINE_HEIGHT, estimateText, false);
        return { keyed, height: `min(${config.height}px, ${keyed ? 100 : 125}cqi)` };
      }),
    [names, config.height],
  );
  const plan = plans[stepOf(width)];
  const tall = Math.min(config.height, width * (plan.keyed ? 1 : 1.25));
  const { layout, keyed } = useMemo(() => {
    const draw = (numbers: boolean) =>
      networkLayout(names, width, tall, LINE_HEIGHT, measure, numbers);
    const named = plan.keyed ? null : draw(false);
    return { layout: named ?? draw(true), keyed: !named };
  }, [names, width, tall, plan, measure]);
  if (!layout) return null;

  const slots = [...groups.keys()];
  const color = (group: string | undefined) =>
    group === undefined
      ? groups.size > 0
        ? NEUTRAL
        : "var(--chart-1)"
      : `var(--chart-${(slots.indexOf(group) % 8) + 1})`;

  const node = mark?.id.startsWith("n") ? Number(mark.id.slice(1)) : null;
  const edge = mark?.id.startsWith("e") ? Number(mark.id.slice(1)) : null;
  const isLit = (i: number) =>
    edge === i || (node !== null && (edges[i].a === node || edges[i].b === node));
  const lit = new Set(edges.flatMap(({ a, b }, i) => (isLit(i) ? [a, b] : [])));

  /** Powiązania węzła po jednym wierszu na sąsiada, od najsilniejszych. */
  const relationsOf = (i: number) => {
    const rows = new Map<number, string[]>();
    const own = edges.filter(({ a, b }) => a === i || b === i);
    for (const { a, b, label, strength } of own.sort((x, y) => y.strength - x.strength)) {
      const other = a === i ? b : a;
      const text = `${label ? `${label}, ` : ""}${t.strength.toLowerCase()} ${strength}`;
      rows.set(other, [...(rows.get(other) ?? []), text]);
    }
    return [...rows].map(([other, texts]) => ({ label: names[other], value: texts.join("; ") }));
  };
  const facts = () => {
    if (edge !== null) {
      const { label, strength } = edges[edge];
      return [
        { label: t.relation, value: label },
        { label: t.strength, value: `${strength}/5` },
      ];
    }
    const rows = node === null ? [] : relationsOf(node);
    const shown = width < 420 ? TIP_RELATIONS.narrow : TIP_RELATIONS.wide;
    return rows.length > shown
      ? [...rows.slice(0, shown), { label: t.more, value: String(rows.length - shown) }]
      : rows;
  };

  const table = (
    <table className={FEATURE_TABLE_CLS.table}>
      <thead>
        <tr>
          <th scope="col" className={FEATURE_TABLE_CLS.th}>
            {t.a}
          </th>
          <th scope="col" className={FEATURE_TABLE_CLS.th}>
            {t.b}
          </th>
          <th scope="col" className={FEATURE_TABLE_CLS.th}>
            {t.relation}
          </th>
          <th scope="col" className={FEATURE_TABLE_CLS.thNum}>
            {t.strength}
          </th>
        </tr>
      </thead>
      <tbody>
        {edges.map(({ a, b, label, strength }, i) => (
          <tr key={i}>
            <th scope="row" className={`${FEATURE_TABLE_CLS.td} font-medium`}>
              {names[a]}
            </th>
            <td className={FEATURE_TABLE_CLS.td}>{names[b]}</td>
            <td className={FEATURE_TABLE_CLS.td}>{label}</td>
            <td className={FEATURE_TABLE_CLS.tdNum}>{strength}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <FeatureFrame
      title={config.title}
      description={config.description}
      source={config.source}
      className={className}
      footer={<FeatureDataTable label={t.data}>{table}</FeatureDataTable>}
    >
      <div ref={revealRef} className={revealClassName(state)}>
        <DiagramBox
          plans={plans}
          keyed={keyed && !plan.keyed}
          names={names.map((label, i) => ({
            label,
            color: groups.size > 0 ? color(groupOf.get(i)) : undefined,
            marks: point(`n${i}`, layout.nodes[i].x, layout.nodes[i].y),
          }))}
          root={root}
          box={box}
          onClick={onClick}
          tooltip={
            <MovingMapTooltip
              key={mark?.id}
              handle={tooltip}
              visible={mark !== null}
              x={mark?.x ?? 0}
              y={mark?.y ?? 0}
              containerWidth={width}
              title={
                edge !== null
                  ? `${names[edges[edge].a]} – ${names[edges[edge].b]}`
                  : node !== null
                    ? names[node]
                    : ""
              }
              rows={[]}
              facts={facts()}
              namedFacts={node !== null}
            />
          }
        >
          <svg
            viewBox={`0 0 ${width} ${tall}`}
            className="nes-network block h-full w-full"
            role="group"
            aria-label={config.title || t.name}
          >
            <g aria-hidden>
              {edges.map(({ a, b, strength }, i) => {
                const [from, to] = [layout.nodes[a], layout.nodes[b]];
                // Punkt kontrolny w połowie drogi do środka: łuki przecinają się rzadziej.
                const bend = (p: number, q: number, c: number) => ((p + q) / 2 + c) / 2;
                const mid = [bend(from.x, to.x, layout.cx), bend(from.y, to.y, layout.cy)];
                const d = `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${mid[0].toFixed(1)} ${mid[1].toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
                return (
                  <g key={i} {...follow(`e${i}`)}>
                    <path
                      d={d}
                      className="nes-network-edge nes-feature-reveal"
                      strokeWidth={0.8 + strength * 0.9}
                      data-active={isLit(i) || undefined}
                      data-dim={(mark !== null && !isLit(i)) || undefined}
                      style={{ ["--nes-i" as string]: i }}
                    />
                    <path d={d} className="nes-network-hit" />
                  </g>
                );
              })}
            </g>
            {layout.nodes.map(({ x, y, text }, i) => {
              const group = groups.get(groupOf.get(i) ?? "");
              return (
                <g
                  key={i}
                  className="nes-network-node"
                  data-active={node === i || undefined}
                  data-dim={(mark !== null && !lit.has(i)) || undefined}
                  tabIndex={0}
                  role="img"
                  aria-label={[
                    group ? `${names[i]} (${group})` : names[i],
                    ...relationsOf(i).map(({ label, value }) => `${label}: ${value}`),
                  ].join("; ")}
                  {...point(`n${i}`, x, y)}
                >
                  <circle cx={x} cy={y} r={14} fill="transparent" />
                  <circle
                    cx={x}
                    cy={y}
                    r={6}
                    fill={color(groupOf.get(i))}
                    className="nes-network-dot"
                    data-tip-avoid=""
                  />
                  {text && <DiagramText {...text} />}
                </g>
              );
            })}
          </svg>
        </DiagramBox>
        {groups.size > 0 && (
          <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {[
              ...[...groups].map(([key, label]) => ({ key, label, fill: color(key) })),
              ...(groupOf.size < names.length
                ? [{ key: "", label: t.other, fill: color(undefined) }]
                : []),
            ].map(({ key, label, fill }) => (
              <li key={key} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: fill }}
                />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </FeatureFrame>
  );
}
