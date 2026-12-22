import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { copyToClipboard, readClipboard, type ClipEnvelope } from "@/lib/builder/clipboard";
import { pasteClip } from "@/lib/builder/insertion";
import { nodePath } from "@/lib/builder/nodePath";
import { findWidget } from "@/lib/builder/operations";
import type { BuilderDocument, WidgetNode } from "@/lib/builder/types";
import type { Selection } from "../organisms/builder";

interface Params {
  doc: BuilderDocument;
  selection: Selection;
  setSelection: (selection: Selection) => void;
  /** Kilka zaznaczonych widgetów; mają pierwszeństwo przed `selection`. */
  multiSelection: ReadonlySet<string>;
  update: (mut: (d: BuilderDocument) => void, opts?: { label?: string }) => void;
}

/** Co skopiować: zaznaczone widgety w kolejności dokumentu albo jeden element. */
function selectionEnvelope(
  doc: BuilderDocument,
  selection: Selection,
  multiSelection: ReadonlySet<string>,
): ClipEnvelope | null {
  if (multiSelection.size > 0) {
    const nodes: WidgetNode[] = [];
    for (const id of widgetOrder(doc)) {
      const widget = multiSelection.has(id) ? findWidget(doc, id)?.widget : null;
      if (widget) nodes.push(widget);
    }
    return nodes.length > 0 ? { kind: "widgets", nodes } : null;
  }
  const ref = nodePath(doc, selection.kind, selection.id).at(-1);
  // Rodzaj i węzeł pochodzą z JEDNEGO `NodeRef`, więc para jest zgodna.
  return ref ? ({ kind: ref.kind, node: ref.node } as ClipEnvelope) : null;
}

function widgetOrder(doc: BuilderDocument): string[] {
  return doc.sections.flatMap((section) =>
    section.children.flatMap((child) =>
      (child.kind === "inner-section" ? child.columns : [child]).flatMap((column) =>
        column.children.map((widget) => widget.id),
      ),
    ),
  );
}

export function useBuilderClipboard({
  doc,
  selection,
  setSelection,
  multiSelection,
  update,
}: Params) {
  const { t } = useTranslation();
  // Schowek żyje w `sessionStorage`, o którego zmianie React nie wie - bez stanu
  // „Wklej" w opcjach elementu zostawałoby wyłączone zaraz po skopiowaniu.
  const [hasClipboard, setHasClipboard] = useState(() => readClipboard() !== null);
  const copySelection = useCallback((): boolean => {
    const envelope = selectionEnvelope(doc, selection, multiSelection);
    if (!envelope) return false;
    // Pełny albo zablokowany `sessionStorage` (tryb prywatny, limit) - bez
    // komunikatu redaktor wkleiłby później NIC i nie wiedziałby dlaczego.
    const copied = copyToClipboard(envelope);
    setHasClipboard(copied);
    if (!copied) toast.error(t("builder.ops.copyFailed"));
    return copied;
  }, [selection, multiSelection, doc, t]);

  const pasteFromClipboard = useCallback(() => {
    const clip = readClipboard();
    if (!clip) return;
    // Rzutowanie: kompilator nie widzi przypisania z wnętrza `update`.
    let pasted = null as Selection | null;
    update(
      (d) => {
        pasted = pasteClip(d, clip, selection);
      },
      { label: t("builder.ops.pasted") },
    );
    if (pasted) setSelection(pasted);
  }, [selection, setSelection, update, t]);

  return { copySelection, pasteFromClipboard, hasClipboard };
}
