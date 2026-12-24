// Otwarta rozmowa NA ŻYWO: wiadomości, reakcje, znaczniki odczytu, pseudonimy
// i „pisze...". Zdarzenia łatają cache, a pobranie jest potrzebne tylko tam,
// gdzie zdarzenia mogły przepaść: przy wejściu do wątku i po przerwie w łączu.
import { useCallback, useEffect, useRef } from "react";
import { hashKey, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { refreshConversationList, refreshConversationMembers } from "./conversationList";
import { chatKeys } from "./keys";
import { upsertMessageInCache, type MessagesData } from "./messageCache";
import { coalesceRefresh, refetchAfterCurrent } from "./queryRefresh";
import {
  acquireTypingChannel,
  releaseTypingChannel,
  sendTypingBroadcast,
  type TypingEvent,
} from "./typingChannel";
import type { ConversationRow, MessageRow, ReactionRow } from "./types";
import { forgetUnsent } from "./unsentStore";
import { applyReactionEvent, refreshReactions } from "./useReactions";

type MessagesPatch = (data: MessagesData | undefined) => MessagesData | undefined;

/**
 * Łatki historii odporne na trwające pobranie. Pobranie (odświeżenie albo starsza
 * strona) kończy się podmianą całości na stan sprzed zdarzenia, więc łatki
 * z tego czasu nakładamy jeszcze raz. Dzieje się to przed renderem, dlatego
 * wiersz nie znika na chwilę i dymek nie montuje się od nowa.
 */
function historyPatcher(qc: QueryClient, uid: string, conversationId: string) {
  const queryKey = chatKeys.messages(uid, conversationId);
  const queryHash = hashKey(queryKey);
  let duringFetch: MessagesPatch[] = [];
  const stop = qc.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.query.queryHash !== queryHash) return;
    const { action } = event;
    if (action.type === "fetch") duringFetch = [];
    if (action.type !== "success" || action.manual || duringFetch.length === 0) return;
    const patches = duringFetch;
    duringFetch = [];
    qc.setQueryData<MessagesData>(queryKey, (data) =>
      patches.reduce((patched, patch) => patch(patched), data),
    );
  });
  return {
    apply(patch: MessagesPatch): void {
      if (qc.isFetching({ queryKey })) duringFetch.push(patch);
      qc.setQueryData<MessagesData>(queryKey, patch);
    },
    stop,
  };
}

const hasFiles = ({ kind }: Pick<MessageRow, "kind">): boolean =>
  kind === "image" || kind === "file";

/**
 * Kanał zdarzeń bazy jest osobny na każdy montaż (serwer -> klient, nie ma czego
 * dzielić), a „pisze..." idzie wspólnym kanałem rozmowy. Zależności efektów to
 * samo id użytkownika, więc odświeżenie tokenu nie zrywa kanału.
 *
 * `sendTyping` ma stałą tożsamość; `sendTyping(false)` gasi wskaźnik od razu.
 */
export function useConversationChannel(
  conversationId: string,
  enabled: boolean,
  onTyping: (event: TypingEvent) => void,
): { sendTyping: (typing?: boolean) => void } {
  const qc = useQueryClient();
  const { user } = useAuth();
  const uid = user?.id;
  const onTypingRef = useRef(onTyping);
  onTypingRef.current = onTyping;
  const sendRef = useRef<(typing: boolean) => void>(() => {});

  useEffect(() => {
    if (!enabled || !uid) return;
    const history = historyPatcher(qc, uid, conversationId);
    const filter = `conversation_id=eq.${conversationId}`;
    let subscribedBefore = false;

    const refreshFiles = () =>
      void qc.invalidateQueries({ queryKey: chatKeys.attachments(uid, conversationId) });

    const channel = supabase
      .channel(`chat-conv-db:${conversationId}:${Math.random().toString(36).slice(2, 10)}`)
      .on<MessageRow>(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter },
        ({ new: row }) => {
          // Pusty wiersz: Realtime tak zgłasza brak uprawnienia do odczytu.
          if (!row.id) return;
          history.apply((data) => upsertMessageInCache(data, row));
          if (row.sender_id === uid) forgetUnsent(uid, (id) => id === row.id);
          if (hasFiles(row)) refreshFiles();
        },
      )
      .on<MessageRow>(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter },
        ({ new: row }) => {
          if (!row.id) return;
          // Edycja albo usunięcie wiadomości spoza wczytanych stron nie może
          // przenieść jej na koniec wątku.
          history.apply((data) => upsertMessageInCache(data, row, { insertIfMissing: false }));
          if (hasFiles(row)) refreshFiles();
        },
      )
      .on<ReactionRow>(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_reactions", filter },
        (payload) => applyReactionEvent(qc, uid, conversationId, payload),
      )
      .on<ConversationRow>(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${conversationId}`,
        },
        ({ new: row }) => refreshConversationMembers(qc, uid, row),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversation_nicknames", filter },
        () => void qc.invalidateQueries({ queryKey: chatKeys.nicknames(uid) }),
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // Także za pierwszym razem: wątek otwarty ponownie pokazuje historię
        // sprzed zamknięcia, a pobranie przy wejściu wyprzedza kanał.
        coalesceRefresh(qc, `messages:${uid}:${conversationId}`, () =>
          refetchAfterCurrent(qc, chatKeys.messages(uid, conversationId)),
        );
        refreshReactions(qc, uid, conversationId);
        if (subscribedBefore) {
          refreshConversationList(qc, uid);
          void qc.invalidateQueries({ queryKey: chatKeys.nicknames(uid) });
        }
        subscribedBefore = true;
      });

    return () => {
      history.stop();
      void supabase.removeChannel(channel);
    };
  }, [conversationId, enabled, uid, qc]);

  useEffect(() => {
    if (!enabled || !uid) return;
    const listener = (event: TypingEvent) => {
      if (event.userId !== uid) onTypingRef.current(event);
    };
    acquireTypingChannel(conversationId, listener);
    sendRef.current = (typing) => sendTypingBroadcast(conversationId, uid, typing);
    return () => {
      sendRef.current = () => {};
      releaseTypingChannel(conversationId, listener);
    };
  }, [conversationId, enabled, uid]);

  const sendTyping = useCallback((typing: boolean = true) => sendRef.current(typing), []);
  return { sendTyping };
}
