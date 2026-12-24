// Pasek działań nad zaznaczonym blokiem: „Przekształć w", wariant i te same
// działania co w nagłówku opcji w panelu.
//
// Istnieje tylko przy zaznaczonym bloku. Dotąd każdy blok dokumentu miał własny,
// ukryty pasek z dwoma obserwatorami rozmiaru i nasłuchem przewijania.
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { ChevronDown } from "lucide-react";
import { ActionMenu } from "@/components/admin/editor-panel";
import type { PanelIcon } from "@/components/admin/editor-panel/types";
import { cn } from "@/lib/utils";
import { ToolbarButton } from "../atoms/ToolbarButton";
import type { BlockMenu } from "./blockMenu";

/** Dłuższa lista (rodzaje wykresu) nie mieści się nad blokiem - jest w opcjach. */
const MAX_TOOLBAR_VARIANTS = 5;
const EDGE = 8;
/** Ramka zaznaczenia wystaje 8 px nad i pod blok, a pasek stoi 4 px od niej. */
const GAP = 12;

interface Position {
  left: number;
  top: number;
}

/** Nad blokiem, od jego lewej; pod nim, gdy u góry ekranu nie ma już miejsca. */
function placeToolbar(row: DOMRect, bar: DOMRect): Position {
  const left = Math.max(EDGE, Math.min(row.left, window.innerWidth - EDGE - bar.width));
  return {
    left: left - row.left,
    top: row.top < bar.height + EDGE + GAP ? row.height + GAP : -bar.height - GAP,
  };
}

interface Props {
  icon?: PanelIcon;
  menu: BlockMenu;
  /** Miejsce na przyciski edytora tekstu (`BlockToolbarControls`). */
  slotRef: (node: HTMLElement | null) => void;
}

export function BlockToolbar({ icon: Icon, menu, slotRef }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<Position>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const bar = ref.current;
    const row = bar?.parentElement;
    if (!bar || !row) return;
    const place = () =>
      setPosition(placeToolbar(row.getBoundingClientRect(), bar.getBoundingClientRect()));
    place();
    const observer = new ResizeObserver(place);
    observer.observe(row);
    observer.observe(bar);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, []);

  const variants = menu.variants.length <= MAX_TOOLBAR_VARIANTS ? menu.variants : [];
  return (
    <div
      ref={ref}
      role="group"
      aria-label={t("blocks.actions.toolbar")}
      data-widget-toolbar="block"
      style={position}
      onClick={(e) => e.stopPropagation()}
      className="absolute z-40 flex max-w-[calc(100vw-1rem)] flex-wrap items-center gap-0.5 rounded-[6px] border border-border bg-popover p-0.5 shadow-md"
    >
      {menu.transforms.length > 0 ? (
        <ActionMenu
          label={t("blocks.transform.menuLabel")}
          titled
          actions={menu.transforms.map(({ type, label, icon }) => ({
            id: type,
            label,
            icon,
            onSelect: () => menu.onTransform(type),
          }))}
          keepFocus
          className="!w-auto gap-0.5 px-1.5"
        >
          {Icon ? <Icon className="h-4 w-4" /> : null}
          <ChevronDown className="h-3 w-3" />
        </ActionMenu>
      ) : null}
      {variants.length > 1 ? (
        <div role="group" aria-label={t("blocks.actions.variant")} className="flex">
          {variants.map(({ key, label }) => {
            const current = key === menu.variant;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={current}
                onClick={() => {
                  if (!current) menu.onVariantChange(key);
                }}
                className={cn(
                  "h-7 rounded px-2 text-[12px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  current
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      ) : null}
      <div ref={slotRef} className="contents" />
      {menu
        .actions()
        .filter((action) => !action.overflow)
        .map(({ id, onSelect, overflow: _overflow, ...action }) => (
          <ToolbarButton key={id} onClick={onSelect} {...action} />
        ))}
    </div>
  );
}
