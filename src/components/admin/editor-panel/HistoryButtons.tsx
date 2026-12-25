// Cofnij i Ponów na pasku edytora - te same przyciski w obu edytorach.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { Redo2, Undo2 } from "lucide-react";
import { isAppleShortcutPlatform } from "@/lib/composer/shortcuts";

interface Props {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export function HistoryButtons({ canUndo, canRedo, onUndo, onRedo }: Props) {
  const { t } = useTranslation();
  const [undoKeys, redoKeys] = isAppleShortcutPlatform()
    ? ["⌘Z", "⇧⌘Z"]
    : ["Ctrl+Z", "Ctrl+Shift+Z"];
  const undo = t("editorPanel.history.undo");
  const redo = t("editorPanel.history.redo");
  return (
    <div role="group" aria-label={t("editorPanel.history.label")} className="flex gap-1">
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label={undo}
        title={`${undo} (${undoKeys})`}
        className="cms-tb-btn"
      >
        <Undo2 />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label={redo}
        title={`${redo} (${redoKeys})`}
        className="cms-tb-btn"
      >
        <Redo2 />
      </button>
    </div>
  );
}
