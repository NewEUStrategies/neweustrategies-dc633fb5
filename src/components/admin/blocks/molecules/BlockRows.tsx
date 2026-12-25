// Lista bloków - ta sama w dokumencie i w kontenerze na dowolnej głębokości:
// te same skróty, pasek, menu, wstawianie i przeciąganie.
import { memo, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import "@/lib/i18n-block-forms";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { blockSpacing } from "@/components/blocks/renderer/data";
import { isTextEntryBlockType } from "@/lib/blocks/focus";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import { newBlockId, type Block } from "@/lib/blocks/types";
import { getBlockVariants } from "@/lib/blocks/variants";
import { BlockEditRenderer, isPreviewedBlock } from "../BlockEditRenderer";
import { useActiveBlockId, useBlockTreeContext } from "../BlockEditorContext";
import { BlockInserter } from "../BlockInserter";
import { useSortableA11y } from "../hooks/useSortableA11y";
import { SortableBlockItem } from "./SortableBlockItem";

const NONE: ReadonlySet<string> = new Set();

/** Przestawianie w obrębie jednej listy. `flow` = bloki stoją też obok siebie. */
export function SortableBlocks({
  blocks,
  flow = false,
  children,
}: {
  blocks: readonly Block[];
  flow?: boolean;
  children: ReactNode;
}) {
  const { ops } = useBlockTreeContext();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={useSortableA11y(blocks)}
      onDragEnd={({ active, over }) => {
        if (over) ops.reorder(String(active.id), String(over.id));
      }}
    >
      <SortableContext
        items={blocks.map((block) => block.id)}
        strategy={flow ? rectSortingStrategy : verticalListSortingStrategy}
      >
        {children}
      </SortableContext>
    </DndContext>
  );
}

interface RowsProps {
  blocks: readonly Block[];
  selectedIds?: ReadonlySet<string>;
  nested?: boolean;
}

export function BlockRows({ blocks, selectedIds = NONE, nested = false }: RowsProps) {
  const activeId = useActiveBlockId();
  const first = blocks[0];
  return (
    <>
      {first ? (
        <BlockInserter
          variant="between"
          point={{ place: "before", id: first.id }}
          near={first.id === activeId}
        />
      ) : null}
      {blocks.map((block, index) => (
        <BlockRow
          key={block.id}
          block={block}
          first={index === 0}
          last={index === blocks.length - 1}
          active={block.id === activeId}
          selected={selectedIds.has(block.id)}
          nested={nested}
          nextTop={blocks[index + 1]?.style?.marginTop}
        />
      ))}
    </>
  );
}

interface RowProps {
  block: Block;
  /** Położenie na liście rozstrzyga o dostępności działań - stąd w propsach. */
  first: boolean;
  last: boolean;
  active: boolean;
  selected: boolean;
  nested: boolean;
  /** Odstęp z góry wpisany w następnym bloku - ten oddaje mu swój margines. */
  nextTop?: number;
}

/** Odstęp pod blokiem, gdy wpisano go w opcjach (`blockSpacing`): „+" staje w jego środku. */
function gapBelow({ style }: Block, nextTop?: number): CSSProperties | undefined {
  const set = [style?.marginBottom, nextTop].filter((value) => value != null);
  return set.length ? ({ "--block-gap": `${Math.max(...set)}px` } as CSSProperties) : undefined;
}

const BlockRow = memo(function BlockRow({ block, active, selected, nested, nextTop }: RowProps) {
  const { t } = useTranslation();
  const { ops, transforms, actions, onRowSelect, onSelectAll, onExtendSelection } =
    useBlockTreeContext();
  const { id, type } = block;
  const spec = BLOCK_SPECS[type];
  // Typ spoza rejestru zostaje surową nazwą, po której redaktor zgłosi problem.
  const label = spec ? t(`blocks.types.${type}`) : type;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case "Enter":
      case " ":
        if (!active) onRowSelect(id);
        else if (e.key === "Enter") {
          ops.insert({ place: "after", id }, [
            { id: newBlockId(), type: "paragraph", data: { html: "" } },
          ]);
        }
        break;
      case "Delete":
      case "Backspace":
        // Akapit z fokusem na marginesie ma treść, której nikt nie kazał usuwać.
        if (!active || isTextEntryBlockType(type)) return;
        ops.remove(id);
        break;
      case "ArrowUp":
      case "ArrowDown":
        if (!active || !ops.focusNeighbor(id, e.key === "ArrowUp" ? -1 : 1)) return;
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const spacing = blockSpacing(block, nextTop != null);
  return (
    <div
      data-block-type={type}
      {...spacing}
      style={{ ...spacing?.style, ...gapBelow(block, nextTop) }}
      className="relative"
    >
      <SortableBlockItem
        id={id}
        label={label}
        icon={spec?.icon}
        active={active}
        selected={selected}
        nested={nested}
        hidden={block.style?.hidden}
        focusable={isPreviewedBlock(type)}
        menu={{
          actions: () => actions(id),
          transforms: transforms.options(block),
          onTransform: (next) => transforms.apply(block, next),
          variants: (getBlockVariants(type) ?? []).map((variant) => ({
            ...variant,
            label: t(variant.label),
          })),
          variant: typeof block.data?.variant === "string" ? block.data.variant : undefined,
          onVariantChange: (variant) =>
            ops.replace(id, { ...block, data: { ...block.data, variant } }, true),
        }}
        onSelect={(e) => onRowSelect(id, e)}
        onKeyDown={onKeyDown}
      >
        <BlockEditRenderer
          block={block}
          isActive={active}
          onChange={(next) => ops.replace(id, next)}
          onTransform={(replacement, caret) => ops.replaceWith(id, replacement, caret)}
          onInsertAfter={(next) => ops.insert({ place: "after", id }, [next], "start")}
          onDeleteEmpty={() => ops.deleteEmpty(id)}
          onMergeWithPrevious={() => ops.mergeWithPrevious(id)}
          onFocusPrevious={() => ops.focusNeighbor(id, -1)}
          onFocusNext={() => ops.focusNeighbor(id, 1)}
          onSelectAllBlocks={onSelectAll}
          onExtendBlockSelection={(dir) => onExtendSelection(id, dir)}
        />
      </SortableBlockItem>
      <BlockInserter variant="between" point={{ place: "after", id }} near={active} />
    </div>
  );
});
