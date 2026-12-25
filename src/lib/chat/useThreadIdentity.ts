// Kto jest kim w otwartej rozmowie: nazwy, zdjęcia, wzmianki, obecność i opis
// w nagłówku.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";
import { conversationDisplay, isGroupView, type ConversationDisplay } from "./display";
import { useNicknames } from "./nicknames";
import { useOnlineUsers } from "./presence";
import { buildReactorProfiles, headerSubtitle, resolveAuthorName } from "./thread";
import type { ChatMessage, ConversationView } from "./types";
import { usePeerProfiles } from "./useConversations";
import { memberMentionCandidates, mentionNameMap } from "./viewMentions";

/** Nagłówek, dopóki lista rozmów się nie wczyta. */
const PENDING_DISPLAY: ConversationDisplay = {
  isGroup: false,
  name: "...",
  avatarUrl: null,
  peerId: null,
  slug: null,
};

export function useThreadIdentity(
  conversationId: string,
  view: ConversationView | undefined,
  messages: readonly ChatMessage[],
) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const uid = user?.id;
  const online = useOnlineUsers();
  const isGroup = !!view && isGroupView(view);

  // Klucze tekstowe, bo wiersze uczestników zmieniają się z każdą wiadomością
  // i odczytem: nowa tablica odświeżałaby nazwy wzmianek we wszystkich dymkach.
  const peerKey = view?.peers.map((peer) => peer.user_id).join(",") ?? "";
  const peerIds = useMemo(() => (peerKey ? peerKey.split(",") : []), [peerKey]);
  // Kto wyszedł z kręgu, tego wiadomości zostają - i dalej mają autora.
  const formerKey = useMemo(() => {
    if (!isGroup) return "";
    const present = new Set([...peerIds, uid]);
    const senders = new Set(messages.map((message) => message.sender_id));
    return [...senders].filter((id) => !present.has(id)).join(",");
  }, [isGroup, peerIds, uid, messages]);
  // W kręgu także własny profil: bez własnego sluga nie da się wyróżnić
  // wzmianki o sobie.
  const memberIds = useMemo(
    () => (isGroup && uid ? [...peerIds, uid] : peerIds),
    [isGroup, uid, peerIds],
  );
  const profilesQ = usePeerProfiles(
    useMemo(
      () => (formerKey ? [...memberIds, ...formerKey.split(",")] : memberIds),
      [memberIds, formerKey],
    ),
  );
  const profiles = profilesQ.data;
  const profilesLoaded = !!profiles && !profilesQ.isPlaceholderData;
  const nicknames = useNicknames().data?.get(conversationId);

  // Wzmianki istnieją tylko w kręgu; w rozmowie dwóch osób obie wartości są
  // puste, więc zmemoizowane dymki nie dostają nowych propsów.
  const mentionables = useMemo(
    () => (isGroup ? memberMentionCandidates(peerIds, profiles, nicknames) : undefined),
    [isGroup, peerIds, profiles, nicknames],
  );
  const mentionNames = useMemo(
    () =>
      isGroup ? mentionNameMap(memberMentionCandidates(memberIds, profiles, nicknames)) : undefined,
    [isGroup, memberIds, profiles, nicknames],
  );
  // Były uczestnik z ukrytym profilem nie ma już skąd wziąć nazwy.
  const names = useMemo(() => {
    const unknown = profilesLoaded
      ? formerKey.split(",").filter((id) => id && !profiles?.has(id) && !nicknames?.has(id))
      : [];
    if (unknown.length === 0) return nicknames;
    const former = t("chat.thread.formerMember");
    return new Map([...(nicknames ?? []), ...unknown.map((id): [string, string] => [id, former])]);
  }, [profilesLoaded, formerKey, profiles, nicknames, t]);

  const display = view
    ? conversationDisplay(view, profiles, t("chat.group.circle"), nicknames)
    : PENDING_DISPLAY;
  const { peerId } = display;
  const peer = peerId ? profiles?.get(peerId) : undefined;

  return {
    ...display,
    isGroup,
    peerOnline: !!peerId && online.has(peerId),
    profileMeta:
      [peer?.job_title?.trim(), peer?.current_company?.trim()].filter(Boolean).join(" - ") || null,
    subtitle: headerSubtitle({ isGroup, peerIds, onlineIds: online, peerId }),
    profiles,
    names,
    mentionables,
    mentionNames,
    // Własne zdjęcie stoi przy plakietce reakcji, a profile zwracają tylko rozmówców.
    reactorProfiles: useMemo(
      () =>
        buildReactorProfiles({
          peerProfiles: profiles,
          me: user ? { id: user.id, email: user.email, metadata: user.user_metadata } : null,
          youLabel: t("chat.you"),
        }),
      [profiles, user, t],
    ),
    authorName: (senderId: string): string =>
      resolveAuthorName({
        senderId,
        myUserId: uid ?? "",
        isGroup,
        peerName: display.name,
        youLabel: t("chat.you"),
        nickname: names?.get(senderId) ?? null,
        profileName: profiles?.get(senderId)?.display_name ?? null,
      }),
  };
}

export type ThreadIdentity = ReturnType<typeof useThreadIdentity>;
