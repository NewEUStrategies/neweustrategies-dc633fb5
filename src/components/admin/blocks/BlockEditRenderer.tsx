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
import { containerLists } from "@/lib/blocks/nested";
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
import { ParagraphBlock } from "./edit/Paragraph";
import { PreformattedBlock } from "./edit/Preformatted";
import { PullquoteBlock } from "./edit/Pullquote";
import { QuoteBlock } from "./edit/Quote";
import { RetiredBlock } from "./edit/RetiredBlock";
import { SpacerBlock } from "./edit/Spacer";
import { TableBlockEdit } from "./edit/Table";
import type { BlockEditorProps } from "./edit/textEditing";
import { VerseBlock } from "./edit/Verse";

/** Bloki edytowane wprost w kanwie. */
export const INLINE_EDITORS: Partial<Record<BlockType, ComponentType<BlockEditorProps>>> = {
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
  "read-more": RetiredBlock,
  "page-break": RetiredBlock,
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

export function BlockEditRenderer(props: BlockEditorProps) {
  const { type } = props.block;
  // Tylko WŁASNE klucze: typ bloku przychodzi z bazy, a `constructor` czytany
  // przez łańcuch prototypów oddałby funkcję zamiast edytora.
  const Editor = Object.hasOwn(INLINE_EDITORS, type) ? INLINE_EDITORS[type] : undefined;
  if (Editor) {
    // Element bloku stoi w tym samym miejscu co w podglądzie: na tym opierają się odstępy kanwy.
    // `data-block-view`: tekst bloku ma wygląd strony, nie zwartego panelu.
    // Kontener go nie ma - rysuje wiersze kanwy, a te oznaczają się same.
    return (
      <div data-block-view={containerLists(type).length > 0 ? undefined : ""}>
        <Editor {...props} />
      </div>
    );
  }
  if (Object.hasOwn(BLOCK_SPECS, type)) return <BlockCanvasPreview {...props} />;
  return <div className="text-xs text-muted-foreground italic py-2">[{type}]</div>;
}
