import type { Block } from "@/lib/blocks/types";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { displayText } from "@/lib/content-model/displayText";

interface Props {
  block: Block;
  onChange: (next: Block) => void;
}

export function PreformattedBlock({ block, onChange }: Props) {
  const i18n = useBlocksI18n();
  const text = displayText(block.data.text);
  return (
    <textarea
      value={text}
      placeholder={i18n.editor("preformatted", "textPh")}
      rows={Math.max(3, text.split("\n").length)}
      onChange={(e) => onChange({ ...block, data: { ...block.data, text: e.target.value } })}
      className="w-full bg-muted/40 rounded-md p-3 font-mono text-sm whitespace-pre border-none outline-none focus:ring-1 focus:ring-foreground/40 resize-y"
    />
  );
}
