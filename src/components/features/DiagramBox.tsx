// Miejsce na rysunek z nazwami i lista „numer - nazwa” pod nim, gdy nazwy nie mieszczą się na
// rysunku. Wysokość i widoczność listy wybiera arkusz według szerokości kolumny (`diagramSteps`).
import type { CSSProperties, HTMLAttributes, ReactNode, RefObject } from "react";
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import {
  LINE_HEIGHT,
  STEPS,
  TEXT_SIZE,
  TEXT_WEIGHT,
  type DiagramPlan,
} from "@/lib/features/diagramSteps";

const at = (step: number) =>
  `.nes-diagram-box{height:var(--h${step})}.nes-diagram-key{display:var(--k${step})}`;
const last = STEPS.length - 1;
const CSS = `
.nes-diagram{position:relative;container-type:inline-size}
${at(last)}
${STEPS.slice(1)
  .map((from, i) => `@container (max-width:${from - 0.02}px){${at(i)}}`)
  .reverse()
  .join("\n")}
.nes-diagram-text{fill:var(--foreground);font-size:${TEXT_SIZE}px;font-weight:${TEXT_WEIGHT}}
.nes-diagram-text[data-halo]{paint-order:stroke;stroke:var(--card);stroke-width:3px;stroke-linejoin:round}
.nes-sankey-band{fill:none;stroke-opacity:.45;cursor:pointer;transition:stroke-opacity .16s ease}
.nes-sankey-band[data-active]{stroke-opacity:.8}
.nes-sankey-band[data-dim]{stroke-opacity:.14}
.nes-sankey-node{fill:var(--foreground)}
.nes-network-edge{fill:none;stroke:var(--foreground);stroke-opacity:.3;transition:stroke-opacity .16s ease}
.nes-network-edge[data-active]{stroke-opacity:.65}
.nes-network-edge[data-dim]{stroke-opacity:.08}
.nes-network-hit{fill:none;stroke:transparent;stroke-width:12px;pointer-events:stroke;cursor:pointer}
.nes-network-node{cursor:pointer;outline:none;transition:opacity .16s ease}
.nes-network-node[data-dim]{opacity:.3}
.nes-network-node circle{transition:r .12s ease}
.nes-network-node:is([data-active],:focus-visible) .nes-network-dot{r:8px}
.nes-network-node:focus-visible .nes-network-dot{stroke:var(--foreground);stroke-width:2px}
@media (prefers-reduced-motion:reduce){.nes-sankey-band,.nes-network-edge,.nes-network-node,.nes-network-node circle{transition:none}}
`;

interface Props {
  plans: readonly DiagramPlan[];
  /** Rysunek ma numery, choć plan przewidywał nazwy (szersza czcionka strony). */
  keyed: boolean;
  names: { label: string; color?: string; marks: HTMLAttributes<HTMLLIElement> }[];
  root: RefObject<HTMLDivElement | null>;
  box: RefObject<HTMLDivElement | null>;
  onClick: (e: { target: EventTarget }) => void;
  /** Dymek ma miejsce na rysunku i na liście pod nim, więc na telefonie nie zasłania węzła. */
  tooltip: ReactNode;
  children: ReactNode;
}

export function DiagramBox({ plans, keyed, names, root, box, onClick, tooltip, children }: Props) {
  const steps = plans.flatMap(({ height, keyed }, i) => [
    [`--h${i}`, height],
    [`--k${i}`, keyed ? "grid" : "none"],
  ]);
  return (
    <div ref={root} className="nes-diagram" style={Object.fromEntries(steps) as CSSProperties}>
      <WidgetStyleSheet name="nes-diagram" css={CSS} />
      <div ref={box} className="nes-diagram-box relative" onClick={onClick}>
        {children}
      </div>
      {(keyed || plans.some((plan) => plan.keyed)) && (
        <ol
          className="nes-diagram-key mt-3 gap-x-3 gap-y-1.5 text-xs leading-snug text-foreground"
          style={{
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 7.25rem), 1fr))",
            ...(keyed && { display: "grid" }),
          }}
        >
          {names.map(({ label, color, marks }, i) => (
            <li key={i} className="flex items-baseline gap-1.5" {...marks}>
              <span className="shrink-0 font-semibold tabular-nums">{i + 1}</span>
              {color && (
                <span
                  aria-hidden
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: color }}
                />
              )}
              <span className="min-w-0">{label}</span>
            </li>
          ))}
        </ol>
      )}
      {tooltip}
    </div>
  );
}

interface TextProps {
  x: number;
  /** Środek napisu w pionie. */
  y: number;
  anchor: "start" | "middle" | "end";
  lines: readonly string[];
  /** Obwódka w kolorze karty: napis przecina linię cieńszą od siebie. */
  halo?: boolean;
}

export function DiagramText({ x, y, anchor, lines, halo }: TextProps) {
  const first = y - ((lines.length - 1) * LINE_HEIGHT) / 2 + TEXT_SIZE * 0.35;
  return (
    <text
      className="nes-diagram-text"
      textAnchor={anchor}
      data-halo={halo ? "" : undefined}
      data-tip-avoid=""
    >
      {lines.map((line, i) => (
        <tspan key={i} x={x.toFixed(1)} y={(first + i * LINE_HEIGHT).toFixed(1)}>
          {line}
        </tspan>
      ))}
    </text>
  );
}
