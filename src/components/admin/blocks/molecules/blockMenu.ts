import type { ElementAction } from "@/components/admin/editor-panel/types";
import type { BlockType } from "@/lib/blocks/types";
import type { BlockVariantOption } from "@/lib/blocks/variants";
import type { BlockTransformOption } from "../hooks/useBlockTransforms";

/** Co da się zrobić z blokiem - to samo na pasku nad nim i w menu prawego przycisku. */
export interface BlockMenu {
  /** Liczone przy pokazaniu: dostępność zależy od miejsca bloku na liście. */
  actions: () => ElementAction[];
  transforms: readonly BlockTransformOption[];
  onTransform: (type: BlockType) => void;
  variants: readonly BlockVariantOption[];
  variant?: string;
  onVariantChange: (key: string) => void;
}
