// Historia dokumentu bloków: cofanie i ponawianie w pamięci edytora.
//
// Pisanie zlewa się w jeden krok, dopóki przerwy między zmianami są krótsze niż
// `debounceMs` - ta sama reguła co w historii formularza wpisu (`useHistory`).
// Stan sprzed serii czeka w `pending` (w stanie haka, nie w domknięciu licznika),
// a gest natychmiastowy (`immediate`), `undo` i `redo` najpierw DOMYKAJĄ serię:
// dopisują `pending` do `past`. Porzucona seria zlewała dwie zmiany w jedno
// Ctrl+Z, a spóźniony licznik dokładał stan starszy nad nowszym.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COALESCE_MS } from "@/hooks/useHistory";
import type { BlocksDoc } from "@/lib/blocks/types";

interface Options {
  /** Najdłuższa przerwa w pisaniu, która nie zaczyna nowego kroku. */
  debounceMs?: number;
  /** Ile kroków trzyma stos. */
  limit?: number;
}

/**
 * Nowy dokument albo funkcja liczona na NAJŚWIEŻSZYM stanie. Wariant funkcyjny
 * jest dla zmian nakładanych na dokument niezależnie od kanwy (np. rejestr
 * encji inline w `meta`): kanwa oddaje pełny dokument policzony ze swojego
 * propsa, więc zmiana z tego samego ticku przekazana jako gotowy obiekt
 * zostałaby nadpisana.
 */
export type BlocksDocUpdate = BlocksDoc | ((prev: BlocksDoc) => BlocksDoc);

export interface BlocksHistory {
  doc: BlocksDoc;
  setDoc: (next: BlocksDocUpdate, immediate?: boolean) => void;
  /**
   * Uzupełnia dokument danymi policzonymi z jego treści (wymiary plików). To nie
   * jest zmiana redaktora: nie tworzy kroku cofnięcia i nie kasuje ponowienia.
   */
  amend: (update: (prev: BlocksDoc) => BlocksDoc) => void;
  reset: (next: BlocksDoc) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

interface InternalState {
  doc: BlocksDoc;
  past: BlocksDoc[];
  future: BlocksDoc[];
  /** Stan sprzed otwartego okna scalającego - krok, który jeszcze nie wszedł do `past`. */
  pending: BlocksDoc | null;
}

/** Dokłada krok na wierzch stosu i przycina NAJSTARSZE kroki ponad limit. */
function pushStep(past: readonly BlocksDoc[], step: BlocksDoc, limit: number): BlocksDoc[] {
  // Ten sam obiekt dwa razy z rzędu to nie dwa kroki - cofnięcie nic by nie zmieniło.
  if (past[past.length - 1] === step) return [...past];
  const next = [...past, step];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

/** Domyka otwarte okno: krok sprzed pisania wchodzi do stosu, przyszłość gaśnie. */
function closePending(s: InternalState, limit: number): InternalState {
  if (!s.pending) return s;
  return { ...s, past: pushStep(s.past, s.pending, limit), future: [], pending: null };
}

export function useBlocksHistory(initial: BlocksDoc, opts: Options = {}): BlocksHistory {
  const { debounceMs = COALESCE_MS, limit = 100 } = opts;
  const [state, setState] = useState<InternalState>({
    doc: initial,
    past: [],
    future: [],
    pending: null,
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const setDoc = useCallback(
    (update: BlocksDocUpdate, immediate = false) => {
      setState((prev) => {
        const next = typeof update === "function" ? update(prev.doc) : update;
        if (prev.doc === next) return prev;
        cancelTimer();
        if (immediate) {
          const closed = closePending(prev, limit);
          return {
            doc: next,
            past: pushStep(closed.past, prev.doc, limit),
            future: [],
            pending: null,
          };
        }
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          setState((s) => closePending(s, limit));
        }, debounceMs);
        return { ...prev, doc: next, future: [], pending: prev.pending ?? prev.doc };
      });
    },
    [debounceMs, limit, cancelTimer],
  );

  const amend = useCallback((update: (prev: BlocksDoc) => BlocksDoc) => {
    setState((prev) => {
      const doc = update(prev.doc);
      return doc === prev.doc ? prev : { ...prev, doc };
    });
  }, []);

  const undo = useCallback(() => {
    cancelTimer();
    setState((s0) => {
      const s = closePending(s0, limit);
      const prev = s.past[s.past.length - 1];
      if (!prev) return s;
      return { doc: prev, past: s.past.slice(0, -1), future: [...s.future, s.doc], pending: null };
    });
  }, [cancelTimer, limit]);

  const redo = useCallback(() => {
    cancelTimer();
    setState((s0) => {
      // Edycja w otwartym oknie skasowała przyszłość - po domknięciu nie ma
      // czego ponawiać, a nie wolno porzucić tego, co redaktor właśnie napisał.
      const s = closePending(s0, limit);
      const next = s.future[s.future.length - 1];
      if (!next) return s;
      return { doc: next, past: [...s.past, s.doc], future: s.future.slice(0, -1), pending: null };
    });
  }, [cancelTimer, limit]);

  const reset = useCallback(
    (next: BlocksDoc) => {
      cancelTimer();
      setState({ doc: next, past: [], future: [], pending: null });
    },
    [cancelTimer],
  );

  useEffect(() => () => cancelTimer(), [cancelTimer]);

  // Stabilna tożsamość między renderami bez zmiany stanu: rodzic trzyma ten
  // obiekt w zależnościach efektów (skróty klawiszowe) i `useCallback`.
  return useMemo(
    () => ({
      doc: state.doc,
      setDoc,
      amend,
      reset,
      undo,
      redo,
      canUndo: state.past.length > 0 || state.pending !== null,
      canRedo: state.future.length > 0,
    }),
    [state, setDoc, amend, reset, undo, redo],
  );
}
