// Komputer: dwie pigułki po lewej stronie paska i „+N" na resztę.
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { prefetchChatWindow } from "@/components/chat/chatWindowChunk";
import { MINIMIZED_VISIBLE_LIMIT, minimizedChatsStore } from "@/lib/chat/minimizedChats";
import { useMinimizedRail, useRestoreMinimized } from "@/lib/chat/useMinimizedRail";
import { UnreadPulse } from "../atoms/UnreadPulse";
import type { MinimizedRailProps } from "./MinimizedChatBubbles";

const FOCUS_CLASS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface MinimizedChatPillsProps extends MinimizedRailProps {
  /** Skrzynka jest już otwarta, więc „+N" nie miałoby czego otworzyć. */
  chatOnScreen: boolean;
}

export function MinimizedChatPills({ chats, onOpenInbox, chatOnScreen }: MinimizedChatPillsProps) {
  const { t } = useTranslation();
  const items = useMinimizedRail(chats);
  const restore = useRestoreMinimized(onOpenInbox);
  if (items.length === 0) return null;
  const visible = items.slice(0, MINIMIZED_VISIBLE_LIMIT);
  const overflow = items.length - visible.length;

  return (
    <div
      role="group"
      aria-label={t("dock.chat.minimizedGroup")}
      data-desktop-minimized-chats
      className="col-start-1 ml-1.5 hidden items-center gap-1.5 justify-self-start sm:flex"
    >
      {visible.map((item) => {
        const label = t("dock.chat.restore", { name: item.name });
        return (
          <span
            key={item.id}
            className="wd-pill relative flex h-7 max-w-[156px] items-center rounded-[6px] border border-border bg-muted/60 text-[11px] font-medium leading-none"
          >
            <button
              type="button"
              data-minimized-chat={item.id}
              onClick={() => restore(item.id)}
              onPointerEnter={prefetchChatWindow}
              onPointerDown={prefetchChatWindow}
              onFocus={prefetchChatWindow}
              title={label}
              aria-label={
                item.unread ? `${label}. ${t("chat.unread", { count: item.unread })}` : label
              }
              className={`flex h-[24px] min-w-[24px] items-center gap-1 rounded-[6px] pl-0.5 ${FOCUS_CLASS}`}
            >
              <ChatAvatar
                name={item.name}
                avatarUrl={item.avatarUrl}
                size="xs"
                className="shrink-0"
              />
              {/* Na tablecie środek paska należy do zakładek - zostaje zdjęcie. */}
              <span className="-my-[0.2em] hidden truncate py-[0.2em] leading-none lg:block">
                {item.name}
              </span>
              <UnreadPulse count={item.unread} className="shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => minimizedChatsStore.remove(item.id)}
              title={t("dock.chat.dismissMinimized", { name: item.name })}
              aria-label={t("dock.chat.dismissMinimized", { name: item.name })}
              className={`flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[6px] text-muted-foreground hover:text-foreground ${FOCUS_CLASS}`}
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </span>
        );
      })}
      {overflow > 0 && !chatOnScreen ? (
        <button
          type="button"
          onClick={onOpenInbox}
          title={t("dock.chat.minimizedMore", { count: overflow })}
          aria-label={t("dock.chat.minimizedMore", { count: overflow })}
          className={`wd-pill flex h-7 items-center rounded-[6px] border border-border bg-muted/60 px-2 text-[11px] font-semibold leading-none text-muted-foreground hover:text-foreground ${FOCUS_CLASS}`}
        >
          +{overflow}
        </button>
      ) : null}
    </div>
  );
}
