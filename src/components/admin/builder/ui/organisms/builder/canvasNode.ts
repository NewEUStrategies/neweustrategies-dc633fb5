// Tłumaczenie między DOM-em kanwy a węzłem dokumentu - w obie strony.
//
// Sekcja wewnętrzna nie ma własnego atrybutu: renderer stempluje jej SLOT jako
// `data-col-id` (jest dzieckiem sekcji jak kolumna), więc rodzaj trzeba
// rozstrzygnąć po dokumencie.
import { canvasSlotKind, type NodeKind } from "@/lib/builder/operations";
import type { BuilderDocument } from "@/lib/builder/types";

const ATTRIBUTE: Record<NodeKind, string> = {
  widget: "data-widget-id",
  column: "data-col-id",
  "inner-section": "data-col-id",
  section: "data-sec-id",
};

/** Najgłębszy element dokumentu pod wskazanym miejscem kanwy. */
export function canvasNodeAt(
  doc: BuilderDocument,
  target: Element | null,
): { kind: NodeKind; id: string } | null {
  const hit = target?.closest<HTMLElement>(
    "[data-widget-id],[data-drag-widget-id],[data-col-id],[data-sec-id]",
  );
  const { widgetId, dragWidgetId, colId, secId } = hit?.dataset ?? {};
  const widget = widgetId ?? dragWidgetId;
  if (widget) return { kind: "widget", id: widget };
  if (colId) return { kind: canvasSlotKind(doc, colId), id: colId };
  return secId ? { kind: "section", id: secId } : null;
}

export function canvasElement(root: Element, kind: NodeKind, id: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[${ATTRIBUTE[kind]}="${CSS.escape(id)}"]`);
}
