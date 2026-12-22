// Znak klubu - mały kafelek z monogramem.
//
// Zawsze DEKORACYJNY (`aria-hidden`): stoi obok nazwy klubu, więc czytnik
// ekranu dostałby ją dwa razy. Geometria jest wspólna dla jasnego i ciemnego
// motywu, różnią się tylko kolory z tokenów.
//
// Kafelek sam nosi zakres `data-club-neutral`: poza stronami klubów (wybór
// klubu pod artykułem) `--primary` jest pomarańczem marki, a monogram na białej
// karcie miał kontrast 2,3:1.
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
      data-club-neutral=""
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
