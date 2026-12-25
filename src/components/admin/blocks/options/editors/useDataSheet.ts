// Stan okna arkusza przy bloku: punkt powrotu „Przywróć" i tabela wklejona na
// kanwie, która sama otwiera okno i podgląd układu.
import { useCallback, useContext, useRef, useState } from "react";
import type { ChartDataGridHandle } from "@/components/admin/charts/ChartDataGrid";
import { PastedTableContext } from "../pastedTable";

export function useDataSheet<T>(current: T) {
  const { table, done } = useContext(PastedTableContext);
  // Dane z chwili otwarcia; samo ich istnienie znaczy, że okno jest otwarte.
  const [initial, setInitial] = useState<{ value: T } | null>(null);
  const latest = useRef(current);
  latest.current = current;

  const onOpenChange = (open: boolean) => setInitial(open ? { value: latest.current } : null);
  // Siatka pojawia się dopiero w otwartym oknie, więc tabelę dostaje przy montażu.
  const gridRef = useCallback(
    (grid: ChartDataGridHandle | null) => {
      if (!grid || !table) return;
      setInitial({ value: latest.current });
      grid.openTablePreview(
        table.rows,
        table.truncated ? [{ code: "pasteTruncated" }] : [],
        "paste",
      );
      done();
    },
    [table, done],
  );
  const changed = initial !== null && JSON.stringify(initial.value) !== JSON.stringify(current);
  return { open: initial !== null || table !== null, onOpenChange, initial, changed, gridRef };
}
