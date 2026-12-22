// Zdania czytnika ekranu przy przestawianiu bloków klawiaturą. Biblioteka
// podaje je po angielsku i z identyfikatorem zamiast nazwy bloku.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import type { DndContextProps, UniqueIdentifier } from "@dnd-kit/core";
import type { Block } from "@/lib/blocks/types";

export function useSortableA11y(blocks: readonly Block[]): DndContextProps["accessibility"] {
  const { t } = useTranslation();
  return useMemo(() => {
    const say = (key: string, id: UniqueIdentifier, over: UniqueIdentifier | null = id) => {
      const block = blocks.find((candidate) => candidate.id === id);
      return t(`blocks.dnd.${key}`, {
        name: block ? t(`blocks.types.${block.type}`) : "",
        position: blocks.findIndex((candidate) => candidate.id === over) + 1,
        total: blocks.length,
      });
    };
    return {
      screenReaderInstructions: { draggable: t("blocks.dnd.instructions") },
      announcements: {
        onDragStart: ({ active }) => say("picked", active.id),
        onDragOver: ({ active, over }) => (over ? say("over", active.id, over.id) : undefined),
        onDragEnd: ({ active, over }) =>
          over ? say("dropped", active.id, over.id) : say("cancelled", active.id),
        onDragCancel: ({ active }) => say("cancelled", active.id),
      },
    };
  }, [blocks, t]);
}
