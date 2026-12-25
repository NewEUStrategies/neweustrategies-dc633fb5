// Kolor tekstu i zakreślacz na pasku bloku: nazwane próbki, własny kolor
// i powrót do domyślnego.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import type { PanelIcon } from "@/components/admin/editor-panel/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface ToolbarColor {
  /** Klucz nazwy: `blocks.toolbar.colorNames.<name>`. */
  name: string;
  value: string;
}

/** Tokeny motywu na początku: jako jedyne dopasowują się do ciemnego tła. */
export const TEXT_COLORS: readonly ToolbarColor[] = [
  { name: "default", value: "var(--foreground)" },
  { name: "primary", value: "var(--primary)" },
  { name: "muted", value: "var(--muted-foreground)" },
  { name: "red", value: "#c0392b" },
  { name: "orange", value: "#e67e22" },
  { name: "yellow", value: "#f1c40f" },
  { name: "green", value: "#27ae60" },
  { name: "teal", value: "#16a085" },
  { name: "blue", value: "#2980b9" },
  { name: "purple", value: "#8e44ad" },
  { name: "pink", value: "#d63384" },
  { name: "white", value: "#ffffff" },
];

export const HIGHLIGHT_COLORS: readonly ToolbarColor[] = [
  { name: "yellow", value: "#fff59d" },
  { name: "amber", value: "#ffe082" },
  { name: "orange", value: "#ffab91" },
  { name: "pink", value: "#f48fb1" },
  { name: "purple", value: "#ce93d8" },
  { name: "blue", value: "#90caf9" },
  { name: "teal", value: "#80cbc4" },
  { name: "green", value: "#a5d6a7" },
];

interface Props {
  label: string;
  icon: PanelIcon;
  colors: readonly ToolbarColor[];
  /** Kolor w miejscu karetki; pusty = domyślny. */
  value?: string;
  /** `null` = powrót do koloru domyślnego. */
  onPick: (color: string | null) => void;
}

/**
 * Próbnik przeglądarki. Reactowe `onChange` strzela przy każdym ruchu myszy,
 * a pierwszy taki zapis oddawał fokus tekstowi i zamykał próbnik w pół wyboru.
 * Natywne `change` przychodzi raz, po zatwierdzeniu koloru.
 */
function CustomColor({ value = "", onPick }: { value?: string; onPick: (color: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onPick);
  latest.current = onPick;
  useEffect(() => {
    const el = input.current;
    const commit = () => el && latest.current(el.value);
    el?.addEventListener("change", commit);
    return () => el?.removeEventListener("change", commit);
  }, []);
  return (
    <input
      ref={input}
      type="color"
      defaultValue={/^#[0-9a-f]{6}$/i.test(value) ? value : "#111111"}
      className="h-7 w-9 cursor-pointer rounded-[6px] border border-border bg-transparent p-0.5"
    />
  );
}

export function ColorMenu({ label, icon: Icon, colors, value, onPick }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const pick = (color: string | null) => {
    setOpen(false);
    onPick(color);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className={cn("editor-panel-icon-button", value && "bg-muted text-foreground")}
        >
          <span style={value ? { color: value } : undefined}>
            <Icon className="h-4 w-4" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        align="start"
        // Wybór koloru oddaje fokus tekstowi (`onPick`), a nie przyciskowi.
        onCloseAutoFocus={(e) => e.preventDefault()}
        onClick={(e) => e.stopPropagation()}
        className="editor-panel w-64 space-y-2 p-2"
      >
        <div className="grid grid-cols-6 gap-1.5">
          {colors.map((color) => {
            const name = t(`blocks.toolbar.colorNames.${color.name}`);
            return (
              <button
                key={color.value}
                type="button"
                aria-label={name}
                aria-pressed={color.value === value}
                title={name}
                onClick={() => pick(color.value)}
                className={cn(
                  "h-7 w-7 rounded-[6px] border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  color.value === value && "ring-2 ring-brand",
                )}
                style={{ background: color.value }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-[12px]">
            <CustomColor value={value} onPick={pick} />
            {t("blocks.toolbar.colorCustom")}
          </label>
          <button
            type="button"
            onClick={() => pick(null)}
            className="min-h-7 rounded-[6px] px-2 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("blocks.toolbar.colorReset")}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
