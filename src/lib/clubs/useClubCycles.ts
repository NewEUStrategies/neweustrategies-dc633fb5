// Discussion Club - hooki cykli pracy. Mutacje odświeżają same cykle
// (`clubCycleKeys`), bo strumień, etapy i biblioteka od nich nie zależą.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { clubCycleKeys } from "./clubInvalidations";
import {
  deleteClubCycle,
  fetchClubCycles,
  respondClubCycleRole,
  upsertClubCycle,
  type ClubCyclesPage,
} from "./cycleApi";
import type { ClubCycleUpsertInput } from "./cycleTypes";
import { clubKeys } from "./queryKeys";

const CYCLES_STALE_MS = 60_000;

export function useClubCycles(clubId: string): UseQueryResult<ClubCyclesPage, Error> {
  const { user } = useAuth();
  const viewerId = user?.id ?? null;
  return useQuery({
    queryKey: clubKeys.cycles(clubId),
    queryFn: () => fetchClubCycles(clubId),
    // Osoba z powiadomienia o roli często loguje się dopiero na stronie klubu.
    // Odczyt gościa nie zna jej prośby o zgodę, więc po zalogowaniu od razu
    // jest nieaktualny. Czekanie na sesję opóźniałoby pasek względem strumienia.
    staleTime: (query) => (query.state.data?.viewerId === viewerId ? CYCLES_STALE_MS : 0),
    enabled: clubId !== "",
  });
}

function useCycleMutation<TInput, TResult>(
  clubId: string,
  mutationFn: (input: TInput) => Promise<TResult>,
): UseMutationResult<TResult, Error, TInput> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Po błędzie też: "klub ma już trwający cykl" znaczy, że lista jest stara.
    // Zwrócona obietnica trzyma `isPending` do świeżej listy. Bez niej przyciski
    // odżywały na starych danych i drugie kliknięcie kończyło się błędem.
    onSettled: () =>
      Promise.all(
        clubCycleKeys(clubId).map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

export function useUpsertClubCycle(
  clubId: string,
): UseMutationResult<string, Error, ClubCycleUpsertInput> {
  return useCycleMutation(clubId, (input: ClubCycleUpsertInput) => upsertClubCycle(clubId, input));
}

export function useRespondClubCycleRole(
  clubId: string,
): UseMutationResult<boolean, Error, { cycleId: string; accept: boolean }> {
  return useCycleMutation(clubId, ({ cycleId, accept }: { cycleId: string; accept: boolean }) =>
    respondClubCycleRole(cycleId, accept),
  );
}

export function useDeleteClubCycle(clubId: string): UseMutationResult<boolean, Error, string> {
  return useCycleMutation(clubId, (cycleId: string) => deleteClubCycle(cycleId));
}
