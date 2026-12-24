import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { useEffect, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Textarea } from "@/components/ui/textarea";
import { sanitizeMarkdownHtml } from "@/lib/sanitize";
import { markdownToUnsafeHtml } from "@/components/admin/post-editor/lib/markdownPreview";
import "@/lib/i18n-admin-panes-misc";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Heading2,
  Heading3,
  Link as LinkIcon,
  Image as ImageIc,
  Quote,
  Undo,
  Redo,
} from "@/lib/lucide-shim";

import { promptDialog } from "@/lib/appDialogs";
interface Props {
  value: string;
  onChange: (v: string) => void;
  mode: "richtext" | "markdown";
  onPickImage?: () => Promise<string | null>;
}

export function PostEditor({ value, onChange, mode, onPickImage }: Props) {
  if (mode === "markdown") return <MarkdownEditor value={value} onChange={onChange} />;
  return <RichEditor value={value} onChange={onChange} onPickImage={onPickImage} />;
}

function MarkdownEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  // Podpowiedź jest zapisana Markdownem (`*Podgląd...*`), więc idzie przez ten
  // sam parser co treść.
  const source = value || t("adminPanesMisc.postEditor.previewPlaceholder");
  // KOLEJNOŚĆ JEST WARUNKIEM BEZPIECZEŃSTWA: marked przepuszcza surowy HTML i
  // `javascript:` w linkach, więc sanityzacja idzie PO parserze, na gotowym
  // HTML-u, i stoi TU, przy sinku - inaczej `check:dangerous-html` jej nie
  // widzi. Polityka `sanitizeMarkdownHtml` = ta, którą publiczny renderer
  // stosuje do treści wpisów (ContentRenderer, silnik "html"). `useMemo`, bo
  // parser + DOMPurify nie muszą biec przy renderach niezmieniających treści.
  const previewHtml = useMemo(() => sanitizeMarkdownHtml(markdownToUnsafeHtml(source)), [source]);
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={20}
        className="font-mono text-sm"
      />
      {/* `[contain:paint]` TO GRANICA BEZPIECZEŃSTWA, nie kosmetyka. Polityka
          `sanitizeMarkdownHtml` zostawia atrybut `style` (inline style we
          wpisach mają działać po publikacji), a podgląd renderuje teraz surowy
          HTML z Markdownu. Bez izolacji autor może zapisać
          `<div style="position:fixed;inset:0;z-index:2147483647">` z fałszywym
          „Sesja wygasła, zaloguj ponownie" i przykryć cały panel każdemu, kto
          otworzy szkic - `overflow-auto` tego nie trzyma, bo element fixed
          liczy się od viewportu. Paint containment czyni to pudełko blokiem
          zawierającym dla fixed/absolute, przycina rysowanie do jego krawędzi
          i zakłada kontekst warstw, więc z-index nie wydostanie się ponad
          resztę panelu. Inline style wpisu nadal widać - w pudełku.
          ZASIĘG: to zatrzymuje nakładki, które działają BEZ kliknięcia. Nie
          zatrzymuje top layer: polityka zostawia `popover`/`popovertarget`,
          więc po kliknięciu autorskiego `<button popovertarget>` popover
          wychodzi ponad panel mimo containmentu. Ta sama luka jest na
          `/preview/$token` i na stronach publicznych - domknięcie jej (te
          atrybuty do FORBID_ATTR polityki) zmienia publikację, więc to osobna
          zmiana, nie część podglądu. */}
      <div
        className="prose dark:prose-invert max-w-none border border-border rounded-md p-4 bg-muted/20 overflow-auto [contain:paint]"
        dangerouslySetInnerHTML={{ __html: previewHtml }}
      />
    </div>
  );
}

function RichEditor({
  value,
  onChange,
  onPickImage,
}: {
  value: string;
  onChange: (v: string) => void;
  onPickImage?: () => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const editor = useEditor({
    extensions: [StarterKit, Link.configure({ openOnClick: false }), Image],
    content: value,
    immediatelyRender: false,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: {
        class: "prose dark:prose-invert max-w-none min-h-[400px] p-4 focus:outline-none",
      },
    },
  });

  useEffect(() => {
    // Sync EXTERNAL value changes (undo/redo, discard, revision restore) into
    // the editor. The `value !== getHTML()` guard skips editor-originated
    // changes - `value` came from onUpdate, so it already equals getHTML() - so
    // this never fires a cursor-resetting setContent while the user is typing.
    if (editor && !editor.isDestroyed && value !== editor.getHTML())
      editor.commands.setContent(value || "");
  }, [editor, value]);

  if (!editor) return null;

  interface BtnProps {
    onClick: () => void;
    active?: boolean;
    children: ReactNode;
    label: string;
  }
  const Btn = ({ onClick, active, children, label }: BtnProps) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`p-2 rounded-[6px] hover:bg-muted ${active ? "bg-muted text-brand" : ""}`}
    >
      {children}
    </button>
  );

  return (
    <div className="border border-border rounded-md bg-background">
      <div className="flex flex-wrap items-center gap-1 p-2 border-b border-border">
        <Btn
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive("bold")}
          label="Bold"
        >
          <Bold className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive("italic")}
          label="Italic"
        >
          <Italic className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={editor.isActive("heading", { level: 2 })}
          label="H2"
        >
          <Heading2 className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          active={editor.isActive("heading", { level: 3 })}
          label="H3"
        >
          <Heading3 className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive("bulletList")}
          label="UL"
        >
          <List className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive("orderedList")}
          label="OL"
        >
          <ListOrdered className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          active={editor.isActive("blockquote")}
          label="Quote"
        >
          <Quote className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={async () => {
            const url = await promptDialog({
              title: "Link",
              label: "URL",
              placeholder: "https://…",
              confirmLabel: t("adminPanesMisc.postEditor.insert"),
            });
            if (url) editor.chain().focus().setLink({ href: url }).run();
          }}
          active={editor.isActive("link")}
          label="Link"
        >
          <LinkIcon className="w-4 h-4" />
        </Btn>
        <Btn
          onClick={async () => {
            const url = onPickImage
              ? await onPickImage()
              : await promptDialog({
                  title: t("adminPanesMisc.postEditor.imageTitle"),
                  label: t("adminPanesMisc.postEditor.imageUrlLabel"),
                  placeholder: "https://…",
                  confirmLabel: t("adminPanesMisc.postEditor.insert"),
                });
            if (url) editor.chain().focus().setImage({ src: url }).run();
          }}
          label="Image"
        >
          <ImageIc className="w-4 h-4" />
        </Btn>
        <div className="ml-auto flex gap-1">
          <Btn onClick={() => editor.chain().focus().undo().run()} label="Undo">
            <Undo className="w-4 h-4" />
          </Btn>
          <Btn onClick={() => editor.chain().focus().redo().run()} label="Redo">
            <Redo className="w-4 h-4" />
          </Btn>
        </div>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
