// Drzewo „Struktura" - ten sam widok warstw dokumentu w obu edytorach.
//
// Wzorzec WAI-ARIA „Tree View": jedno miejsce w kolejności Tab, a po drzewie
// chodzą strzałki (góra/dół - wiersze, prawo/lewo - rozwijanie i rodzic).
// Dokument z setką elementów nie może być setką przystanków tabulatora.
import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { ChevronDown, ChevronRight, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PanelIcon } from "./types";

const ROW = '[role="treeitem"]';

interface TreeProps {
  label: string;
  /** Naraz może być zaznaczonych wiele wierszy. */
  multiple?: boolean;
  children: ReactNode;
}

export function StructureTree({ label, multiple, children }: TreeProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef<Element | null>(null);
  // Usunięty wiersz zabierał ze sobą fokus i następny klawisz trafiał w pustkę.
  useEffect(() => {
    if (!focusedRef.current || focusedRef.current.isConnected) return;
    focusedRef.current = null;
    if (document.activeElement !== document.body) return;
    rootRef.current?.querySelector<HTMLElement>(`${ROW}[tabindex="0"]`)?.focus();
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>(ROW);
    if (!row || e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(ROW));
    const index = rows.indexOf(row);
    const expanded = row.getAttribute("aria-expanded");
    const level = Number(row.getAttribute("aria-level"));
    const toggle = () => row.querySelector<HTMLElement>("[data-structure-toggle]")?.click();
    let next: HTMLElement | undefined;
    switch (e.key) {
      case "ArrowDown":
        next = rows[index + 1];
        break;
      case "ArrowUp":
        next = rows[index - 1];
        break;
      case "Home":
        next = rows[0];
        break;
      case "End":
        next = rows[rows.length - 1];
        break;
      case "ArrowRight":
        if (expanded === "false") toggle();
        else if (expanded === "true") next = rows[index + 1];
        break;
      case "ArrowLeft":
        if (expanded === "true") toggle();
        else {
          next = rows
            .slice(0, index)
            .reverse()
            .find((candidate) => Number(candidate.getAttribute("aria-level")) < level);
        }
        break;
      case "Enter":
      case " ":
        // Klawisz na przycisku w wierszu („oko") należy do tego przycisku.
        if (e.target !== row) return;
        row.click();
        break;
      case "Delete":
      case "Backspace":
        // Usuwanie działa na ZAZNACZENIU, a strzałki przesuwają sam fokus:
        // pierwszy klawisz zaznacza ten wiersz, dopiero drugi pyta o usunięcie.
        if (row.getAttribute("aria-selected") === "true") return;
        row.click();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    next?.focus();
  };
  return (
    <div
      ref={rootRef}
      role="tree"
      aria-label={label}
      aria-multiselectable={multiple || undefined}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        focusedRef.current = e.target;
      }}
      onBlur={() => {
        focusedRef.current = null;
      }}
      className="p-1"
    >
      {children}
    </div>
  );
}

interface RowProps {
  id: string;
  /** Poziom zagnieżdżenia od 1. */
  level: number;
  icon: PanelIcon;
  label: string;
  /** Fragment treści elementu. */
  excerpt?: string;
  selected: boolean;
  /** Wiersz, na który wchodzi Tab: zaznaczony albo pierwszy. */
  focusable: boolean;
  /** `undefined` = element bez dzieci. */
  expanded?: boolean;
  onToggle?: () => void;
  onSelect: (e: MouseEvent<HTMLElement>) => void;
  hidden?: boolean;
  onToggleHidden?: () => void;
  /** Dodatkowa kontrolka na końcu wiersza (uchwyt przeciągania). */
  handle?: ReactNode;
}

export function StructureRow({
  id,
  level,
  icon: Icon,
  label,
  excerpt,
  selected,
  focusable,
  expanded,
  onToggle,
  onSelect,
  hidden = false,
  onToggleHidden,
  handle,
}: RowProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  // Tylko wiersz wiodący: przy zaznaczeniu stu bloków lista skakałaby po każdym.
  const leading = selected && focusable;
  useEffect(() => {
    if (leading) ref.current?.scrollIntoView({ block: "nearest" });
  }, [leading]);
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const visibilityLabel = t(
    hidden ? "editorPanel.structure.showNode" : "editorPanel.structure.hideNode",
    {
      name: label,
    },
  );
  return (
    <div
      ref={ref}
      role="treeitem"
      data-structure-row={id}
      aria-level={level}
      aria-expanded={expanded}
      aria-selected={selected}
      aria-label={excerpt ? `${label}: ${excerpt}` : label}
      tabIndex={focusable ? 0 : -1}
      onClick={onSelect}
      style={{ paddingLeft: `${(level - 1) * 14 + 2}px` }}
      className={cn(
        "group flex min-h-8 cursor-pointer items-center gap-1.5 rounded pr-1 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        selected ? "bg-brand/20" : "hover:bg-muted/60",
      )}
    >
      {expanded === undefined ? (
        <span aria-hidden className="w-6 shrink-0" />
      ) : (
        <button
          type="button"
          tabIndex={-1}
          data-structure-toggle
          aria-label={t(
            expanded ? "editorPanel.structure.collapseNode" : "editorPanel.structure.expandNode",
            { name: label },
          )}
          onClick={(e) => {
            e.stopPropagation();
            onToggle?.();
          }}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Chevron className="h-3.5 w-3.5" />
        </button>
      )}
      <Icon className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground", hidden && "opacity-50")} />
      <span className={cn("flex min-w-0 flex-1 items-baseline gap-1.5", hidden && "opacity-60")}>
        <span className="shrink-0 text-[12px]">{label}</span>
        {excerpt ? (
          <span className="truncate text-[11px] text-muted-foreground">{excerpt}</span>
        ) : null}
      </span>
      {onToggleHidden ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={visibilityLabel}
          aria-pressed={hidden}
          title={visibilityLabel}
          onClick={(e) => {
            e.stopPropagation();
            onToggleHidden();
          }}
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-muted hover:text-foreground",
            // Ukryty element pokazuje przekreślone oko zawsze; pozostałe
            // dopiero pod kursorem i przy fokusie - na dotyku stale.
            !hidden &&
              "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100",
          )}
        >
          {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      ) : hidden ? (
        <EyeOff aria-hidden className="mr-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : null}
      {handle}
    </div>
  );
}
