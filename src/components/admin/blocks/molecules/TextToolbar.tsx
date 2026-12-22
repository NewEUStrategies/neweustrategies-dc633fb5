// Formatowanie tekstu akapitu i nagłówka - na pasku bloku. Rodzaj bloku zmienia
// „Przekształć w", a wyrównanie jest w opcjach po lewej: dotąd te same rzeczy
// dało się ustawić także tutaj, tyle że strona ich nie pokazywała.
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Building2,
  Code2,
  Eraser,
  Highlighter,
  Italic,
  Link as LinkIcon,
  Link2Off,
  MoreHorizontal,
  Palette,
  StickyNote,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  UserRound,
} from "lucide-react";
import { ActionMenu } from "@/components/admin/editor-panel";
import type { ElementAction } from "@/components/admin/editor-panel/types";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import "@/lib/i18n-admin-blocks";
import type { InlineEntityKind } from "@/lib/blocks/inlineEntities/model";
import { promptDialog } from "@/lib/appDialogs";
import { linkAddress } from "@/lib/content/linkAddress";
import { ToolbarButton, ToolbarDivider } from "../atoms/ToolbarButton";
import { useInlineEntities } from "../inlineEntities/InlineEntitiesContext";
import { INLINE_ENTITY_NODE, inlineEntityContent } from "../inlineEntities/InlineEntityExtension";
import { ColorMenu, HIGHLIGHT_COLORS, TEXT_COLORS } from "./ColorMenu";

interface Props {
  editor: Editor;
  /** Kolor całego bloku - pokazywany, gdy tekst pod karetką nie ma własnego. */
  blockColor?: string;
  /** Zapis koloru, gdy nie jest to po prostu kolor zaznaczonego tekstu. */
  onColor?: (color: string | null) => void;
}

export function TextToolbar({ editor, blockColor, onColor }: Props) {
  const i18n = useBlocksI18n();
  const entities = useInlineEntities();
  const { marks, nodes } = editor.schema;
  // Stan przycisków idzie za karetką: `useEditor` nie rysuje komponentu przy
  // samej zmianie zaznaczenia.
  const at = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      subscript: e.isActive("subscript"),
      superscript: e.isActive("superscript"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      color: e.getAttributes("textStyle").color as string | undefined,
      highlight: e.getAttributes("highlight").color as string | undefined,
    }),
  });
  const run = () => editor.chain().focus();
  const rich = !!marks.highlight;

  const editLink = async () => {
    const current = editor.getAttributes("link").href as string | undefined;
    const typed = await promptDialog({
      title: i18n.t("blocks.toolbar.link"),
      label: i18n.t("blocks.toolbar.linkAddress"),
      defaultValue: current ?? "",
      confirmLabel: i18n.t("blocks.toolbar.apply"),
    });
    if (typed === null) return;
    const href = linkAddress(typed);
    const link = run().extendMarkRange("link");
    if (href) link.setLink({ href }).run();
    else link.unsetLink().run();
  };

  // Przypis dopisuje się ZA zaznaczonym słowem: zastąpienie go gubiło tekst,
  // do którego miała się odnosić druga nota w tym samym akapicie.
  const insertFootnote = async () => {
    const { from, to, empty } = editor.state.selection;
    const text = await promptDialog({
      title: i18n.t("blocks.toolbar.footnote"),
      label: i18n.t("blocks.toolbar.footnotePrompt"),
      defaultValue: empty ? "" : editor.state.doc.textBetween(from, to, " "),
      confirmLabel: i18n.t("blocks.toolbar.insert"),
    });
    const note = text?.trim();
    if (note) run().insertContentAt(to, `[fn]${note}[/fn]`).run();
  };

  // Firma i osoba ZASTĘPUJĄ zaznaczony tekst: staje się nazwą odwołania.
  const insertEntity = (kind: InlineEntityKind) => {
    const { from, to } = editor.state.selection;
    entities?.openEditor({
      mode: "create",
      kind,
      prefillName: editor.state.doc.textBetween(from, to, " ").trim() || undefined,
      onSaved: (entity) => {
        run().insertContentAt({ from, to }, inlineEntityContent(entity)).run();
      },
    });
  };

  const more: (ElementAction | false)[] = [
    {
      id: "strike",
      label: i18n.t("blocks.toolbar.strike"),
      icon: Strikethrough,
      pressed: at.strike,
      onSelect: () => run().toggleStrike().run(),
    },
    {
      id: "superscript",
      label: i18n.t("blocks.toolbar.superscript"),
      icon: Superscript,
      pressed: at.superscript,
      onSelect: () => run().toggleSuperscript().run(),
    },
    {
      id: "subscript",
      label: i18n.t("blocks.toolbar.subscript"),
      icon: Subscript,
      pressed: at.subscript,
      onSelect: () => run().toggleSubscript().run(),
    },
    rich && {
      id: "code",
      label: i18n.t("blocks.toolbar.inlineCode"),
      icon: Code2,
      pressed: at.code,
      onSelect: () => run().toggleCode().run(),
    },
    !!entities &&
      !!nodes[INLINE_ENTITY_NODE] && {
        id: "company",
        label: i18n.t("blocks.inlineEntity.insertCompany"),
        icon: Building2,
        onSelect: () => insertEntity("company"),
      },
    !!entities &&
      !!nodes[INLINE_ENTITY_NODE] && {
        id: "person",
        label: i18n.t("blocks.inlineEntity.insertPerson"),
        icon: UserRound,
        onSelect: () => insertEntity("person"),
      },
    {
      id: "clear",
      label: i18n.t("blocks.toolbar.clearFormatting"),
      icon: Eraser,
      onSelect: () => run().unsetAllMarks().run(),
    },
  ];

  return (
    <>
      <ToolbarButton
        label={i18n.t("blocks.toolbar.bold")}
        icon={Bold}
        pressed={at.bold}
        onClick={() => run().toggleBold().run()}
      />
      <ToolbarButton
        label={i18n.t("blocks.toolbar.italic")}
        icon={Italic}
        pressed={at.italic}
        onClick={() => run().toggleItalic().run()}
      />
      <ToolbarButton
        label={i18n.t("blocks.toolbar.underline")}
        icon={Underline}
        pressed={at.underline}
        onClick={() => run().toggleUnderline().run()}
      />
      {rich ? (
        <ToolbarButton
          label={i18n.t("blocks.toolbar.link")}
          icon={LinkIcon}
          pressed={at.link}
          onClick={() => void editLink()}
        />
      ) : null}
      {at.link ? (
        <ToolbarButton
          label={i18n.t("blocks.toolbar.unlink")}
          icon={Link2Off}
          onClick={() => run().extendMarkRange("link").unsetLink().run()}
        />
      ) : null}
      <ColorMenu
        label={i18n.t("blocks.toolbar.textColor")}
        icon={Palette}
        colors={TEXT_COLORS}
        value={at.color ?? blockColor}
        onPick={
          onColor ??
          ((color) => {
            if (color) run().setColor(color).run();
            else run().unsetColor().run();
          })
        }
      />
      {rich ? (
        <>
          <ColorMenu
            label={i18n.t("blocks.toolbar.highlight")}
            icon={Highlighter}
            colors={HIGHLIGHT_COLORS}
            value={at.highlight}
            onPick={(color) => {
              if (color) run().setHighlight({ color }).run();
              else run().unsetHighlight().run();
            }}
          />
          <ToolbarButton
            label={i18n.t("blocks.toolbar.footnoteInsert")}
            icon={StickyNote}
            onClick={() => void insertFootnote()}
          />
        </>
      ) : null}
      <ActionMenu
        label={i18n.t("blocks.toolbar.more")}
        actions={more.filter((action) => action !== false)}
        keepFocus
      >
        <MoreHorizontal className="h-4 w-4" />
      </ActionMenu>
      <ToolbarDivider />
    </>
  );
}
