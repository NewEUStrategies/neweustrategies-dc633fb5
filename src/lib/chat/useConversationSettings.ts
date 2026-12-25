// Ustawienia rozmowy z menu w nagłówku: stan, zapis i komunikat o wyniku.
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { ConversationView } from "./types";
import { useBlockUser, useMyBlocks, useUnblockUser } from "./useBlocks";
import {
  isMuted,
  useClearConversationHistory,
  useMarkConversationRead,
  useSetConversationArchived,
  useSetConversationMuted,
  useSetConversationPinned,
  useSetMessageTtl,
} from "./useConversations";

export function useConversationSettings(
  conversationId: string,
  view: ConversationView | undefined,
  /** `null` w kręgu: blokuje się osobę, nie rozmowę. */
  peerId: string | null,
) {
  const { t } = useTranslation();
  const setPinned = useSetConversationPinned();
  const setArchived = useSetConversationArchived();
  const setMuted = useSetConversationMuted();
  const setTtl = useSetMessageTtl();
  const clearHistory = useClearConversationHistory();
  const markRead = useMarkConversationRead();
  // Widać wyłącznie własne blokady; odwrotny kierunek egzekwuje serwer.
  const blocks = useMyBlocks().data;
  const block = useBlockUser();
  const unblock = useUnblockUser();

  const pinned = !!view?.me.pinned_at;
  const archived = !!view?.me.archived_at;
  const peerBlocked = !!peerId && !!blocks?.has(peerId);
  const onError = () => toast.error(t("chat.menu.error"));

  return {
    pinned,
    archived,
    peerBlocked,
    muted: !!view && isMuted(view),
    unread: (view?.me.unread_count ?? 0) > 0,
    ttlSeconds: view?.conversation.message_ttl_seconds ?? null,
    unblocking: unblock.isPending,
    togglePin: () =>
      setPinned.mutate(
        { conversationId, pinned: !pinned },
        {
          onError: (error) =>
            toast.error(
              t(error.message.includes("pin limit") ? "chat.menu.pinLimit" : "chat.menu.error"),
            ),
        },
      ),
    toggleArchive: () =>
      setArchived.mutate(
        { conversationId, archived: !archived },
        {
          onSuccess: () =>
            toast.success(t(archived ? "chat.menu.unarchived" : "chat.menu.archived")),
          onError,
        },
      ),
    mute: (seconds: number | null) => setMuted.mutate({ conversationId, seconds }, { onError }),
    setTtl: (ttlSeconds: number | null) =>
      setTtl.mutate(
        { conversationId, ttlSeconds },
        {
          onSuccess: () => toast.success(t("chat.disappearing.saved")),
          onError,
        },
      ),
    clearHistory: () =>
      clearHistory.mutate(
        { conversationId },
        {
          onSuccess: () => toast.success(t("chat.menu.cleared")),
          onError,
        },
      ),
    markRead: () => markRead.mutate(conversationId, { onError }),
    toggleBlock: () => {
      if (!peerId) return;
      (peerBlocked ? unblock : block).mutate(peerId, {
        onError: () => toast.error(t("chat.block.error")),
      });
    },
  };
}

export type ConversationSettings = ReturnType<typeof useConversationSettings>;
