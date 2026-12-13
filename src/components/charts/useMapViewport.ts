import { useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

type Point = { x: number; y: number };
type Drag = Point & { id: number; origin: Point; moved: boolean };
const levels = [1, 1.5, 2, 3, 4, 6, 8];
const bound = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n));

// An SVG transform is preserved by PNG and SVG exports. Pointer movement
// only touches the group, without reconciling all the country paths.
export function useMapViewport(svg: RefObject<SVGSVGElement | null>, clear: () => void) {
  const content = useRef<SVGGElement>(null);
  const position = useRef({ x: 0, y: 0 });
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const [zoom, setZoom] = useState(1);
  function apply(scale: number, offset: Point) {
    const node = content.current;
    const box = svg.current?.viewBox.baseVal;
    if (!node || !box) return;
    const limit = (scale - 1) / 2;
    const x = bound(offset.x, limit),
      y = bound(offset.y, limit);
    position.current = { x, y };
    node.setAttribute(
      "transform",
      "translate(" +
        (x - limit) * box.width +
        " " +
        (y - limit) * box.height +
        ") scale(" +
        scale +
        ")",
    );
  }
  function focusAnchor(host: DOMRect, target: DOMRect) {
    const x = target.left - host.left + target.width / 2;
    const y = target.top - host.top + target.height / 2;
    if (
      zoom === 1 ||
      !host.width ||
      !host.height ||
      (x >= 0 && y >= 0 && x <= host.width && y <= host.height)
    )
      return { x, y };
    // A keyboard user can tab to a region outside the zoomed viewport.
    const before = position.current;
    apply(zoom, { x: before.x + 0.5 - x / host.width, y: before.y + 0.5 - y / host.height });
    return {
      x: x + (position.current.x - before.x) * host.width,
      y: y + (position.current.y - before.y) * host.height,
    };
  }
  function change(delta: number) {
    const scale = levels[levels.indexOf(zoom) + delta] ?? 1;
    const { x, y } = position.current;
    clear();
    apply(scale, { x: (x * scale) / zoom, y: (y * scale) / zoom });
    setZoom(scale);
  }
  const reset = () => change(-levels.indexOf(zoom));
  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const { x, y } = position.current;
    if (e.key === "+" || e.key === "=") {
      if (zoom < 8) change(1);
    } else if (e.key === "-") {
      if (zoom > 1) change(-1);
    } else if (e.key === "Home" && zoom > 1) reset();
    else if (zoom > 1 && ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key)) {
      clear();
      apply(zoom, {
        x: x + (e.key === "ArrowRight" ? -0.1 : e.key === "ArrowLeft" ? 0.1 : 0),
        y: y + (e.key === "ArrowDown" ? -0.1 : e.key === "ArrowUp" ? 0.1 : 0),
      });
    } else return;
    e.preventDefault();
  }
  function onPointerDown(e: PointerEvent<SVGSVGElement>) {
    moved.current = false;
    if (zoom <= 1 || e.button !== 0 || drag.current) return;
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      origin: position.current,
      moved: false,
    };
  }
  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    const start = drag.current;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (!start.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      start.moved = moved.current = true;
      e.currentTarget.setPointerCapture?.(start.id);
      content.current?.setAttribute("data-dragging", "true");
      clear();
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width && rect.height)
      apply(zoom, { x: start.origin.x + dx / rect.width, y: start.origin.y + dy / rect.height });
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    content.current?.removeAttribute("data-dragging");
  }
  return {
    zoom,
    content,
    focusAnchor,
    change,
    reset,
    dragging: () => !!drag.current?.moved,
    wasDrag: () => moved.current,
    handlers: {
      onKeyDown,
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
      onPointerLeave: (e: PointerEvent<SVGSVGElement>) => {
        if (!drag.current?.moved) finish(e);
      },
    },
  };
}
