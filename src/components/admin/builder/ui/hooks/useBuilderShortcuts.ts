// Skróty klawiszowe kanwy buildera.
//
// Działania na zaznaczonym elemencie przychodzą z TEGO SAMEGO opisu, z którego
// powstaje menu prawego przycisku i nagłówek opcji (`nodeActions`). Klawisz nie
// może umieć mniej niż przycisk: sekcja wewnętrzna nie reagowała na Delete ani
// Ctrl+D, a kolumna i widget na Alt+strzałki.
import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { flushChartGridAt } from "@/components/admin/charts/gridKeyboard";
import { ownsShortcut } from "@/components/admin/editor-panel";
import type { BuilderContextMenuActions } from "../molecules/BuilderContextMenu";

interface Params {
  /** Element edytora (nie jego arkusza) - po nim wiadomo, czyj jest klawisz. */
  rootRef: RefObject<Element | null>;
  undo: () => void;
  redo: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  pasteFromClipboard: () => void;
  /** Działania na zaznaczonym elemencie; puste, gdy nic nie jest zaznaczone. */
  actions: Pick<
    BuilderContextMenuActions,
    "duplicate" | "remove" | "moveUp" | "moveDown" | "canMoveUp" | "canMoveDown"
  >;
  onClearSelection: () => void;
  onSave?: () => void;
  onToggleNavigator?: () => void;
  // Bulk selection (multi-widget). When `multiSelection.size > 0` the bulk
  // shortcuts take precedence over their single-selection counterparts.
  multiSelection?: ReadonlySet<string>;
  onBulkDelete?: () => void;
  onBulkDuplicate?: () => void;
  onClearMulti?: () => void;
}

export function useBuilderShortcuts(params: Params): void {
  // Zawsze NAJŚWIEŻSZY render - po opróżnieniu arkusza wykresu (niżej)
  // domknięcie z chwili wciśnięcia klawisza nie widzi kroku, który właśnie
  // wszedł do historii.
  const latest = useRef(params);
  latest.current = params;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const p = latest.current;
      const k = (e.key ?? "").toLowerCase();
      if (!k || !ownsShortcut(e, p.rootRef.current)) return;
      const mod = e.ctrlKey || e.metaKey;
      const run = (action: (() => void) | undefined) => {
        if (!action) return;
        e.preventDefault();
        action();
      };

      // Undo/redo/save always work, even inside property inputs.
      //
      // Arkusz danych wykresu odkłada zapis pisanej etykiety o kilkadziesiąt
      // milisekund; Ctrl+Z wciśnięty w tym oknie cofnąłby zmianę SPRZED niej,
      // a odłożony zapis wróciłby zaraz potem. Dlatego przed cofnięciem
      // (i ponowieniem) siatka, w której stoi fokus, wysyła zapis od razu.
      //
      // Zapis wysłany TERAZ trafia do historii przez stan Reacta, więc
      // `undo` z tego renderu go nie widzi: przy pierwszej edycji `canUndo`
      // było jeszcze fałszem (Ctrl+Z tylko zapisywał etykietę), a etykieta
      // komunikatu należała do kroku wcześniejszego. `flushSync` przerysowuje
      // builder od razu, a cofnięcie bierze funkcję z tego nowego renderu.
      const afterFlush = (pick: (now: Params) => () => void) => {
        e.preventDefault();
        flushSync(() => {
          flushChartGridAt(e.target);
        });
        pick(latest.current)();
      };
      if (mod && k === "z" && !e.shiftKey) return afterFlush((now) => now.undo);
      if (mod && (k === "y" || (e.shiftKey && k === "z"))) return afterFlush((now) => now.redo);
      if (mod && k === "s") return run(p.onSave);

      // Remaining shortcuts must not hijack normal text editing inside inputs.
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;

      const { actions } = p;
      // Zaznaczenie wielokrotne ma pierwszeństwo: Delete nie może usunąć
      // jednego widgetu, gdy pasek pokazuje ich pięć.
      const many = (p.multiSelection?.size ?? 0) > 0;
      if (mod && k === "c") return p.copySelection();
      if (mod && k === "x") return run(p.cutSelection);
      if (mod && k === "v") return run(p.pasteFromClipboard);
      if (mod && k === "d" && !e.shiftKey) {
        return run((many && p.onBulkDuplicate) || actions.duplicate);
      }
      if (mod && e.shiftKey && k === "n") return run(p.onToggleNavigator);
      if (e.altKey && k === "arrowup") return run(actions.canMoveUp ? actions.moveUp : undefined);
      if (e.altKey && k === "arrowdown") {
        return run(actions.canMoveDown ? actions.moveDown : undefined);
      }
      if (k === "delete" || k === "backspace")
        return run((many && p.onBulkDelete) || actions.remove);
      if (k === "escape") ((many && p.onClearMulti) || p.onClearSelection)();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
