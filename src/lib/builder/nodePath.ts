// Położenie węzła w dokumencie buildera: droga od sekcji do zaznaczonego
// elementu. Z jednej definicji korzystają okruszki w opcjach elementu
// i drzewo „Struktura", więc numeracja („Kolumna 2") w obu miejscach znaczy
// to samo.
import type { NodeKind } from "./operations";
import type {
  BuilderDocument,
  ColumnNode,
  InnerSectionNode,
  SectionNode,
  WidgetNode,
} from "./types";

/** Węzeł razem z numerem wśród rodzeństwa TEGO SAMEGO rodzaju (od 1). */
export type NodeRef =
  | { kind: "section"; node: SectionNode; n: number }
  | { kind: "inner-section"; node: InnerSectionNode; n: number }
  | { kind: "column"; node: ColumnNode; n: number }
  | { kind: "widget"; node: WidgetNode; n: number };

// Dokument z importu bywa dziurawy (`null` w dzieciach), a struktura to jedyne
// miejsce, z którego da się jeszcze naprawić zepsutą stronę.
const present = <T>(list: ReadonlyArray<T | null | undefined> | undefined): T[] =>
  (list ?? []).filter((node): node is T => !!node);

export function rootNodes(doc: BuilderDocument): NodeRef[] {
  return present(doc.sections).map((node, i) => ({ kind: "section", node, n: i + 1 }));
}

export function childNodes(ref: NodeRef): NodeRef[] {
  switch (ref.kind) {
    case "section": {
      let columns = 0;
      let inner = 0;
      return present(ref.node.children).map((node) =>
        node.kind === "inner-section"
          ? { kind: "inner-section", node, n: ++inner }
          : { kind: "column", node, n: ++columns },
      );
    }
    case "inner-section":
      return present(ref.node.columns).map((node, i) => ({ kind: "column", node, n: i + 1 }));
    case "column":
      return present(ref.node.children).map((node, i) => ({ kind: "widget", node, n: i + 1 }));
    case "widget":
      return [];
  }
}

/**
 * Droga od sekcji do węzła, z nim na końcu. Pusta, gdy węzła nie ma -
 * zaznaczenie potrafi przeżyć element (cofnięcie, zmiana z zewnątrz).
 */
export function nodePath(
  doc: BuilderDocument,
  kind: NodeKind | null,
  id: string | null,
): NodeRef[] {
  const walk = (refs: readonly NodeRef[]): NodeRef[] => {
    for (const ref of refs) {
      if (ref.kind === kind && ref.node.id === id) return [ref];
      const below = walk(childNodes(ref));
      if (below.length > 0) return [ref, ...below];
    }
    return [];
  };
  return walk(rootNodes(doc));
}
