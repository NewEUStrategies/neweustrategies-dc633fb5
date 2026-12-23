// Spokojna notka przy polu wykresu albo mapy - wspólna dla panelu widgetu
// i edytora bloku. Niczego nie blokuje; ostrzeżenia o błędach mają swój kolor.
import { Info } from "lucide-react";
import { useChartEditorT } from "./chartEditorI18n";

/** `noteKey`: klucz `chartEditor.*`; `null` = nie ma czego pokazać. */
export function DataVizNote({ noteKey }: { noteKey: string | null }) {
  const t = useChartEditorT();
  if (noteKey === null) return null;
  return (
    <p
      role="note"
      className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground"
    >
      <Info className="mt-px h-3 w-3 shrink-0" aria-hidden />
      <span>{t(noteKey)}</span>
    </p>
  );
}
