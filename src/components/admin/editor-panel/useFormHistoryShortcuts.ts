// Ctrl+Z formularza (wpisu, strony), w którym stoi edytor treści.
//
// Edytor ma WŁASNĄ historię, a formularz widzi cały dokument jako jedno pole.
// Obie strony słuchały tego samego klawisza, więc jedno Ctrl+Z w tekście cofało
// krok edytora ORAZ całą sesję pisania, a autozapis utrwalał stratę. Teraz
// o właścicielu klawisza rozstrzyga ta sama reguła, której używa edytor
// (`ownsShortcut`) - niezależnie od tego, czyj nasłuch odezwie się pierwszy.
import { useEffect } from "react";
import { historyShortcut } from "@/components/admin/post-editor/lib/historyShortcut";
import { EDITOR_ROOT_ATTR, ownsShortcut } from "./shortcutScope";

export function useFormHistoryShortcuts(undo: () => void, redo: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = historyShortcut(e);
      if (!action || e.defaultPrevented) return;
      const editor = document.querySelector(`[${EDITOR_ROOT_ATTR}]`);
      if (editor && ownsShortcut(e, editor)) return;
      e.preventDefault();
      if (action === "undo") undo();
      else redo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
}
