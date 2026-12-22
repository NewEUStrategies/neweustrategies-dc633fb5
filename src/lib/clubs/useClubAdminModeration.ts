// Kluby - hooki MODERACJI I KOORDYNACJI W PANELU.
//
// Tu zyja operacje NIEODWRACALNE (ukrycie, usuniecie, blokada czlonka, ujawnienie
// autora anonimowego wpisu), wiec zestawy uniewaznianych kluczy sa szersze niz
// gdzie indziej: ingerencja moderatorska zmienia jednoczesnie liste tematow,
// dziennik i widok watku. Osobno od `useClubModeration.ts`, zeby wyszukiwarka
// i zgloszenia czytelnika nie ciagnely kodu panelu.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  adminCreateClubReply,
  adminCreateClubThread,
  banClubMember,
  bulkModerateClubTargets,
  bulkSetClubMemberRole,
  fetchAdminClubReplies,
  fetchAdminClubThreads,
  fetchClubModerationLog,
  fetchClubModerationQueue,
  fetchClubPendingCounts,
  moderateClubTarget,
  moveClubThread,
  revealClubAuthor,
  type AdminRepliesPage,
  type AdminThreadsPage,
  type AdminClubModerationPage,
} from "./adminApi";
import { clubKeys } from "./queryKeys";
import { clubModerationKeys, clubOnlyKeys, invalidateKeys } from "./clubInvalidations";
import type {
  AdminClubModerationLogRow,
  ClubModerationAction,
  ClubMemberRole,
  ClubThreadKind,
} from "./types";

export interface AdminThreadFilters {
  groupId?: string | null;
  status?: string | null;
  kind?: string | null;
  search?: string;
  offset?: number;
}

export function useAdminClubThreads(
  clubId: string | undefined,
  filters: AdminThreadFilters,
): UseQueryResult<AdminThreadsPage, Error> {
  const { groupId = null, status = null, kind = null, search = "", offset = 0 } = filters;
  return useQuery({
    queryKey: clubKeys.adminThreads(clubId ?? "", groupId, status, kind, search, offset),
    queryFn: () =>
      fetchAdminClubThreads({ clubId: clubId ?? "", groupId, status, kind, search, offset }),
    staleTime: 15_000,
    enabled: Boolean(clubId),
  });
}

export function useAdminClubReplies(
  threadId: string | undefined,
): UseQueryResult<AdminRepliesPage, Error> {
  return useQuery({
    queryKey: clubKeys.adminReplies(threadId ?? ""),
    queryFn: () => fetchAdminClubReplies({ threadId: threadId ?? "" }),
    staleTime: 10_000,
    enabled: Boolean(threadId),
  });
}

/**
 * Licznik do plakietki w nawigacji. `enabled` jest po stronie wolajacego:
 * pasek widzi tylko admin, a dla reszty RPC i tak zwrocilo by zera - ale
 * round-trip po nie jest niepotrzebny.
 */
export function useClubPendingCounts(
  enabled = true,
): UseQueryResult<{ moderationPending: number; joinRequests: number }, Error> {
  return useQuery({
    queryKey: clubKeys.pendingCounts(),
    queryFn: fetchClubPendingCounts,
    staleTime: 60_000,
    enabled,
  });
}

export function useClubModerationQueue(
  clubId: string | undefined,
): UseQueryResult<AdminClubModerationPage, Error> {
  return useQuery({
    queryKey: clubKeys.moderationQueue(clubId ?? ""),
    queryFn: () => fetchClubModerationQueue({ clubId: clubId ?? "" }),
    staleTime: 10_000,
    enabled: Boolean(clubId),
  });
}

export function useClubModerationLog(
  clubId: string | undefined,
): UseQueryResult<AdminClubModerationLogRow[], Error> {
  return useQuery({
    queryKey: clubKeys.moderationLog(clubId ?? ""),
    queryFn: () => fetchClubModerationLog({ clubId: clubId ?? "" }),
    staleTime: 30_000,
    enabled: Boolean(clubId),
  });
}

export interface ModerateVars {
  targetType: "thread" | "reply";
  targetId: string;
  action: ClubModerationAction;
  reason?: string | null;
}

/**
 * Akcja moderacyjna. Uniewaznia korzen klubu, bo kazda z nich zmienia
 * jednoczesnie liste tematow, kolejke, log i liczniki - punktowa inwalidacja
 * zostawialaby ktorys z tych widokow nieaktualny.
 */
export function useModerateClubTarget(
  clubId: string,
): UseMutationResult<boolean, Error, ModerateVars> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: moderateClubTarget,
    onSuccess: () => invalidateKeys(qc, clubModerationKeys(clubId)),
  });
}

/**
 * Akcja masowa robi to samo, co jednostkowa - tylko na wielu wpisach naraz -
 * więc musi unieważniać DOKŁADNIE ten sam zakres. Wcześniej czyściła sam korzeń
 * klubu, a odpowiedzi, podgląd panelu, stanowiska, wyniki wyszukiwania
 * i licznik plakietki wiszą pod `clubKeys.all`, nie pod klubem: moderator
 * ukrywał trzydzieści wpisów i dalej widział je w otwartej kolejce.
 */
export function useBulkModerateClub(
  clubId: string,
): UseMutationResult<number, Error, Omit<ModerateVars, "targetId"> & { targetIds: string[] }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: bulkModerateClubTargets,
    onSuccess: () => invalidateKeys(qc, clubModerationKeys(clubId)),
  });
}

export function useBulkSetClubMemberRole(
  clubId: string,
): UseMutationResult<number, Error, { userIds: string[]; role: ClubMemberRole }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => bulkSetClubMemberRole({ clubId, ...vars }),
    onSuccess: () => invalidateKeys(qc, clubOnlyKeys(clubId)),
  });
}

export function useAdminCreateThread(clubId: string): UseMutationResult<
  { threadId: string; threadSlug: string },
  Error,
  {
    groupId: string;
    title: string;
    body: string;
    authorId?: string | null;
    kind?: ClubThreadKind;
    pinned?: boolean;
    topic?: string | null;
  }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: adminCreateClubThread,
    onSuccess: () => invalidateKeys(qc, clubOnlyKeys(clubId)),
  });
}

export function useAdminCreateReply(
  clubId: string,
): UseMutationResult<
  string,
  Error,
  { threadId: string; body: string; authorId?: string | null; parentId?: string | null }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: adminCreateClubReply,
    onSuccess: () => invalidateKeys(qc, clubModerationKeys(clubId)),
  });
}

export function useMoveClubThread(
  clubId: string,
): UseMutationResult<boolean, Error, { threadId: string; groupId: string }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: moveClubThread,
    onSuccess: () => invalidateKeys(qc, clubOnlyKeys(clubId)),
  });
}

export function useBanClubMember(
  clubId: string,
): UseMutationResult<boolean, Error, { userId: string; banned: boolean; reason?: string | null }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => banClubMember({ clubId, ...vars }),
    onSuccess: () => invalidateKeys(qc, clubOnlyKeys(clubId)),
  });
}

/**
 * Ujawnienie autora. NIE jest to useQuery: to operacja audytowana, ktora musi
 * dziac sie na jawne zadanie, a nie przy wejsciu na ekran. Zapytanie
 * uruchamialoby ja przy kazdym renderze.
 */
export function useRevealClubAuthor(): UseMutationResult<
  { authorId: string; displayName: string; profileSlug: string | null } | null,
  Error,
  { targetType: "thread" | "reply"; targetId: string; reason: string }
> {
  return useMutation({ mutationFn: revealClubAuthor });
}
