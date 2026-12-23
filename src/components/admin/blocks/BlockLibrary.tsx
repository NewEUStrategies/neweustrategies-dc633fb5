// Biblioteka bloków „CMS Gutenberg": adapter rejestru bloków i wzorców na
// wspólne menu elementów. Odpowiednik `WidgetLibrary` z CMS Elementor.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import {
  ElementLibrary,
  TemplateButton,
  type LibraryTarget,
  type LibraryTemplates,
} from "@/components/admin/editor-panel";
import { BLOCK_PATTERNS, instantiatePattern } from "@/lib/blocks/patterns";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { Block, BlockType } from "@/lib/blocks/types";
import { searchElements } from "@/lib/content-model/elementSearch";
import { useBlockEditorLang } from "./BlockEditorContext";
import { useBlockCatalog } from "./hooks/useBlockCatalog";
import { BLOCK_DRAG_MIME } from "./hooks/useLibraryDrop";

interface Props {
  onPickBlock: (type: BlockType) => void;
  onPickPattern: (blocks: Block[]) => void;
  /** Dokąd trafi kliknięty element; brak = koniec dokumentu. */
  target: LibraryTarget | null;
}

export function BlockLibrary({ onPickBlock, onPickPattern, target }: Props) {
  const catalog = useBlockCatalog();
  const templates = usePatterns(onPickPattern);
  return (
    <ElementLibrary
      storageKey="blocks.library"
      elements={catalog}
      templates={templates}
      target={target}
      onPick={({ id }) => {
        const item = catalog.find((candidate) => candidate.id === id);
        if (item) onPickBlock(item.id);
      }}
      onDragStart={({ id }, data) => data.setData(BLOCK_DRAG_MIME, id)}
    />
  );
}

function usePatterns(onPick: Props["onPickPattern"]): LibraryTemplates {
  const { t } = useTranslation();
  // Wzorzec wstawia treść w języku DOKUMENTU, a nie panelu.
  const lang = useBlockEditorLang();
  const patterns = BLOCK_PATTERNS.map((pattern) => {
    const description = t(`blocks.patterns.items.${pattern.key}.desc`);
    return {
      pattern,
      label: t(`blocks.patterns.items.${pattern.key}.name`),
      description,
      terms: [pattern.key, description],
    };
  });
  const find = (query: string) => searchElements(patterns, query);
  return {
    count: (query) => find(query).length,
    render: (query) => (
      <ul className="space-y-1.5 p-3">
        {find(query).map(({ pattern, label, description }) => (
          <li key={pattern.key}>
            <TemplateButton
              icon={BLOCK_SPECS[pattern.iconType].icon}
              name={label}
              title={t("editorPanel.library.insert", { name: label })}
              description={description}
              onClick={() => onPick(instantiatePattern(pattern, lang))}
            />
          </li>
        ))}
      </ul>
    ),
  };
}
