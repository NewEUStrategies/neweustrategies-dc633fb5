// Wpisy bez odpowiedzi - hook panelu prowadzącego.
//
// Poza barierą `useClubs.ts`, tak jak `useClubPosts` i `useClubNetwork`:
// re-eksport wciągnąłby ten kod do paczki każdego czytelnika klubu.
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { CLUB_STALE_MS } from "./clubInvalidations";
import { clubKeys } from "./queryKeys";
import {
  CLUB_UNANSWERED_LIMIT,
  fetchClubUnanswered,
  type ClubUnansweredPage,
} from "./unansweredApi";

/** Bez odpytywania w tle: odświeża mutacja, zdarzenie klubu albo powrót do huba. */
export function useClubUnanswered(
  clubId: string,
  limit: number = CLUB_UNANSWERED_LIMIT,
): UseQueryResult<ClubUnansweredPage, Error> {
  return useQuery({
    queryKey: clubKeys.unanswered(clubId, limit),
    queryFn: () => fetchClubUnanswered(clubId, limit),
    staleTime: CLUB_STALE_MS,
  });
}
