// Wstawianie bloku w kanwie: „+" między blokami, w pustym kontenerze i na końcu
// dokumentu. Dymek ma wyszukiwarkę i sześć najczęstszych bloków; pełną listę
// i wzorce ma biblioteka w lewym panelu, więc nie ma drugiej takiej listy tutaj.
//
// Dostępność: wzorzec combobox + listbox (`aria-activedescendant`), strzałki po
// siatce, Home/End, Enter; Escape i klik obok zamykają dymek.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { LayoutGrid, Plus, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { InsertionPoint } from "@/lib/blocks/insertion";
import { BLOCK_SPECS } from "@/lib/blocks/registry";
import type { BlockType } from "@/lib/blocks/types";
import { searchElements } from "@/lib/content-model/elementSearch";
import { cn } from "@/lib/utils";
import { useBlockTreeContext, useBrowseBlocks } from "./BlockEditorContext";
import { useBlockCatalog, type BlockCatalogItem } from "./hooks/useBlockCatalog";

const QUICK_TYPES: readonly BlockType[] = [
  "paragraph",
  "heading",
  "image",
  "list",
  "quote",
  "separator",
];

/** Siatka wyników ma stałe 3 kolumny - strzałki góra/dół skaczą o wiersz. */
const GRID_COLUMNS = 3;

interface Props {
  /** Miejsce wstawienia; `null` = koniec dokumentu. */
  point: InsertionPoint | null;
  variant: "between" | "empty" | "append";
  /** Sąsiaduje z zaznaczonym blokiem: widoczny i dostępny klawiszem Tab. */
  near?: boolean;
}

export function BlockInserter({ point, variant, near = false }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // Po wstawieniu fokus należy do nowego bloku (albo do biblioteki), nie do „+".
  const handedOver = useRef(false);
  const finish = () => {
    handedOver.current = true;
    setOpen(false);
  };
  const label = t("blocks.addBlock");
  const popover = (trigger: React.ReactNode) => (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        aria-label={label}
        collisionPadding={8}
        onClick={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => {
          if (handedOver.current) e.preventDefault();
          handedOver.current = false;
        }}
        className="editor-panel w-80 p-2"
      >
        <BlockPalette point={point} onDone={finish} />
      </PopoverContent>
    </Popover>
  );

  if (variant === "empty") {
    return popover(
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[6px] border border-dashed border-border px-3 text-[13px] text-muted-foreground transition-colors hover:border-brand hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus className="h-4 w-4" />
        {label}
      </button>,
    );
  }
  if (variant === "append") {
    return popover(
      <button
        type="button"
        aria-label={label}
        title={label}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-foreground text-background transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <Plus className="h-4 w-4" />
      </button>,
    );
  }
  return (
    <div
      data-block-inserter
      className={cn(
        // Poza układem, żeby nie rozsuwać bloków: w środku odstępu, przed pierwszym nad nim.
        "group/insert absolute inset-x-0 z-10 flex h-3 items-center justify-center",
        point?.place === "before"
          ? "bottom-full"
          : "top-[calc(100%+var(--block-gap)/2)] -translate-y-1/2",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-3 h-px bg-brand transition-opacity group-hover/insert:opacity-100",
          open ? "opacity-100" : "opacity-0",
        )}
      />
      {popover(
        <button
          type="button"
          aria-label={label}
          title={label}
          tabIndex={near || open ? 0 : -1}
          className={cn(
            "relative z-20 flex h-6 w-6 items-center justify-center rounded-[6px] bg-foreground text-background transition-opacity focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 group-hover/insert:opacity-100",
            near || open ? "opacity-100" : "opacity-0",
          )}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>,
      )}
    </div>
  );
}

function BlockPalette({ point, onDone }: { point: InsertionPoint | null; onDone: () => void }) {
  const { t } = useTranslation();
  const { ops } = useBlockTreeContext();
  const browse = useBrowseBlocks();
  const catalog = useBlockCatalog();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const searching = query.trim() !== "";
  const items = useMemo(
    () =>
      searching
        ? searchElements(catalog, query)
        : QUICK_TYPES.flatMap((type) => catalog.find((item) => item.id === type) ?? []),
    [catalog, query, searching],
  );
  const current = Math.min(index, items.length - 1);
  const currentId = items[current] ? `${listId}-${items[current].id}` : undefined;
  useEffect(() => {
    if (currentId) document.getElementById(currentId)?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  const pick = (item: BlockCatalogItem) => {
    ops.insert(point, [BLOCK_SPECS[item.id].create()], "start");
    onDone();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const item = items[current];
    if (!item) return;
    if (e.key === "Enter") {
      e.preventDefault();
      pick(item);
      return;
    }
    const target = {
      ArrowRight: current + 1,
      ArrowLeft: current - 1,
      ArrowDown: current + GRID_COLUMNS,
      ArrowUp: current - GRID_COLUMNS,
      Home: 0,
      End: items.length - 1,
    }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    setIndex(Math.min(Math.max(target, 0), items.length - 1));
  };

  return (
    <>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="text"
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={currentId}
          aria-label={t("blocks.search")}
          placeholder={t("blocks.search")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={onKeyDown}
          className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={t("blocks.inserter.resultsLabel")}
        className="mt-2 grid max-h-64 grid-cols-3 gap-1.5 overflow-y-auto"
      >
        {items.map((item, i) => (
          <button
            key={item.id}
            id={`${listId}-${item.id}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={i === current}
            title={item.description}
            onClick={() => pick(item)}
            onMouseMove={() => setIndex(i)}
            className={cn(
              "flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-[6px] border p-1.5 text-center",
              i === current ? "border-brand bg-brand/10" : "border-border",
            )}
          >
            <item.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="line-clamp-2 max-w-full text-[12px] leading-tight [overflow-wrap:anywhere]">
              {item.label}
            </span>
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <p role="status" className="px-2 py-4 text-center text-[12px] text-muted-foreground">
          {t("blocks.noResults")}
        </p>
      ) : null}
      {browse ? (
        <button
          type="button"
          onClick={() => {
            onDone();
            browse(point);
          }}
          className="mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-[6px] border border-border text-[13px] font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LayoutGrid className="h-4 w-4" />
          {t("blocks.inserter.browseAll")}
        </button>
      ) : null}
    </>
  );
}
