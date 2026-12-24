// Molekuła: jedna wiadomość. Tekst, zdjęcia, pliki, głosówka, cytat i treść
// usunięta mają wspólny dymek (powierzchnia, promień, godzina w ostatniej
// linii); same emotki stoją bez dymka.
//
// Memoizowana: handlery przychodzą NIEZWIĄZANE (dymek podaje własną
// wiadomość), więc w długim wątku przerysowują się tylko zmienione wiersze.
import { Fragment, memo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Ban, Forward, SmilePlus } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { emojiOnlyCount } from "@/lib/chat/emojiQuick";
import type { MentionNames } from "@/lib/chat/messageMentions";
import { computeReceipt } from "@/lib/chat/receipts";
import type { ReactorProfile } from "@/lib/chat/thread";
import { clockTime, type ChatLang } from "@/lib/chat/time";
import type { ChatMessage, ReactionRow } from "@/lib/chat/types";
import { isCoarsePointer } from "@/lib/react/isCoarsePointer";
import { keepTakenFocus } from "@/lib/ui/keepTakenFocus";
import { cn } from "@/lib/utils";
import { bubbleRadius, OWN_SURFACE, PEER_SURFACE } from "./bubbleSurface";
import { ChatMessageText } from "./ChatMessageText";
import { messageActions, type MessageActionHandlers } from "./messageActions";
import { MessageAttachments, type MessageAttachmentsProps } from "./MessageAttachments";
import { MessageHoverActions } from "./MessageHoverActions";
import { MessageMeta } from "./MessageMeta";
import { MessageReactions } from "./MessageReactions";
import { ReplyQuote } from "./ReplyQuote";

export interface MessageBubbleProps extends MessageActionHandlers {
  message: ChatMessage;
  mine: boolean;
  lang: ChatLang;
  groupStart: boolean;
  groupEnd: boolean;
  reactions: ReadonlyArray<ReactionRow>;
  myUserId: string;
  /** Nazwy i zdjęcia reagujących, pokazywane przy plakietkach reakcji. */
  reactorProfiles?: ReadonlyMap<string, ReactorProfile>;
  repliedMessage?: ChatMessage;
  repliedAuthorName?: string;
  /** Własna wiadomość tekstowa w pięciominutowym oknie edycji. */
  editable: boolean;
  /** Odczyt i doręczenie u rozmówcy - potwierdzenia przy własnych wiadomościach. */
  peerLastReadAt?: string | null;
  peerLastDeliveredAt?: string | null;
  starred?: boolean;
  onReact: (message: ChatMessage, emoji: string, current: string | null) => void;
  onDiscardFailed: (message: ChatMessage) => void;
  onRetryFailed?: (message: ChatMessage) => void;
  /** Krąg: slug -> nazwa członka, do wyróżnienia wzmianek w treści. */
  mentionNames?: MentionNames;
  /**
   * Dotyk: wybór reakcji otwiera rząd pod dymkiem (należy do listy), bo
   * wyskakujące okno kotwiczy się w bocznym rzędzie, którego tam nie widać.
   */
  onRequestReactions?: (message: ChatMessage) => void;
  /** Przewija do cytowanej wiadomości, jeśli jest w wczytanym oknie. */
  onJumpToReply?: (messageId: string) => void;
  /** Otwiera zdjęcie w galerii całej rozmowy. */
  onOpenPhoto?: MessageAttachmentsProps["onOpen"];
}

const TEXT =
  "text-[14px] font-normal leading-5 tracking-normal pointer-coarse:text-[15px] pointer-coarse:leading-[21px]";

/** Szerokość dymka wyznaczają pliki: podpis i cytat łamią się do niej, zamiast ją rozpychać. */
const FOLLOWS_MEDIA = "w-0 min-w-full";

/** Im mniej emotek, tym większe - jedna ma wyglądać jak reakcja, nie jak tekst. */
function emojiSize(count: number): string {
  if (count <= 3) return "text-[2.5rem]";
  return count <= 6 ? "text-[2rem]" : "text-[1.75rem]";
}

export const MessageBubble = memo(function MessageBubble(props: MessageBubbleProps) {
  const { message, mine, lang, groupStart, groupEnd, reactions, myUserId, reactorProfiles } = props;
  const { repliedMessage, repliedAuthorName, peerLastReadAt, peerLastDeliveredAt } = props;
  const { starred = false, mentionNames, onReact, onReply, onDiscardFailed, onRetryFailed } = props;
  const { onRequestReactions, onJumpToReply, onOpenPhoto } = props;
  const { t } = useTranslation();
  const [reactOpen, setReactOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const deleted = !!message.deleted_at;
  const actionable = !deleted && !message.pending && !message.failed;
  const body = message.body?.trim() ? message.body : null;
  const emojis = !deleted && message.kind === "text" && body ? emojiOnlyCount(body) : 0;
  // Cytat i znacznik przekazania potrzebują powierzchni, więc wracają do dymka.
  const bare = emojis > 0 && !repliedMessage && !message.forwarded;
  const myReaction = reactions.find((r) => r.user_id === myUserId)?.emoji ?? null;
  const own = mine && !deleted;

  const meta = (className?: string, onSurface = own) => (
    <MessageMeta
      time={clockTime(message.created_at, lang)}
      edited={!!message.edited_at && !deleted}
      starred={starred && !deleted}
      receipt={own ? computeReceipt(message, peerLastReadAt, peerLastDeliveredAt) : null}
      failed={!!message.failed}
      own={onSurface}
      className={className}
    />
  );

  // Godzina płynie w ostatniej linii tekstu, a gdy brakuje miejsca, schodzi niżej.
  const trailingMeta = meta("relative top-[3px] float-right ml-2 mt-1 pointer-coarse:mt-[5px]");

  const media = message.kind !== "text" && (
    <MessageAttachments message={message} mine={mine} onOpen={onOpenPhoto} />
  );

  let content: ReactNode;
  if (deleted) {
    content = (
      <div className={cn(TEXT, "flow-root px-3 py-1.5 italic text-muted-foreground")}>
        <Ban className="-mt-0.5 mr-1.5 inline h-3.5 w-3.5" aria-hidden />
        {t("chat.deletedMessage")}
        {trailingMeta}
      </div>
    );
  } else if (bare) {
    content = (
      <div className={cn("flex flex-col gap-0.5", mine ? "items-end" : "items-start")}>
        <span data-bubble-text className={cn("leading-[1.15]", emojiSize(emojis))}>
          {message.body}
        </span>
        {meta("rounded-[6px] bg-[var(--chat-peer-surface)]/80 px-1.5", false)}
      </div>
    );
  } else {
    content = (
      <div
        className={cn(
          media ? "p-1" : "px-3 py-1.5",
          media && body && "min-w-[13rem]",
          reactions.length > 0 && "pb-3.5",
        )}
      >
        {message.forwarded && (
          <div
            data-icon-inherit
            className={cn(
              "flex items-center gap-1 pb-0.5 text-[11px] leading-4",
              media && "px-2 pt-0.5",
              !mine && "text-muted-foreground",
            )}
          >
            <Forward className="h-3 w-3" aria-hidden />
            {t("chat.forward.tag")}
          </div>
        )}
        {repliedMessage && (
          <ReplyQuote
            message={repliedMessage}
            author={repliedAuthorName ?? ""}
            own={mine}
            mentionNames={mentionNames}
            onJump={onJumpToReply}
            className={media ? FOLLOWS_MEDIA : undefined}
          />
        )}
        {media}
        {body ? (
          <div
            data-bubble-text
            className={cn(
              TEXT,
              "flow-root whitespace-pre-wrap [overflow-wrap:anywhere]",
              media && [FOLLOWS_MEDIA, "px-2 pb-0.5 pt-1.5"],
              emojis > 0 &&
                "text-[1.75rem] leading-[1.25] pointer-coarse:text-[1.75rem] pointer-coarse:leading-[1.25]",
            )}
          >
            <ChatMessageText
              text={body}
              mentions={mentionNames}
              mentionClassName={mine ? undefined : "bg-foreground/10"}
            />
            {trailingMeta}
          </div>
        ) : (
          <div className="flex justify-end px-1.5 pb-0.5 pt-1">{meta()}</div>
        )}
      </div>
    );
  }

  const bubble = (
    <div
      data-chat-bubble
      className={cn(
        "max-w-full",
        !bare && [
          bubbleRadius(mine, groupStart, groupEnd),
          "transition-[border-radius] duration-200 motion-reduce:transition-none",
          own ? OWN_SURFACE : PEER_SURFACE,
          // Wymuszone kolory systemu gaszą tło i cień - zostaje obrys.
          "outline-1 -outline-offset-1 outline-transparent",
        ],
      )}
    >
      {content}
    </div>
  );

  const actions = actionable ? messageActions({ ...props, starred }, t) : [];

  return (
    <div className={cn("group/msg flex w-full flex-col", mine ? "items-end" : "items-start")}>
      <div
        data-bubble-anchor
        // Z myszą obok dymka musi zostać miejsce na przyciski (także w wąskiej szufladzie).
        className="relative max-w-[min(80%,34rem)] pointer-fine:max-w-[min(calc(100%-6rem),34rem)]"
      >
        {/* Menu stoi także przy wiadomości w drodze, tylko wyłączone: jego dołożenie po
            potwierdzeniu wysyłki wymieniłoby dymek w połowie lotu. */}
        <ContextMenu onOpenChange={setMenuOpen}>
          <ContextMenuTrigger asChild disabled={!actionable}>
            {bubble}
          </ContextMenuTrigger>
          {actionable && (
            <ContextMenuContent onCloseAutoFocus={keepTakenFocus}>
              <ContextMenuItem
                onSelect={() => {
                  if (onRequestReactions && isCoarsePointer()) onRequestReactions(message);
                  else setReactOpen(true);
                }}
              >
                <SmilePlus className="h-3.5 w-3.5" aria-hidden />
                {t("chat.react")}
              </ContextMenuItem>
              {actions.map(({ id, icon: Icon, label, pressed, destructive, run }) => (
                <Fragment key={id}>
                  {(id === "delete" || id === "report") && <ContextMenuSeparator />}
                  <ContextMenuItem
                    variant={destructive ? "destructive" : undefined}
                    onSelect={run}
                    className="pointer-coarse:min-h-11"
                  >
                    <Icon
                      className={cn("h-3.5 w-3.5", pressed && "fill-current text-brand")}
                      aria-hidden
                    />
                    {label}
                  </ContextMenuItem>
                </Fragment>
              ))}
            </ContextMenuContent>
          )}
        </ContextMenu>
        {actionable && (
          <MessageHoverActions
            mine={mine}
            myReaction={myReaction}
            reactOpen={reactOpen}
            onReactOpenChange={setReactOpen}
            menuOpen={menuOpen}
            onReact={(emoji) => onReact(message, emoji, myReaction)}
            onReply={onReply && (() => onReply(message))}
          />
        )}
      </div>
      {!deleted && (
        <MessageReactions
          reactions={reactions}
          myUserId={myUserId}
          profiles={reactorProfiles}
          mine={mine}
          overlap={!bare}
          onReact={(emoji, current) => onReact(message, emoji, current)}
        />
      )}
      {message.failed && (
        <div className="mt-1 flex items-center gap-2 px-1 text-xs text-destructive">
          {t("chat.sendFailed")}
          {onRetryFailed && (
            <button
              type="button"
              onClick={() => onRetryFailed(message)}
              className="min-h-6 font-semibold underline underline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              {t("chat.retry")}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDiscardFailed(message)}
            className="min-h-6 underline underline-offset-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          >
            {t("chat.discard")}
          </button>
        </div>
      )}
    </div>
  );
});
