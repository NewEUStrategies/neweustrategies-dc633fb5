// Dane listy rozmów w jednym miejscu dla strony /messages i szuflady doku.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";
import { conversationDisplay, type ConversationDisplay } from "./display";
import type { InboxNames } from "./inbox";
import { minimizedChatsStore } from "./minimizedChats";
import { useNicknames } from "./nicknames";
import type { ConversationView } from "./types";
import { splitArchived, useConversations, usePeerProfiles } from "./useConversations";
import { listPeerIds } from "./viewMentions";

const NO_VIEWS: ConversationView[] = [];

export function useInbox() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const uid = user?.id;
  const conversationsQ = useConversations();
  const nicknames = useNicknames().data;
  const views = conversationsQ.data ?? NO_VIEWS;
  const peerIds = useMemo(() => (uid ? listPeerIds(views, uid) : []), [views, uid]);
  const profiles = usePeerProfiles(peerIds).data;
  const circleName = t("chat.group.circle");
  const names = useMemo(
    (): InboxNames => ({ profiles, nicknames, circleName }),
    [profiles, nicknames, circleName],
  );
  const { active, archived } = useMemo(() => splitArchived(views), [views]);
  const byId = useMemo(() => new Map(views.map((view) => [view.conversation.id, view])), [views]);

  /** Nazwa i zdjęcie rozmowy; `null`, gdy nie ma jej na liście. */
  const displayOf = (conversationId: string): ConversationDisplay | null => {
    const view = byId.get(conversationId);
    return view
      ? conversationDisplay(view, profiles, circleName, nicknames?.get(conversationId))
      : null;
  };

  const loaded = conversationsQ.data !== undefined;

  /** Rozmowa spoza listy nie miałaby czego przywracać, więc nie zostawia pigułki. */
  const minimize = (conversationId: string): void => {
    if (loaded && !byId.has(conversationId)) return;
    const shown = displayOf(conversationId);
    minimizedChatsStore.minimize({
      id: conversationId,
      name: shown?.name ?? t("chat.title"),
      avatarUrl: shown?.avatarUrl ?? null,
    });
  };

  return {
    views,
    active,
    archived,
    byId,
    names,
    displayOf,
    minimize,
    loaded,
    failed: conversationsQ.isError,
    retry: () => void conversationsQ.refetch(),
  };
}

export type Inbox = ReturnType<typeof useInbox>;
