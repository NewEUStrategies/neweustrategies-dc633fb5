// Hooki katalogu specjalizacji klubów.
//
// Katalog jest mały i rzadko się zmienia, więc trzymamy go długo w cache -
// siatka na hubie nie może migotać przy każdym wejściu. Lista klubów
// w specjalizacji ma krótszy stale time, bo liczniki wątków żyją.
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  fetchClubsBySpecialization,
  fetchPublicClubSpecializations,
  type ClubSpecializationClubsPage,
  type ClubSpecializationRow,
} from "@/lib/clubs/specializationsApi";

export const clubSpecializationKeys = {
  all: ["club-specializations"] as const,
  publicList: () => [...clubSpecializationKeys.all, "public"] as const,
  admin: () => [...clubSpecializationKeys.all, "admin"] as const,
  clubs: (slug: string, limit: number) =>
    [...clubSpecializationKeys.all, "clubs", slug, limit] as const,
};

const SPEC_STALE_MS = 5 * 60 * 1000;

export function useClubSpecializations(
  enabled = true,
): UseQueryResult<ClubSpecializationRow[], Error> {
  return useQuery({
    queryKey: clubSpecializationKeys.publicList(),
    queryFn: fetchPublicClubSpecializations,
    staleTime: SPEC_STALE_MS,
    enabled,
  });
}

export function useClubsBySpecialization(
  slug: string,
  limit = 60,
  enabled = true,
): UseQueryResult<ClubSpecializationClubsPage, Error> {
  return useQuery({
    queryKey: clubSpecializationKeys.clubs(slug, limit),
    queryFn: () => fetchClubsBySpecialization(slug, { limit }),
    staleTime: 30_000,
    enabled: enabled && slug.length > 0,
  });
}
