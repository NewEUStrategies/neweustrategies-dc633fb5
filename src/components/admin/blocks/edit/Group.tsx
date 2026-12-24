// Kontener (grupa, wiersz, stos, siatka) w kanwie: dzieci ułożone tak jak na
// stronie (`renderGroup`/`renderRowStackGrid`). Tło, odstęp i liczbę kolumn
// ustawia się w opcjach po lewej.
import type { Block } from "@/lib/blocks/types";
import { blockClass, columnCount, num, str } from "@/components/blocks/renderer/data";
import { cn } from "@/lib/utils";
import { NestedBlocksEditor } from "../molecules/NestedBlocksEditor";

const LAYOUT_CLASSES: Record<string, string> = {
  row: "flex flex-row flex-wrap gap-4",
  stack: "flex flex-col gap-4",
  grid: "grid gap-4",
};

export function GroupBlock({ block }: { block: Block }) {
  const { type, data } = block;
  const layout = type === "group" ? str(data, "layout") : type;
  // Domyślne jak na stronie: grupa ma 16 px, a wiersz, stos i siatka - zero.
  const padding = Math.min(120, Math.max(0, num(data, "padding", type === "group" ? 16 : 0)));
  return (
    <div
      data-block-container
      className={cn("rounded-lg", blockClass(block))}
      style={{ padding, backgroundColor: str(data, "background") || undefined }}
    >
      <NestedBlocksEditor
        container={block}
        list="children"
        flow={layout === "row" || layout === "grid"}
        className={LAYOUT_CLASSES[layout]}
        columns={layout === "grid" ? (type === "grid" ? columnCount(data) : 2) : undefined}
      />
    </div>
  );
}
