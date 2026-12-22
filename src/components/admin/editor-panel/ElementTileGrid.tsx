// Siatka kafelków jednej kategorii. Cała siatka to JEDEN przystanek klawisza
// Tab (wzorzec „toolbar" z WAI-ARIA APG): przy setce elementów biblioteki
// redaktor pracujący z klawiatury dochodziłby do „Struktury" po stu Tabach.
import { useRef, useState } from "react";
import { ElementTile } from "./ElementTile";
import type { LibraryElement } from "./types";

interface Props {
  label: string;
  elements: readonly LibraryElement[];
  actionLabel: (element: LibraryElement) => string;
  onPick: (element: LibraryElement) => void;
  onDragStart?: (element: LibraryElement, data: DataTransfer) => void;
}

/** Liczba kolumn wyświetlonej siatki (zależy od szerokości panelu). */
function columnCount(tiles: readonly HTMLElement[]): number {
  const firstRow = tiles[0]?.offsetTop;
  const next = tiles.findIndex((tile) => tile.offsetTop !== firstRow);
  return next < 0 ? tiles.length : next;
}

export function ElementTileGrid({ label, elements, actionLabel, onPick, onDragStart }: Props) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(0);
  const tabStop = Math.min(focused, elements.length - 1);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const tiles = Array.from(
      gridRef.current?.querySelectorAll<HTMLElement>("[data-element-tile]") ?? [],
    );
    const current = tiles.indexOf(document.activeElement as HTMLElement);
    if (current < 0) return;
    const target = {
      ArrowRight: current + 1,
      ArrowLeft: current - 1,
      ArrowDown: current + columnCount(tiles),
      ArrowUp: current - columnCount(tiles),
      Home: 0,
      End: tiles.length - 1,
    }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    tiles[target]?.focus();
  };

  return (
    <div
      ref={gridRef}
      role="toolbar"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="grid grid-cols-[repeat(auto-fill,minmax(8.25rem,1fr))] gap-1.5"
    >
      {elements.map((element, index) => (
        <ElementTile
          key={element.id}
          label={element.label}
          icon={element.icon}
          actionLabel={actionLabel(element)}
          description={element.description}
          tabIndex={index === tabStop ? 0 : -1}
          onFocus={() => setFocused(index)}
          onPick={() => onPick(element)}
          onDragStart={onDragStart ? (data) => onDragStart(element, data) : undefined}
        />
      ))}
    </div>
  );
}
