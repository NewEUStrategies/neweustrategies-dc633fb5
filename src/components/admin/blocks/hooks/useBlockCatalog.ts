// Bloki do wstawienia, opisane dla wspólnej biblioteki. Jedna lista dla lewego
// panelu, dymka „+" i menu „/": ta sama nazwa, ikona i wyszukiwanie.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { blocksCoreEn, blocksCorePl } from "@/lib/i18n-admin-blocks";
import "@/lib/i18n-editor-panel";
import type { LibraryElement } from "@/components/admin/editor-panel/types";
import { BLOCK_SPECS, IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import type { BlockType } from "@/lib/blocks/types";

export type BlockCatalogItem = LibraryElement & { id: BlockType };

/** Nazwy w obu językach: redaktor szuka po tej, którą pamięta. */
const NAMES: readonly Partial<Record<string, string>>[] = [
  blocksCorePl.blocks.types,
  blocksCoreEn.blocks.types,
];

export function useBlockCatalog(): readonly BlockCatalogItem[] {
  const { t } = useTranslation();
  return useMemo(
    () =>
      IMPLEMENTED_BLOCKS.map((type) => ({
        id: type,
        label: t(`blocks.types.${type}`),
        category: BLOCK_SPECS[type].category,
        icon: BLOCK_SPECS[type].icon,
        terms: [type, ...NAMES.flatMap((names) => names[type] ?? [])],
        description: t(`editorPanel.about.${type}`),
      })),
    [t],
  );
}
