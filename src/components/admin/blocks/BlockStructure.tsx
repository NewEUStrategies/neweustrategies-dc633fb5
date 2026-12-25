// Struktura dokumentu bloków, także wewnątrz kontenerów. Klik zaznacza blok
// i pokazuje go na kanwie, „oko" ukrywa go na stronie, a uchwyt przestawia bloki
// najwyższego poziomu. Shift i Ctrl/Cmd zaznaczają wiele bloków - jak na kanwie.
import { useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { StructureRow, StructureTree, useTreeExpansion } from "@/components/admin/editor-panel";
import { childBlocks } from "@/lib/blocks/nested";
import { blockRange, toggleInSelection } from "@/lib/blocks/selection";
import { blockPath } from "@/lib/blocks/tree";
import type { Block } from "@/lib/blocks/types";
import { useBlockEditorLang } from "./BlockEditorContext";
import type { BlockTreeOps } from "./hooks/useBlockTree";
import { useBlockText } from "./hooks/useBlockText";

interface Props {
  blocks: readonly Block[];
  activeId: string | null;
  /** Zaznaczenie wielu bloków najwyższego poziomu - wspólne z kanwą. */
  selectedIds: readonly string[];
  onSelect: (id: string | null) => void;
  onSelectMany: (ids: readonly string[]) => void;
  ops: Pick<BlockTreeOps, "remove" | "reorder" | "toggleHidden">;
}

interface Row {
  block: Block;
  /** Blok najwyższego poziomu, w którym leży wiersz. */
  rootId: string;
  level: number;
  /** `undefined` = nie ma czego rozwijać. */
  expanded: boolean | undefined;
}

export function BlockStructure({
  blocks,
  activeId,
  selectedIds,
  onSelect,
  onSelectMany,
  ops,
}: Props) {
  const { t } = useTranslation();
  const describe = useBlockText(useBlockEditorLang());
  const path = blockPath(blocks, activeId);
  const { isOpen, toggle } = useTreeExpansion(path.slice(0, -1).map((block) => block.id));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  // KOTWICA ZAKRESU jest pamiętana, a nie odtwarzana z `selectedIds[0]`: po
  // zakresie zaznaczonym W GÓRĘ pierwszy na liście jest koniec gestu. Zmiana
  // zaznaczenia na kanwie unieważnia kotwicę, która z niego wypadła.
  const anchorRef = useRef<string | null>(null);

  if (blocks.length === 0) {
    return <p className="p-3 text-[12px] text-muted-foreground">{t("blocks.listView.empty")}</p>;
  }

  const rowsOf = (block: Block, rootId: string, level: number): Row[] => {
    const children = childBlocks(block);
    const expanded = children.length > 0 ? isOpen(block.id) : undefined;
    return [
      { block, rootId, level, expanded },
      ...(expanded ? children.flatMap((child) => rowsOf(child, rootId, level + 1)) : []),
    ];
  };
  const branches = blocks.map((block) => rowsOf(block, block.id, 1));
  const rows = branches.flat();
  const isSelected = ({ block }: Row) => block.id === activeId || selectedIds.includes(block.id);
  const tabStop = rows.find(isSelected) ?? rows[0];

  const pick = ({ block, rootId }: Row, e: MouseEvent) => {
    const roots = blocks.map(({ id }) => id);
    const activeRoot = path[0]?.id;
    const remembered = anchorRef.current;
    const anchor =
      selectedIds.length === 0
        ? activeRoot
        : remembered && selectedIds.includes(remembered)
          ? remembered
          : selectedIds[0];
    if (e.shiftKey && anchor) {
      anchorRef.current = anchor;
      onSelectMany(blockRange(roots, anchor, rootId));
      return;
    }
    anchorRef.current = rootId;
    if (e.metaKey || e.ctrlKey) {
      const chosen = selectedIds.length > 0 || !activeRoot ? selectedIds : [activeRoot];
      onSelectMany(toggleInSelection(roots, chosen, rootId));
      return;
    }
    onSelect(block.id);
  };

  // Usunięcie wielu bloków obsługuje kanwa (ten sam klawisz co przy zaznaczeniu
  // na stronie); jeden blok znika tutaj, a zaznaczenie przechodzi na sąsiada.
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.key !== "Delete" && e.key !== "Backspace") || selectedIds.length > 0) return;
    const at = rows.findIndex(({ block }) => block.id === activeId);
    if (at < 0) return;
    e.preventDefault();
    const neighbor =
      rows.slice(at + 1).find(({ level }) => level <= rows[at].level) ?? rows[at - 1];
    ops.remove(rows[at].block.id);
    onSelect(neighbor?.block.id ?? null);
  };

  const renderRow = (row: Row, handle?: ReactNode) => {
    const { block, level, expanded } = row;
    const { label, icon, excerpt } = describe(block);
    return (
      <StructureRow
        key={block.id}
        id={block.id}
        level={level}
        icon={icon}
        label={label}
        excerpt={excerpt}
        selected={isSelected(row)}
        focusable={row === tabStop}
        expanded={expanded}
        onToggle={() => toggle(block.id)}
        onSelect={(e) => pick(row, e)}
        hidden={!!block.style?.hidden}
        onToggleHidden={() => ops.toggleHidden(block.id)}
        handle={handle}
      />
    );
  };

  return (
    <div onKeyDown={onKeyDown}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over) ops.reorder(String(active.id), String(over.id));
        }}
      >
        <SortableContext items={blocks.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
          <StructureTree label={t("editorPanel.structure.title")} multiple>
            {branches.map(([root, ...nested]) => (
              <Branch key={root.rootId} id={root.rootId}>
                {(handle) => (
                  <>
                    {renderRow(root, handle)}
                    {nested.map((row) => renderRow(row))}
                  </>
                )}
              </Branch>
            ))}
          </StructureTree>
        </SortableContext>
      </DndContext>
      <p className="px-3 pb-3 text-[11px] leading-snug text-muted-foreground">
        {t("blocks.selection.hint")}
      </p>
    </div>
  );
}

/** Blok najwyższego poziomu z całą zawartością: przeciągany w jednym kawałku. */
function Branch({ id, children }: { id: string; children: (handle: ReactNode) => ReactNode }) {
  const { t } = useTranslation();
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      role="none"
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "opacity-45" : undefined}
    >
      {children(
        // Tylko dla wskaźnika: z klawiatury przestawia Alt+strzałka i przyciski
        // w opcjach, więc uchwyt nie jest kolejnym przystankiem w wierszu.
        <span
          aria-hidden
          {...listeners}
          title={t("blocks.actions.drag")}
          onClick={(e) => e.stopPropagation()}
          className="flex h-6 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground opacity-0 hover:text-foreground active:cursor-grabbing group-hover:opacity-100 pointer-coarse:opacity-100"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </span>,
      )}
    </div>
  );
}
