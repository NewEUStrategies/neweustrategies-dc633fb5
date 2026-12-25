// Cytat wewnątrz dymka: kto i co napisał; stuknięcie przewija do oryginału.
import { useTranslation } from "react-i18next";
import { plainMentionText, type MentionNames } from "@/lib/chat/messageMentions";
import type { ChatMessage } from "@/lib/chat/types";
import { cn } from "@/lib/utils";

export interface ReplyQuoteProps {
  message: ChatMessage;
  author: string;
  /** Cytat na własnym (kolorowym) dymku bierze jego kolor tekstu. */
  own: boolean;
  mentionNames?: MentionNames;
  onJump?: (messageId: string) => void;
  className?: string;
}

export function ReplyQuote(props: ReplyQuoteProps) {
  const { message, author, own, mentionNames, onJump, className } = props;
  const { t } = useTranslation();
  const snippet = message.deleted_at
    ? t("chat.deletedMessage")
    : message.body?.trim()
      ? plainMentionText(message.body, mentionNames)
      : message.kind === "audio"
        ? t("chat.voice.message")
        : message.kind === "image"
          ? t("chat.photo")
          : (message.attachment_name ?? t("chat.file"));
  return (
    <button
      type="button"
      onClick={() => onJump?.(message.id)}
      aria-label={`${t("chat.jumpToReplied")}: ${author}, ${snippet}`}
      title={t("chat.jumpToReplied")}
      className={cn(
        "relative mb-1 block w-full min-w-0 overflow-hidden rounded-[6px] py-1 pl-3 pr-2 text-left text-xs leading-4 pointer-coarse:min-h-11",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current",
        own ? "bg-[var(--chat-user-inset)]" : "bg-[var(--chat-peer-inset)]",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 left-0 w-[3px]",
          own ? "bg-current" : "bg-[var(--chat-user-to)]",
        )}
      />
      <span className="block truncate font-semibold">{author}</span>
      <span className={cn("block truncate", !own && "text-muted-foreground")}>{snippet}</span>
    </button>
  );
}
