// Wiadomości jednej rozmowy: historia stronami, wysyłka z dymkiem widocznym od
// razu, edycja i usuwanie. Reakcje, kanał na żywo i pliki mają własne moduły;
// stąd są tylko udostępniane dalej, żeby okno rozmowy miało jeden adres.
//
// Pagination note: each page carries its own `nextCursor`, computed once at
// fetch time. Realtime/optimistic cache patches mutate only `rows`, so they
// can never corrupt hasNextPage (a length-based getNextPageParam would flip to
// "no more pages" the moment a patch changed a page's length).
import { useCallback, useEffect } from "react";
import {
  hashKey,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { chatKeys } from "./keys";
import type { ChatMessage, MessageRow } from "./types";
import {
  upsertMessageInCache,
  seedMessageInCache,
  nextCreatedAt,
  olderThan,
  removeMessageFromCache,
  unsentRows,
  type MessagesCursor,
  type MessagesPage,
  type MessagesData,
} from "./messageCache";
import { appendDraft } from "./drafts";
import { forgetUnsent, storedUnsent, storeUnsent } from "./unsentStore";
import { toAttachmentsColumn } from "./messageAttachments";
import {
  dropOutgoing,
  hasOutgoing,
  outgoingAttachments,
  outgoingPreviews,
  stashOutgoing,
  uploadOutgoing,
  wasCancelled,
  type OutgoingFile,
} from "./outbox";
import { sendErrorKey } from "./sendErrors";
import { toast } from "sonner";
import i18n from "@/lib/i18n";

export type { MessagesCursor, MessagesPage } from "./messageCache";
export { canEditMessage, EDIT_WINDOW_MS, retrySendInput } from "./messageCache";
export type { TypingEvent } from "./typingChannel";
export { useConversationAttachments, type ChatAttachmentRow } from "./useConversationAttachments";
export { useConversationChannel } from "./useConversationChannel";
export { useReactions, useToggleReaction } from "./useReactions";

const PAGE_SIZE = 40;
/** Dłużej niż odświeżenie podpisanego adresu (`useAttachmentUrl`). */
const PREVIEW_KEEP_MS = 15 * 60 * 1000;

/**
 * Wiersze bez potwierdzenia, które mają stanąć nad pierwszą stroną historii. Ten,
 * którego id przyszło z bazy, jednak doszedł - zginęła tylko odpowiedź serwera.
 */
function unconfirmedRows(
  uid: string,
  conversationId: string,
  cached: MessagesData | undefined,
  fromServer: readonly ChatMessage[],
): ChatMessage[] {
  const delivered = new Set(fromServer.map((row) => row.id));
  const live = unsentRows(cached).filter((row) => !delivered.has(row.id));
  const known = new Set(live.map((row) => row.id));
  return [...live, ...storedUnsent(uid, conversationId).filter((row) => !known.has(row.id))];
}

/** Newest-first pages; the UI flattens and reverses for display. */
export function useMessages(
  conversationId: string,
  enabled: boolean,
): UseInfiniteQueryResult<MessagesData> {
  const { user } = useAuth();
  const queryKey = chatKeys.messages(user?.id, conversationId);
  const historyQ: UseInfiniteQueryResult<MessagesData> = useInfiniteQuery({
    queryKey,
    enabled: enabled && !!user,
    staleTime: 30_000,
    // Otwarcie rozmowy zawsze pyta serwer: historia sprzed kilkunastu sekund nie ma
    // wiadomości, które potwierdzenie odczytu uznałoby za przeczytane.
    refetchOnMount: "always",
    // Nieudana paczka czeka w pamięci karty razem z plikami, więc jej dymek też.
    gcTime: Infinity,
    initialPageParam: null as MessagesCursor | null,
    queryFn: async ({ pageParam, client, queryKey }): Promise<MessagesPage> => {
      let q = supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE_SIZE);
      if (pageParam) q = q.or(olderThan(pageParam));
      const { data, error } = await q;
      if (error) throw error;
      const rows = data ?? [];
      // Także starsze strony: w żywym kręgu dostarczony wiersz bywa już za pierwszą.
      if (user) forgetUnsent(user.id, (id) => rows.some((row) => row.id === id));
      const last = rows[rows.length - 1];
      return {
        rows: pageParam
          ? rows
          : [
              ...(user
                ? unconfirmedRows(
                    user.id,
                    conversationId,
                    client.getQueryData<MessagesData>(queryKey),
                    rows,
                  )
                : []),
              ...rows,
            ],
        nextCursor:
          rows.length === PAGE_SIZE && last ? { createdAt: last.created_at, id: last.id } : null,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });

  // Ponowne otwarcie pobiera każdą zapamiętaną stronę po kolei, więc po zamknięciu
  // rozmowy zostaje tylko pierwsza; stoją na niej także wiersze niewysłane.
  const client = useQueryClient();
  const historyHash = hashKey(queryKey);
  useEffect(
    () => () => {
      const query = client.getQueryCache().get<MessagesData>(historyHash);
      const data = query?.state.data;
      if (!data || data.pages.length < 2 || query.getObserversCount() > 0) return;
      query.setData(
        { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) },
        { updatedAt: query.state.dataUpdatedAt, manual: true },
      );
    },
    [client, historyHash],
  );
  return historyQ;
}

/** Zapis, który utknął w sieci, nie zatrzyma następnych na dłużej. */
const INSERT_TURN_MS = 10_000;
const lastTurn = new Map<string, Promise<unknown>>();

/**
 * Zapisy jednej rozmowy idą po kolei, bo o miejscu w wątku decyduje czas serwera,
 * a po powrocie sieci wszystkie wstrzymane wiadomości ruszają naraz. Wgrywanie plików
 * zostaje poza kolejką: tekst napisany po paczce zdjęć nie czeka, aż się wgra.
 */
function insertInTurn<T>(conversationId: string, insert: () => Promise<T>): Promise<T> {
  const start = lastTurn.get(conversationId) ?? Promise.resolve();
  const current = start.then(insert);
  // Limit biegnie od początku własnej kolejki, a nie od chwili ustawienia się w niej.
  const limit = start.then(() => new Promise((resolve) => setTimeout(resolve, INSERT_TURN_MS)));
  lastTurn.set(
    conversationId,
    Promise.race([current, limit]).catch(() => undefined),
  );
  return current;
}

export interface SendMessageInput {
  /**
   * Id nowego wiersza nadane przez okno rozmowy. Dzięki niemu ponowienie po
   * zgubionej odpowiedzi serwera trafia w ten sam wiersz, zamiast wysłać drugi.
   */
  id?: string;
  conversationId: string;
  kind: "text" | "image" | "file" | "audio";
  /** Text body; doubles as an attachment caption for image/file/audio kinds. */
  body?: string;
  /**
   * Paczka zdjęć i dokumentów jeszcze niewgranych (wymaga `id`). Przy ponowieniu
   * pole jest puste: pliki czekają w `outbox` pod id wiadomości.
   */
  files?: readonly OutgoingFile[];
  /** Jeden plik już wgrany do magazynu - głosówka. */
  attachment?: { path: string; name: string; mime: string; size: number; duration?: number };
  replyToId?: string | null;
  /** True when this message was forwarded from another conversation. */
  forwarded?: boolean;
}

/**
 * `keepFailed: false` dla wysyłki spoza okna rozmowy (przekazanie, wątek z klubu):
 * ponawia się ją tam, skąd wyszła, więc nieudany dymek byłby drugą kopią do wysłania.
 */
export function useSendMessage({ keepFailed = true }: { keepFailed?: boolean } = {}) {
  const qc = useQueryClient();
  const { user, tenantId } = useAuth();

  return useMutation({
    mutationFn: async (input: SendMessageInput): Promise<MessageRow> => {
      if (!user) throw new Error("chat: auth required");
      if (!tenantId) throw new Error("chat: tenant not resolved");
      // Dymek już stoi w wątku; pliki idą do magazynu pod nim (`outbox`).
      const files =
        input.id && hasOutgoing(input.id)
          ? await uploadOutgoing(input.id, {
              tenantId,
              conversationId: input.conversationId,
              userId: user.id,
            })
          : null;
      const { data, error } = await insertInTurn(input.conversationId, async () =>
        supabase
          .from("messages")
          .insert({
            ...(input.id ? { id: input.id } : {}),
            conversation_id: input.conversationId,
            tenant_id: tenantId,
            sender_id: user.id,
            kind: input.kind,
            body: input.body ?? null,
            // Paczka: dawne kolumny `attachment_*` wypełnia serwer pierwszym plikiem.
            ...(files
              ? { attachments: toAttachmentsColumn(files) }
              : {
                  attachment_path: input.attachment?.path ?? null,
                  attachment_name: input.attachment?.name ?? null,
                  attachment_mime: input.attachment?.mime ?? null,
                  attachment_size: input.attachment?.size ?? null,
                  attachment_duration: input.attachment?.duration ?? null,
                }),
            reply_to_id: input.replyToId ?? null,
            forwarded: input.forwarded ?? false,
          })
          .select("*")
          .single(),
      );
      if (!error) return data;
      if (error.code !== "23505" || !input.id) throw error;
      // Poprzednia próba doszła, zginęła tylko odpowiedź.
      const sent = await supabase.from("messages").select("*").eq("id", input.id).maybeSingle();
      if (!sent.data) throw sent.error ?? error;
      return sent.data;
    },
    onMutate: async (input) => {
      if (!user) return { tempId: "", conversationId: input.conversationId, reload: false };
      const key = chatKeys.messages(user.id, input.conversationId);
      // Bez wczytanej historii nowa wiadomość staje się w pamięci całą rozmową,
      // a przerwany niżej odczyt sam nie wróci - w obu wypadkach historię trzeba
      // doczytać po wysyłce.
      const cached = qc.getQueryState(key);
      const reload = !cached?.data || cached.isInvalidated || cached.fetchStatus !== "idle";
      // Cancel any in-flight fetch (initial history load or a background
      // refetch) BEFORE seeding the optimistic row. A brand-new conversation
      // has no cached history yet, so its first send races the initial
      // fetch: without this cancel, that fetch would resolve afterwards with
      // pre-insert (empty) rows and silently overwrite the optimistic /
      // server message the moment it lands - the bug that dropped the first
      // message of a freshly created thread.
      await qc.cancelQueries({ queryKey: key });
      const tempId = input.id ?? crypto.randomUUID();
      if (input.files?.length) {
        stashOutgoing(tempId, input.files, {
          onCancel: () =>
            qc.setQueryData<MessagesData>(key, (old) => removeMessageFromCache(old, tempId)),
          onPageClose: () => {
            if (input.body) appendDraft(user.id, input.conversationId, input.body);
          },
        });
      }
      const outgoing = outgoingAttachments(tempId);
      const optimistic: ChatMessage = {
        id: tempId,
        conversation_id: input.conversationId,
        // Bez tenanta wysyłka się nie uda, ale pole jest już puste: treść musi zostać
        // w dymku do ponowienia. Wiersz w bazie i tak stempluje serwer.
        tenant_id: tenantId ?? "",
        sender_id: user.id,
        kind: input.kind,
        body: input.body ?? null,
        attachments: outgoing.length > 0 ? toAttachmentsColumn(outgoing) : null,
        attachment_path: input.attachment?.path ?? null,
        attachment_name: input.attachment?.name ?? null,
        attachment_mime: input.attachment?.mime ?? null,
        attachment_size: input.attachment?.size ?? null,
        attachment_duration: input.attachment?.duration ?? null,
        reply_to_id: input.replyToId ?? null,
        forwarded: input.forwarded ?? false,
        edited_at: null,
        deleted_at: null,
        // The server stamps the real value from the conversation TTL; the
        // optimistic row never expires client-side within its short lifetime.
        expires_at: null,
        created_at: nextCreatedAt(qc.getQueryData<MessagesData>(key)),
        pending: true,
      };
      qc.setQueryData<MessagesData>(key, (old) => seedMessageInCache(old, optimistic));
      // Tylko z id: bez niego kopii nie da się rozpoznać w historii. Paczka plików
      // nie przeżyje przeładowania karty, więc nie obiecujemy jej ponowienia.
      if (keepFailed && input.id && outgoing.length === 0) storeUnsent(user.id, optimistic);
      return { tempId, conversationId: input.conversationId, reload };
    },
    onSuccess: (row, _input, ctx) => {
      if (!user || !ctx) return;
      forgetUnsent(user.id, (id) => id === ctx.tempId);
      // Zdjęcie zostaje na ekranie z lokalnego podglądu, bez mrugnięcia; podpisany
      // adres zastąpi go przy pierwszym odświeżeniu.
      for (const [path, url] of outgoingPreviews(ctx.tempId)) {
        qc.setQueryData(chatKeys.attachmentUrl(path), url);
      }
      dropOutgoing(ctx.tempId, PREVIEW_KEEP_MS);
      const key = chatKeys.messages(user.id, ctx.conversationId);
      qc.setQueryData<MessagesData>(key, (old) =>
        seedMessageInCache(old, row, { replaceId: ctx.tempId || undefined }),
      );
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user.id) });
    },
    onError: (err, _input, ctx) => {
      const cancelled = !!ctx?.tempId && wasCancelled(ctx.tempId);
      // Powód, który użytkownik może usunąć (limit, blokada, rozmiar), mówimy
      // wprost. Pozostałe błędy widać po samym dymku z „Wyślij ponownie".
      const reason = cancelled ? null : sendErrorKey(err);
      if (reason) toast.error(i18n.t(reason));
      if (cancelled || !keepFailed) dropOutgoing(ctx?.tempId ?? "");
      if (!user || !ctx?.tempId) return;
      const key = chatKeys.messages(user.id, ctx.conversationId);
      qc.setQueryData<MessagesData>(key, (old) => {
        if (!old) return old;
        const pages = old.pages.map((page) => ({
          ...page,
          rows: page.rows.flatMap((m) => {
            // Wiersz bez `pending` potwierdził już kanał na żywo.
            if (m.id !== ctx.tempId || !m.pending) return [m];
            return keepFailed && !cancelled ? [{ ...m, pending: false, failed: true }] : [];
          }),
        }));
        return { ...old, pages };
      });
    },
    onSettled: (_row, _err, _input, ctx) => {
      if (!user || !ctx?.tempId) return;
      const queryKey = chatKeys.messages(user.id, ctx.conversationId);
      // Odczyt zaczęty w trakcie wysyłki (powrót sieci) nie zna jej wyniku.
      if (ctx.reload || qc.isFetching({ queryKey })) void qc.invalidateQueries({ queryKey });
    },
  });
}

/** Edit an own text message (server trigger re-checks the 5-minute window). */
export function useEditMessage(conversationId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: { messageId: string; body: string }): Promise<MessageRow> => {
      const { data, error } = await supabase
        .from("messages")
        .update({ body: input.body })
        .eq("id", input.messageId)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (row) => {
      if (!user) return;
      const key = chatKeys.messages(user.id, conversationId);
      qc.setQueryData<MessagesData>(key, (old) =>
        upsertMessageInCache(old, row, { insertIfMissing: false }),
      );
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user.id) });
    },
  });
}

/** Unsend: wipes content, keeps a tombstone ("message deleted") in place. */
export function useDeleteMessage(conversationId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (messageId: string): Promise<MessageRow> => {
      const { data, error } = await supabase
        .from("messages")
        .update({
          deleted_at: new Date().toISOString(),
          body: null,
          attachment_path: null,
          attachment_name: null,
          attachment_mime: null,
          attachment_size: null,
          attachment_duration: null,
        })
        .eq("id", messageId)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (row) => {
      if (!user) return;
      const key = chatKeys.messages(user.id, conversationId);
      qc.setQueryData<MessagesData>(key, (old) =>
        upsertMessageInCache(old, row, { insertIfMissing: false }),
      );
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user.id) });
    },
  });
}

/** Remove a failed optimistic message from the cache (retry is a fresh send). */
export function useDiscardFailedMessage(conversationId: string) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const uid = user?.id;
  // Stable identity - consumed by memoized bubbles via ChatWindow callbacks.
  return useCallback(
    (messageId: string) => {
      if (!uid) return;
      forgetUnsent(uid, (id) => id === messageId);
      const key = chatKeys.messages(uid, conversationId);
      qc.setQueryData<MessagesData>(key, (old) => removeMessageFromCache(old, messageId));
    },
    [uid, conversationId, qc],
  );
}
