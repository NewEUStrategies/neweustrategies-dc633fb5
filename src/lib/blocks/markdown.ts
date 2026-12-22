// Skróty znane z WordPressa: znacznik wpisany na początku akapitu zamienia go
// w inny blok, a reszta akapitu zostaje jego treścią. Czysty moduł, bez DOM.
import { BLOCK_SPECS } from "./registry";
import { transformBlock } from "./transforms";
import type { Block, BlockType, Json } from "./types";
import { newBlockId } from "./types";

export interface MarkdownShortcut {
  type: BlockType;
  data?: Record<string, Json>;
}

const MARKERS: readonly [RegExp, (match: RegExpExecArray) => MarkdownShortcut][] = [
  // H1 to tytuł wpisu, a nagłówki bloków sięgają H5.
  [
    /^(#{1,6})\s$/,
    (match) => ({
      type: "heading",
      data: { level: Math.min(5, Math.max(2, match[1].length)) },
    }),
  ],
  [/^>\s$/, () => ({ type: "quote" })],
  [/^[-*]\s$/, () => ({ type: "list" })],
  [/^1[.)]\s$/, () => ({ type: "list", data: { ordered: true } })],
  [/^-{3}$/, () => ({ type: "separator" })],
  [/^`{3}$/, () => ({ type: "code" })],
];

/** Skrót z tekstu między początkiem akapitu a karetką. */
export function markdownShortcut(before: string): MarkdownShortcut | null {
  const text = before.replace(/\u00A0/g, " ");
  for (const [pattern, shortcut] of MARKERS) {
    const match = pattern.exec(text);
    if (match) return shortcut(match);
  }
  return null;
}

/** Bloki w miejsce akapitu; `html` = jego treść bez znacznika. */
export function applyMarkdownShortcut(
  paragraph: Block,
  { type, data }: MarkdownShortcut,
  html: string,
): Block[] {
  // Linia nie ma treści - pisanie toczy się dalej w akapicie pod nią.
  if (type === "separator") {
    return [
      BLOCK_SPECS.separator.create(),
      { id: newBlockId(), type: "paragraph", data: { html } },
    ];
  }
  const [first, ...rest] = transformBlock({ ...paragraph, data: { html } }, type) ?? [];
  if (!first) return [paragraph];
  return [{ ...first, data: { ...first.data, ...data } }, ...rest];
}
