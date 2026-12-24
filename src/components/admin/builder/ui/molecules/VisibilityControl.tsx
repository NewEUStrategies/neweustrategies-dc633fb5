// Molecule: per-device visibility toggles.
import type { AdvancedSettings } from "@/lib/builder/types";
import { Eye, EyeOff, Monitor, Smartphone, Tablet } from "lucide-react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { cn } from "@/lib/utils";

interface Props {
  value: AdvancedSettings | undefined;
  onChange: (mut: (a: AdvancedSettings) => void) => void;
}

const DEVICES = [
  ["desktop", Monitor],
  ["tablet", Tablet],
  ["mobile", Smartphone],
] as const;

export function VisibilityControl({ value, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t("builder.widgetProps.visibility")}
      className="grid grid-cols-3 gap-1.5"
    >
      {DEVICES.map(([device, Icon]) => {
        const hidden = !!value?.hideOn?.[device];
        const name = t(`builder.visibility.${device}`);
        const state = t(hidden ? "builder.visibility.hidden" : "builder.visibility.visible");
        const StateIcon = hidden ? EyeOff : Eye;
        return (
          <button
            key={device}
            type="button"
            aria-pressed={!hidden}
            aria-label={name}
            title={`${name}: ${state}`}
            onClick={() =>
              onChange((a) => {
                a.hideOn = { ...(a.hideOn ?? {}), [device]: !hidden };
              })
            }
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-[6px] border px-1 py-1.5 transition",
              hidden
                ? "border-dashed border-border bg-transparent text-muted-foreground"
                : "border-border bg-muted/40 text-foreground hover:bg-muted",
            )}
          >
            <Icon className="h-4 w-4" />
            <span className="text-[12px]">{name}</span>
            {/* Stan słowem i ikoną, nie samym kolorem (WCAG 1.4.1). */}
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <StateIcon className="h-3 w-3" />
              {state}
            </span>
          </button>
        );
      })}
    </div>
  );
}
