// Konteksty edytora bloków - wartości potrzebne głęboko, także w blokach
// leżących w kontenerach.
//
// Są TRZY, bo zmieniają się w różnym tempie: język i dostęp do biblioteki prawie
// nigdy, działania na drzewie nigdy, a zaznaczony blok przy każdym kliknięciu.
// Jeden wspólny kontekst renderowałby całą kanwę przy każdym zaznaczeniu.
import { createContext, useContext, useMemo, type MouseEvent, type ReactNode } from "react";
import type { ElementAction } from "@/components/admin/editor-panel/types";
import type { SelectionDirection } from "@/lib/blocks/crossSelection";
import type { InsertionPoint } from "@/lib/blocks/insertion";
import type { PatternLang } from "@/lib/blocks/patterns";
import type { BlockTransforms } from "./hooks/useBlockTransforms";
import type { BlockTreeOps } from "./hooks/useBlockTree";

interface BlockEditorContextValue {
  /** Język AKTYWNEGO dokumentu bloków (nie języka UI) - treść wzorców. */
  lang: PatternLang;
  /**
   * Otwiera bibliotekę w lewym panelu dla wskazanego miejsca; bez panelu
   * (osadzona kanwa) pełna lista rozwija się na miejscu.
   */
  browse?: (point: InsertionPoint | null) => void;
}

const BlockEditorContext = createContext<BlockEditorContextValue>({ lang: "pl" });

export function BlockEditorProvider({
  lang,
  browse,
  children,
}: BlockEditorContextValue & { children: ReactNode }) {
  const value = useMemo(() => ({ lang, browse }), [lang, browse]);
  return <BlockEditorContext.Provider value={value}>{children}</BlockEditorContext.Provider>;
}

export function useBlockEditorLang(): PatternLang {
  return useContext(BlockEditorContext).lang;
}

export function useBrowseBlocks(): BlockEditorContextValue["browse"] {
  return useContext(BlockEditorContext).browse;
}

export interface BlockTreeContextValue {
  ops: BlockTreeOps;
  transforms: BlockTransforms;
  /** Działania na bloku - dla paska nad nim i menu prawego przycisku. */
  actions: (id: string) => ElementAction[];
  /** Klik w blok; Shift i Ctrl/Cmd zaznaczają wiele bloków. */
  onRowSelect: (id: string, e?: MouseEvent) => void;
  onSelectAll: () => void;
  /** Shift+strzałka na krawędzi treści - zaznaczenie przechodzi na bloki. */
  onExtendSelection: (id: string, dir: SelectionDirection) => boolean;
}

const BlockTreeContext = createContext<BlockTreeContextValue | null>(null);
const ActiveBlockContext = createContext<string | null>(null);

export function BlockTreeProvider({
  value,
  activeId,
  children,
}: {
  value: BlockTreeContextValue;
  activeId: string | null;
  children: ReactNode;
}) {
  return (
    <BlockTreeContext.Provider value={value}>
      <ActiveBlockContext.Provider value={activeId}>{children}</ActiveBlockContext.Provider>
    </BlockTreeContext.Provider>
  );
}

export function useBlockTreeContext(): BlockTreeContextValue {
  const value = useContext(BlockTreeContext);
  if (!value) throw new Error("Lista bloków wymaga kanwy (BlockTreeProvider).");
  return value;
}

export function useActiveBlockId(): string | null {
  return useContext(ActiveBlockContext);
}
