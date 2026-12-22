// „Przekształć w": na co można zamienić blok i sama zamiana.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { toast } from "sonner";
import type { PanelIcon } from "@/components/admin/editor-panel/types";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import { getTransformTargets, tableToChartProblems, transformBlock } from "@/lib/blocks/transforms";
import type { Block, BlockType } from "@/lib/blocks/types";
import { importProblemText } from "@/lib/charts/importProblems";
import type { BlockTreeOps } from "./useBlockTree";

export interface BlockTransformOption {
  type: BlockType;
  label: string;
  icon: PanelIcon;
}

export interface BlockTransforms {
  options: (block: Block) => BlockTransformOption[];
  apply: (block: Block, type: BlockType) => void;
}

export function useBlockTransforms(ops: BlockTreeOps): BlockTransforms {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      options: (block) =>
        getTransformTargets(block).map((type) => ({
          type,
          label: t(`blocks.types.${type}`),
          icon: BLOCK_SPECS[type].icon,
        })),
      apply(block, type) {
        const replacement = transformBlock(block, type);
        // Tabela -> wykres jest jedynym przekształceniem, które może odmówić
        // z powodu TREŚCI (tabela bez liczb) i które coś traci po drodze (limity,
        // komórki nieliczbowe). Cele wynikają z typu bloku, więc pozycji nie da
        // się ukryć dla jednej tabeli - odmowa i uwagi idą komunikatem.
        const tableToChart = block.type === "table" && type === "chart";
        if (!replacement) {
          if (tableToChart) toast.error(t("blocks.transform.tableNoNumbers"));
          return;
        }
        ops.replaceWith(block.id, replacement);
        if (!tableToChart) return;
        const notes = tableToChartProblems(block).map((problem) => importProblemText(problem, t));
        if (notes.length > 0) {
          toast.message(t("blocks.transform.chartProblems"), { description: notes.join(" ") });
        }
      },
    }),
    [ops, t],
  );
}
