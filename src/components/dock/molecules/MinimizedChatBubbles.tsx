// Telefon: do trzech kwadratowych avatarów nad paskiem doku i „+N" na resztę.
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { prefetchChatWindow } from "@/components/chat/chatWindowChunk";
import {
  MOBILE_MINIMIZED_VISIBLE_LIMIT,
  minimizedChatsStore,
  type MinimizedChat,
} from "@/lib/chat/minimizedChats";
import { useMinimizedRail, useRestoreMinimized } from "@/lib/chat/useMinimizedRail";
import { useDockPanelSpace } from "@/lib/dock/useDockPanelSpace";
import { useTypingOnTouchScreen } from "@/lib/ui/softKeyboard";
import { UnreadPulse } from "../atoms/UnreadPulse";

/** Odstęp dymków od paska; ta sama liczba co `mb-2`. */
const GAP_PX = 8;

const TILE_CLASS =
  "relative grid h-11 w-11 place-items-center rounded-[6px] bg-card shadow-lg ring-1 ring-border/60 transition-transform motion-safe:active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const BADGE_CLASS = "absolute -right-1.5 -top-1.5 ring-2 ring-background";

export interface MinimizedRailProps {
  chats: readonly MinimizedChat[];
  onOpenInbox: () => void;
}

export function MinimizedChatBubbles({ chats, onOpenInbox }: MinimizedRailProps) {
  const { t } = useTranslation();
  const items = useMinimizedRail(chats);
  const restore = useRestoreMinimized(onOpenInbox);
  // Pisząc komentarz albo wiadomość, czytelnik ma pod klawiaturą wąski pas
  // strony - dymki stałyby na polu.
  const typing = useTypingOnTouchScreen();
  const shown = items.length > 0 && !typing;
  const ref = useRef<HTMLDivElement>(null);
  useDockPanelSpace(ref, shown, GAP_PX);
  if (!shown) return null;

  const visible = items.slice(0, MOBILE_MINIMIZED_VISIBLE_LIMIT);
  const hidden = items.slice(MOBILE_MINIMIZED_VISIBLE_LIMIT);
  const hiddenUnread = hidden.reduce<number | null>(
    (sum, item) => (sum === null || item.unread === null ? null : sum + item.unread),
    0,
  );
  const withUnread = (label: string, unread: number | null) =>
    unread ? `${label}. ${t("chat.unread", { count: unread })}` : label;

  return (
    <div
      ref={ref}
      role="group"
      aria-label={t("dock.chat.minimizedGroup")}
      data-mobile-minimized-chats
      // Karta zgód zajmuje to samo miejsce nad paskiem i ma pierwszeństwo. Jej
      // powłoka z serwera zostaje w drzewie ukryta, więc się nie liczy.
      className="absolute bottom-full right-3 mb-2 flex items-center gap-3.5 sm:hidden [html:has([data-consent-card]:not([data-consent-shell]))_&]:hidden"
    >
      {visible.map((item) => {
        const label = t("dock.chat.restore", { name: item.name });
        return (
          <div key={item.id} className="wd-pill relative">
            <button
              type="button"
              data-minimized-chat={item.id}
              onClick={() => restore(item.id)}
              onPointerDown={prefetchChatWindow}
              onFocus={prefetchChatWindow}
              title={label}
              aria-label={withUnread(label, item.unread)}
              className={TILE_CLASS}
            >
              <ChatAvatar name={item.name} avatarUrl={item.avatarUrl} />
              <UnreadPulse count={item.unread} className={BADGE_CLASS} />
            </button>
            <button
              type="button"
              onClick={() => minimizedChatsStore.remove(item.id)}
              aria-label={t("dock.chat.dismissMinimized", { name: item.name })}
              className="group absolute -left-3 -top-3 flex h-[24px] w-[24px] items-center justify-center rounded-[6px] focus-visible:outline-none"
            >
              <span className="flex h-[18px] w-[18px] items-center justify-center rounded-[6px] bg-card text-muted-foreground shadow-md ring-1 ring-border group-focus-visible:text-foreground group-focus-visible:ring-2 group-focus-visible:ring-ring">
                <X className="h-3 w-3" strokeWidth={2.5} aria-hidden />
              </span>
            </button>
          </div>
        );
      })}
      {hidden.length > 0 ? (
        <button
          type="button"
          onClick={onOpenInbox}
          aria-label={withUnread(
            t("dock.chat.minimizedMore", { count: hidden.length }),
            hiddenUnread,
          )}
          className={`${TILE_CLASS} wd-pill text-sm font-semibold`}
        >
          +{hidden.length}
          <UnreadPulse count={hiddenUnread} className={BADGE_CLASS} />
        </button>
      ) : null}
    </div>
  );
}
