// Działania na wiadomościach otwartej rozmowy. Referencje są stabilne: dymki są
// zmemoizowane, a nowy handler przerysowałby cały wątek.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { dropOutgoing, hasOutgoing } from "./outbox";
import { useToggleStar } from "./stars";
import type { ChatMessage } from "./types";
import {
  retrySendInput,
  useDeleteMessage,
  useDiscardFailedMessage,
  useSendMessage,
  useToggleReaction,
  type SendMessageInput,
} from "./useMessages";

export function useMessageActions(
  conversationId: string,
  /** Woła się tuż przed wysyłką, gdy pole ma jeszcze treść. */
  beforeSend: (messageId: string, input: SendMessageInput) => void,
) {
  const { t } = useTranslation();
  const { mutate: sendMessage } = useSendMessage();
  const { mutate: toggleReaction } = useToggleReaction(conversationId);
  const { mutate: toggleStar } = useToggleStar(conversationId);
  const { mutate: deleteMessage } = useDeleteMessage(conversationId);
  const discardFailed = useDiscardFailedMessage(conversationId);

  return {
    send: useCallback(
      (input: SendMessageInput) => {
        // Id nadane tutaj: ponowienie po zgubionej odpowiedzi trafia w ten sam wiersz.
        const id = crypto.randomUUID();
        beforeSend(id, input);
        sendMessage({ ...input, id });
      },
      [beforeSend, sendMessage],
    ),
    retry: useCallback(
      (message: ChatMessage) => {
        const input = retrySendInput(message, hasOutgoing);
        if (!input) return;
        discardFailed(message.id);
        sendMessage(input);
      },
      [discardFailed, sendMessage],
    ),
    discard: useCallback(
      (message: ChatMessage) => {
        discardFailed(message.id);
        dropOutgoing(message.id);
      },
      [discardFailed],
    ),
    react: useCallback(
      (message: ChatMessage, emoji: string, current: string | null) =>
        toggleReaction(
          { messageId: message.id, emoji, current },
          {
            onError: () => toast.error(t("chat.reactions.error")),
          },
        ),
      [toggleReaction, t],
    ),
    star: useCallback(
      (message: ChatMessage, starred: boolean) =>
        toggleStar(
          { messageId: message.id, starred },
          {
            onError: () => toast.error(t("chat.star.error")),
          },
        ),
      [toggleStar, t],
    ),
    remove: useCallback(
      (message: ChatMessage) =>
        deleteMessage(message.id, {
          onError: () => toast.error(t("chat.deleteError")),
        }),
      [deleteMessage, t],
    ),
  };
}
