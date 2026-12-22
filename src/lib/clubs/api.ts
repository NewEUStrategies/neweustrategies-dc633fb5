// Discussion Club - warstwa dostepu do danych.
//
// Kazda funkcja to jedno wywolanie RPC. Zero zapytan tabelarycznych: tabele
// modulu nie maja grantow dla klienta, wiec `supabase.from("clubs")` zwrocilby
// pusty zbior nawet dla admina. To jest celowe - cala autoryzacja zyje w
// SECURITY DEFINER, a nie w tym pliku.
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { CLUB_REACTION_ACTOR_LIMIT } from "@/lib/clubs/reactionSummary";
import { toJsonPayload } from "./rpcPayload";

/**
 * Argumenty RPC z DEFAULT NULL: generator typów Supabase opisuje je jako
 * `string | undefined`, chociaż w SQL `NULL` jest poprawną i ZNACZĄCĄ wartością
 * (np. „wszystkie statusy”, „cofnij oznaczenie”). Pominięcie klucza daje
 * serwerowy DEFAULT, więc `undefined` nie jest zamiennikiem dla `null` - stąd
 * to jedno wąskie przejście typów zamiast `as any` w miejscu wywołania.
 */
type RpcArgs<K extends keyof Database["public"]["Functions"]> =
  Database["public"]["Functions"][K]["Args"];
import {
  CLUB_STATUSES,
  type ClubAttributionMode,
  type ClubJoinPolicy,
  type ClubLayout,
  type ClubPostPolicy,
  type ClubStatus,
  groupReactions,
  groupReactionActors,
  mergeClubSearchResults,
  type ClubActivityRow,
  type ClubActivitySort,
  type ClubAnchorSuggestion,
  type ClubAnchorType,
  type ClubReportReason,
  type ClubSearchResult,
  type ClubGroupRow,
  type ClubListRow,
  type ClubMemberRow,
  type ClubMemberRole,
  type ClubMemberStatus,
  type ClubMyInvitationRow,
  type ClubReactionKind,
  type ClubReactionActor,
  type ClubReactionTally,
  type ClubReactionTarget,
  type ClubReplyRow,
  type ClubReplySort,
  type ClubStance,
  type ClubStanceSummaryRow,
  type ClubSubscriptionState,
  type ClubThreadKind,
  type ClubThreadListRow,
  type ClubThreadSort,
  type ClubThreadStatus,
  type ClubThreadViewRow,
  type ClubNotifyLevel,
} from "./types";

// ---------------------------------------------------------------------------
// Odczyt produktowy
// ---------------------------------------------------------------------------

export interface ClubListPage {
  rows: ClubListRow[];
  total: number;
}

/**
 * Lista klubow. RPC ma teraz limit i offset, bo bez nich liczylo zdolnosci
 * dla KAZDEGO klubu tenantu - klucz lateralny rowny id klubu jest unikatowy,
 * wiec Memoize nie mial czego zapamietac.
 *
 * Jedno wywolanie oddaje NAJWYZEJ 200 wierszy (A13, `LIMIT LEAST(...,200)`),
 * bez wzgledu na `limit` - wiecej to kolejne porcje przez `offset`
 * (`useClubList`), nigdy wiekszy `limit`. `total` to pelna liczba widocznych
 * klubow (okno liczone przed LIMIT), nie dlugosc tej porcji.
 */
export async function fetchClubList(
  params: { limit?: number; offset?: number } = {},
): Promise<ClubListPage> {
  const { data, error } = await supabase.rpc("club_list", {
    p_limit: params.limit ?? 100,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}

/** Karta klubu po slugu. `null` = klub nie istnieje albo jest niewidoczny
 *  (secret bez dostepu) - interfejs pokazuje 404, nie 403. */
// fetchClubBySlug żyje w ./publicClub (jedyna funkcja potrzebna EAGER-owemu
// loaderowi trasy huba) - re-eksport utrzymuje dotychczasowe API tego modułu.
export { fetchClubBySlug } from "./publicClub";
// Te dwie czyta też blok pod artykułem, który nie ma prawa ciągnąć całego api.
export { fetchClubThreadsForAnchor, fetchMyClubMemberships } from "./anchorApi";

export async function fetchClubGroups(clubId: string): Promise<ClubGroupRow[]> {
  const { data, error } = await supabase.rpc("club_groups_list", { p_club_id: clubId });
  if (error) throw error;
  return data ?? [];
}

export interface ClubMembersPage {
  rows: ClubMemberRow[];
  total: number;
}

export async function fetchClubMembers(params: {
  clubId: string;
  /** `null` = WSZYSTKIE statusy (tak brzmi domyslny filtr w panelu),
   *  `undefined` = brak preferencji, czyli domyslne 'active'. */
  status?: ClubMemberStatus | null;
  limit?: number;
  offset?: number;
}): Promise<ClubMembersPage> {
  const { data, error } = await supabase.rpc("club_members_list", {
    p_club_id: params.clubId,
    // `??` zamienialo jawne `null` na "active", wiec droplista "Wszystkie" -
    // stan poczatkowy zakladki czlonkow - cicho pokazywala wylacznie aktywnych,
    // a wiersze 'invited' i 'pending' byly nieosiagalne z panelu. Rozroznienie
    // undefined/null musi tu przezyc: pominiecie klucza da serwerowy DEFAULT
    // 'active', a nie NULL.
    p_status: (params.status === undefined
      ? "active"
      : params.status) as RpcArgs<"club_members_list">["p_status"],
    p_limit: params.limit ?? 50,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  // total_count jedzie w kazdym wierszu (window function), wiec paginacja nie
  // wymaga drugiego zapytania. Pusta strona = zero wynikow.
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}

// ---------------------------------------------------------------------------
// Role w klubie (prowadzacy). RPC samego panelu: `adminApi.ts`.
// ---------------------------------------------------------------------------

/**
 * Zmiana roli czlonka przez PROWADZACEGO klubu (albo administratora).
 *
 * Osobne RPC od `admin_club_member_upsert`, bo odpowiada na inne pytanie i ma
 * inna bramke: tamto jest admin-only i zyje w panelu, do ktorego prowadzacy
 * bez roli platformowej nie ma wstepu. `club_set_role` istnialo od PR 198
 * i nie mialo ANI JEDNEGO wolajacego - czyli prowadzacy klubu nie mial ZADNEJ
 * drogi, zeby wyznaczyc moderatora we wlasnym klubie.
 *
 * `expiresAt` to kadencja roli (V2 par. 5.4): po tej dacie rola wraca do
 * `member` przy KAZDYM wyliczeniu zdolnosci, nie dopiero przez nocny job.
 */
export async function setClubMemberRole(params: {
  clubId: string;
  userId: string;
  role: ClubMemberRole;
  expiresAt?: string | null;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_set_role", {
    p_club_id: params.clubId,
    p_user_id: params.userId,
    p_role: params.role,
    p_expires_at: params.expiresAt ?? undefined,
  });
  if (error) throw error;
  return data === true;
}

// ---------------------------------------------------------------------------
// Etap A2: zaproszenia i samoobsluga czlonkostwa
// ---------------------------------------------------------------------------

export async function fetchMyClubInvitations(): Promise<ClubMyInvitationRow[]> {
  const { data, error } = await supabase.rpc("club_my_invitations");
  if (error) throw error;
  return data ?? [];
}

/** Zwraca status wynikowy: 'active' (klub otwarty) albo 'pending' (na prosbe). */
export async function joinClub(clubId: string): Promise<string> {
  const { data, error } = await supabase.rpc("club_join", { p_club_id: clubId });
  if (error) throw error;
  return typeof data === "string" ? data : "pending";
}

export async function leaveClub(clubId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_leave", { p_club_id: clubId });
  if (error) throw error;
  return data === true;
}

export async function respondClubInvitation(params: {
  invitationId: string;
  accept: boolean;
}): Promise<string> {
  const { data, error } = await supabase.rpc("club_respond_invitation", {
    p_invitation_id: params.invitationId,
    p_accept: params.accept,
  });
  if (error) throw error;
  return typeof data === "string" ? data : "declined";
}

export async function redeemClubInviteLink(
  token: string,
): Promise<{ clubSlug: string; status: string }> {
  const { data, error } = await supabase.rpc("club_redeem_invite_link", { p_token: token });
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error("clubs: invalid link");
  return { clubSlug: row.club_slug, status: row.status };
}

export async function setClubNotifyLevel(params: {
  clubId: string;
  level: ClubNotifyLevel;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_set_notify_level", {
    p_club_id: params.clubId,
    p_level: params.level,
  });
  if (error) throw error;
  return data === true;
}

export async function acceptClubRules(clubId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_accept_rules", { p_club_id: clubId });
  if (error) throw error;
  return data === true;
}

// ---------------------------------------------------------------------------
// Etap A3: tematy i odpowiedzi
// ---------------------------------------------------------------------------

export interface ClubThreadsPage {
  rows: ClubThreadListRow[];
  /** Kursor nastepnej strony albo null, gdy to juz koniec. */
  nextCursor: string | null;
}

export async function fetchClubThreads(params: {
  clubId: string;
  groupId?: string | null;
  sort?: ClubThreadSort;
  kind?: ClubThreadKind | null;
  /** Zawezenie po statusie W RAMACH tego, co i tak wolno zobaczyc. */
  status?: ClubThreadStatus | null;
  /** `true` = tylko zakotwiczone, `false` = tylko bez kotwicy, `null` = wszystkie. */
  anchored?: boolean | null;
  unreadOnly?: boolean;
  /** Obszar tematyczny ze slownika CLUB_TOPICS; null = bez filtra. */
  topic?: string | null;
  cursor?: string | null;
  limit?: number;
}): Promise<ClubThreadsPage> {
  const limit = params.limit ?? 20;
  const { data, error } = await supabase.rpc("club_threads_list", {
    p_club_id: params.clubId,
    p_group_id: params.groupId ?? undefined,
    // KAZDY sort jest realnym porzadkiem w RPC (A18). Wczesniej wszystko poza
    // 'new' ladowalo na 'hot', a komentarz obiecywal nieistniejaca filtracje
    // po stronie klienta - ktora i tak byla by bledna, bo filtrowanie strony
    // kursorowej po jej pobraniu daje niepelne strony i gubi wiersze.
    p_sort: params.sort ?? "hot",
    p_kind: params.kind ?? undefined,
    p_status: params.status ?? undefined,
    // `?? undefined` zamienialoby jawne `false` ("tylko bez kotwicy") na brak
    // filtra - rozroznienie null/false musi tu przezyc.
    p_anchored: params.anchored === null ? undefined : params.anchored,
    p_unread_only: params.unreadOnly ?? false,
    p_topic: params.topic ?? undefined,
    p_cursor: params.cursor ?? undefined,
    p_limit: limit,
  });
  if (error) throw error;
  const rows = data ?? [];
  // Krotsza strona niz limit znaczy koniec zbioru - bez dodatkowego zapytania.
  const nextCursor = rows.length === limit ? (rows[rows.length - 1].cursor_value ?? null) : null;
  return { rows, nextCursor };
}

export async function fetchClubThread(params: {
  clubId: string;
  slug: string;
}): Promise<ClubThreadViewRow | null> {
  const { data, error } = await supabase.rpc("club_thread_view", {
    p_club_id: params.clubId,
    p_slug: params.slug,
  });
  if (error) throw error;
  return data?.[0] ?? null;
}

export interface ClubRepliesPage {
  rows: ClubReplyRow[];
  /** Wszystkie widoczne odpowiedzi watku, nie tylko pobrana strona. */
  total: number;
}

/**
 * Odpowiedzi watku. RPC ma limit i offset od A8, ale klient ich nie uzywal
 * i wyrzucal `total_count` - watek powyzej dwustu odpowiedzi urywal sie bez
 * sladu w interfejsie, a naglowek pokazywal przy tym pelna liczbe z licznika
 * denormalizowanego. Strona i suma jada teraz razem, wiec widok wie, kiedy
 * doladowac.
 */
export async function fetchClubReplies(params: {
  threadId: string;
  sort?: ClubReplySort;
  limit?: number;
  offset?: number;
}): Promise<ClubRepliesPage> {
  const { data, error } = await supabase.rpc("club_replies_list", {
    p_thread_id: params.threadId,
    p_sort: params.sort ?? "chronological",
    p_limit: params.limit ?? 200,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}

export interface CreateThreadResult {
  id: string;
  slug: string;
  /** 'pending' oznacza kolejke premoderacji - UI musi to powiedzieć wprost. */
  status: string;
}

export async function createClubThread(params: {
  groupId: string;
  title: string;
  body: string;
  kind?: ClubThreadKind;
  anonymous?: boolean;
  anchorType?: string | null;
  anchorId?: string | null;
  /**
   * Klucz idempotencji generowany per AKCJA uzytkownika (nie per proba), zeby
   * podwojny klik i retry po timeoucie wspoldzielily jeden klucz i zwrocily
   * TEN SAM watek. Bez niego RPC zachowuje sie jak dotad - blokada advisory
   * serializuje wywolania, ale ich nie deduplikuje, wiec drugie klikniecie
   * zakladalo drugi watek ze slugiem `temat-1`, ktorego autor nie usunie sam.
   */
  idempotencyKey?: string;
  /**
   * Zaloz watek OD RAZU zamkniety. Uprawnienie moderacyjne - RPC odrzuca
   * wywolanie bez `can_moderate`, wiec kompozytor pokazuje przelacznik
   * wylacznie tam, gdzie ma prawo zadzialac. Domyslnie `false`, wiec zwykla
   * dyskusja zachowuje sie jak dotad.
   */
  lockReplies?: boolean;
  /** Obszar tematyczny watku; brak = dziedziczy obszar klubu w RPC. */
  topic?: string | null;
  /**
   * Ikona tematu - nazwa ze zbioru Lucide w kebab-case (np. `shield-check`).
   * Baza sprawdza wylacznie KSZTALT nazwy, nie jej istnienie w katalogu: lista
   * ikon zyje w aplikacji i rosnie z kazda wersja lucide, wiec trzymanie jej
   * kopii w CHECK-u znaczyloby migracje przy kazdej aktualizacji paczki.
   */
  icon?: string | null;
  /**
   * Anonimowosc UCZESTNIKOW tego watku. `null`/pominiete = dziedziczy dzial
   * (a dzial dziedziczy klub). Baza pozwala wylacznie ZAOSTRZYC zasade
   * dziedziczona; poluzowanie konczy sie odmowa bez `can_moderate`, wiec
   * kompozytor pokazuje tylko te opcje, ktore RPC przyjmie.
   */
  attributionMode?: ClubAttributionMode | null;
}): Promise<CreateThreadResult> {
  const { data, error } = await supabase.rpc("club_create_thread", {
    p_group_id: params.groupId,
    p_title: params.title ?? undefined,
    p_body: params.body ?? undefined,
    p_kind: params.kind ?? "discussion",
    p_anonymous: params.anonymous ?? false,
    p_anchor_type: params.anchorType ?? undefined,
    p_anchor_id: params.anchorId ?? undefined,
    p_idempotency_key: params.idempotencyKey ?? undefined,
    p_lock_replies: params.lockReplies ?? false,
    p_topic: params.topic ?? undefined,
    p_icon: params.icon ?? undefined,
    p_attribution_mode: params.attributionMode ?? undefined,
  });
  if (error) throw error;
  const row = data?.[0];
  if (!row) throw new Error("clubs: thread not created");
  return { id: row.id, slug: row.slug, status: row.status };
}

/**
 * Wynik odpowiedzi. `queued` znaczy, ze wpis poszedl do kolejki moderacji i NIE
 * wroci z `club_replies_list` - autor go nie zobaczy, dopoki prowadzenie go nie
 * zatwierdzi. Do A30 ta roznica nie wychodzila z bazy i interfejs potwierdzal
 * publikacje w obu przypadkach.
 */
export interface ClubReplyOutcome {
  id: string;
  queued: boolean;
}

export async function replyToClubThread(params: {
  threadId: string;
  body: string;
  parentId?: string | null;
  anonymous?: boolean;
}): Promise<ClubReplyOutcome> {
  const { data, error } = await supabase.rpc("club_reply", {
    p_thread_id: params.threadId,
    p_body: params.body,
    p_parent_id: params.parentId ?? undefined,
    p_anonymous: params.anonymous ?? false,
  });
  if (error) throw error;
  // `RETURNS TABLE` wraca przez PostgREST jako tablica jednowierszowa. Pusta
  // odpowiedz nie powinna sie zdarzyc, ale gdyby sie zdarzyla, brak wpisu
  // w kolejce jest bezpieczniejszym domyslnym niz udawanie publikacji.
  const row = (data ?? [])[0];
  if (row === undefined) throw new Error("club_reply: brak wiersza wyniku");
  return { id: row.reply_id, queued: row.reply_status === "pending" };
}

/**
 * `reason` dotyczy WYLACZNIE redakcji cudzego wpisu: RPC zapisuje go wtedy
 * w dzienniku moderacji. Przy wlasnej poprawce parametr jest ignorowany, wiec
 * komponent produktowy moze go po prostu nie podawac.
 */
export async function editClubThread(params: {
  threadId: string;
  // Redakcja moderatorska bywa czesciowa (sam tytul albo samo cialo), wiec
  // oba pola sa opcjonalne - RPC zostawia nietkniete to, czego nie przyslano.
  title?: string;
  body?: string;
  reason?: string | null;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_edit_thread", {
    p_thread_id: params.threadId,
    p_title: params.title ?? "",
    p_body: params.body ?? "",
    p_reason: params.reason ?? undefined,
  });
  if (error) throw error;
  return data === true;
}

export async function editClubReply(params: {
  replyId: string;
  body: string;
  reason?: string | null;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_edit_reply", {
    p_reply_id: params.replyId,
    p_body: params.body,
    p_reason: params.reason ?? undefined,
  });
  if (error) throw error;
  return data === true;
}

/** `replyId: null` cofa oznaczenie i wraca do statusu open. */
export async function resolveClubThread(params: {
  threadId: string;
  replyId: string | null;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_resolve_thread", {
    p_thread_id: params.threadId,
    // NULL jest tu POPRAWNA wartoscia (cofniecie oznaczenia), wiec przekazujemy
    // ja wprost. Wczesniejsze `as string` klamalo kompilatorowi o typie, ktory
    // funkcja ma w kontrakcie - i maskowalo blad w wygenerowanych typach
    // zamiast go pokazac.
    p_reply_id: params.replyId as RpcArgs<"club_resolve_thread">["p_reply_id"],
  });
  if (error) throw error;
  return data === true;
}

// ---------------------------------------------------------------------------
// Etap A4: reakcje, stanowiska, subskrypcje
// ---------------------------------------------------------------------------

/** Odczyt WSADOWY dla całej widocznej partii - nigdy N+1. */
export async function fetchClubReactions(params: {
  targetType: ClubReactionTarget;
  targetIds: string[];
}): Promise<Map<string, ClubReactionTally[]>> {
  if (params.targetIds.length === 0) return new Map();
  const { data, error } = await supabase.rpc("club_reactions_for", {
    p_target_type: params.targetType,
    p_target_ids: params.targetIds,
  });
  if (error) throw error;
  return groupReactions(data ?? []);
}

/** Twarze pod wpisem - kto zareagował. Wsadowo dla całej widocznej partii. */
export async function fetchClubReactionActors(params: {
  targetType: ClubReactionTarget;
  targetIds: string[];
  limit?: number;
}): Promise<Map<string, ClubReactionActor[]>> {
  if (params.targetIds.length === 0) return new Map();
  const { data, error } = await supabase.rpc("club_reaction_actors", {
    p_target_type: params.targetType,
    p_target_ids: params.targetIds,
    p_limit: params.limit ?? CLUB_REACTION_ACTOR_LIMIT,
  });
  if (error) throw error;
  return groupReactionActors(data ?? []);
}

export async function reactToClubTarget(params: {
  targetType: ClubReactionTarget;
  targetId: string;
  kind: ClubReactionKind;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_react", {
    p_target_type: params.targetType,
    p_target_id: params.targetId,
    p_kind: params.kind,
  });
  if (error) throw error;
  return data === true;
}

export async function unreactFromClubTarget(params: {
  targetType: ClubReactionTarget;
  targetId: string;
  kind: ClubReactionKind;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_unreact", {
    p_target_type: params.targetType,
    p_target_id: params.targetId,
    p_kind: params.kind,
  });
  if (error) throw error;
  return data === true;
}

export async function fetchClubStanceSummary(threadId: string): Promise<ClubStanceSummaryRow[]> {
  const { data, error } = await supabase.rpc("club_stance_summary", {
    p_thread_id: threadId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function setClubStance(params: {
  threadId: string;
  stance: ClubStance;
  rationale?: string | null;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_set_stance", {
    p_thread_id: params.threadId,
    p_stance: params.stance,
    p_rationale: params.rationale ?? undefined,
  });
  if (error) throw error;
  return data === true;
}

export async function setClubThreadSubscription(params: {
  threadId: string;
  state: ClubSubscriptionState;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_subscribe_thread", {
    p_thread_id: params.threadId,
    p_state: params.state,
  });
  if (error) throw error;
  return data === true;
}

/** `null` = brak wpisu, czyli domyślny poziom powiadomień klubu. */
export async function fetchMyThreadSubscription(
  threadId: string,
): Promise<ClubSubscriptionState | null> {
  const { data, error } = await supabase.rpc("club_my_subscription", {
    p_thread_id: threadId,
  });
  if (error) throw error;
  return data === "subscribed" || data === "muted" ? data : null;
}

// ---------------------------------------------------------------------------
// Wyszukiwanie, zgloszenia, kotwice
// ---------------------------------------------------------------------------

/**
 * Wyszukiwanie pelnotekstowe po watkach. Zwraca WYLACZNIE to, do czego wolajacy
 * ma dostep - filtr siedzi w RPC (club_capabilities per watek), wiec klient
 * nie musi (i nie moze) go powtarzac.
 */
export async function searchClubThreads(params: {
  query: string;
  clubId?: string | null;
  limit?: number;
  /**
   * Wektor frazy z `embedClubQuery`. `null` = bramka AI niedostepna albo fraza
   * za krotka - wtedy wynik jest czysto pelnotekstowy, dokladnie jak wczesniej.
   * Warstwa semantyczna istniala od PR 197 (tabela, batch, indeks, RPC) i nie
   * miala ANI JEDNEGO wolajacego: platforma liczyla embeddingi kazdego watku,
   * a nikt ich nie czytal.
   */
  embedding?: number[] | null;
}): Promise<ClubSearchResult[]> {
  const query = params.query.trim();
  if (query.length < 2) return [];
  const limit = params.limit ?? 20;

  const textPromise = supabase.rpc("club_search", {
    p_query: query,
    p_club_id: params.clubId ?? undefined,
    p_limit: limit,
  });

  // Obie warstwy leca ROWNOLEGLE. Sekwencyjnie znaczyloby, ze semantyka dokłada
  // swoje opoznienie do kazdego wyszukiwania, takze wtedy, gdy FTS i tak
  // odpowiedzial komplet.
  const semanticPromise =
    params.embedding && params.embedding.length > 0
      ? supabase.rpc("club_semantic_search", {
          p_embedding: params.embedding,
          p_club_id: params.clubId ?? undefined,
          p_limit: limit,
        })
      : null;

  const [textRes, semanticRes] = await Promise.all([
    textPromise,
    // Awaria warstwy semantycznej nie moze zabrac wynikow pelnotekstowych:
    // to jest dodatek, nie warunek dzialania wyszukiwarki.
    semanticPromise === null
      ? Promise.resolve(null)
      : Promise.resolve(semanticPromise).catch(() => null),
  ]);

  if (textRes.error) throw textRes.error;
  const semanticRows = semanticRes !== null && !semanticRes.error ? (semanticRes.data ?? []) : [];
  return mergeClubSearchResults(textRes.data ?? [], semanticRows, limit);
}

/**
 * Strumien aktywnosci PONAD klubami - zasila strone glowna klubow. Jedno
 * zapytanie zamiast N list tematow: hub ma pokazac, ze kluby zyja, a nie
 * odpytac kazdy z osobna.
 */
export async function fetchClubActivityFeed(params: {
  sort: ClubActivitySort;
  policyArea: string | null;
  limit?: number;
  perClub?: number;
}): Promise<ClubActivityRow[]> {
  const { data, error } = await supabase.rpc("club_activity_feed", {
    p_limit: params.limit ?? 12,
    p_sort: params.sort,
    p_policy_area: params.policyArea ?? undefined,
    p_per_club: params.perClub ?? 3,
  });
  if (error) throw error;
  return data ?? [];
}

/**
 * Zgloszenie wpisu do moderacji. Wskazujemy TRESC, nie osobe - pod regula
 * Chatham House klient nie zna autora i znac go nie moze, a zgloszenie ma
 * dzialac tak samo w kazdym trybie atrybucji. Autora rozwiazuje RPC.
 */
export async function reportClubContent(params: {
  targetType: ClubReactionTarget;
  targetId: string;
  reason: ClubReportReason;
  details?: string | null;
}): Promise<string | null> {
  const { data, error } = await supabase.rpc("club_report_content", {
    p_target_type: params.targetType,
    p_target_id: params.targetId,
    p_reason: params.reason,
    p_details: params.details ?? undefined,
  });
  if (error) throw error;
  return typeof data === "string" ? data : null;
}

/**
 * Podpowiedzi kotwicy dla kompozytora. Bez tego kolumna `anchor_type` byla
 * martwa: model danych, szew w `cross_references` i karta na stronie aktu
 * prawnego istnialy, ale zadna sciezka nie pozwalala kotwicy USTAWIC.
 */
export async function fetchClubAnchorSuggestions(params: {
  query: string;
  anchorType?: ClubAnchorType | null;
  limit?: number;
}): Promise<ClubAnchorSuggestion[]> {
  const query = params.query.trim();
  if (query.length < 2) return [];
  const { data, error } = await supabase.rpc("club_anchor_suggest", {
    p_query: query,
    p_anchor_type: params.anchorType ?? undefined,
    p_limit: params.limit ?? 8,
  });
  if (error) throw error;
  return data ?? [];
}

/** Zeruje nieprzeczytane klubu. Zwraca liczbe wpisow, ktore byly nieprzeczytane. */
export async function markClubRead(clubId: string): Promise<number> {
  const { data, error } = await supabase.rpc("club_mark_read", { p_club_id: clubId });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}

// ---------------------------------------------------------------------------
// Zgloszenie klubu i edycja danych klubu PRZEZ PROWADZACEGO
// ---------------------------------------------------------------------------
//
// DLACZEGO OSOBNE RPC OD `admin_club_upsert`. Tamto jest admin-only i zyje
// w panelu, do ktorego czlonek ani prowadzacy klubu nie ma wstepu. Czlonek
// moze ZGLOSIC klub (powstaje szkic do zatwierdzenia przez administracje),
// a prowadzacy moze poprawic DANE swojego klubu - ale nie jego widocznosc
// ani status, bo to decyzje platformy, nie klubu.

/** Wejscie zgloszenia klubu przez czlonka. Adres (slug) liczy BAZA z nazwy. */
export interface ClubProposalInput {
  name_pl: string;
  name_en?: string | null;
  tagline_pl?: string | null;
  tagline_en?: string | null;
  description_pl?: string | null;
  description_en?: string | null;
  policy_area?: string | null;
  specialization_slug?: string | null;
  join_policy?: ClubJoinPolicy;
  /** Uzasadnienie - ladunek dziennika moderacji, nie tresc klubu. */
  motivation?: string | null;
}

export interface ClubProposalResult {
  id: string;
  slug: string;
  status: ClubStatus;
}

export interface ClubProposalRow {
  id: string;
  slug: string;
  name_pl: string;
  name_en: string;
  status: string;
  policy_area: string | null;
  created_at: string;
}

/** Zapisuje zgloszenie klubu. Zwraca id i adres nowego szkicu. */
export async function proposeClub(input: ClubProposalInput): Promise<ClubProposalResult> {
  const { data, error } = await supabase.rpc("club_propose", { p: toJsonPayload(input) });
  if (error) throw error;
  const row = (data ?? {}) as { id?: string; slug?: string; status?: string };
  if (typeof row.id !== "string" || typeof row.slug !== "string") {
    throw new Error("clubs: proposal returned no row");
  }
  return {
    id: row.id,
    slug: row.slug,
    status: (CLUB_STATUSES as readonly string[]).includes(row.status ?? "")
      ? (row.status as ClubStatus)
      : "draft",
  };
}

/** Moje zgloszenia klubow wraz ze statusem rozpatrzenia. */
export async function fetchMyClubProposals(): Promise<ClubProposalRow[]> {
  const { data, error } = await supabase.rpc("club_my_proposals");
  if (error) throw error;
  return data ?? [];
}

/**
 * Dane klubu zmieniane przez PROWADZACEGO. Widocznosc, status, prog planu
 * i tryb atrybucji swiadomie NIE wchodza w ten typ - RPC ich nie czyta,
 * a droplista, ktorej baza nie uwzgledni, jest bledem interfejsu.
 */
export interface ClubSettingsPatch {
  name_pl?: string;
  name_en?: string;
  tagline_pl?: string | null;
  tagline_en?: string | null;
  description_pl?: string | null;
  description_en?: string | null;
  rules_pl?: string | null;
  rules_en?: string | null;
  // Okładki i kadru świadomie NIE ma: zapisują je wyłącznie `club_set_cover`
  // i `club_set_cover_position` (walidacja adresu, jeden predykat uprawnień);
  // `club_update_settings` odrzuca oba klucze. Ikony i koloru akcentu też nie
  // (20261004090000): kolor ląduje w atrybucie `style` stron publicznych, więc
  // zmienia go tylko administracja przez `admin_club_upsert`.
  policy_area?: string | null;
  layout?: ClubLayout;
  who_can_post?: ClubPostPolicy;
  join_policy?: ClubJoinPolicy;
}

/** Zapis danych klubu przez prowadzacego. `false` = nic nie zmieniono. */
export async function updateClubSettings(params: {
  clubId: string;
  patch: ClubSettingsPatch;
}): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_update_settings", {
    p_club_id: params.clubId,
    p: toJsonPayload(params.patch),
  });
  if (error) throw error;
  return data === true;
}
