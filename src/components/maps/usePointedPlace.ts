// Miejscowość wskazana na mapie: kropką, nazwą albo klawiaturą. Na dotyku wskazanie zostaje po
// podniesieniu palca, dopóki palec nie dotknie czegoś poza `root`.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTapAwayDismiss } from "@/hooks/useTapAwayDismiss";

/** Chwila na przejście z kropki do jej nazwy, zanim podświetlenie zgaśnie. */
const LEAVE_MS = 160;

export interface PlaceEvents {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}

export function usePointedPlace(root: RefObject<Element | null>, onPoint?: () => void) {
  const [pointed, setPointed] = useState<string | null>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const clear = useCallback(() => {
    clearTimeout(leaving.current);
    setPointed(null);
  }, []);
  useTapAwayDismiss(pointed !== null, root, clear);

  const eventsOf = (key: string): PlaceEvents => {
    const point = () => {
      clearTimeout(leaving.current);
      onPoint?.();
      setPointed(key);
    };
    return {
      onMouseEnter: point,
      onMouseLeave: () => {
        clearTimeout(leaving.current);
        leaving.current = setTimeout(() => setPointed(null), LEAVE_MS);
      },
      onFocus: point,
      // Przy dotknięciu kropka traci fokus dopiero po wskazaniu następnej: gaśnie tylko własne.
      onBlur: () => setPointed((now) => (now === key ? null : now)),
    };
  };
  return { pointed, clear, eventsOf };
}
