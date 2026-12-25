// Co można zrobić z elementem dokumentu. JEDEN opis dla menu prawego
// przycisku, nagłówka opcji i klawiatury: dotąd każde z tych trzech miejsc
// miało własną listę, więc sekcji wewnętrznej nie dało się usunąć żadnym,
// a przesunąć bez myszy tylko sekcję.
import { keepFocusAfterMove } from "@/components/admin/editor-panel/keepFocus";
import type { NodeRef } from "@/lib/builder/nodePath";
import { moveRange } from "@/lib/builder/operations";
import type { BuilderDocument, Device } from "@/lib/builder/types";
import type { useBuilderOperations } from "../hooks/useBuilderOperations";
import type { BuilderContextMenuActions } from "../molecules/BuilderContextMenu";

interface Deps {
  doc: BuilderDocument;
  device: Device;
  operations: ReturnType<typeof useBuilderOperations>;
  /** Kopiowanie, wycinanie i wklejanie przy TYM elemencie. */
  clipboard: Required<Pick<BuilderContextMenuActions, "copy" | "cut" | "paste" | "hasClipboard">>;
  openProperties: () => void;
  /** Widget globalny jest treścią całego serwisu - zapisuje go redakcja, nie autor. */
  canEditGlobals: boolean;
  /** Usunięcie zawsze przechodzi przez pytanie. */
  remove: () => void;
}

export function nodeActions(
  element: NodeRef,
  { doc, device, operations: ops, clipboard, openProperties, canEditGlobals, remove }: Deps,
): BuilderContextMenuActions {
  const { kind, node } = element;
  const { id } = node;
  const { earlier, later } = moveRange(doc, id);
  const move = (dir: -1 | 1) => {
    keepFocusAfterMove();
    ops.moveNode(id, kind, dir);
  };
  const shared: BuilderContextMenuActions = {
    ...clipboard,
    openProperties,
    moveUp: () => move(-1),
    moveDown: () => move(1),
    canMoveUp: earlier,
    canMoveDown: later,
    toggleHidden: () => ops.toggleHidden(id, kind),
    hiddenOnDevice: !!node.advanced?.hideOn?.[device],
    remove,
  };
  switch (element.kind) {
    case "section": {
      const abTest = element.node.advanced?.abTest;
      return {
        ...shared,
        duplicate: () => ops.duplicateSection(id),
        addColumn: () => ops.addColumn(id),
        addInnerSection: () => ops.addInnerSection(id),
        saveAsTemplate: () => void ops.saveSectionAsTemplate(id),
        ...(abTest
          ? {
              abVariant: abTest.variant,
              endAbTestKeepA: () => ops.endAbTest(abTest.experimentId, "a"),
              endAbTestKeepB: () => ops.endAbTest(abTest.experimentId, "b"),
              endAbTestKeepBoth: () => ops.endAbTest(abTest.experimentId, "both"),
            }
          : { startAbTest: () => void ops.startAbTest(id) }),
      };
    }
    case "inner-section":
      return { ...shared, duplicate: () => ops.duplicateInnerSection(id) };
    case "column":
      return { ...shared, duplicate: () => ops.duplicateColumn(id) };
    case "widget":
      return {
        ...shared,
        duplicate: () => ops.duplicateWidget(id),
        ...(element.node.globalId
          ? { unlinkGlobal: () => ops.unlinkGlobalWidget(id) }
          : canEditGlobals
            ? { saveAsGlobal: () => void ops.saveWidgetAsGlobal(id) }
            : {}),
      };
  }
}
