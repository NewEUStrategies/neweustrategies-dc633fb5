import { blockClass } from "@/components/blocks/renderer/data";
import type { Block } from "@/lib/blocks/types";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { displayText } from "@/lib/content-model/displayText";
import { cn } from "@/lib/utils";
import { AutoGrowTextarea } from "../atoms/AutoGrowTextarea";

interface Props {
  block: Block;
  onChange: (next: Block) => void;
}

export function PullquoteBlock({ block, onChange }: Props) {
  const i18n = useBlocksI18n();
  const text = displayText(block.data.text);
  const cite = displayText(block.data.cite);
  return (
    <blockquote
      className={cn("border-y-4 border-primary py-6 my-6 text-center", blockClass(block))}
    >
      <div className="text-2xl md:text-3xl font-serif italic leading-[var(--lh-body)]">
        <AutoGrowTextarea
          value={text}
          placeholder={i18n.editor("pullquote", "textPh")}
          onChange={(e) => onChange({ ...block, data: { ...block.data, text: e.target.value } })}
          className="block w-full p-0"
        />
      </div>
      <div className="mt-3 text-sm text-muted-foreground">
        <AutoGrowTextarea
          singleLine
          value={cite}
          placeholder={i18n.editor("pullquote", "citePh")}
          onChange={(e) => onChange({ ...block, data: { ...block.data, cite: e.target.value } })}
          className="block w-full p-0"
        />
      </div>
    </blockquote>
  );
}
