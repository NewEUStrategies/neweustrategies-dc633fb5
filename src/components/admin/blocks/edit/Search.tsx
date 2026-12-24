import type { Block } from "@/lib/blocks/types";
import { Input } from "@/components/ui/input";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { str } from "@/components/blocks/renderer/data";
import { readText } from "./dataVizShared";

interface Props {
  block: Block;
  onChange: (next: Block) => void;
}

/** Formularz wyszukiwarki (Gutenberg "Search"). */
export function SearchBlock({ block, onChange }: Props) {
  const i18n = useBlocksI18n();
  const placeholder = readText(block.data.placeholder);
  const buttonLabel = readText(block.data.buttonLabel);
  // Jak renderer: akcja nie-napisowa to `/search` - tam wyśle formularz strona.
  const action = str(block.data, "action", "/search");

  return (
    <div className="rounded-lg border border-dashed border-border p-3 space-y-2 bg-muted/20">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {i18n.editor("searchWidget", "title")}
      </div>
      <Input
        value={placeholder}
        aria-label={i18n.editor("searchWidget", "placeholderPh")}
        placeholder={i18n.editor("searchWidget", "placeholderPh")}
        onChange={(e) =>
          onChange({ ...block, data: { ...block.data, placeholder: e.target.value } })
        }
      />
      <div className="grid grid-cols-2 gap-2">
        <Input
          value={buttonLabel}
          aria-label={i18n.editor("searchWidget", "buttonLabelPh")}
          placeholder={i18n.editor("searchWidget", "buttonLabelPh")}
          onChange={(e) =>
            onChange({ ...block, data: { ...block.data, buttonLabel: e.target.value } })
          }
        />
        <Input
          value={action}
          aria-label={i18n.editor("searchWidget", "actionPh")}
          placeholder={i18n.editor("searchWidget", "actionPh")}
          onChange={(e) => onChange({ ...block, data: { ...block.data, action: e.target.value } })}
        />
      </div>
    </div>
  );
}
