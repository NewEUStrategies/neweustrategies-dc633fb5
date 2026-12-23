import type { Block } from "@/lib/blocks/types";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { isHighlightableLang } from "@/lib/code/highlight";
import "@/lib/i18n-admin-blocks";
import { displayText } from "@/lib/content-model/displayText";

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
    <div className="rounded-md border border-border bg-muted/40 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border bg-muted/60">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={lang}
            onChange={(e) => onChange({ ...block, data: { ...block.data, lang: e.target.value } })}
            className="bg-transparent text-xs font-mono outline-none border-none p-0 w-20"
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
      <textarea
        value={code}
        onChange={(e) => onChange({ ...block, data: { ...block.data, code: e.target.value } })}
        placeholder={cc("codePh")}
        spellCheck={false}
        data-block-editable="true"
        className="w-full bg-transparent font-mono text-sm p-3 outline-none focus:ring-0 border-none resize-y min-h-[120px]"
      />
    </div>
  );
}
