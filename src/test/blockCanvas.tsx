// Kanwa bloków ze stanem, jak w edytorze: każdy zapis wraca do niej jako nowa
// treść, więc test widzi skutek kilku działań po kolei.
import { useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/core";
import { act, fireEvent, screen } from "@testing-library/react";
import { BlockCanvas } from "@/components/admin/blocks/BlockCanvas";
import { BlockEditorProvider } from "@/components/admin/blocks/BlockEditorContext";
import type { InsertionPoint } from "@/lib/blocks/insertion";
import { containerLists, readChildBlocks, withChildBlocks } from "@/lib/blocks/nested";
import type { Block, BlockType } from "@/lib/blocks/types";
import { realT } from "./i18nReal";
import { renderWithQueryClient } from "./renderWithQueryClient";

const t = realT("pl");

export const paragraph = (id: string, text = ""): Block => ({
  id,
  type: "paragraph",
  data: { html: text && `<p>${text}</p>` },
});

export const separator = (id: string): Block => ({ id, type: "separator", data: {} });

export const container = (id: string, children: Block[], type: BlockType = "group"): Block =>
  withChildBlocks({ id, type, data: {} }, "children", children);

/**
 * Układ dokumentu w jednym wierszu: `p1 g1[c1 c2] +quote`. Blok dodany w teście
 * ma losowy identyfikator, więc stoi pod nazwą typu.
 */
export const outline = (blocks: readonly Block[]): string =>
  blocks
    .map((block) => {
      const name = block.id.startsWith("b_") ? `+${block.type}` : block.id;
      const lists = containerLists(block.type).map(
        (list) => `[${outline(readChildBlocks(block.data, list))}]`,
      );
      return name + lists.join("");
    })
    .join(" ");

interface CanvasState {
  blocks: Block[];
  activeId: string | null;
  selectedIds: readonly string[];
}

interface CanvasOptions {
  active?: string;
  selected?: string[];
  browse?: (point: InsertionPoint | null) => void;
  /** Kontekst z zewnątrz kanwy (np. rejestr encji). */
  wrap?: (canvas: ReactNode) => ReactNode;
}

export function mountCanvas(
  blocks: Block[],
  { active, selected, browse, wrap = (canvas) => canvas }: CanvasOptions = {},
) {
  let current: CanvasState = {
    blocks,
    activeId: active ?? null,
    selectedIds: selected ?? [],
  };
  const writes: { blocks: Block[]; immediate: boolean }[] = [];
  function Canvas() {
    const [state, setState] = useState(current);
    current = state;
    const set = (patch: Partial<CanvasState>) => setState((now) => ({ ...now, ...patch }));
    return (
      <BlockEditorProvider lang="pl" browse={browse}>
        <BlockCanvas
          doc={{ version: 1, blocks: state.blocks }}
          activeId={state.activeId}
          selectedIds={state.selectedIds}
          onChange={(doc, immediate = false) => {
            writes.push({ blocks: doc.blocks, immediate });
            set({ blocks: doc.blocks });
          }}
          onSelect={(activeId) => set({ activeId })}
          onSelectedIdsChange={(selectedIds) => set({ selectedIds })}
        />
      </BlockEditorProvider>
    );
  }
  renderWithQueryClient(<>{wrap(<Canvas />)}</>);
  return {
    /** Zapisy dokumentu po kolei; `immediate` = osobny krok historii. */
    writes,
    get blocks() {
      return current.blocks;
    },
    get outline() {
      return outline(current.blocks);
    },
    get activeId() {
      return current.activeId;
    },
    get selectedIds() {
      return current.selectedIds;
    },
  };
}

export function blockRow(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[data-block-canvas] [data-block-id="${id}"]`);
  if (!row) throw new Error(`brak bloku ${id} na kanwie`);
  return row;
}

export type TextField = HTMLElement & { editor: Editor };

/** Pole tekstowe bloku (akapit, nagłówek). */
export function textField(id: string): TextField {
  const field = blockRow(id).querySelector<TextField>('[contenteditable="true"]');
  if (!field) throw new Error(`blok ${id} nie ma pola tekstowego`);
  return field;
}

/** Tekst znak po znaku w miejscu karetki. */
export function typeText(id: string, text: string): void {
  const { editor } = textField(id);
  act(() => {
    for (const char of text) editor.view.dispatch(editor.state.tr.insertText(char));
  });
}

/** Przycisk na pasku zaznaczonego bloku. */
export const toolbarButton = (name: string): HTMLElement => {
  const toolbar = screen.getByRole("group", { name: t("blocks.actions.toolbar") });
  const button = Array.from(toolbar.querySelectorAll("button")).find(
    (el) => (el.getAttribute("aria-label") ?? el.textContent) === name,
  );
  if (!button) throw new Error(`brak przycisku „${name}” na pasku bloku`);
  return button;
};

export async function openContextMenu(id: string): Promise<HTMLElement> {
  fireEvent.contextMenu(blockRow(id));
  return screen.findByRole("menu");
}
