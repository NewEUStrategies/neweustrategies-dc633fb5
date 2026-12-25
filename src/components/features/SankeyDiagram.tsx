// Diagram przepływów (Sankey): handel, energia, migracja. Węzły mają wysokość, a pasma grubość
// proporcjonalną do wartości; węzeł, przez który przepływ przechodzi dalej, stoi między kolumnami.
// Układ liczy `flowLayout`. Rysunek jest dopełnieniem tabeli pod nim, w której są wszystkie wartości.
import { useMemo, useRef } from "react";
import type { SankeyConfig, FeatureLang } from "@/lib/features/types";
import { pickBi } from "@/lib/features/types";
import { formatChartValue } from "@/lib/charts/format";
import { flowGraph, flowLayout, NODE_W } from "@/lib/features/flowLayout";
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
    empty: "Brak przepływów.",
    name: "Diagram przepływów",
    from: "Źródło",
    to: "Cel",
    value: "Wartość",
    inflow: "Wpływa",
    outflow: "Wypływa",
    data: "Pokaż dane",
  },
  en: {
    empty: "No flows.",
    name: "Flow diagram",
    from: "Source",
    to: "Target",
    value: "Value",
    inflow: "Inflow",
    outflow: "Outflow",
    data: "Show data",
  },
} as const;

interface Props {
  config: SankeyConfig;
  lang: FeatureLang;
  className?: string;
}

export function SankeyDiagram(props: Props) {
  if (props.config.flows.length > 0) return <Flows {...props} />;
  return (
    <div
      className={`not-prose my-6 rounded-2xl border border-dashed border-border bg-muted/20 p-6 text-center text-sm text-muted-foreground ${props.className ?? ""}`}
    >
      {L[props.lang].empty}
    </div>
  );
}

function Flows({ config, lang, className }: Props) {
  const t = L[lang];
  const root = useRef<HTMLDivElement>(null);
  const { ref: box, width } = useContainerWidth<HTMLDivElement>(720);
  const { ref: revealRef, state } = useRevealOnScroll<HTMLDivElement>(config.animate);
  const measure = useTextMeasure(box, TEXT_SIZE, TEXT_WEIGHT, estimateText);
  const { mark, tooltip, follow, point, onClick } = useMarks(root, box);

  const graph = useMemo(() => flowGraph(config.flows, lang), [config.flows, lang]);
  /** Układ dla początku każdego przedziału szerokości: z nazwami, a gdy się nie mieszczą, z numerami. */
  const plans = useMemo(
    () =>
      STEPS.map((from) => {
        const named = flowLayout(graph, from, config.height, LINE_HEIGHT, estimateText, false);
        const height =
          named?.height ??
          flowLayout(graph, from, config.height, LINE_HEIGHT, estimateText, true)?.height ??
          config.height;
        return { px: height, height: `${height}px`, keyed: named === null };
      }),
    [graph, config.height],
  );
  const plan = plans[stepOf(width)];
  const { layout, keyed } = useMemo(() => {
    const draw = (numbers: boolean) =>
      flowLayout(graph, width, plan.px, LINE_HEIGHT, measure, numbers);
    const named = plan.keyed ? null : draw(false);
    return { layout: named ?? draw(true), keyed: !named };
  }, [graph, width, plan, measure]);
  if (!layout) return null;

  const format = (value: number) => formatChartValue(value, lang, config.unit);
  const slot = (i: number) => (i % 8) + 1;
  const band = mark?.id.startsWith("b") ? Number(mark.id.slice(1)) : null;
  const node = mark?.id.startsWith("n") ? Number(mark.id.slice(1)) : null;
  const flow = band === null ? undefined : config.flows[band];
  const stage = node === null ? undefined : graph.nodes[node];
  const isLit = (i: number) =>
    band === i || (node !== null && [graph.links[i].from, graph.links[i].to].includes(node));

  const table = (
    <table className={FEATURE_TABLE_CLS.table}>
      <thead>
        <tr>
          <th scope="col" className={FEATURE_TABLE_CLS.th}>
            {t.from}
          </th>
          <th scope="col" className={FEATURE_TABLE_CLS.th}>
            {t.to}
          </th>
          <th scope="col" className={FEATURE_TABLE_CLS.thNum}>
            {t.value}
          </th>
        </tr>
      </thead>
      <tbody>
        {config.flows.map(({ from, to, value }, i) => (
          <tr key={i}>
            <th scope="row" className={`${FEATURE_TABLE_CLS.td} font-medium`}>
              {pickBi(from, lang)}
            </th>
            <td className={FEATURE_TABLE_CLS.td}>{pickBi(to, lang)}</td>
            <td className={FEATURE_TABLE_CLS.tdNum}>{format(value)}</td>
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
          names={graph.nodes.map(({ label }, i) => {
            const { x, y, h } = layout.nodes[i];
            return { label, marks: point(`n${i}`, x + NODE_W / 2, y + h / 2) };
          })}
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
                flow
                  ? `${pickBi(flow.from, lang)} → ${pickBi(flow.to, lang)}`
                  : (stage?.label ?? "")
              }
              rows={
                flow && band !== null
                  ? [{ name: t.value, value: format(flow.value), colorSlot: slot(band) }]
                  : []
              }
              facts={
                stage && [
                  { label: t.inflow, value: stage.inflow > 0 ? format(stage.inflow) : "" },
                  { label: t.outflow, value: stage.outflow > 0 ? format(stage.outflow) : "" },
                ]
              }
            />
          }
        >
          <svg
            viewBox={`0 0 ${width} ${layout.height}`}
            className="nes-sankey block h-full w-full"
            role="img"
            aria-label={config.title || t.name}
          >
            {layout.bands.map(({ d, width: thick }, i) => (
              <path
                key={i}
                d={d}
                stroke={`var(--chart-${slot(i)})`}
                strokeWidth={thick}
                className="nes-sankey-band nes-feature-reveal"
                data-active={isLit(i) || undefined}
                data-dim={(mark !== null && !isLit(i)) || undefined}
                style={{ ["--nes-i" as string]: i }}
                {...follow(`b${i}`)}
              />
            ))}
            {layout.nodes.map(({ x, y, h, text }, i) => (
              <g key={i} {...point(`n${i}`, x + NODE_W / 2, y + h / 2)}>
                <rect x={x} y={y} width={NODE_W} height={h} rx={2} className="nes-sankey-node" />
                <DiagramText
                  x={text.x}
                  y={y + h / 2}
                  anchor={text.end ? "end" : "start"}
                  lines={text.lines}
                  halo={h < text.lines.length * LINE_HEIGHT}
                />
              </g>
            ))}
          </svg>
        </DiagramBox>
      </div>
    </FeatureFrame>
  );
}
