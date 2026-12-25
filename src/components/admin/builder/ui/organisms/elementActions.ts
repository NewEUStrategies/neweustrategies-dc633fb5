// Działania w nagłówku opcji elementu - z tego samego opisu, z którego powstaje
// menu prawego przycisku. Dzięki temu na dotyku i z klawiatury jest wszystko,
// co dotąd wymagało prawego przycisku myszy.
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ClipboardPaste,
  Columns2,
  Copy,
  CopyPlus,
  EyeOff,
  FlaskConical,
  Globe,
  LayoutTemplate,
  Save,
  Scissors,
  Trash2,
  Unlink,
} from "lucide-react";
import type { ElementAction, PanelIcon } from "@/components/admin/editor-panel";
import type { NodeKind } from "@/lib/builder/operations";
import type { BuilderContextMenuActions } from "../molecules/BuilderContextMenu";

export function elementActions(
  kind: NodeKind,
  actions: BuilderContextMenuActions,
  t: (key: string) => string,
): ElementAction[] {
  const panel = (key: string) => t(`editorPanel.actions.${key}`);
  const menu = (key: string) => t(`builder.contextMenu.${key}`);
  // Kolumny leżą obok siebie, więc „wyżej/niżej" nie opisywałoby ruchu.
  const sideways = kind === "column";
  const list: Array<ElementAction | null> = [];
  const add = (
    id: string,
    label: string,
    icon: PanelIcon,
    onSelect: (() => void) | undefined,
    rest: Partial<ElementAction> = {},
  ) => list.push(onSelect ? { id, label, icon, onSelect, ...rest } : null);

  add(
    "earlier",
    panel(sideways ? "moveLeft" : "moveUp"),
    sideways ? ArrowLeft : ArrowUp,
    actions.moveUp,
    {
      disabled: !actions.canMoveUp,
    },
  );
  add(
    "later",
    panel(sideways ? "moveRight" : "moveDown"),
    sideways ? ArrowRight : ArrowDown,
    actions.moveDown,
    {
      disabled: !actions.canMoveDown,
    },
  );
  add("duplicate", panel("duplicate"), CopyPlus, actions.duplicate);
  add("hide", menu("hideOnDevice"), EyeOff, actions.toggleHidden, {
    pressed: !!actions.hiddenOnDevice,
  });
  add("remove", panel("remove"), Trash2, actions.remove, { danger: true });

  const more = { overflow: true };
  add("addColumn", menu("addColumn"), Columns2, actions.addColumn, more);
  add("addInnerSection", menu("addInnerSection"), LayoutTemplate, actions.addInnerSection, more);
  add("copy", panel("copy"), Copy, actions.copy, more);
  add("cut", panel("cut"), Scissors, actions.cut, more);
  add("paste", panel("paste"), ClipboardPaste, actions.paste, {
    ...more,
    disabled: !actions.hasClipboard,
  });
  add("saveAsTemplate", menu("saveAsTemplate"), Save, actions.saveAsTemplate, more);
  add("saveAsGlobal", menu("saveAsGlobal"), Globe, actions.saveAsGlobal, more);
  add("unlinkGlobal", menu("unlinkGlobal"), Unlink, actions.unlinkGlobal, more);
  add("startAbTest", menu("startAbTest"), FlaskConical, actions.startAbTest, more);
  add("endAbKeepA", menu("endAbKeepA"), FlaskConical, actions.endAbTestKeepA, more);
  add("endAbKeepB", menu("endAbKeepB"), FlaskConical, actions.endAbTestKeepB, more);
  add("endAbKeepBoth", menu("endAbKeepBoth"), FlaskConical, actions.endAbTestKeepBoth, more);
  return list.filter((action): action is ElementAction => action !== null);
}
