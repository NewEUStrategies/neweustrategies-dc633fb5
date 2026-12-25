// Gesty podglądu zdjęcia: szczypanie, podwójne stuknięcie, przeciąganie
// powiększonego i przesuwanie do następnego. Arytmetyka mieszka
// w `attachmentPresentation`, tu jest tylko zapis tego, co robią palce.
import { useRef, useState, type PointerEvent, type RefObject } from "react";
import {
  DOUBLE_TAP_ZOOM,
  FITTED_VIEW,
  keepInSight,
  nextRotation,
  swipeDirection,
  zoomAround,
  zoomBy,
  type PhotoView,
  type Point,
} from "./attachmentPresentation";

const TAP_MOVE = 10;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 30;

type Gesture =
  | { readonly kind: "drag"; readonly start: Point; readonly view: PhotoView; readonly at: number }
  | {
      readonly kind: "pinch";
      readonly middle: Point;
      readonly spread: number;
      readonly view: PhotoView;
    };

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export interface PhotoGestures {
  readonly stageRef: RefObject<HTMLDivElement | null>;
  readonly view: PhotoView;
  /** Przesunięcie całego rzędu zdjęć w trakcie gestu, w pikselach. */
  readonly swipe: number;
  readonly dragging: boolean;
  readonly zoom: (delta: number) => void;
  readonly rotate: () => void;
  readonly reset: () => void;
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent) => void;
    readonly onPointerMove: (event: PointerEvent) => void;
    readonly onPointerUp: (event: PointerEvent) => void;
    readonly onPointerCancel: (event: PointerEvent) => void;
  };
}

/** `photoId` - zmiana zdjęcia przywraca widok dopasowany do ekranu. */
export function usePhotoGestures(
  photoId: string,
  onSwipe: ((direction: -1 | 1) => void) | null,
): PhotoGestures {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState(FITTED_VIEW);
  const [swipe, setSwipe] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [shownId, setShownId] = useState(photoId);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ at: number; point: Point } | null>(null);

  if (shownId !== photoId) {
    setShownId(photoId);
    setView(FITTED_VIEW);
    setSwipe(0);
  }

  const stage = () => stageRef.current?.getBoundingClientRect() ?? new DOMRect();
  const pointOf = (event: PointerEvent): Point => {
    const box = stage();
    return {
      x: event.clientX - box.left - box.width / 2,
      y: event.clientY - box.top - box.height / 2,
    };
  };
  const show = (next: PhotoView) => setView(keepInSight(next, stage()));

  const begin = (at: number) => {
    const [a, b] = [...pointers.current.values()];
    gesture.current =
      a && b
        ? { kind: "pinch", middle: middle(a, b), spread: Math.max(1, distance(a, b)), view }
        : a
          ? { kind: "drag", start: a, view, at }
          : null;
    setDragging(gesture.current !== null);
    setSwipe(0);
  };

  const tap = (point: Point, at: number) => {
    const previous = lastTap.current;
    const double =
      previous !== null &&
      at - previous.at <= DOUBLE_TAP_MS &&
      distance(previous.point, point) <= DOUBLE_TAP_DISTANCE;
    lastTap.current = double ? null : { at, point };
    if (double) show(zoomAround(view, view.zoom > 1 ? 1 : DOUBLE_TAP_ZOOM, point));
  };

  const release = (event: PointerEvent, cancelled: boolean) => {
    const point = pointers.current.get(event.pointerId);
    if (!point) return;
    const ended = gesture.current;
    pointers.current.delete(event.pointerId);
    begin(event.timeStamp);
    if (cancelled || ended?.kind !== "drag") return;
    if (distance(ended.start, point) < TAP_MOVE) {
      tap(point, event.timeStamp);
      return;
    }
    if (!onSwipe || ended.view.zoom > 1 || event.pointerType === "mouse") return;
    const direction = swipeDirection(
      point.x - ended.start.x,
      stage().width,
      event.timeStamp - ended.at,
    );
    if (direction !== 0) onSwipe(direction);
  };

  return {
    stageRef,
    view,
    swipe,
    dragging,
    zoom: (delta) => show(zoomAround(view, zoomBy(view.zoom, delta), { x: 0, y: 0 })),
    rotate: () => setView((current) => ({ ...current, rotation: nextRotation(current.rotation) })),
    reset: () => setView((current) => ({ ...FITTED_VIEW, rotation: current.rotation })),
    handlers: {
      onPointerDown: (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        // Przejęcie wskaźnika zabrałoby kliknięcie przyciskowi „Wczytaj ponownie".
        if (event.target instanceof Element && event.target.closest("button")) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        pointers.current.set(event.pointerId, pointOf(event));
        begin(event.timeStamp);
      },
      onPointerMove: (event) => {
        if (!pointers.current.has(event.pointerId)) return;
        pointers.current.set(event.pointerId, pointOf(event));
        const [a, b] = [...pointers.current.values()];
        const current = gesture.current;
        if (!a || !current) return;
        if (current.kind === "pinch") {
          if (!b) return;
          const zoom = (current.view.zoom * distance(a, b)) / current.spread;
          show(zoomAround(current.view, zoom, current.middle, middle(a, b)));
        } else if (current.view.zoom > 1) {
          show({
            ...current.view,
            x: current.view.x + a.x - current.start.x,
            y: current.view.y + a.y - current.start.y,
          });
        } else if (onSwipe && event.pointerType !== "mouse") {
          setSwipe(a.x - current.start.x);
        }
      },
      onPointerUp: (event) => release(event, false),
      onPointerCancel: (event) => release(event, true),
    },
  };
}
