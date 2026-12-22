// Bloki do wstawienia, opisane dla wspólnej biblioteki. Jedna lista dla lewego
// panelu, dymka „+" i menu „/": ta sama nazwa, ikona i wyszukiwanie.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { blocksCoreEn, blocksCorePl } from "@/lib/i18n-admin-blocks";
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
  const { t, i18n } = useTranslation();
  const polish = i18n.language.startsWith("pl");
  return useMemo(
    () =>
      IMPLEMENTED_BLOCKS.map((type) => {
        const { category, icon, description } = BLOCK_SPECS[type];
        return {
          id: type,
          label: t(`blocks.types.${type}`),
          category,
          icon,
          terms: [type, ...NAMES.flatMap((names) => names[type] ?? []), description],
          // Opisy są tylko po polsku - w angielskim panelu lepiej bez opisu.
          description: polish ? description : undefined,
        };
      }),
    [t, polish],
  );
}
