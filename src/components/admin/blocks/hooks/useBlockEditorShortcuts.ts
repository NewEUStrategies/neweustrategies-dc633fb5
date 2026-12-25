// Skróty całego edytora bloków: cofanie, ponawianie i przestawianie bloku.
// Reszta klawiatury (zaznaczanie, schowek, pisanie) należy do kanwy.
//
// Treść bloku nie ma własnej historii (TipTap jest bez `undoRedo`), a pola opcji
// zapisują się od razu, więc Ctrl+Z zawsze cofa krok DOKUMENTU - także z tekstu,
// z pola opcji i z arkusza wykresu. Szkic liczby cofa samo pole i oznacza
// zdarzenie jako obsłużone.
import { useEffect, useRef, type RefObject } from "react";
import { ownsShortcut } from "@/components/admin/editor-panel";
import { historyShortcut } from "@/components/admin/post-editor/lib/historyShortcut";
import type { BlocksHistory } from "./useBlocksHistory";
import type { BlockTreeOps } from "./useBlockTree";

interface Args {
  /** Dowolny element edytora - po nim skrót poznaje, czy należy do niego. */
  rootRef: RefObject<HTMLElement | null>;
  history: Pick<BlocksHistory, "undo" | "redo">;
  ops: Pick<BlockTreeOps, "move">;
  activeId: string | null;
}

export function useBlockEditorShortcuts({ rootRef, ...args }: Args): void {
  const latest = useRef(args);
  latest.current = args;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = historyShortcut(e);
      const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      const moving = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && dir !== 0;
      if (!action && !moving) return;
      if (!ownsShortcut(e, rootRef.current)) return;
      const { history, ops, activeId } = latest.current;
      if (action) {
        e.preventDefault();
        history[action]();
      } else if (dir !== 0 && activeId) {
        e.preventDefault();
        ops.move(activeId, dir);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rootRef]);
}
