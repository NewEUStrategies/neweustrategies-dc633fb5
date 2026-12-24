// Dane listy rozmów: pobranie, odświeżanie po zdarzeniach i łatki w cache.
// Źródłem listy są WŁASNE wiersze uczestnika (jedyne, które widać przez RLS);
// pozostałych członków oddaje `my_conversation_members`, bez cudzych ustawień
// i z pustymi czasami tam, gdzie ktoś wyłączył potwierdzenia.
import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TableChangeRow } from "@/lib/realtime/tableChannelHub";
import { chatKeys } from "./keys";
import { pagedRows } from "./pagedRows";
import { withVisiblePreview } from "./preview";
import { coalesceRefresh, currentFetch, REFRESH_GAP_MS } from "./queryRefresh";
import type {
  ConversationMember,
  ConversationRow,
  ConversationView,
  ParticipantRow,
} from "./types";

type OwnRow = ParticipantRow & { conversation: ConversationRow | null };

/** `my_conversation_members` przyjmuje najwyżej 1000 rozmów naraz. */
const MEMBERS_BATCH = 500;

async function fetchMembers(
  uid: string,
  conversationIds: readonly string[],
): Promise<Map<string, ConversationMember[]>> {
  const batches: string[][] = [];
  for (let i = 0; i < conversationIds.length; i += MEMBERS_BATCH) {
    batches.push(conversationIds.slice(i, i + MEMBERS_BATCH));
  }
  const rows = await Promise.all(
    batches.map(async (batch) => {
      const { data, error } = await supabase.rpc("my_conversation_members", {
        p_conversation_ids: batch,
      });
      if (error) throw error;
      return data ?? [];
    }),
  );
  return new Map(
    rows
      .flat()
      .map((row) => [
        row.conversation_id,
        (row.members as unknown as ConversationMember[]).filter((member) => member.user_id !== uid),
      ]),
  );
}

const lastActivity = ({ conversation }: ConversationView): number =>
  Date.parse(conversation.last_message_at ?? conversation.created_at);

/** Przypięte najpierw (ostatnio przypięte na górze), potem ostatnia aktywność. */
function byPinThenActivity(a: ConversationView, b: ConversationView): number {
  const aPin = a.me.pinned_at ? Date.parse(a.me.pinned_at) : null;
  const bPin = b.me.pinned_at ? Date.parse(b.me.pinned_at) : null;
  if (aPin === null && bPin === null) return lastActivity(b) - lastActivity(a);
  if (aPin === null) return 1;
  if (bPin === null) return -1;
  return bPin - aPin;
}

async function fetchConversations(uid: string): Promise<ConversationView[]> {
  const rows = await pagedRows<OwnRow>((from, to) =>
    supabase
      .from("conversation_participants")
      .select("*, conversation:conversations(*)")
      .eq("user_id", uid)
      .order("id")
      .range(from, to),
  );
  const members = await fetchMembers(
    uid,
    rows.map((row) => row.conversation_id),
  );
  const now = Date.now();
  const views: ConversationView[] = [];
  for (const { conversation, ...me } of rows) {
    // Brak członków znaczy, że między odczytami przestałem być uczestnikiem.
    const peers = members.get(me.conversation_id);
    if (!conversation || !peers) continue;
    views.push({
      conversation: withVisiblePreview(conversation, me.cleared_before, now),
      me,
      peers,
    });
  }
  return views.sort(byPinThenActivity);
}

export function conversationsQueryOptions(uid: string | undefined) {
  return {
    queryKey: chatKeys.conversations(uid),
    enabled: !!uid,
    staleTime: 15_000,
    queryFn: () => fetchConversations(uid ?? ""),
  } as const;
}

const cachedViews = (qc: QueryClient, uid: string): ConversationView[] | undefined =>
  qc.getQueryData<ConversationView[]>(chatKeys.conversations(uid));

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/**
 * Czy stan z cache obejmuje już zmianę o tym znaczniku. Równość liczy się po
 * zapisie, nie po milisekundach: dwie transakcje potrafią zmieścić się w jednej,
 * a zbędne pobranie jest tańsze niż pominięta wiadomość.
 */
function covers(cached: string, changed: string | null): boolean {
  if (changed === null) return false;
  return cached === changed || Date.parse(cached) > Date.parse(changed);
}

// Własne wiersze z sygnałów czekających na odświeżenie; `null` = bez warunku.
const pendingRows = new WeakMap<QueryClient, Set<TableChangeRow | null>>();

/**
 * Odświeża listę po zmianie własnego wiersza (`row`) albo bezwarunkowo. Zmiana,
 * którą przyniosło pobranie rozpoczęte z innego powodu (odpowiedź na własną
 * akcję), nie kosztuje drugiego.
 */
export function refreshConversationList(
  qc: QueryClient,
  uid: string,
  row: TableChangeRow | null = null,
): void {
  const pending = pendingRows.get(qc) ?? new Set();
  pendingRows.set(qc, pending);
  pending.add(row);
  coalesceRefresh(qc, `list:${uid}`, async () => {
    const queryKey = chatKeys.conversations(uid);
    await currentFetch(qc, queryKey);
    const rows = [...pending];
    pending.clear();
    const mine = new Map(cachedViews(qc, uid)?.map(({ me }) => [me.id, me]));
    const known = rows.every((changed) => {
      const me = changed && mine.get(String(changed.id));
      return !!me && covers(me.updated_at, text(changed.updated_at));
    });
    if (!known) await qc.invalidateQueries({ queryKey });
  });
}

/**
 * Potwierdzenie dostarczenia odsyła do nadawcy jego własny wiersz przy KAŻDEJ
 * odebranej wiadomości. Nic innego się wtedy nie zmienia, więc zamiast pobierać
 * listę wystarczy dopisać tę datę.
 */
export function applyDeliveryEcho(qc: QueryClient, uid: string, row: TableChangeRow): boolean {
  const queryKey = chatKeys.conversations(uid);
  if (qc.getQueryState(queryKey)?.fetchStatus !== "idle") return false;
  const view = cachedViews(qc, uid)?.find(({ me }) => me.id === row.id);
  const updatedAt = text(row.updated_at);
  const deliveredAt = text(row.last_delivered_at);
  if (!view || !updatedAt || !deliveredAt) return false;
  const { me } = view;
  const instant = (value: unknown) => Date.parse(text(value) ?? "") || 0;
  if (
    instant(deliveredAt) === instant(me.last_delivered_at) ||
    instant(row.last_read_at) !== instant(me.last_read_at) ||
    row.unread_count !== me.unread_count
  ) {
    return false;
  }
  qc.setQueryData<ConversationView[]>(queryKey, (views) =>
    views?.map((item) =>
      item === view
        ? { ...item, me: { ...me, last_delivered_at: deliveredAt, updated_at: updatedAt } }
        : item,
    ),
  );
  return true;
}

// Rozmowy, w których ktoś odebrał albo przeczytał: id -> znacznik zmiany.
const pendingMembers = new WeakMap<QueryClient, Map<string, string>>();

/**
 * Cudze odebranie i przeczytanie podbija wiersz rozmowy. Lista jako całość się
 * nie zmienia, więc doczytujemy tylko członków tych rozmów.
 */
export function refreshConversationMembers(
  qc: QueryClient,
  uid: string,
  conversation: TableChangeRow,
): void {
  const id = text(conversation.id);
  const updatedAt = text(conversation.updated_at);
  if (!id || !updatedAt) return;
  const pending = pendingMembers.get(qc) ?? new Map<string, string>();
  pendingMembers.set(qc, pending);
  pending.set(id, updatedAt);
  coalesceRefresh(
    qc,
    `members:${uid}`,
    async () => {
      const queryKey = chatKeys.conversations(uid);
      await currentFetch(qc, queryKey);
      const changed = new Map(pending);
      pending.clear();
      const stale = (cachedViews(qc, uid) ?? []).flatMap(({ conversation: { id, updated_at } }) => {
        const at = changed.get(id);
        return at && !covers(updated_at, at) ? [id] : [];
      });
      if (stale.length === 0) return;
      const members = await fetchMembers(uid, stale);
      qc.setQueryData<ConversationView[]>(queryKey, (views) =>
        views?.map((view) => {
          const peers = members.get(view.conversation.id);
          const at = changed.get(view.conversation.id);
          return peers && at
            ? { ...view, peers, conversation: { ...view.conversation, updated_at: at } }
            : view;
        }),
      );
    },
    REFRESH_GAP_MS,
  );
}
