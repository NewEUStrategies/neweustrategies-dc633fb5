// Atom: labeled wrapper for a single control inside a FieldGrid cell.
import { useId, type ReactNode } from "react";
import { FieldLabelContext } from "@/components/ui/fieldLabel";
import { Label } from "@/components/ui/label";

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  const labelId = useId();
  return (
    <div className="space-y-1">
      <Label id={labelId} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <FieldLabelContext.Provider value={labelId}>{children}</FieldLabelContext.Provider>
    </div>
  );
}
