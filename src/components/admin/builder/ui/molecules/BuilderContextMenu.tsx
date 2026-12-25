// Right-click context menu for the CMS Builder canvas.
// Renders a floating menu anchored at the cursor position, with options
// scoped to the kind of node that was right-clicked (section / inner / column /
// widget / empty area).
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import {
  Columns2,
  Copy,
  CopyPlus,
  ClipboardPaste,
  Eye,
  EyeOff,
  FlaskConical,
  Globe,
  LayoutTemplate,
  MoveDown,
  MoveLeft,
  MoveRight,
  MoveUp,
  Plus,
  Save,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import type { PanelIcon } from "@/components/admin/editor-panel";
import { isAppleShortcutPlatform } from "@/lib/composer/shortcuts";
import type { NodeKind } from "@/lib/builder/operations";
import { cn } from "@/lib/utils";

export interface CtxTarget {
  kind: NodeKind | "empty";
  id: string | null;
  x: number;
  y: number;
}

export interface BuilderContextMenuActions {
  openProperties?: () => void;
  duplicate?: () => void;
  copy?: () => void;
  cut?: () => void;
  paste?: () => void;
  hasClipboard?: boolean;
  toggleHidden?: () => void;
  hiddenOnDevice?: boolean;
  moveUp?: () => void;
  moveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  addColumn?: () => void;
  addInnerSection?: () => void;
  addSection?: () => void;
  saveAsTemplate?: () => void;
  /** Widget: promote to a global widget synchronized across pages. */
  saveAsGlobal?: () => void;
  /** Widget: detach a global instance into a local copy. */
  unlinkGlobal?: () => void;
  /** Section: create an A/B test (duplicates the section as variant B). */
  startAbTest?: () => void;
  /** Section: this section's variant when it is part of an A/B test. */
  abVariant?: "a" | "b";
  endAbTestKeepA?: () => void;
  endAbTestKeepB?: () => void;
  endAbTestKeepBoth?: () => void;
  remove?: () => void;
}

interface Props {
  target: CtxTarget | null;
  actions: BuilderContextMenuActions;
  onClose: () => void;
}

interface MenuItem {
  label: string;
  icon: PanelIcon;
  shortcut?: string;
  onSelect: (() => void) | undefined;
  disabled?: boolean;
  danger?: boolean;
}

const KIND_LABEL: Record<CtxTarget["kind"], string> = {
  section: "kindSection",
  "inner-section": "kindInnerSection",
  column: "kindColumn",
  widget: "kindWidget",
  empty: "kindArea",
};

const ITEM = '[role="menuitem"]:not(:disabled)';

function menuGroups(
  kind: CtxTarget["kind"],
  a: BuilderContextMenuActions,
  t: (key: string) => string,
): MenuItem[][] {
  const mod = isAppleShortcutPlatform() ? "⌘" : "Ctrl+";
  const text = (key: string) => t(`builder.contextMenu.${key}`);
  // Brak działania = brak pozycji; wyszarzone są tylko te, które bywają
  // niedostępne chwilowo (pusty schowek, skraj listy).
  const item = (
    key: string,
    icon: PanelIcon,
    onSelect: (() => void) | undefined,
    rest: Partial<MenuItem> = {},
  ): MenuItem[] => (onSelect ? [{ label: text(key), icon, onSelect, ...rest }] : []);

  // Kolumny leżą obok siebie.
  const sideways = kind === "column";
  const movable = a.canMoveUp !== undefined || a.canMoveDown !== undefined;
  return [
    item("properties", SlidersHorizontal, a.openProperties),
    movable
      ? [
          {
            label: sideways ? t("editorPanel.actions.moveLeft") : text("moveUp"),
            icon: sideways ? MoveLeft : MoveUp,
            onSelect: a.moveUp,
            disabled: !a.canMoveUp,
          },
          {
            label: sideways ? t("editorPanel.actions.moveRight") : text("moveDown"),
            icon: sideways ? MoveRight : MoveDown,
            onSelect: a.moveDown,
            disabled: !a.canMoveDown,
          },
        ]
      : [],
    [
      ...item("addSection", Plus, a.addSection),
      ...item("addColumn", Columns2, a.addColumn),
      ...item("addInnerSection", LayoutTemplate, a.addInnerSection),
    ],
    [
      ...item("duplicate", CopyPlus, a.duplicate, { shortcut: `${mod}D` }),
      ...item("copy", Copy, a.copy, { shortcut: `${mod}C` }),
      ...item("cut", Scissors, a.cut, { shortcut: `${mod}X` }),
      ...item("paste", ClipboardPaste, a.paste, {
        shortcut: `${mod}V`,
        disabled: !a.hasClipboard,
      }),
    ],
    [
      ...item(
        a.hiddenOnDevice ? "showOnDevice" : "hideOnDevice",
        a.hiddenOnDevice ? Eye : EyeOff,
        a.toggleHidden,
      ),
      ...item("saveAsTemplate", Save, a.saveAsTemplate),
      ...item("saveAsGlobal", Globe, a.saveAsGlobal),
      ...item("unlinkGlobal", Unlink, a.unlinkGlobal),
    ],
    item("startAbTest", FlaskConical, a.startAbTest),
    item("remove", Trash2, a.remove, { shortcut: "Del", danger: true }),
  ];
}

export function BuilderContextMenu({ target, actions, onClose }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!target) return;
    const onDocDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    // Faza przechwytywania i `preventDefault`: ten Escape zamyka menu, a nie
    // odznacza przy okazji element, którego menu dotyczy.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    const onScroll = () => onClose();
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("contextmenu", onDocDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("contextmenu", onDocDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [target, onClose]);

  // Position after mount so we can flip when overflowing.
  useLayoutEffect(() => {
    if (!target || !ref.current) return;
    const el = ref.current;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = target.x;
    let top = target.y;
    if (left + w + pad > vw) left = Math.max(pad, vw - w - pad);
    if (top + h + pad > vh) top = Math.max(pad, vh - h - pad);
    setPos({ left, top });
    return () => setPos(null);
  }, [target]);

  // Menu otwarte z klawiatury (Shift+F10, klawisz menu) musi dać się z niej
  // obsłużyć; do pierwszego pomiaru jest niewidoczne, więc fokus czeka.
  // Po zamknięciu wraca tam, gdzie był - chyba że działanie dało mu nowe
  // miejsce (np. okno potwierdzenia usunięcia).
  const shown = !!target && !!pos;
  useEffect(() => {
    if (!shown) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>(ITEM)?.focus();
    return () => {
      if (document.activeElement === document.body) before?.focus({ preventScroll: true });
    };
  }, [shown]);

  if (!target) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") return onClose();
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(ITEM));
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + step + items.length) % items.length]?.focus();
  };

  const row = ({ label, icon: Icon, shortcut, onSelect, disabled, danger }: MenuItem) => {
    const off = disabled || !onSelect;
    return (
      <button
        key={label}
        type="button"
        role="menuitem"
        disabled={off}
        onClick={() => {
          onClose();
          onSelect?.();
        }}
        className={cn(
          "flex min-h-8 w-full items-center gap-2 rounded px-2.5 text-left text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
          danger ? "text-destructive" : "text-foreground",
          !off && (danger ? "hover:bg-destructive/10" : "hover:bg-muted"),
        )}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="flex-1 truncate">{label}</span>
        {shortcut ? <span className="text-[11px] text-muted-foreground">{shortcut}</span> : null}
      </button>
    );
  };

  const ending: MenuItem[] = [
    [actions.endAbTestKeepA, "endAbKeepA"],
    [actions.endAbTestKeepB, "endAbKeepB"],
    [actions.endAbTestKeepBoth, "endAbKeepBoth"],
  ].map(([onSelect, key]) => ({
    label: t(`builder.contextMenu.${key as string}`),
    icon: FlaskConical,
    onSelect: onSelect as (() => void) | undefined,
  }));

  const title = t(`builder.contextMenu.${KIND_LABEL[target.kind]}`);
  const abHeader = t("builder.contextMenu.abVariantHeader", {
    variant: actions.abVariant?.toUpperCase(),
  });
  return createPortal(
    <div
      ref={ref}
      data-builder-context-menu=""
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-[200] min-w-[220px] rounded-md border border-border bg-popover p-1 shadow-2xl animate-in fade-in zoom-in-95 duration-100"
      style={{
        left: pos?.left ?? target.x,
        top: pos?.top ?? target.y,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <div className="flex items-center justify-between px-2.5 py-1 text-[11px] text-muted-foreground">
        <span>{title}</span>
        <button
          type="button"
          aria-label={t("builder.contextMenu.close")}
          onClick={onClose}
          className="rounded p-1 hover:bg-muted"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      <div role="menu" aria-label={title} onKeyDown={onKeyDown}>
        {menuGroups(target.kind, actions, t)
          .filter((group) => group.length > 0)
          .map((group) => (
            <div key={group[0]?.label} role="group" className="border-t border-border py-1">
              {group.map(row)}
            </div>
          ))}
        {actions.abVariant ? (
          <div role="group" aria-label={abHeader} className="border-t border-border py-1">
            <div aria-hidden className="px-2.5 py-1 text-[11px] text-muted-foreground">
              {abHeader}
            </div>
            {ending.map(row)}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
