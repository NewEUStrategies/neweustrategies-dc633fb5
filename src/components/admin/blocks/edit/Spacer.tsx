// Odstęp w kanwie: na stronie to puste miejsce, więc tutaj ma obrys i podaną
// wysokość. Wartość ustawia się w opcjach po lewej.
import { num } from "@/components/blocks/renderer/data";
import type { Block } from "@/lib/blocks/types";

export const SPACER_HEIGHT = { min: 4, max: 400, default: 40 } as const;

export function SpacerBlock({ block }: { block: Block }) {
  // Ten sam odczyt co `renderSpacer`: wartość nieliczbowa to domyślna.
  const height = Math.min(
    SPACER_HEIGHT.max,
    Math.max(SPACER_HEIGHT.min, num(block.data, "height", SPACER_HEIGHT.default)),
  );
  return (
    <div
      className="flex items-center justify-center overflow-hidden rounded border border-dashed border-border bg-muted/40 text-[12px] text-muted-foreground"
      style={{ height }}
    >
      {height >= 20 ? `${height} px` : null}
    </div>
  );
}
