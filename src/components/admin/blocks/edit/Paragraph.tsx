// Akapit (TipTap), z pisaniem jak w WordPressie: „/" otwiera wybór bloku,
// a „## ", „- ", „1. ", „> ", „---" i „```" na początku zamieniają akapit
// w inny blok. Klawiatura i wklejanie wspólne z nagłówkiem - `textEditing.ts`.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { EditorContent, useEditor } from "@tiptap/react";
import { Extension, getHTMLFromFragment, Node, type Editor } from "@tiptap/core";
import { Color } from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { alignClass, str } from "@/components/blocks/renderer/data";
import { reapplyPendingBlockFocus } from "@/lib/blocks/focus";
import { applyMarkdownShortcut, markdownShortcut } from "@/lib/blocks/markdown";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import { parseSlashQuery } from "@/lib/blocks/search";
import type { Block } from "@/lib/blocks/types";
import { cn } from "@/lib/utils";
import { InlineEntityNode } from "../inlineEntities/InlineEntityExtension";
import { BlockToolbarControls } from "../molecules/BlockToolbarSlot";
import { SlashMenu, type SlashMenuHandle } from "../molecules/SlashMenu";
import { TextToolbar } from "../molecules/TextToolbar";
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
  data: { ...block.data, html },
});

/**
 * Tylko skróty dla formatowania znaków. Reguły list, nagłówków i cytatów
 * tworzyły je WEWNĄTRZ akapitu: numerowana lista rozpadała się na osobne listy
 * od 1, a nagłówka nie było w spisie treści. Same węzły zostają - starsze
 * akapity mają takie elementy i nie mogą ich stracić przy edycji.
 */
const INPUT_RULES = ["bold", "italic", "strike", "code"];

/** Wyrównanie zapisane w HTML-u, którego nie przejął blok (`liftTextAlign`), nie ginie przy edycji. */
const SavedTextAlign = Extension.create({
  name: "savedTextAlign",
  addGlobalAttributes: () => [
    {
      types: ["paragraph", "heading"],
      attributes: {
        textAlign: {
          default: null,
          parseHTML: (element) => element.style.textAlign || null,
          renderHTML: ({ textAlign }) => (textAlign ? { style: `text-align: ${textAlign}` } : {}),
        },
      },
    },
  ],
});

const IMAGE_ATTRIBUTES = ["src", "srcset", "sizes", "alt", "title", "width", "height", "class"];

/**
 * Obraz w tekście przychodzi z importu (`<p><img class="alignleft"> Tekst</p>`).
 * Bez tego węzła znikał po dopisaniu jednej litery.
 */
const SavedImage = Node.create({
  name: "savedImage",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () =>
    Object.fromEntries(IMAGE_ATTRIBUTES.map((name) => [name, { default: null }])),
  parseHTML: () => [{ tag: "img[src]" }],
  renderHTML: ({ HTMLAttributes }) => ["img", HTMLAttributes],
});

export function ParagraphBlock(props: BlockEditorProps) {
  const { block, isActive } = props;
  const { t } = useTranslation();
  const html = str(block.data, "html");
  const text = useRef<TextBlock>({ props, withHtml });
  text.current.props = props;

  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  // Szybsze pisanie niż render: „n" w „/n" musi wiedzieć, że menu już jest otwarte.
  const slashOpen = useRef(false);
  const showSlashMenu = (query: string | null) => {
    slashOpen.current = query !== null;
    setSlashQuery(query);
  };
  const slashMenu = useRef<SlashMenuHandle>(null);

  const editor: Editor | null = useEditor({
    extensions: [
      StarterKit.configure({
        ...NO_OWN_HISTORY,
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
        link: {
          openOnClick: false,
          defaultProtocol: "https",
          // Domyślne wartości TipTapa dawały każdemu linkowi, także do własnych
          // artykułów, `nofollow` i nową kartę.
          // Bez klasy: wygląd odnośnika daje motyw („Linki" w kolorach globalnych).
          HTMLAttributes: { target: null, rel: null },
        },
      }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      Subscript,
      Superscript,
      SavedTextAlign,
      SavedImage,
      // Odwołania do encji inline (firma / osoba). Rejestrowane ZAWSZE - bez
      // węzła TipTap zamieniłby `<span data-nes-entity>` na zwykły tekst
      // i odwołanie zniknęłoby z treści przy pierwszej edycji akapitu.
      InlineEntityNode,
    ],
    enableInputRules: INPUT_RULES,
    content: html || "<p></p>",
    editorProps: {
      attributes: {
        class:
          "prose prose-sm dark:prose-invert max-w-none outline-none min-h-[1.5em] focus:outline-none",
      },
      handlePaste: (_view, event) => !!editor && pasteIntoText(editor, event, text.current),
      handleKeyDown: (view, event) => {
        if (!editor) return false;
        if (slashMenu.current?.onKeyDown(event)) {
          event.preventDefault();
          return true;
        }
        return onTextKeyDown(editor, view, event, text.current);
      },
    },
    onUpdate: ({ editor: ed, transaction }) => {
      const { block: current, onChange, onTransform } = text.current.props;
      const { doc, selection, schema } = ed.state;
      const typed = doc.content.size > transaction.before.content.size;

      if (typed && doc.childCount === 1 && selection.empty) {
        const shortcut = markdownShortcut(doc.textBetween(0, selection.from, " "));
        if (shortcut) {
          const rest = doc.slice(selection.from, doc.content.size).content;
          onTransform(applyMarkdownShortcut(current, shortcut, getHTMLFromFragment(rest, schema)));
          return;
        }
      }
      onChange(withHtml(current, ed.getHTML()));
      if (slashOpen.current || typed) {
        const query = parseSlashQuery(ed.getText());
        // Menu otwiera samo „/", a zamknięte przez Escape nie wraca przy pisaniu.
        if (slashOpen.current || query === "") showSlashMenu(query);
      }
    },
  });

  // Klik w inny blok zamyka menu.
  useEffect(() => {
    if (!isActive) showSlashMenu(null);
  }, [isActive]);

  // Zmiana z zewnątrz (cofnięcie, przekształcenie). Fokus, który czekał na tę
  // treść - np. karetka w miejscu scalenia bloków - wraca po jej wczytaniu.
  useEffect(() => {
    // `isDestroyed`: gdy między renderem a efektami minie chwila, TipTap niszczy
    // edytor i zaraz poda nowy. Zniszczony nie ma schematu, więc `getHTML()` rzuca.
    if (editor && !editor.isDestroyed && html !== editor.getHTML()) {
      syncContent(editor, html || "<p></p>");
      reapplyPendingBlockFocus(block.id);
    }
  }, [html, editor, block.id]);

  if (!editor) return null;

  return (
    <div className={cn("relative", alignClass(block))}>
      {isActive ? (
        <BlockToolbarControls>
          <TextToolbar editor={editor} />
        </BlockToolbarControls>
      ) : null}

      <EditorContent editor={editor} data-block-editable="true" />

      {editor.isEmpty && isActive ? (
        <p className="pointer-events-none absolute inset-0 m-0 text-muted-foreground/60 select-none italic">
          {t("blocks.slash.hint")}
        </p>
      ) : null}

      {slashQuery !== null ? (
        <SlashMenu
          ref={slashMenu}
          query={slashQuery}
          input={editor.view.dom}
          onClose={() => showSlashMenu(null)}
          onPick={(type) => {
            showSlashMenu(null);
            text.current.props.onTransform([BLOCK_SPECS[type].create()]);
          }}
        />
      ) : null}
    </div>
  );
}
