// Systemowy schowek kanwy bloków (Ctrl+C/X/V jak w WordPress Gutenberg).
//
// Odpowiedzialności:
//   - kopiowanie i wycinanie zaznaczonych bloków (interop z WordPressem
//     i innymi wpisami),
//   - wklejanie: bloki własne/WP -> pliki graficzne -> Word/Google Docs
//     -> zwykły tekst (dokładnie w tej kolejności prób), na poziomie bloku
//     aktywnego - także w kontenerze,
//   - arbitraż zagnieżdżonych kanw (edytor bloków w modalu buildera nad
//     edytorem wpisu) przez wspólny moduł `canvasStack` - ten sam, z którego
//     korzysta zaznaczenie blokowe, żeby jedno Ctrl+V nie wklejało dwa razy.
//
// Zdarzenia w polach tekstowych zostawiamy edytorom inline (TipTap ma własną
// obsługę wklejania) - hook działa tylko dla zaznaczenia blokowego.
//
// TABELA PRZY ZAZNACZONYM WYKRESIE ALBO MAPIE (PR2). Zakres z Excela, Arkuszy
// Google albo LibreOffice wklejony, gdy aktywny jest JEDEN blok `chart` albo
// `data-map`, nie staje się nowym blokiem tabeli pod nim: hook ogłasza go
// edytorowi tego bloku (`dispatchBlockTablePaste`), który otwiera podgląd
// układu i zastępuje dane wykresu. Gdy edytor tabeli nie przyjmie (nie jest
// zamontowany, nie umie), wklejka idzie dawną drogą - jako blok tabeli.

import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
// Toasty `blocks.clipboard.*` - klucze nakładki edytora bloków (od 2026-10-17
// nie ma ich w rdzeniu języka); import trzyma je przy hooku, nie przy kanwie.
import "@/lib/i18n-admin-blocks";
import { parseBlocksFromClipboard } from "@/lib/blocks/clipboard";
import { filesToImageBlocks, isImageFile } from "@/lib/blocks/imagePaste";
import { isEditableTarget } from "@/lib/blocks/selectionDom";
import { blockPath } from "@/lib/blocks/tree";
import type { Block } from "@/lib/blocks/types";
import { readClipboardTable } from "@/lib/charts/clipboardTable";
import {
  TABLE_PASTE_BLOCK_TYPES,
  dispatchBlockTablePaste,
} from "@/components/admin/charts/blockTablePaste";
import { ownsShortcut } from "@/components/admin/editor-panel/shortcutScope";
import { foreignBlocks, writeBlocks } from "../blockClipboard";
import { canvasOwnsEvent, useCanvasStack, type CanvasRef } from "./canvasStack";
import type { BlockTree } from "./useBlockTree";

export interface UseBlockClipboardArgs {
  /** Root kanwy (element z `data-block-canvas`). */
  rootRef: CanvasRef;
  tree: BlockTree;
  /** Aktywny blok (stabilna referencja). */
  activeIdRef: React.MutableRefObject<string | null>;
  /** Zaznaczenie wielokrotne (stabilna referencja). */
  selectedIdsRef: React.MutableRefObject<readonly string[]>;
  /** Zastępuje zaznaczone bloki podanymi; pusta lista je usuwa. */
  replaceSelected: (replacement: readonly Block[]) => void;
}

export function useBlockClipboard({
  rootRef,
  tree: { docRef, ops },
  activeIdRef,
  selectedIdsRef,
  replaceSelected,
}: UseBlockClipboardArgs): void {
  const { t } = useTranslation();

  // Rejestracja kanwy w stosie arbitrażu zagnieżdżeń (raz na mount hooka).
  useCanvasStack(rootRef);

  const activeBlock = useCallback(
    (): Block | undefined => blockPath(docRef.current.blocks, activeIdRef.current).at(-1),
    [docRef, activeIdRef],
  );

  /**
   * Blok, któremu wklejona tabela może zastąpić dane: JEDEN aktywny blok
   * wykresu albo mapy, bez zaznaczenia wielokrotnego (wtedy wklejka podmienia
   * zaznaczone bloki, jak dotąd).
   */
  const tablePasteTarget = useCallback((): string | null => {
    if (selectedIdsRef.current.length > 0) return null;
    const active = activeBlock();
    return active && TABLE_PASTE_BLOCK_TYPES.includes(active.type) ? active.id : null;
  }, [activeBlock, selectedIdsRef]);

  /** Wkleja bloki: zamienia zaznaczenie wielokrotne albo wstawia po aktywnym. */
  const pasteBlocks = useCallback(
    (incoming: Block[]) => {
      if (selectedIdsRef.current.length > 0) replaceSelected(incoming);
      else {
        const active = activeBlock();
        ops.insert(active ? { place: "after", id: active.id } : null, incoming);
      }
      toast.success(t("blocks.clipboard.pasted", { count: incoming.length }));
    },
    [selectedIdsRef, activeBlock, ops, replaceSelected, t],
  );

  useEffect(() => {
    const shouldHandle = (e: ClipboardEvent): boolean =>
      // Pola tekstowe mają własną obsługę wklejania (TipTap), a zdarzenia
      // spoza kanwy trafiają do kanwy wierzchniej (arbitraż zagnieżdżeń).
      !isEditableTarget(e.target) &&
      canvasOwnsEvent(rootRef, e.target) &&
      ownsShortcut(e, rootRef.current);

    const onCopyOrCut = (e: ClipboardEvent) => {
      if (!shouldHandle(e)) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return; // natywne kopiowanie tekstu
      const multi = new Set(selectedIdsRef.current);
      const active = activeBlock();
      const chosen = multi.size
        ? docRef.current.blocks.filter((block) => multi.has(block.id))
        : active
          ? [active]
          : [];
      if (!chosen.length || !e.clipboardData) return;
      e.preventDefault();
      writeBlocks(e.clipboardData, chosen);
      if (e.type === "copy") {
        toast.success(t("blocks.clipboard.copied", { count: chosen.length }));
        return;
      }
      if (multi.size) replaceSelected([]);
      else ops.remove(chosen[0].id);
      toast.success(t("blocks.clipboard.cutDone", { count: chosen.length }));
    };

    const onPaste = (e: ClipboardEvent) => {
      if (!shouldHandle(e)) return;
      const dt = e.clipboardData;
      if (!dt) return;
      const html = dt.getData("text/html");
      const plain = dt.getData("text/plain");
      let incoming = parseBlocksFromClipboard(html, plain);
      if (!incoming) {
        const target = tablePasteTarget();
        if (target) {
          const table = readClipboardTable({ html, text: plain });
          if (table && dispatchBlockTablePaste(target, table)) {
            e.preventDefault();
            return;
          }
        }
        const files = Array.from(dt.files ?? []).filter(isImageFile);
        if (files.length) {
          e.preventDefault();
          void filesToImageBlocks(files).then((imageBlocks) => {
            if (imageBlocks.length) pasteBlocks(imageBlocks);
          });
          return;
        }
        incoming = foreignBlocks(html, plain);
      }
      if (!incoming.length) return;
      e.preventDefault();
      pasteBlocks(incoming);
    };

    document.addEventListener("copy", onCopyOrCut);
    document.addEventListener("cut", onCopyOrCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopyOrCut);
      document.removeEventListener("cut", onCopyOrCut);
      document.removeEventListener("paste", onPaste);
    };
  }, [
    rootRef,
    docRef,
    ops,
    activeBlock,
    selectedIdsRef,
    replaceSelected,
    pasteBlocks,
    tablePasteTarget,
    t,
  ]);
}
