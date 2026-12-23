// Dwie kolumny w kanwie, obok siebie jak na stronie. Każda jest tą samą listą
// bloków co dokument.
import { blockClass } from "@/components/blocks/renderer/data";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import "@/lib/i18n-admin-blocks";
import type { Block } from "@/lib/blocks/types";
import { cn } from "@/lib/utils";
import { NestedBlocksEditor } from "../molecules/NestedBlocksEditor";

const SIDES = ["left", "right"] as const;

export function ColumnsBlock({ block }: { block: Block }) {
  const bt = useBlocksI18n();
  return (
    <div
      data-block-container
      className={cn("grid grid-cols-1 gap-6 md:grid-cols-2", blockClass(block))}
    >
      {SIDES.map((side) => (
        <div key={side} role="group" aria-label={bt.editor("columns", side)} className="min-w-0">
          <NestedBlocksEditor
            container={block}
            list={side}
            emptyLabel={bt.editor("columns", "emptyColumn")}
          />
        </div>
      ))}
    </div>
  );
}
