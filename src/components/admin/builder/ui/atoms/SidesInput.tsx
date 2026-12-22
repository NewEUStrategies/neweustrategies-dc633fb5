// Atom: cztery strony jednej wartości (odstęp, grubość ramki, zaokrąglenie).
import { useTranslation } from "react-i18next";
import { useFieldLabel } from "@/components/ui/fieldLabel";
import { Input } from "@/components/ui/input";
import type { BoxSides } from "@/lib/builder/types";
import "@/lib/i18n-builder";

const SIDES = ["top", "right", "bottom", "left"] as const;

export function SidesInput({
  value,
  onChange,
  suffix = "px",
}: {
  value?: BoxSides;
  onChange: (v: BoxSides) => void;
  suffix?: string;
}) {
  const { t } = useTranslation();
  // Pola nazywają się „Góra", „Prawo"… - czego dotyczą, mówi nazwa grupy.
  const fieldLabel = useFieldLabel();
  return (
    <div role="group" aria-labelledby={fieldLabel} className="grid grid-cols-4 gap-1.5">
      {SIDES.map((side) => {
        const name = `${t(`builder.common.${side}`)} (${suffix})`;
        return (
          <div key={side} className="min-w-0">
            <Input
              type="number"
              aria-label={name}
              value={value?.[side] ?? ""}
              onChange={(e) =>
                onChange({
                  ...value,
                  [side]: e.target.value === "" ? undefined : Number(e.target.value),
                })
              }
              className="h-8 px-2 text-xs"
            />
            <div
              aria-hidden
              className="mt-0.5 truncate text-center text-[10px] text-muted-foreground"
            >
              {name}
            </div>
          </div>
        );
      })}
    </div>
  );
}
