import { blockClass } from "@/components/blocks/renderer/data";
import type { Block } from "@/lib/blocks/types";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { isHighlightableLang } from "@/lib/code/highlight";
import "@/lib/i18n-admin-blocks";
import { displayText } from "@/lib/content-model/displayText";
import { cn } from "@/lib/utils";
import { AutoGrowTextarea } from "../atoms/AutoGrowTextarea";

interface Props {
  block: Block;
  onChange: (next: Block) => void;
}

export function CodeBlock({ block, onChange }: Props) {
  const i18n = useBlocksI18n();
  const cc = (k: string, o?: Record<string, unknown>) => i18n.editor("code", k, o);
  const code = displayText(block.data.code);
  // BEZ wartości domyślnej „ts": renderer czyta pusty `lang` i rysuje kod bez
  // kolorów, więc pole też ma być puste (podpowiedź „ts" zostaje w placeholderze).
  const lang = displayText(block.data.lang);
  const highlightable = isHighlightableLang(lang);
  return (
    <div className={cn("code-block", blockClass(block))}>
      <div className="code-block-bar">
        <div className="code-block-lang flex items-center gap-2">
          <input
            type="text"
            value={lang}
            onChange={(e) => onChange({ ...block, data: { ...block.data, lang: e.target.value } })}
            className="p-0 w-20"
            placeholder="ts"
          />
          {/* Sygnał, czy wpisany język dostanie kolory na froncie. */}
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${
              highlightable ? "bg-emerald-500" : "bg-muted-foreground/40"
            }`}
            title={
              highlightable
                ? cc("highlightOn", { defaultValue: "Podświetlanie składni aktywne" })
                : cc("highlightOff", { defaultValue: "Język bez gramatyki - kod bez kolorów" })
            }
            aria-hidden="true"
          />
        </div>
        <span className="text-[10px] text-muted-foreground">
          {cc("charCount", { n: code.length })}
        </span>
      </div>
      <pre>
        {/* `1lh`: wysokość wiersza daje na stronie `pre`, a nie mniejszy `code`. */}
        <code style={{ lineHeight: "1lh" }}>
          {/* `wrap="off"`: długi wiersz kodu przewija się w bok, jak na stronie. */}
          <AutoGrowTextarea
            value={code}
            onChange={(e) => onChange({ ...block, data: { ...block.data, code: e.target.value } })}
            placeholder={cc("codePh")}
            spellCheck={false}
            data-block-editable="true"
            wrap="off"
            style={{ overflowX: "auto" }}
            className="block w-full p-0"
          />
        </code>
      </pre>
    </div>
  );
}
