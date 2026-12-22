// Molekuła: rząd działań pod dotkniętym dymkiem (cele 44 px).
//
// Boczny rząd z `MessageBubble` pokazuje się po najechaniu, więc na dotyku był
// niewidoczny, a mimo to przyjmował stuknięcia. Ten sam zestaw działań stoi tu
// wprost pod dymkiem; geometria dymka i awatara się nie zmienia.
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  Copy,
  Flag,
  Forward,
  Pencil,
  Reply,
  SmilePlus,
  Star,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { copyMessage } from "@/lib/chat/copyMessage";
import { QUICK_REACTIONS } from "@/lib/chat/emojiQuick";
import type { MentionNames } from "@/lib/chat/messageMentions";
import type { ChatMessage } from "@/lib/chat/types";
import { cn } from "@/lib/utils";

export type TouchActionsMode = "actions" | "react";

export interface MessageTouchActionsProps {
  ref?: Ref<HTMLDivElement>;
  /** Cel `aria-controls` przełącznika dla czytników ekranu. */
  id: string;
  message: ChatMessage;
  mine: boolean;
  editable: boolean;
  starred: boolean;
  /** Krąg: slug -> nazwa członka, do kopii treści. */
  mentionNames?: MentionNames;
  myReaction: string | null;
  mode: TouchActionsMode;
  onModeChange: (mode: TouchActionsMode) => void;
  onClose: () => void;
  onReact: (message: ChatMessage, emoji: string, current: string | null) => void;
  onReply?: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onToggleStar?: (message: ChatMessage, starred: boolean) => void;
  onForward?: (message: ChatMessage) => void;
  onReport?: (message: ChatMessage) => void;
}

const BUTTON_CLASS =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function ActionButton({
  icon: Icon,
  label,
  pressed,
  className,
  iconClassName,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  pressed?: boolean;
  className?: string;
  iconClassName?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(BUTTON_CLASS, className)}
      aria-label={label}
      aria-pressed={pressed}
    >
      <Icon className={cn("h-5 w-5", iconClassName)} aria-hidden />
    </button>
  );
}

export function MessageTouchActions({
  ref,
  id,
  message,
  mine,
  editable,
  starred,
  mentionNames,
  myReaction,
  mode,
  onModeChange,
  onClose,
  onReact,
  onReply,
  onEdit,
  onDelete,
  onToggleStar,
  onForward,
  onReport,
}: MessageTouchActionsProps) {
  const { t } = useTranslation();
  const reacting = mode === "react";
  const { body } = message;

  // Najpierw zamknięcie, potem działanie: zamknięcie oddaje fokus przełącznikowi,
  // a edycja i usunięcie zabierają go dalej - do pola wpisywania albo dialogu.
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <div className="mt-1 flex gap-1.5">
      {/* Ta sama rozpórka co pod awatarem, więc rząd równa się z dymkiem. */}
      {!mine && <span className="w-5 shrink-0" aria-hidden />}
      <div
        ref={ref}
        id={id}
        role="group"
        aria-label={t("chat.messageActions")}
        // Historia jest dziennikiem `aria-live` - rząd nie jest nową wiadomością.
        aria-live="off"
        // Globalny kolor ikon witryny nadpisałby czerwień kosza i kolor gwiazdki.
        data-icon-inherit
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          // Escape w oknie rozmowy zamyka całe okno, a w doku - szufladę: ta słucha na
          // dokumencie, razem z Reactem, i ustępuje tylko `defaultPrevented`.
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className={cn(
          "flex min-w-0 flex-wrap rounded-[6px] border border-border/60 bg-card shadow-sm",
          mine && "ml-auto justify-end",
        )}
      >
        {/* Zostaje na miejscu w obu trybach: podmiana na emotki nie gubi fokusu
            i da się z niej wrócić. */}
        <ActionButton
          icon={SmilePlus}
          label={t("chat.react")}
          pressed={reacting}
          className={reacting ? "bg-muted text-foreground" : undefined}
          onClick={() => onModeChange(reacting ? "actions" : "react")}
        />
        {reacting ? (
          QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={run(() => onReact(message, emoji, myReaction))}
              className={cn(
                BUTTON_CLASS,
                "text-xl leading-none",
                myReaction === emoji && "bg-muted",
              )}
              aria-label={emoji}
              aria-pressed={myReaction === emoji}
            >
              {emoji}
            </button>
          ))
        ) : (
          <>
            {onReply && (
              <ActionButton
                icon={Reply}
                label={t("chat.reply")}
                onClick={run(() => onReply(message))}
              />
            )}
            {body && (
              <ActionButton
                icon={Copy}
                label={t("chat.copyMessage")}
                onClick={run(() => void copyMessage(body, t, mentionNames))}
              />
            )}
            {onToggleStar && (
              <ActionButton
                icon={Star}
                label={starred ? t("chat.star.remove") : t("chat.star.add")}
                pressed={starred}
                className={starred ? "text-brand" : undefined}
                iconClassName={starred ? "fill-current" : undefined}
                onClick={run(() => onToggleStar(message, starred))}
              />
            )}
            {onForward && message.kind === "text" && (
              <ActionButton
                icon={Forward}
                label={t("chat.forward.action")}
                onClick={run(() => onForward(message))}
              />
            )}
            {editable && (
              <ActionButton
                icon={Pencil}
                label={t("chat.editMessage")}
                onClick={run(() => onEdit(message))}
              />
            )}
            {mine && (
              <ActionButton
                icon={Trash2}
                label={t("chat.deleteMessage")}
                className="text-destructive"
                onClick={run(() => onDelete(message))}
              />
            )}
            {!mine && onReport && (
              <ActionButton
                icon={Flag}
                label={t("chat.reportMessage")}
                onClick={run(() => onReport(message))}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
