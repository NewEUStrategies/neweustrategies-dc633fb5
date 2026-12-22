// Kluby - hooki WLASCICIELSKIE: zgloszenie klubu przez czlonka, edycja danych
// klubu i role czlonkow przez prowadzacego.
//
// DLACZEGO OSOBNY PLIK, A NIE `useClubAdmin.ts`. Tamten plik jest o PANELU:
// kazdy jego hook wola RPC z bramka `is_club_admin`, wiec import z niego
// wciaga do grafu widoku produktowego kolejke moderacji i katalog zaproszen.
// Te czynnosci sa produktowe - dzieja sie na /club i na stronie klubu,
// przez zwyklego czlonka i przez prowadzacego, ktory panelu nie widzi.
//
// ZESTAWY UNIEWAZNIEN wychodza z `clubInvalidations.ts` (`clubProposedKeys`,
// `clubOwnerSettingsKeys`) - to regula produktowa (czy /club i naglowek klubu
// pokaza nowa nazwe), nie szczegol hooka. Hook nie dokleja do skutku zadnego
// klucza: zestaw skladany inline omija inwarianty `clubInvalidationsForTest`.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  fetchMyClubProposals,
  proposeClub,
  setClubMemberRole,
  updateClubSettings,
  type ClubProposalInput,
  type ClubProposalResult,
  type ClubProposalRow,
  type ClubSettingsPatch,
} from "./api";
import { clubKeys } from "./queryKeys";
import {
  CLUB_STALE_MS,
  clubCardKeys,
  clubOwnerSettingsKeys,
  clubProposedKeys,
  invalidateKeys,
} from "./clubInvalidations";
import type { ClubMemberRole } from "./types";

/** Moje zgloszenia klubow. Wlaczane dopiero dla zalogowanego widza. */
export function useMyClubProposals(enabled: boolean): UseQueryResult<ClubProposalRow[], Error> {
  return useQuery({
    queryKey: clubKeys.myProposals(),
    queryFn: fetchMyClubProposals,
    enabled,
    staleTime: CLUB_STALE_MS,
  });
}

/**
 * Zgloszenie klubu. Po zapisie uniewazniamy takze KATALOG i moje czlonkostwa:
 * zglaszajacy zostaje prowadzacym szkicu, wiec klub pojawia mu sie w „Moich
 * klubach" natychmiast, a nie po wygasnieciu staleTime. Id pochodzi
 * z ODPOWIEDZI bazy - formularz go nie zna.
 */
export function useProposeClub(): UseMutationResult<ClubProposalResult, Error, ClubProposalInput> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: proposeClub,
    onSuccess: (result) => invalidateKeys(qc, clubProposedKeys(result.id)),
  });
}

export interface UpdateClubSettingsVars {
  patch: ClubSettingsPatch;
}

/**
 * Edycja danych klubu przez prowadzacego. Dlaczego poza karta klubu takze
 * „Moje zgloszenia": `clubOwnerSettingsKeys`.
 */
export function useUpdateClubSettings(
  clubId: string,
): UseMutationResult<boolean, Error, UpdateClubSettingsVars> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => updateClubSettings({ clubId, patch: vars.patch }),
    onSuccess: () => invalidateKeys(qc, clubOwnerSettingsKeys(clubId)),
  });
}

export interface SetClubRoleVars {
  userId: string;
  role: ClubMemberRole;
  expiresAt?: string | null;
}

/**
 * Zmiana roli czlonka Z POZIOMU KLUBU (prowadzacy), nie z panelu (administrator).
 * Uniewaznia poddrzewo klubu, bo lista czlonkow i naglowek czytaja te sama role.
 */
export function useSetClubMemberRole(
  clubId: string,
): UseMutationResult<boolean, Error, SetClubRoleVars> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => setClubMemberRole({ clubId, ...vars }),
    onSuccess: () => invalidateKeys(qc, clubCardKeys(clubId)),
  });
}
