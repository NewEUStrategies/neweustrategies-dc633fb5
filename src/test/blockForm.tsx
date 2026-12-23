// Formularz opcji bloku z rodzicem, który jak edytor oddaje mu ostatni zapis.
import { useState } from "react";
import { act } from "@testing-library/react";
import { BlockEditorProvider } from "@/components/admin/blocks/BlockEditorContext";
import { BlockForm } from "@/components/admin/blocks/options/BlockForm";
import type { BlockData, BlockField } from "@/components/admin/blocks/options/blockFields";
import { PastedTableContext } from "@/components/admin/blocks/options/pastedTable";
import type { ClipboardTable } from "@/lib/charts/clipboardTable";
import { renderWithQueryClient } from "./renderWithQueryClient";

export function mountForm(
  fields: readonly BlockField[],
  start: BlockData = {},
  lang: "pl" | "en" = "pl",
) {
  const writes: BlockData[] = [];
  let current = start;
  let replace: (next: BlockData) => void = () => {};
  let paste: (next: ClipboardTable) => void = () => {};
  function Host() {
    const [data, setData] = useState(start);
    const [table, setTable] = useState<ClipboardTable | null>(null);
    current = data;
    replace = setData;
    paste = setTable;
    return (
      <PastedTableContext.Provider value={{ table, done: () => setTable(null) }}>
        <BlockEditorProvider lang={lang}>
          <BlockForm
            fields={fields}
            data={data}
            onChange={(change) => {
              current = change(current);
              writes.push(current);
              setData(current);
            }}
          />
        </BlockEditorProvider>
      </PastedTableContext.Provider>
    );
  }
  const { container, unmount } = renderWithQueryClient(<Host />);
  return {
    container,
    unmount,
    /** Każdy zapis po kolei - jeden zapis to jeden krok cofania. */
    writes,
    get data() {
      return current;
    },
    /** Dane podmienione z zewnątrz, np. „Cofnij". */
    replace: (next: BlockData) => act(() => replace(next)),
    /** Tabela wklejona na kanwie przy zaznaczonym bloku. */
    paste: (table: ClipboardTable) => act(() => paste(table)),
  };
}
