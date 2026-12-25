// Molecule: lekki WYSIWYG dla pól `i18nHtml` w builderze.
// Odpowiada zachowaniu edytora tekstu w Elementorze - toolbar (B/I/U, H2/H3,
// listy punktowane i numerowane, cytat, link) operujący na contentEditable.
// Wartością pola pozostaje HTML string - żadnej zmiany w schemacie/renderze.
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { looksLikeRichPaste, parseWordInlineHtml } from "@/lib/blocks/wordPaste";

import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Quote,
  Link as LinkIcon,
  Link2Off,
  Heading2,
  Heading3,
  Eraser,
  Undo2,
  Redo2,
} from "lucide-react";
import { normalizeBuilderRichHtmlDom } from "@/lib/builder/normalizeRichHtmlDom";
import { sanitizeMarkdownHtml } from "@/lib/sanitize";
import { editFieldLink } from "@/lib/builder/editFieldLink";
import "@/lib/i18n-builder";

interface Props {
  value: string;
  onChange: (html: string) => void;
  rows?: number;
  ariaLabel?: string;
}

interface ToolbarBtn {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  run: () => void;
}

function exec(cmd: string, arg?: string) {
  // execCommand jest deprecated formalnie, ale to nadal jedyne API działające
  // spójnie w contentEditable we wszystkich silnikach - jak w Elementorze/TinyMCE.
  document.execCommand(cmd, false, arg);
}

export function RichHtmlField({ value, onChange, rows = 4, ariaLabel }: Props) {
  const { t } = useTranslation();
  const rf = (k: string) => t(`builder.richHtmlField.${k}`);
  const ref = useRef<HTMLDivElement>(null);

  // Zsynchronizuj DOM tylko wtedy, gdy wartość przyszła z zewnątrz (np. zmiana
  // języka / undo storu), inaczej gubimy pozycję karetki przy każdym wpisie.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement === el) return;
    // Wartość pochodzi z zapisanej treści (inny redaktor, import, API), więc
    // przed wstawieniem do DOM-u przechodzi sanityzację (polityka dopuszczająca
    // `style`, żeby dawna treść z rozmiarem czcionki nie zmieniła się przy samym
    // otwarciu; strona i tak go nie pokazuje, więc pole już go nie oferuje) -
    // inaczej `<img onerror>` wykonałby się w sesji otwierającego pole.
    const normalized = normalizeBuilderRichHtmlDom(sanitizeMarkdownHtml(value ?? ""));
    if (normalized !== el.innerHTML) el.innerHTML = normalized;
  }, [value]);

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const safe = sanitizeMarkdownHtml(el.innerHTML);
    const html = normalizeBuilderRichHtmlDom(safe);
    // Treść niedozwolona znika z pola od razu, a poprawiona budowa listy dopiero
    // po wyjściu z niego: podmiana `innerHTML` w trakcie pisania kasowała punkt
    // dodany Enterem i przenosiła karetkę na początek. Przejście do innego okna
    // nie jest wyjściem - pole zostaje wtedy elementem aktywnym.
    const shown = document.activeElement === el ? safe : html;
    if (shown !== el.innerHTML) el.innerHTML = shown;
    onChange(html);
  };

  const wrap = (fn: () => void) => () => {
    ref.current?.focus();
    fn();
    // execCommand nie zawsze triggeruje input - domykamy synchronizację.
    setTimeout(emit, 0);
  };

  const editLink = async () => {
    if (ref.current && (await editFieldLink(ref.current, t))) emit();
  };

  const buttons: ReadonlyArray<ToolbarBtn | "sep"> = [
    { icon: Bold, title: rf("bold"), run: () => exec("bold") },
    { icon: Italic, title: rf("italic"), run: () => exec("italic") },
    { icon: Underline, title: rf("underline"), run: () => exec("underline") },
    "sep",
    { icon: Heading2, title: rf("heading2"), run: () => exec("formatBlock", "H2") },
    { icon: Heading3, title: rf("heading3"), run: () => exec("formatBlock", "H3") },
    { icon: Quote, title: rf("quote"), run: () => exec("formatBlock", "BLOCKQUOTE") },
    "sep",
    { icon: List, title: rf("bulletList"), run: () => exec("insertUnorderedList") },
    { icon: ListOrdered, title: rf("orderedList"), run: () => exec("insertOrderedList") },
    "sep",
    { icon: LinkIcon, title: rf("link"), run: () => void editLink() },
    { icon: Link2Off, title: rf("unlink"), run: () => exec("unlink") },
    "sep",
    { icon: Eraser, title: rf("clearFormat"), run: () => exec("removeFormat") },
    "sep",
    { icon: Undo2, title: rf("undo"), run: () => exec("undo") },
    { icon: Redo2, title: rf("redo"), run: () => exec("redo") },
  ];

  const minHeight = Math.max(rows, 3) * 20 + 16;

  return (
    <div className="rounded-md border border-border bg-background">
      <div
        className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 px-1 py-1"
        role="toolbar"
        aria-label={t("builder.editable.toolbar")}
      >
        {buttons.map((b, i) =>
          b === "sep" ? (
            <span key={i} className="mx-0.5 h-4 w-px bg-border" aria-hidden />
          ) : (
            <button
              key={i}
              type="button"
              title={b.title}
              aria-label={b.title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={wrap(b.run)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-muted-foreground transition hover:bg-accent hover:text-foreground"
            >
              <b.icon className="h-3.5 w-3.5" />
            </button>
          ),
        )}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          // Zachowujemy strukturę inline i przypisy dolne z Worda/Google Docs,
          // odrzucając style i klasy edytora źródłowego.
          e.preventDefault();
          const rich = e.clipboardData.getData("text/html");
          if (looksLikeRichPaste(rich)) {
            const safe = parseWordInlineHtml(rich);
            if (safe) {
              exec("insertHTML", safe);
              return;
            }
          }
          const text = e.clipboardData.getData("text/plain");
          exec("insertText", text);
        }}
        className="cms-richhtml-field cms-elementor-richtext prose prose-sm dark:prose-invert max-w-none px-2 py-2 text-xs leading-relaxed focus:outline-none [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-2 [&_blockquote]:italic [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:text-xs [&_h3]:font-semibold [&_a]:text-brand [&_a]:underline"
        style={{ minHeight }}
      />
    </div>
  );
}
