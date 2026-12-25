// Które grupy opcji są rozwinięte - wspólne dla wszystkich elementów, bo
// „zawsze ustawiam odstępy" dotyczy sposobu pracy, a nie jednego widgetu.
//
// Magazyn poza Reactem: skok do pola z kanwy („Panel" na pasku rozmiaru) musi
// umieć rozwinąć grupę, zanim panel się narysuje.
import { useSyncExternalStore } from "react";
import { readStoredFlags, writeStored } from "./storage";

const KEY = "editor.options.sections";
/** Jawny wybór redaktora; grupa bez wpisu ma stan domyślny. */
let choices: Record<string, boolean> | null = null;
const listeners = new Set<() => void>();

function state(): Record<string, boolean> {
  choices ??= readStoredFlags(KEY);
  return choices;
}

export function setPanelSectionOpen(id: string, open: boolean): void {
  if (state()[id] === open) return;
  choices = { ...state(), [id]: open };
  writeStored(KEY, JSON.stringify(choices));
  listeners.forEach((notify) => notify());
}

/** Zapomina stan w pamięci modułu (testy: każdy zaczyna od pustej przeglądarki). */
export function resetPanelSections(): void {
  choices = null;
}

export function usePanelSectionOpen(id: string, defaultOpen: boolean): boolean {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => state()[id] ?? defaultOpen,
    () => defaultOpen,
  );
}
