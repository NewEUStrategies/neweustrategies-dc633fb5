// Hooki katalogu obszarów tematycznych klubów.
//
// Katalog jest mały i rzadko się zmienia, więc trzymamy go długo w cache -
// select w formularzu wątku nie może migotać przy każdym otwarciu dialogu.
import { useQuery } from "@tanstack/react-query";
import type { ClubTopicOption } from "@/lib/clubs/topicCatalog";
import { CLUB_TOPIC_FALLBACK } from "@/lib/clubs/topicCatalog";
import { fetchActiveClubTopics } from "@/lib/clubs/topicsApi";

export const clubTopicKeys = {
  all: ["club-topics"] as const,
  active: () => [...clubTopicKeys.all, "active"] as const,
  admin: () => [...clubTopicKeys.all, "admin"] as const,
};

const TOPIC_STALE_MS = 5 * 60 * 1000;

/**
 * Aktywne obszary organizacji. Do czasu pierwszej odpowiedzi zwracamy listę
 * awaryjną - pusty select w formularzu wygląda jak awaria, a nie jak ładowanie.
 */
export function useClubTopics(enabled = true): {
  topics: ClubTopicOption[];
  isLoading: boolean;
} {
  const query = useQuery({
    queryKey: clubTopicKeys.active(),
    queryFn: fetchActiveClubTopics,
    staleTime: TOPIC_STALE_MS,
    enabled,
  });
  return {
    topics: query.data ?? [...CLUB_TOPIC_FALLBACK],
    isLoading: query.isLoading,
  };
}
