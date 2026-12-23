// Atom: cztery strony jednej wartości (odstęp, grubość ramki, zaokrąglenie).
import { useTranslation } from "react-i18next";
import { useFieldLabel } from "@/components/ui/fieldLabel";
import type { BoxSides } from "@/lib/builder/types";
import { ClampedNumberInput } from "./ClampedNumberInput";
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
            <ClampedNumberInput
              ariaLabel={name}
              value={value?.[side]}
              min={0}
              allowEmpty
              onCommit={(next) => onChange({ ...value, [side]: next })}
              className="px-2"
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
