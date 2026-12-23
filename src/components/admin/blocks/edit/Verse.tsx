import type { Block } from "@/lib/blocks/types";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { displayText } from "@/lib/content-model/displayText";
import { AutoGrowTextarea } from "../atoms/AutoGrowTextarea";

interface Props {
  block: Block;
  onChange: (next: Block) => void;
}

export function VerseBlock({ block, onChange }: Props) {
  const i18n = useBlocksI18n();
  const text = displayText(block.data.text);
  return (
    <div className="font-serif italic text-lg leading-relaxed">
      <AutoGrowTextarea
        value={text}
        placeholder={i18n.editor("verse", "textPh")}
        rows={Math.max(2, text.split("\n").length)}
        onChange={(e) => onChange({ ...block, data: { ...block.data, text: e.target.value } })}
        className="block w-full p-0"
      />
    </div>
  );
}
