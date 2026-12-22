// Kluby - hooki WYSZUKIWANIA, ZGLOSZEN TRESCI I KOTWIC (strony czytelnika).
//
// Wydzielone z `useClubs.ts` - patrz naglowek `useClubCatalog.ts`. Akcje
// moderatora (ukrycie, blokada, dziennik) zyja w `useClubAdminModeration.ts`,
// ktory pobiera tylko panel.
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  fetchClubThreadsForAnchor,
  fetchClubAnchorSuggestions,
  markClubRead,
  reportClubContent,
  searchClubThreads,
} from "./api";
import { CLUB_SEMANTIC_MIN_CHARS, embedClubQuery } from "./clubSemantic.functions";
import { clubKeys } from "./queryKeys";
import { clubReadKeys, invalidateKeys } from "./clubInvalidations";
import type {
  ClubAnchorHit,
  ClubAnchorSuggestion,
  ClubAnchorType,
  ClubReportReason,
  ClubSearchResult,
  ClubReactionTarget,
} from "./types";

// ---------------------------------------------------------------------------
// Etap A7: wyszukiwanie i kotwice
// ---------------------------------------------------------------------------

/**
 * Wyszukiwanie watkow: pelnotekstowe ORAZ semantyczne, scalone w jedna liste.
 *
 * `enabled` pilnuje progu dwoch znakow - bez tego kazde nacisniecie klawisza
 * w polu wyszukiwania to round-trip po calej bazie.
 *
 * WEKTOR JEST OSOBNYM ZAPYTANIEM, celowo. Gdyby embedding liczyl sie w tej
 * samej funkcji, co szukanie, kazda literka doplacalaby wywolanie bramki AI
 * do wyniku, ktory i tak jest w cache React Query. Osobny klucz znaczy tez, ze
 * awaria bramki nie uniewaznia wynikow pelnotekstowych.
 */
function useClubQueryEmbedding(query: string, enabled: boolean): number[] | null {
  const result = useQuery({
    queryKey: [...clubKeys.all, "queryEmbedding", query] as const,
    queryFn: () => embedClubQuery({ data: { q: query } }),
    // Wektor frazy nie starzeje sie razem z trescia - ta sama fraza daje ten sam
    // wektor, dopoki nie zmieni sie model. Godzina to kompromis miedzy tym
    // a rozmiarem cache.
    staleTime: 60 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
    enabled: enabled && query.length >= CLUB_SEMANTIC_MIN_CHARS,
  });
  return result.data?.embedding ?? null;
}

export function useClubSearch(params: {
  query: string;
  clubId?: string | null;
  limit?: number;
  enabled?: boolean;
}): UseQueryResult<ClubSearchResult[], Error> {
  const { query, clubId = null, limit = 20, enabled = true } = params;
  const trimmed = query.trim();
  const embedding = useClubQueryEmbedding(trimmed, enabled);
  return useQuery({
    // Wektor jest CZESCIA klucza: wynik z semantyka i bez niej to dwie rozne
    // listy, a doliczenie wektora po fakcie nie moze cicho podmienic tej,
    // ktora czytelnik ma juz na ekranie pod tym samym kluczem.
    queryKey: [...clubKeys.search(trimmed, clubId), embedding === null ? "fts" : "hybrid"] as const,
    queryFn: () => searchClubThreads({ query: trimmed, clubId, limit, embedding }),
    staleTime: 30_000,
    enabled: enabled && trimmed.length >= 2,
  });
}

/** Watki przypiete do kotwicy - uzywane przez strony spoza modulu klubow. */
export function useClubThreadsForAnchor(params: {
  anchorType: string | undefined;
  anchorId: string | undefined;
  limit?: number;
}): UseQueryResult<ClubAnchorHit[], Error> {
  const { anchorType, anchorId, limit = 5 } = params;
  return useQuery({
    queryKey: clubKeys.anchor(anchorType ?? "", anchorId ?? ""),
    queryFn: () =>
      fetchClubThreadsForAnchor({ anchorType: anchorType ?? "", anchorId: anchorId ?? "", limit }),
    staleTime: 60_000,
    enabled: Boolean(anchorType) && Boolean(anchorId),
  });
}

// ---------------------------------------------------------------------------
// Etap A18: zgloszenia, kotwice, nieprzeczytane
// ---------------------------------------------------------------------------

/**
 * Zgloszenie wpisu do moderacji. Bez inwalidacji czegokolwiek: dla zglaszajacego
 * NIC sie nie zmienia (i nie powinno - zgloszenie nie jest publiczna akcja),
 * a kolejka moderatora ma wlasny licznik odswiezany szyna zdarzen.
 */
export function useReportClubContent(): UseMutationResult<
  string | null,
  Error,
  {
    targetType: ClubReactionTarget;
    targetId: string;
    reason: ClubReportReason;
    details?: string | null;
  }
> {
  return useMutation({ mutationFn: reportClubContent });
}

/**
 * Podpowiedzi kotwicy w kompozytorze. Prog dwoch znakow siedzi w api (zwraca
 * pusta liste), tutaj powtarzamy go w `enabled`, zeby nie bylo round-tripu po
 * odpowiedz, ktora znamy z gory.
 */
export function useClubAnchorSuggestions(params: {
  query: string;
  anchorType?: ClubAnchorType | null;
  enabled?: boolean;
}): UseQueryResult<ClubAnchorSuggestion[], Error> {
  const { query, anchorType = null, enabled = true } = params;
  const trimmed = query.trim();
  return useQuery({
    queryKey: clubKeys.anchorSuggest(trimmed, anchorType),
    queryFn: () => fetchClubAnchorSuggestions({ query: trimmed, anchorType }),
    staleTime: 60_000,
    enabled: enabled && trimmed.length >= 2,
  });
}

/**
 * Oznaczenie klubu jako przeczytanego. Uniewaznia liczniki plakietek, a nie
 * dane klubu: tresc sie nie zmienila, zmienil sie stan CZYTANIA.
 */
export function useMarkClubRead(): UseMutationResult<number, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: markClubRead,
    onSuccess: () => invalidateKeys(qc, clubReadKeys()),
  });
}
