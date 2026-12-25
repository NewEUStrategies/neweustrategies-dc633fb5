// Uwagi pod polem opcji. Wspólne dla obu edytorów.
import { Info, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FieldNote } from "@/lib/content-model/fieldNote";

export function FieldNotes({ notes }: { notes: readonly FieldNote[] }) {
  const { t } = useTranslation();
  return notes.map(({ key, values, tone }) => {
    const Icon = tone === "info" ? Info : TriangleAlert;
    return (
      <p
        key={key}
        role="note"
        className={`flex items-start gap-1.5 text-[11px] leading-snug ${tone === "info" ? "text-muted-foreground" : "text-destructive"}`}
      >
        <Icon aria-hidden className="mt-px h-3 w-3 shrink-0" />
        <span>{t(key, values)}</span>
      </p>
    );
  });
}
