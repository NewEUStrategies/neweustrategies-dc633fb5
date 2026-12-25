// Zaznaczone osoby (id → nazwa) w oknach, które zbierają ludzi do kręgu.
import { useState } from "react";

export function useSelectedPeople() {
  const [selected, setSelected] = useState<ReadonlyMap<string, string>>(new Map());
  const toggle = (id: string, displayName: string) =>
    setSelected((previous) => {
      const next = new Map(previous);
      if (!next.delete(id)) next.set(id, displayName);
      return next;
    });
  return { selected, toggle };
}
