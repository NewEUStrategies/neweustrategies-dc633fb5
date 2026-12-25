// Element zaznaczony POZA kanwą - w strukturze, z biblioteki, po wklejeniu -
// ma być widoczny na stronie. Zaznaczonego kliknięciem w kanwę nie ruszamy: już
// tam jest, a przewinięcie zabrałoby go spod kursora.
import { useEffect, type RefObject } from "react";
import { revealInView } from "@/components/admin/editor-panel/revealInView";
import { canvasElement } from "./canvasNode";
import type { Selection } from "./types";

/** Element z innej zakładki kontenera pojawia się dopiero po jej otwarciu. */
const RETRY_MS = 100;

export function useRevealSelection(
  rootRef: RefObject<Element | null>,
  { kind, id }: Selection,
): void {
  useEffect(() => {
    if (!kind || !id) return;
    const find = () => rootRef.current && canvasElement(rootRef.current, kind, id);
    const now = find();
    if (now) {
      revealInView(now);
      return;
    }
    const retry = setTimeout(() => {
      const later = find();
      if (later) revealInView(later);
    }, RETRY_MS);
    return () => clearTimeout(retry);
  }, [rootRef, kind, id]);
}
