// Atom: labeled wrapper for a single property control.
import { useId, type ReactNode } from "react";
import { ControlLabelContext } from "@/components/admin/atoms/controlLabel";
import { Label } from "@/components/ui/label";

interface Props {
  label: ReactNode;
  hint?: string;
  children: ReactNode;
  inline?: boolean;
}

export function PropField({ label, hint, children, inline }: Props) {
  const labelId = useId();
  return (
    <div className={inline ? "flex items-center justify-between gap-2" : "space-y-1"}>
      <Label id={labelId} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <div>
        <ControlLabelContext.Provider value={labelId}>{children}</ControlLabelContext.Provider>
      </div>
      {hint && <p className="text-[9px] leading-snug text-muted-foreground/60">{hint}</p>}
    </div>
  );
}
