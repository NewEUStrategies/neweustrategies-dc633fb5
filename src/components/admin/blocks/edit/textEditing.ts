// Pisanie w akapicie i w nagłówku: klawiatura i wklejanie. Jeden kod dla obu -
// wcześniej nagłówek miał własną, uboższą kopię i gubił część wklejonych bloków.
import { getHTMLFromFragment, type Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { parseBlocksFromClipboard } from "@/lib/blocks/clipboard";
import type { SelectionDirection } from "@/lib/blocks/crossSelection";
import type { FocusPlacement } from "@/lib/blocks/focus";
import { filesToImageBlocks } from "@/lib/blocks/imagePaste";
import { newBlockId, type Block } from "@/lib/blocks/types";
import { parseWordInlineHtml } from "@/lib/blocks/wordPaste";
import { foreignBlocks } from "../blockClipboard";

/** Karetka po podmianie bloku; bez niej - koniec ostatniego bloku. */
export interface CaretTarget {
  id: string;
  at: FocusPlacement;
}

/** Wszystko, co edytor bloku dostaje od kanwy; część używają tylko bloki tekstowe. */
export interface BlockEditorProps {
  block: Block;
  isActive: boolean;
  onChange: (next: Block) => void;
  onTransform: (replacement: Block[], caret?: CaretTarget) => void;
  onInsertAfter: (block: Block) => void;
  onDeleteEmpty: () => void;
  /** Backspace na początku niepustego bloku - scalenie z poprzednim (WP). */
  onMergeWithPrevious: () => boolean;
  /** Strzałka w górę/lewo na początku treści - fokus na poprzedni blok. */
  onFocusPrevious: () => boolean;
  /** Strzałka w dół/prawo na końcu treści - fokus na następny blok. */
  onFocusNext: () => boolean;
  /** Ctrl/Cmd+A przy zaznaczonej całej treści bloku - eskalacja do dokumentu. */
  onSelectAllBlocks: () => void;
  /** Shift+strzałka na krawędzi treści - zaznaczenie w poprzek bloków (WP). */
  onExtendBlockSelection: (dir: SelectionDirection) => boolean;
}

export interface TextBlock {
  /** Aktualne propsy: edytor TipTap zapamiętuje funkcje z pierwszego renderu. */
  props: BlockEditorProps;
  /** Ten sam blok z inną treścią. */
  withHtml: (block: Block, html: string) => Block;
}

const BLANK = /^\s*(<p[^>]*>(\s|&nbsp;|<br\s*\/?>)*<\/p>)*\s*$/i;

/** Treść przed zaznaczeniem i za nim, jako HTML; pusta = nic tam nie ma. */
function aroundSelection(editor: Editor): { head: string; tail: string } {
  const { doc, schema, selection } = editor.state;
  const html = (from: number, to: number) => {
    const part = getHTMLFromFragment(doc.slice(from, to).content, schema);
    return BLANK.test(part) ? "" : part;
  };
  return { head: html(0, selection.from), tail: html(selection.to, doc.content.size) };
}

const paragraph = (html: string): Block => ({
  id: newBlockId(),
  type: "paragraph",
  data: { html },
});

/**
 * Bloki w miejscu karetki: zastępują zaznaczenie, a reszta tekstu idzie za nimi.
 * Bieżący blok trzyma początek tekstu, a gdy wszystko jest za karetką - całość:
 * nagłówek, przed którym coś wklejono, nie może stać się akapitem.
 */
function insertAtCaret(editor: Editor, { props, withHtml }: TextBlock, blocks: Block[]): void {
  const last = blocks[blocks.length - 1];
  if (!last) return;
  const { head, tail } = aroundSelection(editor);
  const { block, onTransform } = props;
  const before = head ? [withHtml(block, head)] : [];
  const after = head ? paragraph(tail) : withHtml(block, tail);
  onTransform([...before, ...blocks, ...(tail ? [after] : [])], { id: last.id, at: "end" });
}

/**
 * Wklejanie, od źródła najbogatszego: bloki tego edytora i WordPressa, pliki
 * graficzne, na końcu dokumenty (Word, Google Docs) i zwykły tekst. Jeden
 * akapit wkleja się w tekst, kilka - jako osobne bloki.
 */
export function pasteIntoText(editor: Editor, event: ClipboardEvent, text: TextBlock): boolean {
  const data = event.clipboardData;
  if (!data) return false;
  const html = data.getData("text/html");
  const plain = data.getData("text/plain");

  const own = parseBlocksFromClipboard(html, plain);
  if (own?.length) {
    event.preventDefault();
    insertAtCaret(editor, text, own);
    return true;
  }

  const images = Array.from(data.files).filter((file) => file.type.startsWith("image/"));
  if (images.length > 0) {
    event.preventDefault();
    void filesToImageBlocks(images).then((blocks) => insertAtCaret(editor, text, blocks));
    return true;
  }

  const blocks = foreignBlocks(html, plain);
  const [only] = blocks;
  if (blocks.length > 1 || (only && only.type !== "paragraph")) {
    event.preventDefault();
    insertAtCaret(editor, text, blocks);
    return true;
  }
  if (!html) return false;
  const inline = only ? String(only.data.html ?? "") : parseWordInlineHtml(html);
  if (!inline) return false;
  event.preventDefault();
  editor.commands.insertContent(inline);
  return true;
}

export function onTextKeyDown(
  editor: Editor,
  view: EditorView,
  event: KeyboardEvent,
  { props, withHtml }: TextBlock,
): boolean {
  const { state } = editor;
  const { selection } = state;
  const { key, shiftKey } = event;
  const command = event.metaKey || event.ctrlKey;
  const atStart = selection.from <= 1;
  const atEnd = selection.to >= state.doc.content.size - 1;
  const done = (handled: boolean) => {
    if (handled) event.preventDefault();
    return handled;
  };

  // Pierwsze Ctrl+A zaznacza treść bloku, drugie - wszystkie bloki (jak Word).
  if (command && key.toLowerCase() === "a") {
    if (!atStart || !atEnd) return false;
    editor.commands.blur();
    props.onSelectAllBlocks();
    return done(true);
  }

  // Strzałka na krawędzi treści prowadzi do sąsiedniego bloku, a z Shift
  // zamienia zaznaczenie tekstu w zaznaczenie bloków. `endOfTextblock` zna
  // prawdziwe wiersze na ekranie (zawijanie), a indeks dziecka pilnuje, żeby
  // karetka nie wyszła z bloku ze środka kilku akapitów.
  if (key.startsWith("Arrow") && !command && !event.altKey && (shiftKey || selection.empty)) {
    const inFirst = selection.$from.index(0) === 0;
    const inLast = selection.$to.index(0) === state.doc.childCount - 1;
    const back =
      (key === "ArrowUp" && inFirst && view.endOfTextblock("up")) ||
      (key === "ArrowLeft" && atStart);
    const forward =
      (key === "ArrowDown" && inLast && view.endOfTextblock("down")) ||
      (key === "ArrowRight" && atEnd);
    if (shiftKey) {
      const extend = props.onExtendBlockSelection;
      return done((back && extend(-1)) || (forward && extend(1)));
    }
    return done((back && props.onFocusPrevious()) || (forward && props.onFocusNext()));
  }

  // Enter dzieli blok: tekst za karetką przechodzi do nowego akapitu, a przed
  // całym tekstem powstaje pusty wiersz NAD blokiem. W liście zapisanej
  // w akapicie (dawna treść) dzieli jej pozycję.
  if (key === "Enter" && !shiftKey) {
    if (editor.isActive("listItem")) return false;
    const { block } = props;
    const { head, tail } = aroundSelection(editor);
    if (!tail) {
      if (!selection.empty) editor.commands.deleteSelection();
      props.onInsertAfter(paragraph(""));
      return done(true);
    }
    const next = head ? paragraph(tail) : withHtml(block, tail);
    props.onTransform([head ? withHtml(block, head) : paragraph(""), next], {
      id: next.id,
      at: "start",
    });
    return done(true);
  }

  if (key === "Backspace" && !shiftKey && !command) {
    if (editor.isEmpty) {
      props.onDeleteEmpty();
      return done(true);
    }
    if (selection.empty && atStart) return done(props.onMergeWithPrevious());
  }
  return false;
}

/** Treść z zewnątrz (cofnięcie, zmiana w opcjach); karetka zostaje w miejscu. */
export function syncContent(editor: Editor, html: string): void {
  const { from, to } = editor.state.selection;
  editor.commands.setContent(html, { emitUpdate: false });
  const end = editor.state.doc.content.size;
  editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
}

/**
 * Cofaniem zajmuje się historia bloków. Osobna historia TipTapa cofała inaczej
 * niż przycisk nad kanwą, a po zmianie języka wstawiała polski tekst do wersji
 * angielskiej.
 */
export const NO_OWN_HISTORY = { undoRedo: false } as const;
