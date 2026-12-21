// Znak klubu - mały kafelek z monogramem.
//
// Zawsze DEKORACYJNY (`aria-hidden`): stoi obok nazwy klubu, więc czytnik
// ekranu dostałby ją dwa razy. Geometria jest wspólna dla jasnego i ciemnego
// motywu, różnią się tylko kolory z tokenów.
import { cn } from "@/lib/utils";
import { clubMonogram } from "@/lib/clubs/clubMonogram";

export function ClubMark({
  name,
  size = "sm",
  className,
}: {
  name: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg border border-border/60 bg-card font-semibold text-primary",
        size === "md" ? "h-10 w-10 text-sm" : "h-7 w-7 text-xs",
        className,
      )}
    >
      {clubMonogram(name)}
    </span>
  );
}
