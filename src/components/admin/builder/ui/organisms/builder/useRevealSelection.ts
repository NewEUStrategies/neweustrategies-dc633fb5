// Element zaznaczony POZA kanwą - w strukturze, z biblioteki, po wklejeniu -
// ma być widoczny na stronie. Zaznaczonego kliknięciem w kanwę nie ruszamy: już
// tam jest, a przewinięcie zabrałoby go spod kursora.
import { useEffect, type RefObject } from "react";
import { preferredScrollBehavior } from "@/lib/a11y/reducedMotion";
import { canvasElement } from "./canvasNode";
import type { Selection } from "./types";

/** Element z innej zakładki kontenera pojawia się dopiero po jej otwarciu. */
const RETRY_MS = 100;

function reveal(node: HTMLElement): void {
  const { top, bottom, height } = node.getBoundingClientRect();
  if (bottom > 0 && top < window.innerHeight) return;
  // Element wyższy niż większość ekranu pokazujemy od początku.
  const block = height > window.innerHeight * 0.7 ? "start" : "center";
  node.scrollIntoView({ block, behavior: preferredScrollBehavior() });
}

export function useRevealSelection(
  rootRef: RefObject<Element | null>,
  { kind, id }: Selection,
): void {
  useEffect(() => {
    if (!kind || !id) return;
    const find = () => rootRef.current && canvasElement(rootRef.current, kind, id);
    const now = find();
    if (now) {
      reveal(now);
      return;
    }
    const retry = setTimeout(() => {
      const later = find();
      if (later) reveal(later);
    }, RETRY_MS);
    return () => clearTimeout(retry);
  }, [rootRef, kind, id]);
}
