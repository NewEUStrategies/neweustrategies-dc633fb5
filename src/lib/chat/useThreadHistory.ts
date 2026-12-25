// Historia otwartej rozmowy: wczytane strony, separator nieprzeczytanych,
// oznaczanie odczytu i skok do wskazanej wiadomości.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useNotificationPreferences } from "@/lib/notifications/useNotifications";
import { firstUnreadMessageId, orderThreadMessages, type UnreadSnapshot } from "./thread";
import type { ConversationView } from "./types";
import { useAutoMarkRead } from "./useAutoMarkRead";
import { useMarkConversationRead } from "./useConversations";
import { useMessages } from "./useMessages";
import { useThreadJump, type JumpRequest } from "./useThreadJump";

export function useThreadHistory(
  conversationId: string,
  view: ConversationView | undefined,
  jumpRequest: JumpRequest | null,
) {
  const { t } = useTranslation();
  const uid = useAuth().user?.id;
  const historyQ = useMessages(conversationId, true);

  // Tyknięcie minuty: okno edycji zamyka się, a znikające wiadomości znikają,
  // także gdy w rozmowie nic się nie dzieje.
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const messages = useMemo(
    () => orderThreadMessages(historyQ.data?.pages, Date.now()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [historyQ.data, minute],
  );

  // Stan z chwili otwarcia, zanim odczyt wyzeruje licznik: separator ma zostać
  // tam, gdzie czytelnik skończył.
  const unreadRef = useRef<UnreadSnapshot | null>(null);
  if (view && !unreadRef.current) {
    unreadRef.current = {
      conversationId,
      count: view.me.unread_count,
      lastReadAt: view.me.last_read_at,
    };
  }
  const unread = unreadRef.current;
  const firstUnreadId = useMemo(
    () => firstUnreadMessageId(messages, uid, unread),
    [messages, uid, unread],
  );

  const loaded = historyQ.data !== undefined;
  const { fetchNextPage, refetch, isRefetching, isRefetchError } = historyQ;
  const { data: preferences, isPending: preferencesPending } = useNotificationPreferences();
  useAutoMarkRead({
    conversationId,
    myUserId: uid,
    // Własny dymek bez potwierdzenia stoi na końcu i zasłaniałby odczyt.
    lastMessage: messages.filter((message) => !message.pending && !message.failed).at(-1),
    historyLoaded: loaded,
    unreadCount: view?.me.unread_count ?? 0,
    // Zanim ustawienie się wczyta, nie wiadomo, czy wolno potwierdzić odczyt. Historia
    // z pamięci nie ma jeszcze wiadomości, które potwierdzenie uznałoby za przeczytane.
    enabled:
      !preferencesPending &&
      (preferences?.auto_mark_on_open ?? true) &&
      // Także pobranie wstrzymane bez sieci: `isRefetching` go nie obejmuje.
      historyQ.fetchStatus === "idle" &&
      !isRefetchError,
    markRead: useMarkConversationRead().mutate,
  });

  // Starsza strona przerywała trwające odświeżenie, a po niej cała historia uchodziła
  // za świeżą, więc najnowsze wiadomości nie dochodziły wcale. Nowa referencja po
  // odświeżeniu budzi obserwatora góry listy, który wtedy pyta jeszcze raz.
  const loadOlder = useCallback(() => {
    if (!isRefetching) void fetchNextPage({ cancelRefetch: false });
  }, [fetchNextPage, isRefetching]);
  const isLoaded = useCallback(
    (messageId: string) => messages.some((message) => message.id === messageId),
    [messages],
  );
  const jump = useThreadJump({
    request: jumpRequest,
    isLoaded,
    hasNextPage: !!historyQ.hasNextPage,
    isLoadingLatest: historyQ.isFetching && !historyQ.isFetchingNextPage,
    isFetchingNextPage: historyQ.isFetchingNextPage,
    nextPageFailed: historyQ.isFetchNextPageError,
    fetchNextPage: loadOlder,
    onExhausted: useCallback(() => toast.error(t("chat.search.jumpFailed")), [t]),
  });

  return {
    messages,
    firstUnreadId,
    unreadCount: unread?.count ?? 0,
    loaded,
    loading: historyQ.isPending,
    loadError: historyQ.isError && !loaded,
    reload: useCallback(() => void refetch(), [refetch]),
    hasOlder: !!historyQ.hasNextPage,
    loadingOlder: historyQ.isFetchingNextPage,
    olderError: historyQ.isFetchNextPageError,
    loadOlder,
    jump,
  };
}
