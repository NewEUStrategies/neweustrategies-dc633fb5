// Wskazany znak rysunku (węzeł, linia, pasmo) i miejsce jego dymka. Mysz prowadzi dymek za sobą,
// dotknięcie zostawia go do następnego dotknięcia gdzie indziej, a klawiatura wskazuje węzły.
import { useCallback, useRef, useState, type RefObject } from "react";
import { useTapAwayDismiss } from "@/hooks/useTapAwayDismiss";
import type { TooltipHandle } from "@/components/charts/MovingMapTooltip";

interface At {
  clientX: number;
  clientY: number;
}
interface Pointer extends At {
  pointerType: string;
}

export function useMarks(root: RefObject<Element | null>, box: RefObject<Element | null>) {
  const [mark, setMark] = useState<{ id: string; x: number; y: number } | null>(null);
  const tooltip = useRef<TooltipHandle>(null);
  const clear = useCallback(() => setMark(null), []);
  useTapAwayDismiss(mark !== null, root, clear);

  /** Znak, przy którym dymek idzie za wskaźnikiem. */
  const follow = (id: string) => {
    const at = ({ clientX, clientY }: At) => {
      const { left = 0, top = 0 } = box.current?.getBoundingClientRect() ?? {};
      return { x: clientX - left, y: clientY - top };
    };
    return {
      "data-mark": "",
      onPointerEnter: (e: Pointer) => e.pointerType !== "touch" && setMark({ id, ...at(e) }),
      onPointerMove: (e: Pointer) => e.pointerType !== "touch" && tooltip.current?.move(at(e)),
      onPointerLeave: (e: Pointer) => e.pointerType !== "touch" && clear(),
      onClick: (e: At) => setMark({ id, ...at(e) }),
    };
  };
  /** Znak z dymkiem w stałym miejscu rysunku. */
  const point = (id: string, x: number, y: number) => {
    const show = () => setMark({ id, x, y });
    return {
      "data-mark": "",
      onPointerEnter: (e: Pointer) => e.pointerType !== "touch" && show(),
      onPointerLeave: (e: Pointer) => e.pointerType !== "touch" && clear(),
      onClick: show,
      onFocus: show,
      onBlur: clear,
    };
  };
  /** Dotknięcie pustego miejsca rysunku. */
  const onClick = (e: { target: EventTarget }) => {
    if (!(e.target as Element).closest("[data-mark]")) clear();
  };
  return { mark, tooltip, follow, point, onClick };
}
