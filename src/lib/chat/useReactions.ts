// Reakcje pod wiadomościami: jedna mapa na rozmowę (id wiadomości -> reakcje
// od najstarszej), łatana zdarzeniami kanału i własnym dotknięciem.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { chatKeys } from "./keys";
import { pagedRows } from "./pagedRows";
import { coalesceRefresh, refetchAfterCurrent } from "./queryRefresh";
import type { ReactionRow } from "./types";

type ReactionsData = ReadonlyMap<string, ReactionRow[]>;

/** Najwyżej tyle stron po 1000 najnowszych reakcji. */
const REACTION_PAGES = 5;

/** All reactions of a conversation, grouped by message id. */
export function useReactions(
  conversationId: string,
  enabled: boolean,
): UseQueryResult<ReactionsData> {
  const { user } = useAuth();
  return useQuery({
    queryKey: chatKeys.reactions(user?.id, conversationId),
    enabled: enabled && !!user,
    staleTime: 30_000,
    queryFn: async (): Promise<ReactionsData> => {
      // Od najnowszych: w dużym kręgu limit ma uciąć reakcje sprzed lat, a nie
      // te pod wiadomościami, które ktoś właśnie czyta.
      const rows = await pagedRows(
        (from, to) =>
          supabase
            .from("message_reactions")
            .select("*")
            .eq("conversation_id", conversationId)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        REACTION_PAGES,
      );
      const grouped = new Map<string, ReactionRow[]>();
      for (const row of rows.reverse()) {
        const list = grouped.get(row.message_id);
        if (list) list.push(row);
        else grouped.set(row.message_id, [row]);
      }
      return grouped;
    },
  });
}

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

/**
 * Zdarzenie z tabeli reakcji. Usunięcie niesie samo id wiersza (RLS obcina
 * resztę), więc reakcję znajdujemy w mapie. Pobranie, które trwa, mogło ruszyć
 * przed zdarzeniem i nadpisałoby łatkę - wtedy po nim idzie jeszcze jedno.
 */
export function applyReactionEvent(
  qc: QueryClient,
  uid: string,
  conversationId: string,
  payload: RealtimePostgresChangesPayload<ReactionRow>,
): void {
  const key = chatKeys.reactions(uid, conversationId);
  if (qc.isFetching({ queryKey: key })) refreshReactions(qc, uid, conversationId);
  qc.setQueryData<ReactionsData>(key, (data) => {
    if (payload.eventType !== "DELETE") {
      const row = payload.new;
      if (!row.message_id) return data;
      return patchReactions(data, row.message_id, (list) => [
        ...list.filter((r) => r.user_id !== row.user_id),
        row,
      ]);
    }
    const removed = payload.old.id;
    for (const [messageId, list] of data ?? []) {
      if (list.some((r) => r.id === removed)) {
        return patchReactions(data, messageId, (rows) => rows.filter((r) => r.id !== removed));
      }
    }
    return data;
  });
}

export function refreshReactions(qc: QueryClient, uid: string, conversationId: string): void {
  coalesceRefresh(qc, `reactions:${uid}:${conversationId}`, () =>
    refetchAfterCurrent(qc, chatKeys.reactions(uid, conversationId)),
  );
}
