// Nagłówek (H2-H5) - TipTap w PRAWDZIWYM znaczniku `.cms-h{level}`, więc kanwa
// bierze rozmiary fontów z panelu motywu (--fs-h2…--fs-h5) tak samo jak strona.
import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { Color } from "@tiptap/extension-color";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import "@/lib/i18n-admin-blocks";
import { alignClass, num } from "@/components/blocks/renderer/data";
import { reapplyPendingBlockFocus } from "@/lib/blocks/focus";
import { safeCssColor, stripParagraphWrapper, toParagraphDoc } from "@/lib/blocks/inlineHtml";
import type { Block } from "@/lib/blocks/types";
import { cn } from "@/lib/utils";
import { ToolbarDivider } from "../atoms/ToolbarButton";
import { BlockToolbarControls } from "../molecules/BlockToolbarSlot";
import { TextToolbar } from "../molecules/TextToolbar";
import { readText } from "./dataVizShared";
import {
  NO_OWN_HISTORY,
  onTextKeyDown,
  pasteIntoText,
  syncContent,
  type TextBlock,
  type TextBlockProps,
} from "./textEditing";

/** H1 to tytuł wpisu - strona publikuje taki blok jako H2, więc nie ma go tutaj. */
export const HEADING_LEVELS = [2, 3, 4, 5] as const;

/** Poziom czytany jak w `renderHeading`: wartość nieliczbowa to 2. */
export function headingLevel(block: Block): number {
  return Math.min(5, Math.max(2, Math.round(num(block.data, "level", 2))));
}

const withHtml = (block: Block, html: string): Block => ({
  ...block,
  data: { ...block.data, text: stripParagraphWrapper(html) },
});

export function HeadingBlock(props: TextBlockProps) {
  const { block, isActive, onChange } = props;
  const bt = useBlocksI18n();
  const level = headingLevel(block);
  // `readText`, nie `String()`: obiekt (treść per język po migracji) dawał
  // w polu literalne „[object Object]", utrwalane pierwszym naciśnięciem klawisza.
  const html = readText(block.data.text);
  const color = safeCssColor(block.data.color);
  const text = useRef<TextBlock>({ props, withHtml });
  text.current.props = props;

  const editor: Editor | null = useEditor({
    extensions: [
      StarterKit.configure({
        ...NO_OWN_HISTORY,
        heading: false,
        codeBlock: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        horizontalRule: false,
        link: { openOnClick: false, HTMLAttributes: { target: null, rel: null } },
      }),
      TextStyle,
      Color,
      Superscript,
      Subscript,
    ],
    content: toParagraphDoc(html),
    editorProps: {
      attributes: {
        class: "outline-none focus:outline-none min-h-[1em]",
        "data-inline": "true",
      },
      handlePaste: (_view, event) => !!editor && pasteIntoText(editor, event, text.current),
      handleKeyDown: (view, event) => !!editor && onTextKeyDown(editor, view, event, text.current),
    },
    onUpdate: ({ editor: ed }) => {
      const { block: current, onChange: change } = text.current.props;
      change(withHtml(current, ed.getHTML()));
    },
  });

  useEffect(() => {
    if (editor && html !== stripParagraphWrapper(editor.getHTML())) {
      syncContent(editor, toParagraphDoc(html));
      reapplyPendingBlockFocus(block.id);
    }
  }, [html, editor, block.id]);

  if (!editor) return null;

  /**
   * Zaznaczenie koloruje się w tekście, a bez niego kolor dostaje cały blok
   * (`data.color`) - tak samo czyta to strona.
   */
  const setColor = (value: string | null) => {
    const set = (patch: Block["data"]) =>
      onChange({ ...block, data: { ...block.data, ...patch } });
    if (editor.state.selection.empty) {
      set({ color: value ?? "" });
      editor.commands.focus();
    } else if (value) {
      editor.chain().focus().setColor(value).run();
    } else {
      // „Wyczyść kolor" obiecuje brak koloru, a nagłówek może mieć go w obu
      // miejscach. Jeden zapis: drugi, z `onUpdate`, nadpisałby pierwszy.
      editor.chain().focus().unsetColor().setMeta("preventUpdate", true).run();
      set({ color: "", text: stripParagraphWrapper(editor.getHTML()) });
    }
  };

  return (
    <div className="relative">
      {isActive ? (
        <BlockToolbarControls>
          <div role="group" aria-label={bt.t("blocks.settings.level")} className="flex">
            {HEADING_LEVELS.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={item === level}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (item !== level) onChange({ ...block, data: { ...block.data, level: item } });
                }}
                className={cn(
                  "editor-panel-icon-button text-[12px] font-semibold",
                  item === level && "bg-muted text-foreground",
                )}
              >
                H{item}
              </button>
            ))}
          </div>
          <ToolbarDivider />
          <TextToolbar editor={editor} blockColor={color} onColor={setColor} />
        </BlockToolbarControls>
      ) : null}
      <div
        className={cn(`cms-h${level} relative`, alignClass(block))}
        style={color ? { color } : undefined}
        data-heading-level={level}
      >
        <EditorContent editor={editor} data-block-editable="true" />
        {editor.isEmpty ? (
          <span className="pointer-events-none absolute inset-0 select-none opacity-40">
            {bt.editor("heading", "placeholder", { level })}
          </span>
        ) : null}
      </div>
    </div>
  );
}
