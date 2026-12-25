// Tabela wklejona na kanwie przy zaznaczonym wykresie albo mapie. Edytor otwiera
// opcje bloku, a kontrolka danych - arkusz z podglądem układu tej tabeli.
import { createContext } from "react";
import type { ClipboardTable } from "@/lib/charts/clipboardTable";

export const PastedTableContext = createContext<{
  table: ClipboardTable | null;
  /** Kontrolka przejęła tabelę. */
  done: () => void;
}>({ table: null, done: () => {} });
