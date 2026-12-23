// Generic undo/redo history hook - single home for the two previous
// duplicates (`useHistory` under lib/builder and `useUndoRedo` under hooks).
// Keeps up to MAX_HISTORY snapshots and exposes a uniform API:
//   { state, set, undo, redo, canUndo, canRedo, reset, clear }
//
// - `set(next, opts?)`:
//   * `label` names the operation being recorded (e.g. "Przeniesiono
//     widget"); it flows through `lastLabel`/`nextLabel` so callers can toast
//     "Cofnięto: X" / "Ponowiono: X".
//   * `coalesceKey` folds a *run* of edits sharing the same key into ONE
//     history entry (e.g. successive keystrokes on the same field). A new
//     key - or no key - starts a fresh entry, and so does a pause longer than
//     COALESCE_MS: without it an hour of writing in one field was a single
//     step, so one click on "Undo" threw the whole hour away.
// - `reset(next)` replaces the state and wipes past/future (e.g. loading a
//   different document/record).
// - `clear()` wipes past/future but keeps the current state (e.g. "forget
//   history" without changing what's on screen).
//
// Labels: past stack entries carry the label of the OPERATION they
// represent, i.e. the op the user would revert by pressing Ctrl+Z from that
// state. Future stack entries mirror this for redo.
//
// `onChange` (optional) mirrors every committed state - past, undo and redo -
// to a side effect (e.g. the parent's autosave), matching the original
// builder hook's behavior.
//
// `syncExternal` (optional) re-synchronizes the internal state whenever the
// `initial` argument changes to a value not `isEqual` to the last seen one,
// without recording a history entry. This is only needed by consumers whose
// `initial` is itself a controlled prop that can change out from under the
// hook (e.g. an autosave refresh); consumers who own a stable initial value
// and call `reset()` explicitly should leave this off (the default).
import { useCallback, useEffect, useRef, useState } from "react";

const MAX_HISTORY = 200;
/** Longest pause inside one run of edits that still counts as one step. */
export const COALESCE_MS = 1000;

export interface HistoryEntry<T> {
  value: T;
  label?: string;
}

interface Timeline<T> {
  past: HistoryEntry<T>[];
  present: T;
  future: HistoryEntry<T>[];
}

export interface SetOptions {
  label?: string;
  coalesceKey?: string;
}

export interface History<T> {
  state: T;
  set: (next: T | ((prev: T) => T), opts?: SetOptions) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  reset: (next: T) => void;
  clear: () => void;
  /** Label of the top past entry (the operation an undo would revert). */
  lastLabel: string | null;
  /** Label of the top future entry (the operation a redo would re-apply). */
  nextLabel: string | null;
}

export interface UseHistoryOptions<T> {
  onChange?: (next: T) => void;
  isEqual?: (a: T, b: T) => boolean;
  syncExternal?: boolean;
}

const defaultIsEqual = <T>(a: T, b: T) => Object.is(a, b);

export function useHistory<T>(initial: T, options?: UseHistoryOptions<T>): History<T> {
  const onChange = options?.onChange;
  const isEqual = options?.isEqual ?? defaultIsEqual;
  const syncExternal = options?.syncExternal ?? false;

  const [timeline, setTimeline] = useState<Timeline<T>>({ past: [], present: initial, future: [] });
  // The newest timeline, readable before React re-renders. Changes made in one
  // event build on each other, and `onChange` runs in that event: called from a
  // state updater it updated the parent WHILE this component was rendering.
  const latest = useRef(timeline);
  const lastExternal = useRef<T>(initial);
  const coalesceKeyRef = useRef<string | null>(null);
  const lastSetAtRef = useRef(0);

  const show = useCallback((next: Timeline<T>) => {
    latest.current = next;
    setTimeline(next);
  }, []);
  /** Shows a committed state and mirrors it to the consumer. */
  const commit = useCallback(
    (next: Timeline<T>, coalesceKey: string | null) => {
      coalesceKeyRef.current = coalesceKey;
      lastExternal.current = next.present;
      show(next);
      onChange?.(next.present);
    },
    [onChange, show],
  );

  // External value change (e.g. autosave refresh) - reset present without
  // recording a history entry. Opt-in via `syncExternal`.
  useEffect(() => {
    if (!syncExternal) return;
    if (!isEqual(initial, lastExternal.current)) {
      lastExternal.current = initial;
      coalesceKeyRef.current = null;
      show({ ...latest.current, present: initial });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, syncExternal]);

  const set = useCallback(
    (next: T | ((prev: T) => T), opts?: SetOptions) => {
      const { past, present } = latest.current;
      const resolved = typeof next === "function" ? (next as (p: T) => T)(present) : next;
      const key = opts?.coalesceKey ?? null;
      const label = opts?.label;
      const now = Date.now();
      const top = past.at(-1);
      const coalesced =
        top !== undefined &&
        key !== null &&
        coalesceKeyRef.current === key &&
        now - lastSetAtRef.current <= COALESCE_MS;
      lastSetAtRef.current = now;
      commit(
        {
          // A coalesced edit keeps the snapshot from before the run, so undo
          // returns to it, and takes over only a newer label.
          past: coalesced
            ? [...past.slice(0, -1), { value: top.value, label: label ?? top.label }]
            : [...past, { value: present, label }].slice(-MAX_HISTORY),
          present: resolved,
          future: [],
        },
        key,
      );
    },
    [commit],
  );

  const undo = useCallback(() => {
    const { past, present, future } = latest.current;
    const previous = past.at(-1);
    if (!previous) return;
    commit(
      {
        past: past.slice(0, -1),
        present: previous.value,
        future: [{ value: present, label: previous.label }, ...future],
      },
      null,
    );
  }, [commit]);

  const redo = useCallback(() => {
    const { past, present, future } = latest.current;
    const [next, ...rest] = future;
    if (!next) return;
    commit(
      {
        past: [...past, { value: present, label: next.label }].slice(-MAX_HISTORY),
        present: next.value,
        future: rest,
      },
      null,
    );
  }, [commit]);

  const reset = useCallback(
    (next: T) => {
      coalesceKeyRef.current = null;
      lastExternal.current = next;
      show({ past: [], present: next, future: [] });
    },
    [show],
  );

  const clear = useCallback(() => {
    coalesceKeyRef.current = null;
    show({ ...latest.current, past: [], future: [] });
  }, [show]);

  const { past, present, future } = timeline;
  return {
    state: present,
    set,
    undo,
    redo,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    reset,
    clear,
    lastLabel: past.at(-1)?.label ?? null,
    nextLabel: future[0]?.label ?? null,
  };
}
