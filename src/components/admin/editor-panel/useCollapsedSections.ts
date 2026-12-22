// Które sekcje biblioteki redaktor zwinął. Układa ją raz - stan przeżywa
// przeładowanie strony.
import { useCallback, useState } from "react";
import { readStoredFlags, writeStored } from "./storage";

export function useCollapsedSections(storageKey: string) {
  const [collapsed, setCollapsed] = useState(() => readStoredFlags(storageKey));
  const isOpen = (id: string) => !collapsed[id];
  const toggle = useCallback(
    (id: string) => {
      setCollapsed((prev) => {
        const next = { ...prev, [id]: !prev[id] };
        writeStored(storageKey, JSON.stringify(next));
        return next;
      });
    },
    [storageKey],
  );
  return { isOpen, toggle };
}
