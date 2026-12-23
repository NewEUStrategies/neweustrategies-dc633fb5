// Nagłówek (H2-H5) - TipTap wewnątrz prawdziwego elementu `h{level}`, więc kanwa
// bierze wygląd z tych samych reguł nagłówka co strona.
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
import { alignClass } from "@/components/blocks/renderer/data";
import { HEADING_LEVELS, headingLevel } from "@/lib/blocks/headingLevel";
import { reapplyPendingBlockFocus } from "@/lib/blocks/focus";
import { safeCssColor, stripParagraphWrapper, toParagraphDoc } from "@/lib/blocks/inlineHtml";
import type { Block } from "@/lib/blocks/types";
import { cn } from "@/lib/utils";
import { ToolbarDivider } from "../atoms/ToolbarButton";
import { BlockToolbarControls } from "../molecules/BlockToolbarSlot";
import { TextToolbar } from "../molecules/TextToolbar";
import { displayText } from "@/lib/content-model/displayText";
import {
  NO_OWN_HISTORY,
  onTextKeyDown,
  pasteIntoText,
  syncContent,
  type TextBlock,
  type BlockEditorProps,
} from "./textEditing";

const withHtml = (block: Block, html: string): Block => ({
  ...block,
  data: { ...block.data, text: stripParagraphWrapper(html) },
});

export function HeadingBlock(props: BlockEditorProps) {
  const { block, isActive, onChange } = props;
  const bt = useBlocksI18n();
  const level = headingLevel(block.data.level);
  const Tag = `h${level}` as const;
  // `displayText`, nie `String()`: obiekt (treść per język po migracji) dawał
  // w polu literalne „[object Object]", utrwalane pierwszym naciśnięciem klawisza.
  const html = displayText(block.data.text);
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
    // `isDestroyed` - jak w akapicie: zniszczony edytor nie ma schematu.
    if (editor && !editor.isDestroyed && html !== stripParagraphWrapper(editor.getHTML())) {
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
    const set = (patch: Block["data"]) => onChange({ ...block, data: { ...block.data, ...patch } });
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
      <Tag
        className={cn("relative", alignClass(block))}
        style={color ? { color } : undefined}
        data-heading-level={level}
      >
        <EditorContent editor={editor} data-block-editable="true" />
        {editor.isEmpty ? (
          <span className="pointer-events-none absolute inset-0 select-none opacity-40">
            {bt.editor("heading", "placeholder", { level })}
          </span>
        ) : null}
      </Tag>
    </div>
  );
}
