// Interactive before/after slider (client-side).
import { useRef, useState } from "react";
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";

interface Props {
  before: string;
  after: string;
  labelBefore?: string;
  labelAfter?: string;
}

/**
 * Długi podpis łamie się w swojej połowie zdjęcia, zamiast wchodzić na drugi. Na wąskim
 * zdjęciu nie ma miejsca na dwie połowy: podpisy stoją po jednym wierszu w przeciwległych rogach.
 */
const LABELS_CSS = `[data-compare]{container-type:inline-size}
[data-compare]>span{max-width:calc(50% - .75rem)}
@container (max-width:16rem){
[data-compare]>span{max-width:calc(100% - 1rem);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-compare]>span+span{top:auto;bottom:.5rem}}`;

export function CompareSlider({
  before,
  after,
  labelBefore = "Before",
  labelAfter = "After",
}: Props) {
  const [pos, setPos] = useState(50);
  const dragging = useRef(false);
  const ref = useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // Element bez szerokości (ukryty kontener) dawałby 0/0 = NaN: suwak
    // ogłaszałby `aria-valuenow="NaN"`, a przycięcie obrazu „przed" znikało.
    if (!(rect.width > 0)) return;
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    setPos((x / rect.width) * 100);
  };

  return (
    <div
      ref={ref}
      data-compare=""
      // `pan-y`: poziomy gest przesuwa suwak, a pionowy przewija stronę. Dotyk
      // zmienia położenie dopiero przy ruchu albo stuknięciu - inaczej suwak
      // skakałby pod kciuk, który tylko przewija.
      className="relative w-full aspect-video overflow-hidden rounded-lg select-none touch-pan-y"
      onPointerDown={(e) => {
        dragging.current = true;
        (e.target as Element).setPointerCapture?.(e.pointerId);
        if (e.pointerType !== "touch") updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging.current) updateFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (dragging.current) updateFromClientX(e.clientX);
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      role="slider"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pos)}
      aria-label={`${labelBefore} / ${labelAfter}`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 2));
        if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 2));
      }}
    >
      <WidgetStyleSheet name="nes-compare" css={LABELS_CSS} />
      <img
        src={after}
        alt={labelAfter}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover"
        draggable={false}
      />
      <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${pos}%` }}>
        <img
          src={before}
          alt={labelBefore}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-auto max-w-none object-cover"
          style={{ width: `${10000 / Math.max(pos, 1)}%` }}
          draggable={false}
        />
      </div>
      <span className="absolute top-2 left-2 text-xs px-2 py-0.5 rounded-[6px] bg-black/60 text-white">
        {labelBefore}
      </span>
      <span className="absolute top-2 right-2 text-xs px-2 py-0.5 rounded-[6px] bg-black/60 text-white">
        {labelAfter}
      </span>
      <div
        className="absolute inset-y-0 w-0.5 bg-white pointer-events-none"
        style={{ left: `${pos}%`, transform: "translateX(-50%)" }}
      >
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 max-w-none h-8 rounded-full bg-white shadow-lg flex items-center justify-center text-black text-xs font-bold">
          ⇆
        </div>
      </div>
    </div>
  );
}
