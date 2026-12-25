// Wiersz bloku w kanwie: zaznaczenie, uchwyt przeciągania, pasek działań i menu
// prawego przycisku. Sam wygląd i gesty - co robi działanie, wie wołający.
import { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { EyeOff, GripVertical } from "lucide-react";
import type { PanelIcon } from "@/components/admin/editor-panel/types";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { isEditableTarget } from "@/lib/blocks/selectionDom";
import { cn } from "@/lib/utils";
import { BlockContextMenu } from "./BlockContextMenu";
import type { BlockMenu } from "./blockMenu";
import { BlockToolbar } from "./BlockToolbar";
import { BlockToolbarSlotProvider } from "./BlockToolbarSlot";

interface Props {
  id: string;
  /** Nazwa bloku w języku panelu. */
  label: string;
  icon?: PanelIcon;
  active: boolean;
  /** Blok objęty zaznaczeniem wielu bloków. */
  selected?: boolean;
  /** Blok w kontenerze - mniejsze marginesy na uchwyt. */
  nested?: boolean;
  /** Blok ukryty na stronie: przygaszony, z oznaczeniem. */
  hidden?: boolean;
  /** Blok bez pola tekstowego: Tab wchodzi na niego samego. */
  focusable?: boolean;
  menu: BlockMenu;
  /** Klik w blok; zdarzenie niesie Shift i Ctrl/Cmd (zaznaczanie wielu). */
  onSelect: (e?: MouseEvent) => void;
  /** Klawisz wciśnięty, gdy fokus jest na samym bloku, nie w jego treści. */
  onKeyDown?: (e: KeyboardEvent) => void;
  children: ReactNode;
}

export function SortableBlockItem({
  id,
  label,
  icon,
  active,
  selected = false,
  nested = false,
  hidden = false,
  focusable = false,
  menu,
  onSelect,
  onKeyDown,
  children,
}: Props) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState("");
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  const dragLabel = t("blocks.actions.dragNamed", { name: label });

  return (
    <ContextMenu
      onOpenChange={(open) => {
        const rect = open ? rowRef.current?.getBoundingClientRect() : null;
        if (rect) setSize(`${Math.round(rect.width)}×${Math.round(rect.height)} px`);
      }}
    >
      <ContextMenuTrigger asChild>
        <div
          ref={(node) => {
            setNodeRef(node);
            rowRef.current = node;
          }}
          style={{ transform: CSS.Translate.toString(transform), transition }}
          role="group"
          aria-label={selected ? t("blocks.selection.row", { name: label }) : label}
          tabIndex={focusable ? 0 : -1}
          data-block-id={id}
          data-active={active || undefined}
          data-block-selected={selected || undefined}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(e);
          }}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget) onKeyDown?.(e);
          }}
          onContextMenu={(e) => {
            // Kontener nie otwiera swojego menu pod menu bloku, który jest w nim.
            e.stopPropagation();
            onSelect();
          }}
          className={cn(
            // Bez odstępów w pionie: marginesy bloków zlewają się przez wiersz jak na stronie,
            // a ramkę i pole kliknięcia nad i pod blokiem daje `::before` (`admin-styles.css`).
            "block-row group/row relative scroll-mt-24",
            nested ? "pl-6 pr-1" : "pl-8 pr-3",
            isDragging && "opacity-45",
          )}
        >
          <button
            type="button"
            {...attributes}
            {...listeners}
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            title={dragLabel}
            aria-label={dragLabel}
            className={cn(
              "absolute top-1/2 flex h-7 w-5 -translate-y-1/2 cursor-grab items-center justify-center rounded-[6px] text-muted-foreground opacity-0 transition-opacity hover:bg-muted active:cursor-grabbing",
              "focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/row:opacity-100 pointer-coarse:opacity-60",
              nested ? "left-0" : "left-1.5",
              active && "opacity-100",
            )}
          >
            <GripVertical className="h-4 w-4" />
          </button>
          {active ? <BlockToolbar icon={icon} menu={menu} slotRef={setToolbarSlot} /> : null}
          {hidden ? (
            <span className="absolute right-1 top-1 z-10 inline-flex items-center gap-1 rounded-[6px] bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              <EyeOff className="h-3 w-3" />
              {t("blocks.selection.hidden")}
            </span>
          ) : null}
          <div
            className={cn("relative", hidden && "opacity-40")}
            // W polu tekstowym prawy przycisk zostaje przeglądarce: tam są
            // podpowiedzi pisowni.
            onContextMenu={(e) => {
              if (isEditableTarget(e.target)) e.stopPropagation();
            }}
          >
            <BlockToolbarSlotProvider value={toolbarSlot}>{children}</BlockToolbarSlotProvider>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-64">
        <BlockContextMenu label={label} size={size} menu={menu} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
