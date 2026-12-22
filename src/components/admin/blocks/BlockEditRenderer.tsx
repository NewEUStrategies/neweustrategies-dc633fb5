// Dyspozytor kanwy - jedno miejsce, które mówi, jak blok wygląda w edytorze.
// Używa go każda lista bloków, więc dziecko kontenera ma te same możliwości
// co blok na najwyższym poziomie.
//
// Są dwa rodzaje bloków:
//   - TREŚCIOWE (tu, na mapie): pisze się w nich wprost w kanwie,
//   - POZOSTAŁE: kanwa rysuje je kodem strony publicznej (`BlockCanvasPreview`),
//     a ustawia się je w opcjach po lewej (`options/blockForms.ts`).
//
// Nowy typ bloku = wpis w rejestrze i renderer publiczny, a do tego edytor na
// mapie albo formularz opcji (pilnuje test `blockEditorRegistryParity`).

import type { ComponentType } from "react";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { BlockType } from "@/lib/blocks/types";
import { BlockCanvasPreview } from "./BlockCanvasPreview";
import { CalloutBlock } from "./edit/Callout";
import { CodeBlock } from "./edit/Code";
import { ColumnsBlock } from "./edit/Columns";
import { DetailsBlock } from "./edit/Details";
import { GroupBlock } from "./edit/Group";
import { HeadingBlock } from "./edit/Heading";
import { ListBlockEdit } from "./edit/ListBlock";
import { PageBreakBlock } from "./edit/PageBreak";
import { ParagraphBlock } from "./edit/Paragraph";
import { PreformattedBlock } from "./edit/Preformatted";
import { PullquoteBlock } from "./edit/Pullquote";
import { QuoteBlock } from "./edit/Quote";
import { ReadMoreBlock } from "./edit/ReadMore";
import { SpacerBlock } from "./edit/Spacer";
import { TableBlockEdit } from "./edit/Table";
import type { TextBlockProps } from "./edit/textEditing";
import { VerseBlock } from "./edit/Verse";

/** Wszystko, co edytor bloku dostaje od kanwy; część używają tylko bloki tekstowe. */
export type BlockEditRendererProps = Required<TextBlockProps>;

/** Bloki edytowane wprost w kanwie. */
export const INLINE_EDITORS: Partial<Record<BlockType, ComponentType<BlockEditRendererProps>>> = {
  paragraph: ParagraphBlock,
  heading: HeadingBlock,
  list: ListBlockEdit,
  quote: QuoteBlock,
  code: CodeBlock,
  callout: CalloutBlock,
  table: TableBlockEdit,
  pullquote: PullquoteBlock,
  preformatted: PreformattedBlock,
  verse: VerseBlock,
  details: DetailsBlock,
  "read-more": ReadMoreBlock,
  "page-break": PageBreakBlock,
  spacer: SpacerBlock,
  columns: ColumnsBlock,
  group: GroupBlock,
  row: GroupBlock,
  stack: GroupBlock,
  grid: GroupBlock,
};

/** Czy blok jest w kanwie podglądem - bez pól, więc fokus dostaje sam wiersz. */
export function isPreviewedBlock(type: BlockType): boolean {
  return !Object.hasOwn(INLINE_EDITORS, type);
}

export function BlockEditRenderer(props: BlockEditRendererProps) {
  const { type } = props.block;
  // Tylko WŁASNE klucze: typ bloku przychodzi z bazy, a `constructor` czytany
  // przez łańcuch prototypów oddałby funkcję zamiast edytora.
  const Editor = Object.hasOwn(INLINE_EDITORS, type) ? INLINE_EDITORS[type] : undefined;
  if (Editor) return <Editor {...props} />;
  if (Object.hasOwn(BLOCK_SPECS, type)) return <BlockCanvasPreview {...props} />;
  return <div className="text-xs text-muted-foreground italic py-2">[{type}]</div>;
}
