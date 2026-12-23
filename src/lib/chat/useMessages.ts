// Messages data layer for a single conversation: infinite history, optimistic
// send, editing, unsend (soft delete), reactions and the per-conversation
// realtime channel (messages + reactions + read receipts + typing broadcast).
//
// Pagination note: each page carries its own `nextCursor`, computed once at
// fetch time. Realtime/optimistic cache patches mutate only `rows`, so they
// can never corrupt hasNextPage (a length-based getNextPageParam would flip to
// "no more pages" the moment a patch changed a page's length).
import { useCallback, useEffect, useRef } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type UseInfiniteQueryResult,
  type UseQueryResult,
  useQuery,
} from "@tanstack/react-query";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { expertRequestErrorMessage } from "./expertRequestErrors";
import { chatKeys } from "./keys";
import type { ChatMessage, MessageRow, ReactionRow } from "./types";
import {
  upsertMessageInCache,
  seedMessageInCache,
  removeMessageFromCache,
  unsentRows,
  type MessagesCursor,
  type MessagesPage,
  type MessagesData,
} from "./messageCache";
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

// Re-exported so existing consumers (ChatWindow, /messages) keep their import
// path; the implementations now live in the pure, unit-tested messageCache.
export type { MessagesCursor, MessagesPage } from "./messageCache";
export { canEditMessage, EDIT_WINDOW_MS, retrySendInput } from "./messageCache";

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
  return useInfiniteQuery({
    queryKey: chatKeys.messages(user?.id, conversationId),
    enabled: enabled && !!user,
    staleTime: 30_000,
    initialPageParam: null as MessagesCursor | null,
    queryFn: async ({ pageParam, client, queryKey }): Promise<MessagesPage> => {
      let q = supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE_SIZE);
      if (pageParam) {
        // Strictly older timestamp OR same timestamp with a smaller id.
        q = q.or(
          `created_at.lt.${pageParam.createdAt},and(created_at.eq.${pageParam.createdAt},id.lt.${pageParam.id})`,
        );
      }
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
      const { data, error } = await supabase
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
        .single();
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
      if (input.files?.length) stashOutgoing(tempId, input.files);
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
        created_at: new Date().toISOString(),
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

/** All reactions of a conversation, grouped by message id. */
export function useReactions(
  conversationId: string,
  enabled: boolean,
): UseQueryResult<ReadonlyMap<string, ReactionRow[]>> {
  const { user } = useAuth();
  return useQuery({
    queryKey: chatKeys.reactions(user?.id, conversationId),
    enabled: enabled && !!user,
    staleTime: 30_000,
    queryFn: async (): Promise<ReadonlyMap<string, ReactionRow[]>> => {
      const { data, error } = await supabase
        .from("message_reactions")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true })
        .limit(2000);
      if (error) throw error;
      const grouped = new Map<string, ReactionRow[]>();
      for (const row of data ?? []) {
        const list = grouped.get(row.message_id);
        if (list) list.push(row);
        else grouped.set(row.message_id, [row]);
      }
      return grouped;
    },
  });
}

type ReactionsData = ReadonlyMap<string, ReactionRow[]>;

/**
 * Structural-sharing update of the reactions map: only the touched message's
 * array gets a new identity, so memoized bubbles of other messages skip
 * re-rendering entirely.
 */
function patchReactions(
  old: ReactionsData | undefined,
  messageId: string,
  update: (list: ReactionRow[]) => ReactionRow[],
): ReactionsData | undefined {
  if (!old) return old;
  const next = new Map(old);
  const updated = update(old.get(messageId) ?? []);
  if (updated.length === 0) next.delete(messageId);
  else next.set(messageId, updated);
  return next;
}

/** Messenger semantics: tap the same emoji to remove, another to switch. */
export function useToggleReaction(conversationId: string) {
  const qc = useQueryClient();
  const { user, tenantId } = useAuth();
  return useMutation({
    mutationFn: async (input: { messageId: string; emoji: string; current?: string | null }) => {
      if (!user) throw new Error("chat: auth required");
      if (!tenantId) throw new Error("chat: tenant not resolved");
      if (input.current === input.emoji) {
        // Same emoji again -> remove the reaction.
        const { error } = await supabase
          .from("message_reactions")
          .delete()
          .eq("message_id", input.messageId)
          .eq("user_id", user.id);
        if (error) throw error;
        return;
      }
      // Insert first so a stale local `current` value cannot turn a switch into
      // a successful zero-row UPDATE. On the unique message/user conflict only
      // the emoji column is updated, preserving the least-privilege DB grant.
      const reaction = {
        message_id: input.messageId,
        conversation_id: conversationId,
        tenant_id: tenantId,
        user_id: user.id,
        emoji: input.emoji,
      };
      const { error: insertError } = await supabase.from("message_reactions").insert(reaction);
      if (!insertError) return;
      if (insertError.code !== "23505") throw insertError;

      const { error: updateError } = await supabase
        .from("message_reactions")
        .update({ emoji: input.emoji })
        .eq("message_id", input.messageId)
        .eq("user_id", user.id);
      if (updateError) throw updateError;
    },
    // Optimistic: the tap lands instantly; the realtime echo (or the error
    // rollback below) reconciles the authoritative state.
    onMutate: async (input) => {
      if (!user || !tenantId) return;
      const key = chatKeys.reactions(user.id, conversationId);
      await qc.cancelQueries({ queryKey: key });
      // Keep only OUR previous row for the rollback: restoring a full-map
      // snapshot would silently revert other users' reactions that arrived
      // via realtime while the mutation was in flight.
      const ownRow =
        qc
          .getQueryData<ReactionsData>(key)
          ?.get(input.messageId)
          ?.find((r) => r.user_id === user.id) ?? null;
      qc.setQueryData<ReactionsData>(key, (old) =>
        patchReactions(old, input.messageId, (list) => {
          const without = list.filter((r) => r.user_id !== user.id);
          if (input.current === input.emoji) return without;
          const optimistic: ReactionRow = {
            id: `optimistic-${input.messageId}-${user.id}`,
            message_id: input.messageId,
            conversation_id: conversationId,
            tenant_id: tenantId,
            user_id: user.id,
            emoji: input.emoji,
            created_at: new Date().toISOString(),
          };
          return [...without, optimistic];
        }),
      );
      return { ownRow, messageId: input.messageId };
    },
    onError: (_err, _input, ctx) => {
      if (!user || !ctx) return;
      const key = chatKeys.reactions(user.id, conversationId);
      qc.setQueryData<ReactionsData>(key, (old) =>
        patchReactions(old, ctx.messageId, (list) => {
          const without = list.filter((r) => r.user_id !== user.id);
          return ctx.ownRow ? [...without, ctx.ownRow] : without;
        }),
      );
    },
    onSettled: () => {
      if (!user) return;
      // Reconcile the optimistic row even if realtime is delayed/disconnected.
      void qc.invalidateQueries({ queryKey: chatKeys.reactions(user.id, conversationId) });
    },
  });
}

export interface TypingEvent {
  userId: string;
  /**
   * false = explicit "stopped typing" (broadcast on message send so the peer's
   * indicator clears immediately). Absent means typing - clients that predate
   * this field broadcast only { userId }, so the receiver must treat a missing
   * value as typing:true.
   */
  typing?: boolean;
}

// --- Shared typing-broadcast channels -------------------------------------
// Typing is peer-to-peer: BOTH participants must join the SAME realtime topic
// to exchange "typing" broadcasts, so the topic is STABLE - derived only from
// the conversation id. (The previous per-mount random suffix put every client
// on a private topic, so a peer's typing event never arrived and the indicator
// was dead code.)
//
// supabase dedupes channels by topic and throws if `.on()` runs after a channel
// has subscribed, so we cannot create a fresh stable-topic channel on each
// mount. Instead a single channel per conversation is ref-counted at module
// scope (same shape as chat presence): concurrent surfaces - StrictMode's
// double mount, a docked window plus the /messages page - share one
// subscription, and it is torn down only when the last subscriber releases it.
interface TypingChannelEntry {
  readonly channel: RealtimeChannel;
  readonly listeners: Set<(event: TypingEvent) => void>;
  refCount: number;
}

const typingChannels = new Map<string, TypingChannelEntry>();

function acquireTypingChannel(
  conversationId: string,
  listener: (event: TypingEvent) => void,
): void {
  let entry = typingChannels.get(conversationId);
  if (!entry) {
    const listeners = new Set<(event: TypingEvent) => void>();
    // self:false - never echo our own ping back to us (the listener also
    // guards on userId, but this saves a needless round trip).
    // private:true - Realtime Authorization: RLS on realtime.messages admits
    // only members of THIS conversation within their current tenant, so a
    // stranger who knows the conversation UUID can no longer join the topic
    // to observe or spoof typing activity.
    const channel = supabase
      .channel(`chat-conv:${conversationId}`, {
        config: { private: true, broadcast: { self: false } },
      })
      .on("broadcast", { event: "typing" }, (payload) => {
        const data = (payload as { payload?: TypingEvent }).payload;
        if (!data?.userId) return;
        // Snapshot: a listener that releases mid-dispatch must not skip peers.
        for (const fn of [...listeners]) fn(data);
      });
    entry = { channel, listeners, refCount: 0 };
    typingChannels.set(conversationId, entry);
    channel.subscribe();
  }
  entry.listeners.add(listener);
  entry.refCount += 1;
}

function releaseTypingChannel(
  conversationId: string,
  listener: (event: TypingEvent) => void,
): void {
  const entry = typingChannels.get(conversationId);
  if (!entry) return;
  entry.listeners.delete(listener);
  entry.refCount -= 1;
  if (entry.refCount <= 0) {
    typingChannels.delete(conversationId);
    void supabase.removeChannel(entry.channel);
  }
}

/**
 * Broadcast a "typing" ping (or an explicit typing:false stop) on the
 * conversation's shared stable-topic channel.
 */
function sendTypingBroadcast(conversationId: string, userId: string, typing: boolean): void {
  const entry = typingChannels.get(conversationId);
  if (!entry) return;
  void entry.channel.send({ type: "broadcast", event: "typing", payload: { userId, typing } });
}

/**
 * Per-open-conversation realtime wiring, split across two channels:
 *  - messages INSERT/UPDATE  -> merge straight into the cache (no refetch lag)
 *  - reactions changes       -> patch the reactions map from the payload
 *  - participants UPDATE     -> refresh read receipts ("seen")
 *  - broadcast "typing"      -> ephemeral typing indicator (no DB writes)
 *
 * The postgres-changes stream is server -> client only and needs no shared
 * topic, so it lives on its own per-mount channel; a unique name keeps
 * concurrent surfaces from colliding on a single channel instance. Effect deps
 * use the stable uid string (not the user object), so auth token refreshes do
 * not tear the channel down; after a RE-subscribe the caches are invalidated
 * once to recover events dropped while the socket was down.
 *
 * Typing lives on a separate STABLE-topic channel shared with the peer (see
 * acquireTypingChannel). Returns a stable `sendTyping` emitter for the
 * composer; `sendTyping(false)` broadcasts an explicit stop (used on send).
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
    let everSubscribed = false;
    // Unique per mount: postgres_changes are server-push only, so this channel
    // is never shared with the peer and must not collide with another surface.
    const channelName = `chat-conv-db:${conversationId}:${Math.random().toString(36).slice(2, 10)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as MessageRow;
          if (!row?.id) return;
          const key = chatKeys.messages(uid, conversationId);
          qc.setQueryData<MessagesData>(key, (old) => (old ? upsertMessageInCache(old, row) : old));
          if (row.sender_id === uid) forgetUnsent(uid, (id) => id === row.id);
          // No conversations invalidation here: the shared per-user list
          // channel already fires for the same message (participants bump).
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as MessageRow;
          if (!row?.id) return;
          const key = chatKeys.messages(uid, conversationId);
          // Patch-only: an edit/unsend of a message that is paginated out of
          // the cache must not be teleported to the top of the thread.
          qc.setQueryData<MessagesData>(key, (old) =>
            old ? upsertMessageInCache(old, row, { insertIfMissing: false }) : old,
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "message_reactions",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          // Patch the cached map from the event payload - no refetch of the
          // whole reaction set per event. With RLS enabled Supabase strips
          // DELETE payloads down to the primary key, so removals are located
          // by scanning the (small, per-conversation) map for that id.
          const key = chatKeys.reactions(uid, conversationId);
          if (payload.eventType === "DELETE") {
            const old = payload.old as Partial<ReactionRow>;
            if (!old?.id) {
              void qc.invalidateQueries({ queryKey: key });
              return;
            }
            qc.setQueryData<ReactionsData>(key, (data) => {
              if (!data) return data;
              for (const [messageId, list] of data) {
                if (list.some((r) => r.id === old.id)) {
                  return patchReactions(data, messageId, (rows) =>
                    rows.filter((r) => r.id !== old.id),
                  );
                }
              }
              return data;
            });
            return;
          }
          const row = payload.new as ReactionRow;
          if (!row?.message_id) return;
          qc.setQueryData<ReactionsData>(key, (data) =>
            patchReactions(data, row.message_id, (list) => [
              ...list.filter((r) => r.user_id !== row.user_id),
              row,
            ]),
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversation_participants",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          void qc.invalidateQueries({ queryKey: chatKeys.conversations(uid) });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "conversation_nicknames",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          // Nicknames are a small per-user index and rename events are rare;
          // a refetch is cheaper and safer than patching event payloads.
          void qc.invalidateQueries({ queryKey: chatKeys.nicknames(uid) });
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (everSubscribed) {
            // Recovered from a disconnect: events may have been dropped while
            // the channel was down - resync both caches once.
            void qc.invalidateQueries({ queryKey: chatKeys.messages(uid, conversationId) });
            void qc.invalidateQueries({ queryKey: chatKeys.reactions(uid, conversationId) });
            void qc.invalidateQueries({ queryKey: chatKeys.conversations(uid) });
          }
          everSubscribed = true;
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, enabled, uid, qc]);

  // Typing: shared STABLE-topic channel so the peer actually receives our pings
  // (and we receive theirs). Ref-counted at module scope; this effect just adds
  // and removes its listener + wires the emitter.
  useEffect(() => {
    if (!enabled || !uid) {
      sendRef.current = () => {};
      return;
    }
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

  // Stable identity so the (memoized) composer never re-renders because of it.
  const sendTyping = useCallback((typing: boolean = true) => sendRef.current(typing), []);
  return { sendTyping };
}

/** Attachment history for the media/files side panel. Newest first. */
export interface ChatAttachmentRow {
  readonly id: string;
  readonly created_at: string;
  readonly kind: "image" | "file";
  readonly sender_id: string;
  readonly attachment_path: string;
  readonly attachment_name: string | null;
  readonly attachment_mime: string | null;
  readonly attachment_size: number | null;
}

export function useConversationAttachments(
  conversationId: string,
  enabled: boolean,
): UseQueryResult<ChatAttachmentRow[]> {
  const { user } = useAuth();
  return useQuery({
    queryKey: chatKeys.attachments(user?.id, conversationId),
    enabled: enabled && !!user,
    staleTime: 30_000,
    queryFn: async (): Promise<ChatAttachmentRow[]> => {
      const { data, error } = await supabase
        .from("messages")
        .select(
          "id, created_at, kind, sender_id, attachment_path, attachment_name, attachment_mime, attachment_size",
        )
        .eq("conversation_id", conversationId)
        .not("attachment_path", "is", null)
        .is("deleted_at", null)
        .in("kind", ["image", "file"])
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as ChatAttachmentRow[];
    },
  });
}
