// Kluby - hooki ZAPROSZEN W PANELU: osoba z platformy, e-mail, link, kampania.
//
// Osobno od `useClubInvites.ts` (dolaczenie, wyjscie, odpowiedz na zaproszenie),
// zeby strona klubu nie pobierala kodu panelu.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  createClubInviteLink,
  fetchClubInvitations,
  fetchClubInviteLinks,
  inviteClubMember,
  inviteClubMemberByEmail,
  revokeClubInviteLink,
} from "./adminApi";
import { clubKeys } from "./queryKeys";
import {
  clubInvitationsKeys,
  clubInviteLinksKeys,
  clubOnlyKeys,
  invalidateKeys,
} from "./clubInvalidations";
import type {
  AdminClubInvitationRow,
  AdminClubInviteLinkRow,
  ClubInviteLinkInput,
  ClubMemberRole,
} from "./types";

export function useClubInvitations(
  clubId: string | undefined,
): UseQueryResult<AdminClubInvitationRow[], Error> {
  return useQuery({
    queryKey: clubKeys.invitations(clubId ?? ""),
    queryFn: () => fetchClubInvitations(clubId ?? ""),
    staleTime: 15_000,
    enabled: Boolean(clubId),
  });
}

export function useClubInviteLinks(
  clubId: string | undefined,
): UseQueryResult<AdminClubInviteLinkRow[], Error> {
  return useQuery({
    queryKey: clubKeys.inviteLinks(clubId ?? ""),
    queryFn: () => fetchClubInviteLinks(clubId ?? ""),
    staleTime: 15_000,
    enabled: Boolean(clubId),
  });
}

export interface InviteMemberVars {
  userId: string;
  role?: ClubMemberRole;
  message?: string | null;
}

export function useInviteClubMember(
  clubId: string,
): UseMutationResult<string, Error, InviteMemberVars> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => inviteClubMember({ ...vars, clubId }),
    onSuccess: () => invalidateKeys(qc, clubOnlyKeys(clubId)),
  });
}

export interface InviteByEmailVars {
  email: string;
  role?: Exclude<ClubMemberRole, "lead">;
}

export function useInviteClubMemberByEmail(
  clubId: string,
): UseMutationResult<string, Error, InviteByEmailVars> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => inviteClubMemberByEmail({ ...vars, clubId }),
    onSuccess: () => invalidateKeys(qc, clubInvitationsKeys(clubId)),
  });
}

export function useCreateClubInviteLink(
  clubId: string,
): UseMutationResult<{ id: string; token: string }, Error, Omit<ClubInviteLinkInput, "clubId">> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => createClubInviteLink({ ...input, clubId }),
    onSuccess: () => invalidateKeys(qc, clubInviteLinksKeys(clubId)),
  });
}

export function useRevokeClubInviteLink(clubId: string): UseMutationResult<boolean, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: revokeClubInviteLink,
    onSuccess: () => invalidateKeys(qc, clubInviteLinksKeys(clubId)),
  });
}
