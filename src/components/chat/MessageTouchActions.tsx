// Molekuła: rząd działań pod dotkniętym dymkiem (cele 44 px).
//
// Przyciski obok dymka pokazują się po najechaniu, więc na dotyku ich nie ma.
// Ten sam zestaw co w menu dymka stoi tu wprost pod nim; geometria dymka
// i awatara się nie zmienia.
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { SmilePlus } from "lucide-react";
import { QUICK_REACTIONS } from "@/lib/chat/emojiQuick";
import type { ChatMessage } from "@/lib/chat/types";
import { cn } from "@/lib/utils";
import { messageActions, type MessageActionState } from "./messageActions";

export type TouchActionsMode = "actions" | "react";

export interface MessageTouchActionsProps extends MessageActionState {
  ref?: Ref<HTMLDivElement>;
  /** Cel `aria-controls` przełącznika dla czytników ekranu. */
  id: string;
  myReaction: string | null;
  mode: TouchActionsMode;
  onModeChange: (mode: TouchActionsMode) => void;
  onClose: () => void;
  onReact: (message: ChatMessage, emoji: string, current: string | null) => void;
}

const BUTTON_CLASS =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-muted active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function ActionButton({
  label,
  pressed,
  className,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  className?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(BUTTON_CLASS, className)}
      aria-label={label}
      aria-pressed={pressed}
    >
      {children}
    </button>
  );
}

export function MessageTouchActions(props: MessageTouchActionsProps) {
  const { ref, id, message, mine, myReaction, mode, onModeChange, onClose, onReact } = props;
  const { t } = useTranslation();
  const reacting = mode === "react";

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
          // Escape w doku zamyka szufladę: ta słucha na dokumencie, razem
          // z Reactem, i ustępuje tylko `defaultPrevented`.
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className={cn(
          "flex min-w-0 flex-wrap rounded-[14px] bg-[var(--chat-peer-surface)] shadow-md ring-1 ring-border/60",
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150",
          mine && "ml-auto justify-end",
        )}
      >
        {/* Zostaje na miejscu w obu trybach: podmiana na emotki nie gubi fokusu
            i da się z niej wrócić. */}
        <ActionButton
          label={t("chat.react")}
          pressed={reacting}
          className={reacting ? "bg-muted text-foreground" : undefined}
          onClick={() => onModeChange(reacting ? "actions" : "react")}
        >
          <SmilePlus className="h-5 w-5" aria-hidden />
        </ActionButton>
        {reacting
          ? QUICK_REACTIONS.map((emoji) => (
              <ActionButton
                key={emoji}
                label={emoji}
                pressed={myReaction === emoji}
                className={cn("text-xl leading-none", myReaction === emoji && "bg-muted")}
                onClick={run(() => onReact(message, emoji, myReaction))}
              >
                {emoji}
              </ActionButton>
            ))
          : messageActions(props, t).map((action) => (
              <ActionButton
                key={action.id}
                label={action.label}
                pressed={action.pressed}
                className={cn(
                  action.pressed && "text-brand",
                  action.destructive && "text-destructive",
                )}
                onClick={run(action.run)}
              >
                <action.icon
                  className={cn("h-5 w-5", action.pressed && "fill-current")}
                  aria-hidden
                />
              </ActionButton>
            ))}
      </div>
    </div>
  );
}
