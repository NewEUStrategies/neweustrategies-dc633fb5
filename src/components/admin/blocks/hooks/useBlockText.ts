// Jak nazywa się blok w panelu - jedna odpowiedź dla nagłówka opcji, struktury
// i biblioteki. Odpowiednik `useNodeText` z CMS Elementor.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { CircleHelp } from "lucide-react";
import type { PanelIcon } from "@/components/admin/editor-panel";
import { BLOCK_SPECS, type BlockSpec } from "@/lib/blocks/registry";
import { blockSnippet } from "@/lib/blocks/tree";
import type { Block } from "@/lib/blocks/types";
import { elementExcerpt } from "@/lib/content-model/elementExcerpt";

export interface BlockText {
  label: string;
  icon: PanelIcon;
  /** Początek treści; pusty, gdy blok jej nie ma. */
  excerpt: string;
}

/** `lang` = wersja dokumentu, z której jest fragment treści. */
export function useBlockText(lang: "pl" | "en"): (block: Block) => BlockText {
  const { t } = useTranslation();
  return useCallback(
    (block) => {
      // Typ spoza rejestru (zapis z nowszego wdrożenia) zostaje surową nazwą,
      // po której redaktor zgłosi problem.
      const spec = BLOCK_SPECS[block.type] as BlockSpec | undefined;
      return {
        label: spec ? t(`blocks.types.${block.type}`) : block.type,
        icon: spec?.icon ?? CircleHelp,
        excerpt: elementExcerpt(block.data, lang) || blockSnippet(block),
      };
    },
    [t, lang],
  );
}
