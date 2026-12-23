// Kanwa bloków: pisanie płynące przez cały dokument (parytet z WordPress
// Gutenberg), zaznaczanie i schowek. Zmiany dokumentu robi `useBlockTree`,
// a wynik przez `onChange` trafia u góry do historii (undo/redo).
//
// Zachowania Gutenberga:
//   - Enter przenosi karetkę do nowego bloku, Backspace na pustym bloku wraca
//     na koniec poprzedniego, Backspace na początku niepustego SCALA bloki
//     (karetka w punkcie złączenia), strzałki przechodzą między blokami,
//   - zaznaczenie wielokrotne: dwustopniowe Ctrl+A, Shift+klik (zakres),
//     Ctrl/Cmd+klik (przełączanie), Ctrl+Shift+D (duplikat),
//   - zaznaczenie w POPRZEK bloków (`useCrossBlockSelection`): przeciąganie
//     myszą przez granicę bloku, Shift+strzałki (także eskalacja z wnętrza
//     akapitu), Shift+Home/End, pisanie po zaznaczeniu wielu bloków,
//   - schowek Ctrl+C/X/V przez `useBlockClipboard` (interop z WordPressem).

import { useCallback, useEffect, useMemo, useRef, type MouseEvent } from "react";
import "@/lib/i18n-admin-blocks";
import { revealInView } from "@/components/admin/editor-panel/revealInView";
import { ownsShortcut } from "@/components/admin/editor-panel/shortcutScope";
import { regenerateBlockIds } from "@/lib/blocks/clipboard";
import { blockElement } from "@/lib/blocks/focus";
import { escapeInlineText } from "@/lib/blocks/inlineHtml";
import { insertBlocks } from "@/lib/blocks/insertion";
import { isEditableTarget } from "@/lib/blocks/selectionDom";
import { newBlockId, type Block, type BlocksDoc } from "@/lib/blocks/types";
import { BlockSelectionAnnouncer } from "./atoms/BlockSelectionAnnouncer";
import { CanvasBlocksContext } from "./BlockCanvasPreview";
import { BlockTreeProvider, type BlockTreeContextValue } from "./BlockEditorContext";
import { useBlockActions } from "./hooks/useBlockActions";
import { useBlockClipboard } from "./hooks/useBlockClipboard";
import { useBlockTransforms } from "./hooks/useBlockTransforms";
import { useBlockTree } from "./hooks/useBlockTree";
import { useCrossBlockSelection } from "./hooks/useCrossBlockSelection";
import { useLibraryDrop } from "./hooks/useLibraryDrop";
import { BlockAppender } from "./molecules/BlockAppender";
import { BlockRows, SortableBlocks } from "./molecules/BlockRows";

interface Props {
  doc: BlocksDoc;
  activeId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (doc: BlocksDoc, immediate?: boolean) => void;
  /** Zaznaczenie wielokrotne - kontrolowane przez rodzica (dzieli je „Struktura"). */
  selectedIds: readonly string[];
  onSelectedIdsChange: (ids: readonly string[]) => void;
}

export function BlockCanvas({
  doc,
  activeId,
  onSelect,
  onChange,
  selectedIds,
  onSelectedIdsChange,
}: Props) {
  const { blocks } = doc;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const tree = useBlockTree({
    doc,
    activeId,
    onChange,
    // Nowy albo przestawiony blok przejmuje zaznaczenie w całości: zostawione
    // obok zaznaczenie wielu bloków byłoby celem następnego Delete.
    onSelect: (id) => (id === null ? onSelect(null) : selection.anchorTo(id)),
  });
  const { docRef, write, ops } = tree;

  /** Zastępuje zaznaczone bloki podanymi; pusta lista je usuwa. */
  const replaceSelected = useCallback(
    (replacement: readonly Block[]) => {
      const selected = new Set(selectedIdsRef.current);
      selectedIdsRef.current = [];
      onSelectedIdsChange([]);
      ops.replaceMany(selected, replacement);
    },
    [ops, onSelectedIdsChange],
  );

  /**
   * Pisanie przy zaznaczeniu WIELU bloków zastępuje je jednym akapitem -
   * dokładnie jak `onBeforeInput` w WP. Wpisany znak trafia do treści
   * ZAESCAPOWANY (nigdy jako markup), więc `<`/`&` nie potrafią wstrzyknąć
   * HTML-a do dokumentu.
   */
  const replaceSelectionWithText = useCallback(
    (typed: string) =>
      replaceSelected([
        {
          id: newBlockId(),
          type: "paragraph",
          data: { html: typed ? `<p>${escapeInlineText(typed)}</p>` : "" },
        },
      ]),
    [replaceSelected],
  );

  // Jedyny właściciel zaznaczenia blokowego: klik z modyfikatorami, Shift+
  // strzałki, przeciąganie przez granicę bloku i pisanie po zaznaczeniu.
  const selection = useCrossBlockSelection({
    rootRef,
    docRef,
    activeIdRef,
    selectedIdsRef,
    onSelectedIdsChange,
    onSelect,
    replaceSelection: replaceSelectionWithText,
  });

  /**
   * Ctrl+Shift+D (jak w WP): duplikuje zaznaczenie wielokrotne albo aktywny
   * blok; kopie (ze świeżymi id, także w zagnieżdżeniach) lądują za ostatnim
   * duplikowanym blokiem i przejmują zaznaczenie.
   */
  const duplicateSelection = useCallback((): boolean => {
    const selected = new Set(selectedIdsRef.current);
    const chosen = docRef.current.blocks.filter((block) => selected.has(block.id));
    const last = chosen[chosen.length - 1];
    if (!last) {
      if (!activeIdRef.current) return false;
      ops.duplicate(activeIdRef.current);
      return true;
    }
    const copies = regenerateBlockIds(chosen);
    write(insertBlocks(docRef.current.blocks, { place: "after", id: last.id }, copies));
    if (copies.length === 1) selection.anchorTo(copies[0].id);
    else selection.selectRange(copies[0].id, copies[copies.length - 1].id);
    return true;
  }, [docRef, write, ops, selection]);

  /**
   * Klik w blok z modyfikatorami (jak w WP): Shift = zakres od kotwicy,
   * Ctrl/Cmd = przełączenie pojedynczego bloku, bez modyfikatorów = zwykłe
   * zaznaczenie aktywnego bloku (i nowa kotwica).
   *
   * Ctrl/Cmd+klik wewnątrz treści zostawiamy przeglądarce (to nie jest gest
   * zaznaczania tekstu), ale Shift+klik w treść INNEGO bloku eskaluje do
   * zaznaczenia blokowego - parytet z WP, gdzie zaznaczenie tekstowe nie
   * potrafi przekroczyć granicy bloku i zamienia się w zaznaczenie bloków.
   * Wyjątkiem są POLA FORMULARZA bloku (np. język bloku `code`): tam Shift+klik
   * ma zostać natywnym rozszerzeniem zaznaczenia w obrębie pola.
   */
  const onRowSelect = useCallback(
    (id: string, e?: MouseEvent) => {
      const target = e?.target as HTMLElement | null;
      const inFormField = Boolean(target?.closest?.("input, textarea, select"));
      if (e?.shiftKey && !inFormField && selection.extendTo(id)) {
        e.preventDefault();
        return;
      }
      if ((e?.metaKey || e?.ctrlKey) && !isEditableTarget(target)) {
        selection.toggle(id);
        return;
      }
      selection.anchorTo(id);
    },
    [selection],
  );

  // Klawiatura dokumentu: Ctrl/Cmd+A poza edytorem zaznacza wszystkie bloki,
  // Ctrl+Shift+D duplikuje, Delete/Backspace usuwa zaznaczone, Escape czyści.
  // Strzałki i pisanie po zaznaczeniu obsługuje `useCrossBlockSelection`.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ownsShortcut(e, rootRef.current)) return;
      const inEditable = isEditableTarget(e.target);
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        // Działa też podczas pisania (duplikuje aktywny blok) - parytet z WP.
        if (duplicateSelection()) e.preventDefault();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && !inEditable) {
        e.preventDefault();
        selection.selectAll();
        return;
      }
      if (selectedIdsRef.current.length === 0) return;
      if (e.key === "Escape") {
        selection.clear();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !inEditable) {
        e.preventDefault();
        replaceSelected([]);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selection, duplicateSelection, replaceSelected]);

  // Schowek bloków (Ctrl+C/X/V, interop z WordPressem, wklejki Word/obrazy).
  useBlockClipboard({ rootRef, tree, activeIdRef, selectedIdsRef, replaceSelected });
  useLibraryDrop(rootRef, ops);

  // Blok zaznaczony poza kanwą (struktura, okruszek, biblioteka) ma być widoczny.
  useEffect(() => {
    const row = activeId ? blockElement(activeId) : null;
    if (row) revealInView(row);
  }, [activeId]);

  const transforms = useBlockTransforms(ops);
  const actions = useBlockActions(tree);
  const context = useMemo<BlockTreeContextValue>(
    () => ({
      ops,
      transforms,
      actions,
      onRowSelect,
      onSelectAll: selection.selectAll,
      onExtendSelection: selection.extendFromBlock,
    }),
    [ops, transforms, actions, onRowSelect, selection],
  );

  return (
    <BlockTreeProvider value={context} activeId={activeId}>
      <SortableBlocks blocks={blocks}>
        <div
          ref={rootRef}
          data-block-canvas
          data-block-flow
          tabIndex={-1}
          // Górny margines mieści ramkę pierwszego bloku i „+" nad nim.
          className="block-canvas prose relative mt-4 outline-none"
        >
          <CanvasBlocksContext.Provider value={blocks}>
            <BlockRows blocks={blocks} selectedIds={selectedSet} />
          </CanvasBlocksContext.Provider>
          <BlockAppender />
          <BlockSelectionAnnouncer count={selectedIds.length} />
        </div>
      </SortableBlocks>
    </BlockTreeProvider>
  );
}
