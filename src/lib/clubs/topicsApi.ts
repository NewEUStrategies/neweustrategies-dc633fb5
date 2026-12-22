// Dostęp do katalogu obszarów tematycznych klubów (RPC).
//
// Odczyt publiczny idzie przez `club_topics_active` - anon też go widzi, bo
// etykiety obszarów są treścią huba. Zapis z panelu mieszka w `adminTaxonomyApi.ts`.
import { supabase } from "@/integrations/supabase/client";
import type { ClubTopicOption } from "@/lib/clubs/topicCatalog";
import { sortTopics } from "@/lib/clubs/topicCatalog";

export async function fetchActiveClubTopics(): Promise<ClubTopicOption[]> {
  const { data, error } = await supabase.rpc("club_topics_active");
  if (error) throw error;
  return sortTopics(
    (data ?? []).map((row) => ({
      key: row.key,
      label_pl: row.label_pl,
      label_en: row.label_en,
      sort_order: Number(row.sort_order),
    })),
  );
}
