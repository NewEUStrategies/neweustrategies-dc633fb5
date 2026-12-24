import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GripVertical } from "lucide-react";
import type { Device } from "@/lib/builder/types";
import "@/lib/i18n-builder";

interface Props {
  /** Container the overlay is positioned relative to (VisualCanvas root). */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Currently selected widget id (single-selection). */
  widgetId: string | null;
  /** Nazwa widgetu na uchwycie przenoszenia. */
  name: string;
  /** Active builder device breakpoint. */
  device: Device;
  /** Commit the new height (px) for the given widget on the active device. */
  onResize: (id: string, height: number, device: Device) => void;
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Szerokość kanwy - decyduje, od której strony zakotwiczyć etykietę. */
  canvas: number;
}

interface CanvasScale {
  x: number;
  y: number;
}

const MIN_H = 8;
const MAX_H = 4000;
const LABEL_HEIGHT = 24;
/** Miejsce na nazwę i wymiary; bliżej prawego brzegu etykieta rośnie w lewo. */
const LABEL_ROOM = 280;

function escapeSelectorValue(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/["\\]/g, "\\$&");
}

type HandleKind = "top" | "bottom";
const EDGES: readonly HandleKind[] = ["top", "bottom"];

/** Tryb szerokości, którego sama liczba pikseli nie zdradza: „100%", „50%", „auto". */
function widthMode(el: HTMLElement | null, width: number, scale: number): string {
  const inline = el?.style.width.trim() ?? "";
  if (inline.endsWith("%")) return inline;
  if (/^(auto|fit-content|max-content)$/.test(inline)) return "auto";
  if (/px\)?$/.test(inline)) return "";
  const parent = el?.parentElement?.getBoundingClientRect().width ?? 0;
  return parent > 0 && width / (parent / scale) < 0.98 ? "auto" : "100%";
}

/** Zabiera zaznaczenie edytorowi treści, inaczej zamiast przeciągania zaznaczałby się tekst. */
function releaseEditor(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  window.getSelection()?.removeAllRanges();
}

/**
 * Ramka zaznaczonego widgetu: nazwa z uchwytem przenoszenia, wymiary i dwa
 * uchwyty wysokości. Przeciąganie maluje podgląd wprost w DOM, a dopiero
 * upuszczenie zapisuje wysokość w dokumencie.
 *
 * Sama nakładka przykrywa całą kanwę, więc nie może przyjmować wskaźnika -
 * `data-builder-chrome` (które go przywraca) stoi wyłącznie na uchwytach.
 */
export function WidgetResizeOverlay({ containerRef, widgetId, name, device, onResize }: Props) {
  const { t } = useTranslation();
  const [rect, setRect] = useState<Rect | null>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const draggingRef = useRef<{
    kind: HandleKind;
    startY: number;
    startH: number;
  } | null>(null);
  const [liveH, setLiveH] = useState<number | null>(null);
  const scaleRef = useRef<CanvasScale>({ x: 1, y: 1 });

  // Przeniesiony widget dostaje nowy element DOM, więc szukamy go po każdym
  // renderze kanwy - ze starym ramka zostawała w rogu z wymiarami 0 × 0.
  useEffect(() => {
    const selector = widgetId && `[data-widget-id="${escapeSelectorValue(widgetId)}"]`;
    setTarget(
      selector ? (containerRef.current?.querySelector<HTMLElement>(selector) ?? null) : null,
    );
  });

  useEffect(() => {
    const container = containerRef.current;
    const el = target;
    if (!container || !el) {
      setRect(null);
      return;
    }
    const measure = () => {
      const parent = container.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const scaleX = container.offsetWidth > 0 ? parent.width / container.offsetWidth : 1;
      const scaleY = container.offsetHeight > 0 ? parent.height / container.offsetHeight : scaleX;
      const safeScaleX = Number.isFinite(scaleX) && scaleX > 0 ? scaleX : 1;
      const safeScaleY = Number.isFinite(scaleY) && scaleY > 0 ? scaleY : 1;
      scaleRef.current = { x: safeScaleX, y: safeScaleY };
      setRect({
        left: (r.left - parent.left) / safeScaleX,
        top: (r.top - parent.top) / safeScaleY,
        width: r.width / safeScaleX,
        height: r.height / safeScaleY,
        canvas: container.offsetWidth,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(container);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [containerRef, target, device]);

  const beginDrag = (kind: HandleKind) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = target;
    if (!el) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    draggingRef.current = {
      kind,
      startY: e.clientY,
      startH: el.offsetHeight,
    };
    setLiveH(Math.round(el.offsetHeight));
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = draggingRef.current;
    const el = target;
    if (!state || !el) return;
    const delta = (e.clientY - state.startY) / scaleRef.current.y;
    // Top handle shrinks/grows in the opposite direction so dragging up
    // grows the widget upward.
    const raw = state.kind === "top" ? state.startH - delta : state.startH + delta;
    const next = Math.max(MIN_H, Math.min(MAX_H, Math.round(raw)));
    // Live preview: paint directly on the DOM so drag is smooth without
    // waiting for a React round-trip through document state.
    el.style.setProperty("height", `${next}px`, "important");
    setLiveH(next);
    const container = containerRef.current;
    if (container) {
      const parent = container.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      setRect({
        left: (r.left - parent.left) / scaleRef.current.x,
        top: (r.top - parent.top) / scaleRef.current.y,
        width: r.width / scaleRef.current.x,
        height: r.height / scaleRef.current.y,
        canvas: container.offsetWidth,
      });
    }
  };

  const finish = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = draggingRef.current;
    const el = target;
    draggingRef.current = null;
    if (!state || !el || !widgetId) {
      setLiveH(null);
      return;
    }
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    const next = Math.max(MIN_H, Math.min(MAX_H, Math.round(el.offsetHeight)));
    // Clear inline preview - the committed document + frame style repaint it.
    el.style.removeProperty("height");
    onResize(widgetId, next, device);
    setLiveH(null);
  };

  if (!rect || !widgetId) return null;

  const height = liveH ?? Math.round(rect.height);
  const width = Math.round(rect.width);
  const mode = widthMode(target, rect.width, scaleRef.current.x);
  const right = rect.canvas - rect.left - rect.width;
  const side =
    rect.canvas > 0 && rect.left + LABEL_ROOM > rect.canvas
      ? { right: Math.max(0, right) }
      : { left: Math.max(0, rect.left) };

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{ zIndex: 65 }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Obrys do środka: nie zmienia zmierzonych wymiarów i nie wchodzi na sąsiada. */}
      <div
        className="absolute rounded-[3px]"
        style={{
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          boxShadow:
            "inset 0 0 0 2px var(--brand), 0 0 0 1px color-mix(in oklab, var(--background) 65%, transparent)",
        }}
      />
      <div
        className="absolute flex h-5 gap-1 whitespace-nowrap text-[11px] font-medium leading-5"
        style={{ ...side, top: Math.max(0, rect.top - LABEL_HEIGHT) }}
      >
        <div
          data-builder-chrome
          data-drag-widget-id={widgetId}
          draggable
          title={t("builder.resize.moveWidget")}
          onMouseDownCapture={releaseEditor}
          className="flex cursor-grab items-center gap-1 rounded-[6px] bg-brand pl-1 pr-1.5 text-brand-foreground shadow-sm active:cursor-grabbing"
        >
          <GripVertical className="size-3" />
          {name}
        </div>
        <span className="rounded-[6px] bg-foreground px-1.5 tabular-nums text-background shadow-sm">
          {width} × {height} px{mode && ` · ${mode}`}
        </span>
      </div>
      {EDGES.map((edge) => (
        <div
          key={edge}
          data-builder-chrome
          data-resize-edge={edge}
          title={t("builder.resize.heightTitle", { height })}
          onPointerDown={beginDrag(edge)}
          onPointerMove={onPointerMove}
          onPointerUp={finish}
          onPointerCancel={finish}
          className="absolute flex h-4 w-12 cursor-ns-resize touch-none items-center justify-center"
          style={{
            left: rect.left + rect.width / 2 - 24,
            top: rect.top + (edge === "top" ? 0 : rect.height) - 8,
          }}
        >
          <span className="h-1.5 w-8 rounded-full border border-background bg-brand shadow-sm" />
        </div>
      ))}
      {liveH !== null && (
        <div
          className="absolute -translate-x-1/2 rounded-[6px] bg-foreground px-2 text-[11px] font-medium leading-5 tabular-nums text-background shadow-sm"
          style={{ left: rect.left + rect.width / 2, top: rect.top + rect.height + 12 }}
        >
          {height} px
        </div>
      )}
    </div>
  );
}
