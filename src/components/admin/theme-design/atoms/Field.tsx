// Atom: labeled wrapper for a single control inside a FieldGrid cell.
import { useId, type ReactNode } from "react";
import { ControlLabelContext } from "@/components/admin/atoms/controlLabel";
import { Label } from "@/components/ui/label";

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  const labelId = useId();
  return (
    <div className="space-y-1">
      <Label id={labelId} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <ControlLabelContext.Provider value={labelId}>{children}</ControlLabelContext.Provider>
    </div>
  );
}
