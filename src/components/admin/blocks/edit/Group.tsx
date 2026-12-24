// Kontener (grupa, wiersz, stos, siatka) w kanwie: dzieci ułożone tak jak na
// stronie (`renderGroup`/`renderRowStackGrid`). Tło, odstęp i liczbę kolumn
// ustawia się w opcjach po lewej.
import type { Block } from "@/lib/blocks/types";
import { blockClass, columnCount, containerBox, str } from "@/components/blocks/renderer/data";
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
  const box = containerBox(block);
  return (
    <div data-block-container className={cn(box.className, blockClass(block))} style={box.style}>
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
