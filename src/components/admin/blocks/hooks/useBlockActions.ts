// Co można zrobić z blokiem - JEDEN opis dla paska nad blokiem, menu prawego
// przycisku i nagłówka opcji w panelu. Odpowiednik `elementActions` z CMS
// Elementor: te same nazwy, ikony i kolejność.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import "@/lib/i18n-editor-panel";
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  CopyPlus,
  EyeOff,
  Link,
  Scissors,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { ElementAction } from "@/components/admin/editor-panel";
import { blockSiblings } from "@/lib/blocks/tree";
import { copyBlocks, readClipboardBlocks } from "../blockClipboard";
import type { BlockTree } from "./useBlockTree";

export function useBlockActions({
  docRef,
  ops,
}: Pick<BlockTree, "docRef" | "ops">): (id: string) => ElementAction[] {
  const { t } = useTranslation();
  return useCallback(
    (id) => {
      const here = blockSiblings(docRef.current.blocks, id);
      const block = here?.siblings[here.index];
      if (!here || !block) return [];

      const copy = () => {
        const done = copyBlocks([block]);
        if (done) toast.success(t("blocks.clipboard.copied", { count: 1 }));
        else toast.error(t("blocks.clipboard.copyBlocked"));
        return done;
      };
      const paste = async () => {
        const incoming = await readClipboardBlocks();
        if (!incoming) {
          toast.error(t("blocks.clipboard.pasteBlocked"));
          return;
        }
        if (incoming.length === 0) return;
        ops.insert({ place: "after", id }, incoming);
        toast.success(t("blocks.clipboard.pasted", { count: incoming.length }));
      };

      const label = (key: string) => t(`editorPanel.actions.${key}`);
      return [
        {
          id: "earlier",
          label: label("moveUp"),
          icon: ArrowUp,
          disabled: here.index === 0,
          onSelect: () => ops.move(id, -1),
        },
        {
          id: "later",
          label: label("moveDown"),
          icon: ArrowDown,
          disabled: here.index === here.siblings.length - 1,
          onSelect: () => ops.move(id, 1),
        },
        {
          id: "duplicate",
          label: label("duplicate"),
          icon: CopyPlus,
          onSelect: () => ops.duplicate(id),
        },
        {
          id: "hide",
          label: label("hide"),
          icon: EyeOff,
          pressed: !!block.style?.hidden,
          onSelect: () => ops.toggleHidden(id),
        },
        {
          id: "remove",
          label: label("remove"),
          icon: Trash2,
          danger: true,
          onSelect: () => ops.remove(id),
        },
        { id: "copy", label: label("copy"), icon: Copy, overflow: true, onSelect: copy },
        {
          id: "cut",
          label: label("cut"),
          icon: Scissors,
          overflow: true,
          onSelect: () => {
            if (copy()) ops.remove(id);
          },
        },
        {
          id: "paste",
          label: label("paste"),
          icon: ClipboardPaste,
          overflow: true,
          onSelect: () => void paste(),
        },
        {
          id: "copyId",
          label: t("blocks.actions.copyId"),
          icon: Link,
          overflow: true,
          onSelect: () => {
            void navigator.clipboard.writeText(id).then(
              () => toast.success(t("blocks.actions.copiedId")),
              () => toast.error(t("blocks.clipboard.copyBlocked")),
            );
          },
        },
      ];
    },
    [docRef, ops, t],
  );
}
