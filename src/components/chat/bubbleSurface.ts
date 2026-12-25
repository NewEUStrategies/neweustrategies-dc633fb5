// Wygląd dymka wspólny dla wątku i podglądu motywu w oknie wyglądu.
import { cn } from "@/lib/utils";

export const OWN_SURFACE =
  "bg-linear-135 from-[var(--chat-user-from)] to-[var(--chat-user-to)] text-[color:var(--chat-user-foreground)] shadow-[0_1px_2px_rgb(0_0_0/0.1)]";
export const PEER_SURFACE =
  "bg-[var(--chat-peer-surface)] text-foreground shadow-[var(--chat-peer-shadow)]";

/**
 * Kolejne wiadomości jednej osoby sklejają się wspólną krawędzią: narożniki po
 * jej stronie maleją z 16 do 5 px, a zewnętrzne końce grupy zostają pełne.
 */
export function bubbleRadius(mine: boolean, groupStart: boolean, groupEnd: boolean): string {
  return cn(
    "rounded-[16px]",
    mine
      ? [!groupStart && "rounded-tr-[5px]", !groupEnd && "rounded-br-[5px]"]
      : [!groupStart && "rounded-tl-[5px]", !groupEnd && "rounded-bl-[5px]"],
  );
}
