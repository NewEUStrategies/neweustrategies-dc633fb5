// Miejsce na przycisk kontaktu, dopóki nie wiadomo, jaki to przycisk - bez
// niego karta podskakuje w chwili, gdy przychodzi status relacji.
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ContactButtonPlaceholder({
  small,
  className,
}: {
  small?: boolean;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      disabled
      aria-hidden
      className={cn(
        "shrink-0 cursor-not-allowed rounded-[6px] opacity-60",
        small ? "h-8 w-8" : "h-9 w-9",
        className,
      )}
    >
      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
    </Button>
  );
}
