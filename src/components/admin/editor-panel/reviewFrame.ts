import { showInText } from "@/lib/content/showInText";
import type { ReviewFrame } from "./types";
import type { EditorPanelController } from "./useEditorPanel";

/** Zakładka „Ocena" jednego edytora: jego język, kanwa i historia zmian. */
export const reviewFrame = (
  panel: Pick<EditorPanelController, "compact" | "close">,
  lang: ReviewFrame["lang"],
  editText: ReviewFrame["editText"],
): ReviewFrame => ({
  lang,
  editText,
  showText: (text) => {
    // Na wąskim ekranie panel jest arkuszem i zasłoniłby kanwę.
    if (panel.compact) panel.close();
    return showInText(text, lang);
  },
});
