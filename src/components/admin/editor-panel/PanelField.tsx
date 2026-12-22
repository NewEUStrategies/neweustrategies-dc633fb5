// Pole opcji: etykieta, kontrolka i objaśnienie. Wspólne dla obu edytorów.
//
// Etykieta nazywa kontrolkę także dla czytnika ekranu - przez kontekst, który
// odczytują wspólne pola (`@/components/ui/fieldLabel`), więc wywołujący nie
// musi powtarzać jej w `aria-label`.
import { useId, type ReactNode } from "react";
import { FieldLabelContext } from "@/components/ui/fieldLabel";
import { Label } from "@/components/ui/label";

interface Props {
  label: ReactNode;
  hint?: ReactNode;
  /** Etykieta i kontrolka w jednym wierszu (przełączniki, krótkie liczby). */
  inline?: boolean;
  children: ReactNode;
}

export function PanelField({ label, hint, inline, children }: Props) {
  const labelId = useId();
  return (
    <div className={inline ? "flex items-center justify-between gap-2" : "min-w-0 space-y-1"}>
      <Label id={labelId} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <div className="min-w-0">
        <FieldLabelContext.Provider value={labelId}>{children}</FieldLabelContext.Provider>
      </div>
      {hint ? <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
