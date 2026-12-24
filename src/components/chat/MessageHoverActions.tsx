// Trzy przyciski obok dymka po najechaniu albo wejściu klawiaturą. Stoją poza
// układem (pozycja absolutna), więc ich pojawienie się niczego nie przesuwa.
// Reszta działań jest w tym samym menu, które otwiera prawy przycisk myszy.
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { MoreHorizontal, Reply, SmilePlus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { QUICK_REACTIONS } from "@/lib/chat/emojiQuick";
import { cn } from "@/lib/utils";

const BUTTON =
  "flex h-7 w-7 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-[var(--chat-peer-surface)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

/** Otwiera menu kontekstowe dymka pod przyciskiem, także z klawiatury. */
function openBubbleMenu(event: MouseEvent<HTMLButtonElement>): void {
  const button = event.currentTarget;
  const { left, bottom } = button.getBoundingClientRect();
  button
    .closest("[data-bubble-anchor]")
    ?.querySelector("[data-chat-bubble]")
    ?.dispatchEvent(
      new window.MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: left,
        clientY: bottom,
      }),
    );
}

export interface MessageHoverActionsProps {
  mine: boolean;
  myReaction: string | null;
  reactOpen: boolean;
  onReactOpenChange: (open: boolean) => void;
  menuOpen: boolean;
  onReact: (emoji: string) => void;
  onReply?: () => void;
}

export function MessageHoverActions({
  mine,
  myReaction,
  reactOpen,
  onReactOpenChange,
  menuOpen,
  onReact,
  onReply,
}: MessageHoverActionsProps) {
  const { t } = useTranslation();
  return (
    <div
      data-icon-inherit
      className={cn(
        "absolute top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity duration-150 motion-reduce:transition-none",
        "group-hover/msg:opacity-100 focus-within:opacity-100",
        // Na dotyku nie ma najechania: niewidoczny rząd przyjmowałby stuknięcia.
        // Zastępuje go `MessageTouchActions`.
        "pointer-coarse:hidden",
        mine ? "right-full mr-1.5 flex-row-reverse" : "left-full ml-1.5",
        (reactOpen || menuOpen) && "opacity-100",
      )}
    >
      <Popover open={reactOpen} onOpenChange={onReactOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={BUTTON}
            aria-label={t("chat.react")}
            title={t("chat.react")}
          >
            <SmilePlus className="h-4 w-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="center"
          sideOffset={4}
          className="w-auto rounded-[10px] border-border/60 bg-popover p-1 shadow-xl"
        >
          <div className="flex items-center gap-0.5">
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onReact(emoji);
                  onReactOpenChange(false);
                }}
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-[6px] text-xl leading-none focus-visible:outline-2 focus-visible:outline-ring",
                  "motion-safe:transition-transform motion-safe:hover:scale-115 motion-safe:active:scale-95",
                  myReaction === emoji && "bg-muted ring-1 ring-primary/40",
                )}
                aria-label={emoji}
                aria-pressed={myReaction === emoji}
              >
                {emoji}
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      {onReply && (
        <button
          type="button"
          onClick={onReply}
          className={BUTTON}
          aria-label={t("chat.reply")}
          title={t("chat.reply")}
        >
          <Reply className="h-4 w-4" aria-hidden />
        </button>
      )}
      <button
        type="button"
        onClick={openBubbleMenu}
        className={BUTTON}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={t("chat.messageActions")}
        title={t("chat.messageActions")}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
