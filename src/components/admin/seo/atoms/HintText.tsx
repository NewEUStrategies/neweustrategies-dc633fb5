// Atom: słowo z wyjaśnieniem w dymku platformy - działa też z klawiatury,
// czego systemowy `title` nie daje.
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function HintText({ text, hint }: { text: string; hint: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="cursor-help text-left underline decoration-dotted underline-offset-2"
        >
          {text}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{hint}</TooltipContent>
    </Tooltip>
  );
}
