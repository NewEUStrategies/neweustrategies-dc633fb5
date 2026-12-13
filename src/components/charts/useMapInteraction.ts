import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type FocusEvent,
} from "react";
import type { MapDivision } from "@/lib/charts/types";
import { MAP_DETAIL_CODES } from "@/lib/charts/mapFocus";
import type { MapCanvasProps } from "./MapCanvas";
import type { TooltipHandle } from "./MovingMapTooltip";
import { useMapViewport } from "./useMapViewport";

/** Kto wskazał kraj - decyduje, co zamyka tooltip. */
type ActiveSource = "pointer" | "touch" | "focus";

/**
 * Czy fokus przyszedł z KLAWIATURY. Klik i stuknięcie też fokusują ścieżkę
 * z `tabIndex`, ale wtedy wskazanie niesie stan wskaźnika - fokus z myszy
 * trzymałby obrys i dymek klikniętego kraju po odjechaniu kursora.
 * Heurystykę daje przeglądarka (`:focus-visible`). Zdarzenie fokusu bez
 * faktycznego fokusu (syntetyczne) i silnik bez tej pseudoklasy liczą się
 * jak klawiatura - lepiej obrys w nadmiarze niż fokus bez wskaźnika.
 */
function keyboardFocus(el: Element): boolean {
  try {
    return el.matches(":focus-visible") || !el.matches(":focus");
  } catch {
    return true;
  }
}

export interface ActiveCountry {
  id: string;
  division?: MapDivision;
  /**
   * Czy kraj miał dane w chwili wskazania. Po podmianie danych kraj, który
   * je stracił (albo zyskał), nie może dalej pokazywać starego dymka - to
   * byłby tooltip z poprzedniej przestrzeni roboczej.
   */
  hasData: boolean;
  x: number;
  y: number;
  source: ActiveSource;
  /** Escape przy fokusie chowa dymek, ale zostawia obrys fokusu. */
  tip: boolean;
}

export function useMapInteraction({
  geo,
  regional,
  detailed,
  valueById,
  navigate,
  drawWidth,
}: Pick<MapCanvasProps, "geo" | "regional" | "detailed" | "valueById" | "navigate"> & {
  drawWidth: number;
}) {
  const tooltip = useRef<TooltipHandle>(null);
  const dataKey = (id: string, d?: MapDivision) => (regional && d ? d.id : id);
  // DWA STANY, NIE JEDEN. Wskazanie wskaźnikiem (mysz, pióro, palec) i fokus
  // klawiatury żyją osobno: wspólny stan sprawiał, że najechanie na
  // dowolny kraj i zjechanie z niego zdejmowało obrys krajowi, który wciąż
  // trzymał fokus - zostawał wtedy tylko pierścień akcentu 1,02:1.
  const [pointed, setPointed] = useState<ActiveCountry | null>(null);
  const [focused, setFocused] = useState<ActiveCountry | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const view = useMapViewport(svgRef, () => {
    setPointed(null);
    setFocused(null);
  });
  const pointedSource = pointed?.source ?? null;
  const listening = pointed !== null || focused !== null;
  useEffect(() => {
    if (!listening) return;
    // Escape zamyka KAŻDY dymek: wskazanie wskaźnikiem znika w całości,
    // a fokus chowa dymek i zostawia obrys.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      setPointed(null);
      setFocused((f) => (f === null || !f.tip ? f : { ...f, tip: false }));
    };
    // Dotyk nie ma „opuszczenia" kraju: tooltip ze stuknięcia zamyka
    // stuknięcie gdziekolwiek poza krajem tej mapy (inny kraj przełącza).
    const onDown = (e: PointerEvent): void => {
      if (pointedSource !== "touch") return;
      const target = e.target as Element | null;
      const onCountry =
        target !== null &&
        svgRef.current?.contains(target) === true &&
        typeof target.closest === "function" &&
        target.closest(".neh-country") !== null;
      if (!onCountry && !target?.closest?.(".neh-map-back")) setPointed(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [listening, pointedSource]);

  const anchorOf = (e: ReactPointerEvent<SVGPathElement>): { x: number; y: number } | null => {
    if (!e.currentTarget.ownerSVGElement?.parentElement) return null;
    const host = svgRef.current?.parentElement;
    if (!host) return null;
    const rect = host.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlers = (id: string, hasData: boolean, division?: MapDivision) => {
    const hover = (e: ReactPointerEvent<SVGPathElement>) => {
      // Ruch palca to przewijanie strony, nie wskazanie.
      if (e.pointerType === "touch" || view.dragging()) return;
      const at = anchorOf(e);
      if (!at) return;
      if (
        pointed?.source === "pointer" &&
        pointed.id === id &&
        pointed.division === division &&
        tooltip.current
      ) {
        tooltip.current.move(at);
      } else setPointed({ id, hasData, division, ...at, source: "pointer", tip: true });
    };
    return {
      ...(!detailed && navigate && MAP_DETAIL_CODES.includes(id)
        ? {
            onClick: (event: React.MouseEvent<SVGPathElement>) => {
              if (view.wasDrag() || (event.nativeEvent as PointerEvent).pointerType === "touch")
                return;
              navigate(id);
            },
            onKeyDown: (event: React.KeyboardEvent<SVGPathElement>) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                navigate(id);
              }
            },
            "aria-keyshortcuts": "Enter",
            "data-drill": true,
          }
        : {}),
      onPointerEnter: hover,
      onPointerMove: hover,
      onPointerLeave: (e: ReactPointerEvent<SVGPathElement>) => {
        // Na dotyku „opuszczenie" przychodzi zaraz po stuknięciu - tooltip
        // stuknięcia musi je przeżyć.
        // Zjechanie zdejmuje WYŁĄCZNIE wskazanie - fokus klawiatury (inny stan)
        // wraca wtedy z obrysem i dymkiem.
        if (e.pointerType === "touch") return;
        setPointed((a) => (a !== null && a.id === id && a.source !== "touch" ? null : a));
      },
      onPointerUp: (e: ReactPointerEvent<SVGPathElement>) => {
        if (view.dragging() || (e.pointerType !== "touch" && e.pointerType !== "pen")) return;
        const at = anchorOf(e);
        if (at) setPointed({ id, hasData, division, ...at, source: "touch", tip: true });
      },
    };
  };

  const onFocus = (e: FocusEvent<SVGPathElement>, id: string, division?: MapDivision) => {
    if (!keyboardFocus(e.currentTarget)) return;
    if ((detailed || view.zoom > 1) && svgRef.current) {
      const host = svgRef.current.getBoundingClientRect();
      const bounds = e.currentTarget.getBoundingClientRect();
      setFocused({
        id,
        division,
        hasData: valueById.has(dataKey(id, division)),
        source: "focus",
        tip: true,
        ...view.focusAnchor(host, bounds),
      });
      return;
    }
    const box = e.currentTarget.getBBox();
    const vb = e.currentTarget.ownerSVGElement?.viewBox.baseVal;
    if (!vb || vb.width === 0) return;
    const scale = drawWidth / vb.width;
    setFocused({
      id,
      hasData: true,
      x: (box.x + box.width / 2) * scale,
      y: (box.y + box.height / 2) * scale,
      source: "focus",
      tip: true,
    });
  };

  // Wskazanie aktualne wobec OBECNYCH danych (patrz `hasData`).
  const current = (a: ActiveCountry | null): ActiveCountry | null =>
    a !== null && geo !== undefined && valueById.has(dataKey(a.id, a.division)) === a.hasData
      ? a
      : null;
  const shownPointed = current(pointed);
  const shownFocused = current(focused);
  // Dymek ma JEDEN: wskazanie wskaźnikiem (ostatni gest) przed fokusem.
  const shown = shownPointed ?? (shownFocused !== null && shownFocused.tip ? shownFocused : null);

  // Obrysów może być DWA: kraj z fokusem klawiatury trzyma swój, kiedy kursor
  // wskazuje inny kraj - wskaźnik fokusu nie znika pod najechaniem.
  const outlinedIds = [shownFocused?.id, shownPointed?.id].filter(
    (id, i, all): id is string => id !== undefined && all.indexOf(id) === i,
  );
  const outlined = outlinedIds.flatMap((id) => geo?.countries.find((c) => c.id === id) ?? []);
  const outlinedSet = new Set(outlinedIds);
  return {
    svgRef,
    tooltip,
    view,
    shown,
    shownPointed,
    shownFocused,
    outlined,
    outlinedIds,
    outlinedSet,
    handlers,
    onFocus,
    setFocused,
    dataKey,
  };
}
