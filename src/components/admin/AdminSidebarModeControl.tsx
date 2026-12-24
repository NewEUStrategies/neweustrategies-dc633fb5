import { useId, useRef } from "react";
import { ChevronDown, PanelLeft } from "@/lib/lucide-shim";
import { useTranslation } from "react-i18next";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { AdminSidebarMode } from "./adminShellGeometry";

const MODES = ["auto", "expanded", "collapsed"] as const satisfies readonly AdminSidebarMode[];

export function AdminSidebarModeControl({
  compact,
  mode,
  onChange,
}: {
  compact: boolean;
  mode: AdminSidebarMode;
  onChange: (mode: AdminSidebarMode) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const currentOption = useRef<HTMLInputElement>(null);
  const label = t("admin.sidebar.mode.label");
  const modeName = t(`admin.sidebar.mode.${mode}`);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-sidebar-toggle
          aria-label={label}
          aria-describedby={`${id}-current`}
          title={label}
          className={cn(
            "inline-flex size-8 shrink-0 items-center justify-center gap-0.5 rounded-[6px] border border-border text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
            !compact && "ml-auto w-10",
          )}
        >
          <PanelLeft className="size-4" aria-hidden="true" />
          {!compact && <ChevronDown className="size-3" aria-hidden="true" />}
          <span id={`${id}-current`} className="sr-only">
            {modeName}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        side={compact ? "right" : "bottom"}
        align="start"
        sideOffset={8}
        className="w-56 p-2.5"
        onOpenAutoFocus={(event) => {
          if (!currentOption.current) return;
          event.preventDefault();
          currentOption.current.focus();
        }}
      >
        <fieldset>
          <legend className="px-2 pb-1.5 text-sm font-semibold">{label}</legend>
          {MODES.map((value) => (
            <label
              key={value}
              className="flex min-h-9 cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted"
            >
              <input
                ref={mode === value ? currentOption : undefined}
                name={id}
                type="radio"
                checked={mode === value}
                onChange={() => onChange(value)}
                aria-label={t(`admin.sidebar.mode.${value}`)}
                aria-describedby={value === "auto" ? `${id}-auto` : undefined}
                className="mt-0.5 size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring"
              />
              <span>
                {t(`admin.sidebar.mode.${value}`)}
                {value === "auto" && (
                  <span id={`${id}-auto`} className="mt-0.5 block text-xs text-muted-foreground">
                    {t("admin.sidebar.mode.autoHint")}
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
}
