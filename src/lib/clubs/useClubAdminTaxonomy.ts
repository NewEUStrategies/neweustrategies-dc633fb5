// Hooki katalogow klubowych w PANELU: obszary tematyczne i specjalizacje.
//
// Klucze sa wspolne ze stronami klubow, wiec zapis w panelu odswieza tez liste
// publiczna otwarta w tej samej sesji.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  deleteClubSpecialization,
  deleteClubTopic,
  fetchAdminClubSpecializations,
  fetchAdminClubTopics,
  setClubSpecializationActive,
  setClubTopicActive,
  upsertClubSpecialization,
  upsertClubTopic,
  type ClubSpecializationUpsertInput,
  type ClubTopicUpsertInput,
} from "@/lib/clubs/adminTaxonomyApi";
import type { ClubSpecializationAdminRow } from "@/lib/clubs/specializationsApi";
import type { ClubTopicAdminRow } from "@/lib/clubs/topicCatalog";
import { clubSpecializationKeys } from "@/lib/clubs/useClubSpecializations";
import { clubTopicKeys } from "@/lib/clubs/useClubTopics";

export function useAdminClubTopics(enabled = true): UseQueryResult<ClubTopicAdminRow[], Error> {
  return useQuery({
    queryKey: clubTopicKeys.admin(),
    queryFn: fetchAdminClubTopics,
    staleTime: 30_000,
    enabled,
  });
}

function useTopicInvalidation(): () => void {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: clubTopicKeys.all });
  };
}

export function useUpsertClubTopic(): UseMutationResult<string, Error, ClubTopicUpsertInput> {
  const invalidate = useTopicInvalidation();
  return useMutation({
    mutationFn: upsertClubTopic,
    onSuccess: invalidate,
  });
}

export function useSetClubTopicActive(): UseMutationResult<
  boolean,
  Error,
  { id: string; isActive: boolean }
> {
  const invalidate = useTopicInvalidation();
  return useMutation({
    mutationFn: ({ id, isActive }) => setClubTopicActive(id, isActive),
    onSuccess: invalidate,
  });
}

export function useDeleteClubTopic(): UseMutationResult<boolean, Error, string> {
  const invalidate = useTopicInvalidation();
  return useMutation({
    mutationFn: deleteClubTopic,
    onSuccess: invalidate,
  });
}

export function useAdminClubSpecializations(
  enabled = true,
): UseQueryResult<ClubSpecializationAdminRow[], Error> {
  return useQuery({
    queryKey: clubSpecializationKeys.admin(),
    queryFn: fetchAdminClubSpecializations,
    staleTime: 30_000,
    enabled,
  });
}

function useSpecializationInvalidation(): () => void {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: clubSpecializationKeys.all });
  };
}

export function useUpsertClubSpecialization(): UseMutationResult<
  string,
  Error,
  ClubSpecializationUpsertInput
> {
  const invalidate = useSpecializationInvalidation();
  return useMutation({
    mutationFn: upsertClubSpecialization,
    onSuccess: invalidate,
  });
}

export function useSetClubSpecializationActive(): UseMutationResult<
  boolean,
  Error,
  { id: string; isActive: boolean }
> {
  const invalidate = useSpecializationInvalidation();
  return useMutation({
    mutationFn: ({ id, isActive }) => setClubSpecializationActive(id, isActive),
    onSuccess: invalidate,
  });
}

export function useDeleteClubSpecialization(): UseMutationResult<boolean, Error, string> {
  const invalidate = useSpecializationInvalidation();
  return useMutation({
    mutationFn: deleteClubSpecialization,
    onSuccess: invalidate,
  });
}
