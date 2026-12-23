// Zwijanie gałęzi drzewa „Struktura". Element zaznaczony na stronie ma być
// w drzewie WIDOCZNY, więc jego zwinięci przodkowie rozwijają się sami.
import { useEffect, useState } from "react";

export interface TreeExpansion {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
}

/** `ancestorIds` = przodkowie zaznaczonego elementu, bez niego samego. */
export function useTreeExpansion(ancestorIds: readonly string[]): TreeExpansion {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  // Napis zamiast tablicy: ta sama droga to ta sama wartość w każdym renderze.
  const ancestors = ancestorIds.join(" ");
  useEffect(() => {
    if (!ancestors) return;
    const open = new Set(ancestors.split(" "));
    setCollapsed((prev) =>
      [...prev].some((id) => open.has(id))
        ? new Set([...prev].filter((id) => !open.has(id)))
        : prev,
    );
  }, [ancestors]);

  return {
    isOpen: (id) => !collapsed.has(id),
    toggle: (id) =>
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
  };
}
