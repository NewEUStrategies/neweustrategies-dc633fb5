// Hooki listy rozmów: lista, licznik nieprzeczytanych, wizytówki rozmówców,
// zakładanie rozmowy, jej ustawienia i odświeżanie na żywo. Pobieranie i łatki
// cache mieszkają w `conversationList.ts`. Każdy odczyt idzie przez RLS albo
// funkcje dostępne tylko zalogowanym.
//
// Licznik nieprzeczytanych to `select` na tym samym zapytaniu co lista, więc
// nie kosztuje osobnego pobrania, a kanał Realtime jest jeden na użytkownika.
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  joinedTableChannels,
  subscribeToChannelStatus,
  subscribeToTable,
  type TableSubscriptionSpec,
} from "@/lib/realtime/tableChannelHub";
import {
  applyDeliveryEcho,
  conversationsQueryOptions,
  refreshConversationList,
  refreshConversationMembers,
} from "./conversationList";
import { chatKeys } from "./keys";
import { classifyStartConversationError } from "./startConversationErrors";
import type { ChatContactHit, ConversationView, PeerProfile } from "./types";

/** Active vs archived split - every list surface hides archived by default. */
export function splitArchived(views: ConversationView[]): {
  active: ConversationView[];
  archived: ConversationView[];
} {
  const active: ConversationView[] = [];
  const archived: ConversationView[] = [];
  for (const view of views) (view.me.archived_at ? archived : active).push(view);
  return { active, archived };
}

/**
 * Optimistic cache transform for reopen: gdy caller świadomie otwiera wątek,
 * jego archived_at spada do NULL i wątek trafia na górę Active. Pure, żeby
 * test regresyjny nie potrzebował QueryClienta.
 */
export function applyReopenToViews(
  views: ConversationView[] | undefined,
  conversationId: string,
  nowIso: string = new Date().toISOString(),
): ConversationView[] | undefined {
  return views?.map((view) =>
    view.conversation.id === conversationId && view.me.archived_at
      ? {
          ...view,
          me: { ...view.me, archived_at: null },
          conversation: {
            ...view.conversation,
            last_message_at: view.conversation.last_message_at ?? nowIso,
          },
        }
      : view,
  );
}

/** Optimistic archive/unarchive flip - identyczna pure-postać dla testu. */
export function applyArchiveFlipToViews(
  views: ConversationView[] | undefined,
  conversationId: string,
  archived: boolean,
  nowIso: string = new Date().toISOString(),
): ConversationView[] | undefined {
  const nextArchivedAt = archived ? nowIso : null;
  return views?.map((view) =>
    view.conversation.id === conversationId
      ? { ...view, me: { ...view.me, archived_at: nextArchivedAt } }
      : view,
  );
}

/** PostgREST serializes `'infinity'::timestamptz` as the literal string. */
export function mutedUntilMs(raw: string | null): number | null {
  if (!raw) return null;
  if (raw === "infinity") return Number.POSITIVE_INFINITY;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** Whether the caller muted this conversation (now or forever). */
export function isMuted(view: ConversationView, nowMs: number = Date.now()): boolean {
  const until = mutedUntilMs(view.me.muted_until);
  return until !== null && until > nowMs;
}

/** Wszystkie rozmowy użytkownika, także zarchiwizowane, w kolejności do pokazania. */
export function useConversations(): UseQueryResult<ConversationView[]> {
  const { user } = useAuth();
  return useQuery(conversationsQueryOptions(user?.id));
}

const unreadInActive = (views: ConversationView[]): number =>
  views.reduce((sum, { me }) => (me.archived_at ? sum : sum + me.unread_count), 0);

/**
 * Suma nieprzeczytanych na odznaki. Bez archiwum: lista go nie pokazuje, więc
 * licznik wskazywałby wiadomości, których nie widać.
 */
export function useChatUnreadTotal(): number {
  const { user } = useAuth();
  const q = useQuery({ ...conversationsQueryOptions(user?.id), select: unreadInActive });
  return q.data ?? 0;
}

/** Limit RPC: przy dłuższej liście baza nie oddaje ANI JEDNEJ nazwy. */
const PEER_BATCH = 200;

/**
 * Safe profile cards (name, avatar, headline) for the given user ids.
 * Backed by the get_chat_peers RPC: resolvable only for yourself, users you
 * share a conversation with, or same-tenant discoverable users. Multi-id
 * results seed the single-id cache keys so chat windows open warm.
 */
export function usePeerProfiles(
  userIds: ReadonlyArray<string>,
): UseQueryResult<ReadonlyMap<string, PeerProfile>> {
  const qc = useQueryClient();
  const { user } = useAuth();
  const ids = [...new Set(userIds)].sort();
  return useQuery({
    queryKey: chatKeys.peers(user?.id, ids),
    enabled: !!user && ids.length > 0,
    staleTime: 5 * 60_000,
    // A new conversation changes the aggregate key; keep showing the previous
    // map while the widened set loads instead of blanking every name.
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<ReadonlyMap<string, PeerProfile>> => {
      const batches: string[][] = [];
      for (let i = 0; i < ids.length; i += PEER_BATCH) batches.push(ids.slice(i, i + PEER_BATCH));
      const rows = await Promise.all(
        batches.map(async (batch) => {
          const { data, error } = await supabase.rpc("get_chat_peers", { p_user_ids: batch });
          if (error) throw error;
          return data ?? [];
        }),
      );
      const map = new Map(rows.flat().map((p) => [p.id, p]));
      if (ids.length > 1) {
        for (const [id, profile] of map) {
          qc.setQueryData(chatKeys.peers(user?.id, [id]), new Map([[id, profile]]));
        }
      }
      return map;
    },
  });
}

/**
 * Wyszukiwarka ODBIORCÓW czatu (tylko zalogowani). Pusta fraza przegląda
 * listę; RPC search_chat_contacts (20260801124000) zwraca wyłącznie
 * discoverable osoby z tego samego tenanta połączone zaakceptowanym
 * kontaktem - dokładnie te, do których get_or_create_direct_conversation
 * pozwoli napisać. Wcześniejsze wywołanie search_people({p_query,p_limit})
 * było niejednoznaczne między przeciążeniami (42725) i wyszukiwarka była
 * martwa; wariant katalogowy (8-arg) pokazywałby z kolei osoby spoza sieci.
 */
export function usePeopleSearch(query: string, limit = 20): UseQueryResult<ChatContactHit[]> {
  const { user } = useAuth();
  const q = query.trim();
  return useQuery({
    queryKey: chatKeys.people(user?.id, `${q}:${limit}`),
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async (): Promise<ChatContactHit[]> => {
      const { data, error } = await supabase.rpc("search_chat_contacts", {
        p_query: q,
        p_limit: limit,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Open (or create) the direct conversation with a peer.
 *
 * Serwer bramkuje kontakt (sieć + tier + status ekspert):
 *  - bramka eksperta (`chat: expert requires inmail`, dawniej `... request`)
 *    -> otwieramy globalny ExpertRequestDialog (bus w
 *    `expertRequestDialogBus`) zamiast toastu; UI od razu wie, że
 *    użytkownik z tierem Plus/Pro musi wysłać sformalizowane zapytanie do eksperta.
 *  - inne błędy propagujemy do callera (toast / komunikat kontekstowy).
 */
export function useStartConversation() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (
      input: string | { peerId: string; peerName?: string | null; peerAvatar?: string | null },
    ): Promise<string> => {
      const peerId = typeof input === "string" ? input : input.peerId;
      const { data, error } = await supabase.rpc("get_or_create_direct_conversation", {
        p_peer_id: peerId,
      });
      if (error) {
        const kind = classifyStartConversationError(error);
        // Plan albo moduł zmienił się od ostatniego odczytu: niech przycisk
        // przestanie obiecywać rozmowę.
        if (kind === "tierDisabled" || kind === "moduleDisabled") {
          void qc.invalidateQueries({ queryKey: chatKeys.access(user?.id) });
        }
        // Serwer sygnalizuje bramkę ekspertów: otwórz dialog „Zapytanie do
        // eksperta" z prefillem odbiorcy zamiast pokazywać nagi błąd.
        if (kind === "expertGate") {
          const { openExpertRequestDialog } = await import("./expertRequestDialogBus");
          openExpertRequestDialog({
            recipientId: peerId,
            recipientName: typeof input === "string" ? null : (input.peerName ?? null),
            recipientAvatar: typeof input === "string" ? null : (input.peerAvatar ?? null),
          });
        }
        throw error;
      }
      return data;
    },
    // Reopen-optimistic: serwer zeruje archived_at przy zwracaniu istniejącej
    // konwersacji (patrz get_or_create_direct_conversation). Klient robi to
    // samo w cache, żeby wątek natychmiast przeskoczył z Archived do Active
    // i pierwsza nowa wiadomość (optimistic insert w useMessages) trafiła do
    // widocznej listy - bez czekania na round-trip invalidacji.
    onSuccess: (conversationId) => {
      if (user?.id && conversationId) {
        const key = chatKeys.conversations(user.id);
        qc.setQueryData<ConversationView[]>(key, (old) => applyReopenToViews(old, conversationId));
      }
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user?.id) });
    },
  });
}

/**
 * Oznacza rozmowę jako przeczytaną - automat otwartego wątku i pozycja w menu.
 * Licznik zeruje się od razu po odpowiedzi serwera; resztę listy odświeża
 * zdarzenie własnego wiersza.
 */
export function useMarkConversationRead() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { error } = await supabase.rpc("mark_conversation_read", {
        p_conversation_id: conversationId,
      });
      if (error) throw error;
    },
    onSuccess: (_result, conversationId) => {
      if (!user) return;
      qc.setQueryData<ConversationView[]>(chatKeys.conversations(user.id), (views) =>
        views?.map((view) =>
          view.conversation.id === conversationId && view.me.unread_count > 0
            ? { ...view, me: { ...view.me, unread_count: 0 } }
            : view,
        ),
      );
    },
  });
}

// ---------------------------------------------------------------------------
// Per-conversation settings (pin / archive / mute / clear / disappearing).
// All server-enforced SECURITY DEFINER RPCs scoped to the caller's own
// participant row within their tenant - the client only relays intent.
// ---------------------------------------------------------------------------
function useConversationSetting<TArgs>(
  run: (args: TArgs) => Promise<void>,
  alsoInvalidateMessages?: (args: TArgs) => string | null,
) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: run,
    onSuccess: (_res, args) => {
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user?.id) });
      const conversationId = alsoInvalidateMessages?.(args);
      if (conversationId) {
        void qc.invalidateQueries({ queryKey: chatKeys.messages(user?.id, conversationId) });
      }
    },
  });
}

export function useSetConversationPinned() {
  return useConversationSetting(async (args: { conversationId: string; pinned: boolean }) => {
    const { error } = await supabase.rpc("chat_set_pinned", {
      p_conversation_id: args.conversationId,
      p_pinned: args.pinned,
    });
    if (error) throw error;
  });
}

// Archive optimistyczny: użytkownik często flipuje archiwum tuż przed
// wysłaniem nowej wiadomości ("posprzątaj i napisz jeszcze raz"). Bez
// optimisticu widok wątku miga między listami Active/Archived aż do
// zakończenia invalidacji. Serwer i tak wygrywa (RPC atomowe, invalidate
// przywraca prawdę), tu tylko wyprzedzamy round-trip.
export function useSetConversationArchived() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (args: { conversationId: string; archived: boolean }) => {
      const { error } = await supabase.rpc("chat_set_archived", {
        p_conversation_id: args.conversationId,
        p_archived: args.archived,
      });
      if (error) throw error;
    },
    onMutate: async (args) => {
      if (!user?.id) return;
      const key = chatKeys.conversations(user.id);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ConversationView[]>(key);
      qc.setQueryData<ConversationView[]>(key, (old) =>
        applyArchiveFlipToViews(old, args.conversationId, args.archived),
      );
      return { previous };
    },
    onError: (_err, _args, ctx) => {
      if (!user?.id || !ctx) return;
      qc.setQueryData(chatKeys.conversations(user.id), ctx.previous);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user?.id) });
    },
  });
}

/** seconds: null = unmute, -1 = forever, otherwise a bounded window. */
export function useSetConversationMuted() {
  return useConversationSetting(
    async (args: { conversationId: string; seconds: number | null }) => {
      const { error } = await supabase.rpc("chat_set_muted", {
        p_conversation_id: args.conversationId,
        p_seconds: args.seconds as number,
      });
      if (error) throw error;
      // Toasty nowych wiadomości nie trzymają już pamięci wyciszeń: czytają
      // `muted_until` z ładunku zdarzenia własnego wiersza uczestnika, więc
      // wyciszenie działa od następnej wiadomości bez żadnego unieważniania.
    },
  );
}

/** "Clear chat for me" - history before this instant disappears for the caller only. */
export function useClearConversationHistory() {
  return useConversationSetting(
    async (args: { conversationId: string }) => {
      const { error } = await supabase.rpc("chat_clear_history", {
        p_conversation_id: args.conversationId,
      });
      if (error) throw error;
    },
    (args) => args.conversationId,
  );
}

export interface AppearanceInput {
  conversationId: string;
  /** Undefined = keep; null = reset to default. */
  theme?: string | null;
  wallpaper?: string | null;
  quickEmoji?: string | null;
}

/**
 * Shared conversation appearance (theme / wallpaper / quick emoji) - any
 * member may set it, Messenger-style. Optimistic: the new look applies the
 * moment the swatch is tapped; the RPC bumps every member's participant row,
 * so peers receive it live over the existing list channel.
 */
export function useSetConversationAppearance() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (input: AppearanceInput) => {
      const { error } = await supabase.rpc("chat_set_appearance", {
        p_conversation_id: input.conversationId,
        // 'keep' is the RPC sentinel for "leave this field unchanged".
        p_theme: (input.theme === undefined ? "keep" : input.theme) as string,
        p_wallpaper: (input.wallpaper === undefined ? "keep" : input.wallpaper) as string,
        p_quick_emoji: (input.quickEmoji === undefined ? "keep" : input.quickEmoji) as string,
      });
      if (error) throw error;
    },
    onMutate: async (input) => {
      if (!user) return;
      const key = chatKeys.conversations(user.id);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ConversationView[]>(key);
      qc.setQueryData<ConversationView[]>(key, (old) =>
        old?.map((view) =>
          view.conversation.id === input.conversationId
            ? {
                ...view,
                conversation: {
                  ...view.conversation,
                  ...(input.theme !== undefined ? { theme: input.theme } : {}),
                  ...(input.wallpaper !== undefined ? { wallpaper: input.wallpaper } : {}),
                  ...(input.quickEmoji !== undefined ? { quick_emoji: input.quickEmoji } : {}),
                },
              }
            : view,
        ),
      );
      return { previous };
    },
    onError: (_err, _input, ctx) => {
      if (!user || !ctx) return;
      qc.setQueryData(chatKeys.conversations(user.id), ctx.previous);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: chatKeys.conversations(user?.id) });
    },
  });
}

/** Group description (owner only, mirrors the title semantics). */
export function useSetGroupDescription() {
  return useConversationSetting(async (args: { conversationId: string; description: string }) => {
    const { error } = await supabase.rpc("chat_set_group_description", {
      p_conversation_id: args.conversationId,
      p_description: args.description,
    });
    if (error) throw error;
  });
}

/** Disappearing messages window for NEW messages (either participant may set it). */
export function useSetMessageTtl() {
  return useConversationSetting(
    async (args: { conversationId: string; ttlSeconds: number | null }) => {
      const { error } = await supabase.rpc("chat_set_message_ttl", {
        p_conversation_id: args.conversationId,
        p_ttl_seconds: args.ttlSeconds as number,
      });
      if (error) throw error;
    },
    (args) => args.conversationId,
  );
}

// ---------------------------------------------------------------------------
// Lista na żywo
// ---------------------------------------------------------------------------

// Potwierdzenie dostarczenia (✓✓ u nadawcy): jedno na serię zdarzeń. Zapytanie
// supabase-js wysyła się dopiero przy `then`, samo zbudowanie niczego nie robi.
let deliveredTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleMarkDelivered(): void {
  if (deliveredTimer) return;
  deliveredTimer = setTimeout(() => {
    deliveredTimer = null;
    supabase.rpc("mark_conversations_delivered").then(
      () => undefined,
      () => undefined,
    );
  }, 800);
}

/**
 * Specyfikacja kanału WŁASNYCH wierszy uczestnika. Jedna dla listy rozmów
 * i dla toastów nowych wiadomości (`useIncomingChatToasts`): identyczna
 * specyfikacja to w hubie jeden kanał, a Realtime sprawdza RLS tylko dla
 * właściciela wiersza.
 */
export function ownParticipantsChannel(uid: string): TableSubscriptionSpec {
  return { table: "conversation_participants", filter: `user_id=eq.${uid}` };
}

/** Realtime przyjmuje w filtrze `in` najwyżej 100 wartości. */
const WATCHED_CONVERSATIONS = 100;

/** Ostatnio używane rozmowy; porządek po id, żeby przetasowanie listy nie zmieniało kanału. */
const watchedConversations = (views: ConversationView[]): string =>
  [...views]
    .filter(({ me }) => !me.archived_at)
    .sort(
      (a, b) =>
        Date.parse(b.conversation.last_message_at ?? b.conversation.created_at) -
        Date.parse(a.conversation.last_message_at ?? a.conversation.created_at),
    )
    .slice(0, WATCHED_CONVERSATIONS)
    .map(({ conversation }) => conversation.id)
    .sort()
    .join(",");

/**
 * Trzyma listę, licznik nieprzeczytanych i znaczniki dostarczenia na bieżąco.
 * Wystarczy zamontować raz (dok), ale kilka montaży dzieli te same kanały
 * i odświeżenia. Lista zmienia się z trzech powodów:
 *  - mój wiersz uczestnika: nowa wiadomość, nowa rozmowa, przeczytanie w innej
 *    karcie, zmiana nazwy albo składu;
 *  - usunięcie mojego wiersza: wyjście z kręgu albo usunięcie przez właściciela;
 *  - wiersz rozmowy, w której ostatnie słowo jest moje: ktoś odebrał/przeczytał.
 */
export function useChatListRealtime(enabled = true): void {
  const qc = useQueryClient();
  const { user } = useAuth();
  const uid = enabled ? user?.id : undefined;
  const { data: watched } = useQuery({
    ...conversationsQueryOptions(uid),
    select: watchedConversations,
  });

  useEffect(() => {
    if (!uid) return;
    // To, co przyszło pod nieobecność, jest dostarczone z chwilą wejścia.
    scheduleMarkDelivered();
    const unsubscribeOwn = subscribeToTable(ownParticipantsChannel(uid), ({ new: row }) => {
      if (applyDeliveryEcho(qc, uid, row)) return;
      refreshConversationList(qc, uid, row);
      scheduleMarkDelivered();
    });
    // Po usunięciu zdarzenie niesie samo id wiersza, więc filtr po użytkowniku
    // go nie przepuści - rozpoznajemy swój wiersz po liście w cache.
    const unsubscribeRemoved = subscribeToTable(
      { table: "conversation_participants", event: "DELETE" },
      ({ old }) => {
        const views = qc.getQueryData<ConversationView[]>(chatKeys.conversations(uid));
        if (views?.some(({ me }) => me.id === (old as { id?: string }).id)) {
          refreshConversationList(qc, uid);
        }
      },
    );
    // Zdarzenia sprzed połączenia i z czasu przerwy nie wracają: gdy kanał
    // zaczyna nasłuchiwać, stan trzeba pobrać.
    let joined = joinedTableChannels("conversation_participants");
    const unsubscribeStatus = subscribeToChannelStatus(() => {
      const now = joinedTableChannels("conversation_participants");
      if (now > joined) {
        refreshConversationList(qc, uid);
        scheduleMarkDelivered();
      }
      joined = now;
    });
    return () => {
      unsubscribeOwn();
      unsubscribeRemoved();
      unsubscribeStatus();
    };
  }, [uid, qc]);

  useEffect(() => {
    if (!uid || !watched) return;
    return subscribeToTable(
      { table: "conversations", event: "UPDATE", filter: `id=in.(${watched})` },
      ({ new: row }) => {
        // Na liście ptaszki ma tylko moja wiadomość.
        const { last_message_sender: sender } = row as { last_message_sender?: string | null };
        if (sender === uid) refreshConversationMembers(qc, uid, row);
      },
    );
  }, [uid, watched, qc]);
}
