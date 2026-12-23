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

export function VerseBlock({ block, onChange }: Props) {
  const i18n = useBlocksI18n();
  const text = displayText(block.data.text);
  return (
    <div className={cn("font-serif italic text-lg leading-relaxed", blockClass(block))}>
      <AutoGrowTextarea
        value={text}
        placeholder={i18n.editor("verse", "textPh")}
        onChange={(e) => onChange({ ...block, data: { ...block.data, text: e.target.value } })}
        className="block w-full p-0"
      />
    </div>
  );
}
