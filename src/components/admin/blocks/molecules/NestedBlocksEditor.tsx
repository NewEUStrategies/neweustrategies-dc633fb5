// Zawartość kontenera (grupa, wiersz, stos, siatka, kolumna) w kanwie - ta sama
// lista bloków co w dokumencie, tylko głębiej w drzewie.
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import type { ChildKey } from "@/lib/blocks/nested";
import { readChildBlocks } from "@/lib/blocks/nested";
import type { Block } from "@/lib/blocks/types";
import { cn } from "@/lib/utils";
import { BlockInserter } from "../BlockInserter";
import { BlockRows, SortableBlocks } from "./BlockRows";

interface Props {
  container: Block;
  /** Lista dzieci, którą pokazuje ta kanwa. */
  list: ChildKey;
  /** Bloki stoją też obok siebie (wiersz, siatka). */
  flow?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Napis nad przyciskiem w pustym kontenerze. */
  emptyLabel?: string;
}

export function NestedBlocksEditor({ container, list, flow, className, style, emptyLabel }: Props) {
  const { t } = useTranslation();
  const blocks = readChildBlocks(container.data, list);
  if (blocks.length === 0) {
    return (
      <div data-block-drop-list={list}>
        <p className="mb-1.5 text-[12px] text-muted-foreground">
          {emptyLabel ?? t("blocks.nested.empty")}
        </p>
        <BlockInserter variant="empty" point={{ place: "inside", id: container.id, list }} />
      </div>
    );
  }
  return (
    <SortableBlocks blocks={blocks} flow={flow}>
      <div
        data-nested-canvas
        data-block-flow={className ? undefined : ""}
        className={cn("relative", className)}
        style={style}
      >
        <BlockRows blocks={blocks} nested />
      </div>
    </SortableBlocks>
  );
}
