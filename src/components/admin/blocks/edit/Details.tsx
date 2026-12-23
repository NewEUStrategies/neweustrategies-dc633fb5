import type { Block } from "@/lib/blocks/types";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { displayText } from "@/lib/content-model/displayText";
import { AutoGrowTextarea } from "../atoms/AutoGrowTextarea";

interface Props {
  block: Block;
  onChange: (next: Block) => void;
}

export function DetailsBlock({ block, onChange }: Props) {
  const i18n = useBlocksI18n();
  const summary = displayText(block.data.summary);
  const body = displayText(block.data.body);
  return (
    <details open className="rounded-md border border-border bg-muted/20 text-sm">
      <summary className="cursor-pointer px-4 py-3 font-medium outline-none">
        <AutoGrowTextarea
          singleLine
          value={summary}
          placeholder={i18n.editor("details", "summaryPh")}
          // Klik w pole wewnątrz `<summary>` uruchamia AKTYWACJĘ summary
          // (zwinięcie `<details>`) - tę zatrzymuje wyłącznie `preventDefault`,
          // nie `stopPropagation` (React deleguje zdarzenie z korzenia, a
          // aktywacja i tak biegnie po przejściu zdarzenia). Bez tego każdy
          // klik w tytuł chował edytowaną treść; tekstowemu polu fokus i
          // karetkę daje `mousedown`, więc nic poza zwijaniem nie ginie.
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onChange={(e) => onChange({ ...block, data: { ...block.data, summary: e.target.value } })}
          className="w-[calc(100%-2rem)] p-0 align-top"
        />
      </summary>
      <div className="border-t border-border px-4 py-3">
        <AutoGrowTextarea
          value={body}
          placeholder={i18n.editor("details", "contentPh")}
          rows={2}
          onChange={(e) => onChange({ ...block, data: { ...block.data, body: e.target.value } })}
          className="block w-full p-0"
        />
      </div>
    </details>
  );
}
