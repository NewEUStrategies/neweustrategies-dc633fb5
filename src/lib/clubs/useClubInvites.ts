// Kluby - hooki SAMOOBSLUGI CZLONKOSTWA: dolaczenie, wyjscie, odpowiedz na
// zaproszenie, realizacja linku i poziom powiadomien.
//
// Wydzielone z `useClubs.ts` - patrz naglowek `useClubCatalog.ts`. Wysylanie
// zaproszen zyje w `useClubAdminInvites.ts`, ktory pobiera tylko panel.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  acceptClubRules,
  fetchMyClubInvitations,
  joinClub,
  leaveClub,
  redeemClubInviteLink,
  respondClubInvitation,
  setClubNotifyLevel,
} from "./api";
import { clubKeys } from "./queryKeys";
import {
  CLUB_STALE_MS,
  clubCardKeys,
  clubMembershipKeys,
  clubMembershipsOnlyKeys,
  clubTreeKeys,
  invalidateKeys,
} from "./clubInvalidations";
import type { ClubMyInvitationRow, ClubNotifyLevel } from "./types";

// ---------------------------------------------------------------------------
// Etap A2: zaproszenia
// ---------------------------------------------------------------------------

/** Zaproszenia skierowane do zalogowanego - zasila licznik w nawigacji. */
export function useMyClubInvitations(enabled = true): UseQueryResult<ClubMyInvitationRow[], Error> {
  return useQuery({
    queryKey: clubKeys.myInvitations(),
    queryFn: fetchMyClubInvitations,
    staleTime: CLUB_STALE_MS,
    enabled,
  });
}

// --- samoobsluga czlonkostwa -----------------------------------------------

export function useJoinClub(): UseMutationResult<string, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: joinClub,
    onSuccess: (_status, clubId) => invalidateKeys(qc, clubMembershipKeys(clubId)),
  });
}

export function useLeaveClub(): UseMutationResult<boolean, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: leaveClub,
    onSuccess: (_ok, clubId) => invalidateKeys(qc, clubMembershipKeys(clubId)),
  });
}

export function useRespondClubInvitation(): UseMutationResult<
  string,
  Error,
  { invitationId: string; accept: boolean }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: respondClubInvitation,
    onSuccess: () => invalidateKeys(qc, clubTreeKeys()),
  });
}

export function useRedeemClubInviteLink(): UseMutationResult<
  { clubSlug: string; status: string },
  Error,
  string
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: redeemClubInviteLink,
    onSuccess: () => invalidateKeys(qc, clubTreeKeys()),
  });
}

export function useSetClubNotifyLevel(
  clubId: string,
): UseMutationResult<boolean, Error, ClubNotifyLevel> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (level) => setClubNotifyLevel({ clubId, level }),
    onSuccess: () => invalidateKeys(qc, clubMembershipsOnlyKeys()),
  });
}

export function useAcceptClubRules(clubId: string): UseMutationResult<boolean, Error, void> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => acceptClubRules(clubId),
    onSuccess: () => invalidateKeys(qc, clubCardKeys(clubId)),
  });
}
