// Mega menu - desktop hover/click dropdown panel + mobile accordion.
// Used by the builder widget "mega-menu". Fully i18n (pl/en), keyboard-
// accessible, theme-aware (semantic tokens only).
// Supports two column kinds (Foxiz parity):
//   - "links"    : title + list of links + optional featured banner
//   - "category" : recent posts from a category with thumbnails (AJAX-style)
import { memo, useEffect, useId, useRef, useState, type FocusEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "@/lib/lucide-shim";
import "@/lib/i18n-public";
import { AppLink } from "@/components/atoms/AppLink";
import { MegaMenuColumnView, type MegaMenuColumn } from "@/components/megaMenu/MegaMenuColumn";
import { MegaMenuShowcase } from "@/components/megaMenu/MegaMenuShowcase";
import { useBuilderMode } from "@/lib/content-model/editorCanvas";
import { realHref } from "@/lib/content/linkAddress";
import { pickLocalized } from "@/lib/i18n/pickLocalized";

type MegaMenuLang = "pl" | "en";

export { normalizeFeatured, type MegaMenuFeatured } from "@/components/megaMenu/MegaMenuColumn";

/** Visual layout of the desktop dropdown panel. */
export type MegaMenuLayout = "classic" | "showcase";

/** Szerokość „stała” bez zapisanej wartości; tę samą liczbę pokazuje panel. */
export const FIXED_MENU_WIDTH_PX = 1140;

export interface MegaMenuConfig {
  trigger_pl?: string;
  trigger_en?: string;
  href?: string;
  triggerOn?: "hover" | "click";
  width?: "container" | "fluid" | "fixed";
  widthPx?: number;
  /** "classic" = column list (default), "showcase" = grid cards + compact rows. */
  layout?: MegaMenuLayout;
  columns?: MegaMenuColumn[];
}

interface Props {
  config: MegaMenuConfig;
  lang: MegaMenuLang;
  /** Render mobile-style accordion instead of dropdown panel. */
  mobile?: boolean;
}

export const MegaMenu = memo(function MegaMenu({ config, lang, mobile = false }: Props) {
  const { t } = useTranslation();
  const trigger = pickLocalized(config, "trigger", lang) || t("megaMenu.menu");
  const triggerHref = realHref(config.href);
  const inCanvas = useBuilderMode() !== null;
  // Kolumna bez wybranej kategorii ma co pokazać tylko redaktorowi (podpowiedź).
  const columns = (Array.isArray(config.columns) ? config.columns : []).filter(
    (col) => col && (inCanvas || col.kind !== "category" || Boolean(col.categorySlug?.trim())),
  );
  const triggerOn = config.triggerOn ?? "hover";
  const layout: MegaMenuLayout = config.layout === "showcase" ? "showcase" : "classic";
  const panelId = useId();

  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const closeTimer = useRef<number | null>(null);

  // ESC closes the open panel for BOTH trigger variants (keyboard users open
  // the hover variant via focus); click-outside applies to the click variant.
  useEffect(() => {
    if (!open || mobile) return;
    const onDoc = (e: MouseEvent): void => {
      if (triggerOn !== "click") return;
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, triggerOn, mobile]);

  // Mobile: native disclosure.
  if (mobile) {
    return (
      <details className="group/mega border-b border-border last:border-0 w-full">
        <summary className="flex items-center justify-between gap-2 py-3 cursor-pointer list-none select-none text-sm font-bold tracking-wider uppercase">
          {triggerHref ? (
            <AppLink href={triggerHref} className="hover:text-brand-ink transition flex-1">
              {trigger}
            </AppLink>
          ) : (
            <span className="flex-1">{trigger}</span>
          )}
          <ChevronDown className="w-4 h-4 transition-transform group-open/mega:rotate-180" />
        </summary>
        <div className="pb-4 space-y-4">
          {columns.map((col, i) => (
            <MegaMenuColumnView key={i} col={col} lang={lang} look="mobile" />
          ))}
        </div>
      </details>
    );
  }

  // Desktop: hover OR click trigger.
  const onMouseEnter = (): void => {
    if (triggerOn !== "hover") return;
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const onMouseLeave = (): void => {
    if (triggerOn !== "hover") return;
    closeTimer.current = window.setTimeout(() => setOpen(false), 120);
  };
  // Keyboard parity for the hover variant: focusing the trigger (or anything
  // inside the panel) opens/keeps the panel; tabbing out of the whole widget
  // closes it. Mirrors onMouseEnter/onMouseLeave for pointer users.
  const onFocusIn = (): void => {
    if (triggerOn !== "hover") return;
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const onFocusOut = (e: FocusEvent<HTMLDivElement>): void => {
    if (triggerOn !== "hover") return;
    if (e.relatedTarget && wrapRef.current?.contains(e.relatedTarget as Node)) return;
    setOpen(false);
  };

  const widthCls =
    config.width === "fluid"
      ? "left-0 right-0 w-screen max-w-[100vw]"
      : config.width === "fixed"
        ? ""
        : "left-1/2 -translate-x-1/2 w-[min(1140px,calc(100vw-32px))]";
  const widthStyle =
    config.width === "fixed"
      ? {
          width: `${config.widthPx && config.widthPx > 200 ? config.widthPx : FIXED_MENU_WIDTH_PX}px`,
          left: "50%",
          transform: "translateX(-50%)",
        }
      : undefined;

  return (
    <div
      ref={wrapRef}
      className="relative inline-flex items-stretch"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocusIn}
      onBlur={onFocusOut}
    >
      {triggerHref && triggerOn !== "click" ? (
        <AppLink
          href={triggerHref}
          className="inline-flex items-center gap-1.5 h-11 px-2 text-xs font-bold tracking-wider uppercase leading-none text-foreground hover:opacity-80 transition"
          aria-expanded={open}
          aria-controls={panelId}
        >
          {trigger}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </AppLink>
      ) : (
        <button
          type="button"
          className="inline-flex items-center gap-1.5 h-11 px-2 text-xs font-bold tracking-wider uppercase leading-none text-foreground hover:opacity-80 transition"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            if (triggerOn === "click") setOpen((v) => !v);
          }}
        >
          {trigger}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}

      {/* Disclosure-nav pattern: a region of plain links. role="menu" would
          promise app-menu keyboard semantics (roving tabindex, menuitem)
          that links don't have - so no menu role here. */}
      {open && columns.length > 0 && (
        <div
          id={panelId}
          className={`absolute top-full mt-2 z-50 ${widthCls} bg-background border border-border rounded-[6px] shadow-xl p-6`}
          style={widthStyle}
        >
          {layout === "showcase" ? (
            <MegaMenuShowcase columns={columns} lang={lang} />
          ) : (
            <div
              className="grid gap-6"
              style={{
                gridTemplateColumns: `repeat(${Math.min(Math.max(columns.length, 1), 5)}, minmax(0, 1fr))`,
              }}
            >
              {columns.map((col, i) => (
                <MegaMenuColumnView key={i} col={col} lang={lang} look="classic" />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
MegaMenu.displayName = "MegaMenu";
