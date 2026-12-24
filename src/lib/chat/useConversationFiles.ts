// Pliki rozmowy od najnowszych: pobrane strony połączone z wczytanym wątkiem, więc
// nowy plik jest na liście od razu, a usunięty znika bez odświeżania.
import { useMemo } from "react";
import { mergeMediaMessages, type MediaMessage } from "./conversationMedia";
import { useConversationAttachments } from "./useConversationAttachments";
import { useMessages } from "./useMessages";

export interface ConversationFiles {
  readonly messages: readonly MediaMessage[];
  readonly loading: boolean;
  readonly failed: boolean;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  /** Następna strona albo ponowienie po błędzie. */
  readonly loadMore: () => void;
}

export function useConversationFiles(conversationId: string, enabled: boolean): ConversationFiles {
  const thread = useMessages(conversationId, enabled).data;
  const history = useConversationAttachments(conversationId, enabled);
  const { data, isError, isFetchNextPageError, fetchNextPage, refetch } = history;
  const messages = useMemo(
    () => mergeMediaMessages(thread?.pages.flatMap((page) => page.rows) ?? [], data ?? []),
    [thread, data],
  );
  return {
    messages,
    loading: history.isLoading,
    failed: isError,
    hasMore: history.hasNextPage,
    loadingMore: history.isFetching,
    loadMore: () => void (isError && !isFetchNextPageError ? refetch() : fetchNextPage()),
  };
}
