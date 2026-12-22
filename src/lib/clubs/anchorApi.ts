// Dwa odczyty, których potrzebuje blok „Dyskusja w klubie" pod artykułem.
//
// Wydzielone z `api.ts` tak samo jak `publicClub.ts`: tamten moduł to
// kilkadziesiąt funkcji RPC, a strona artykułu woła dwie. `api.ts` re-eksportuje
// obie, więc dotychczasowi konsumenci działają bez zmian.
import { supabase } from "@/integrations/supabase/client";
import type { ClubAnchorHit, ClubMembershipRow } from "./types";

export async function fetchMyClubMemberships(): Promise<ClubMembershipRow[]> {
  const { data, error } = await supabase.rpc("club_my_memberships");
  if (error) throw error;
  return data ?? [];
}

/**
 * Watki powiazane z kotwica (akt prawny, wydarzenie, wpis). To jest szew
 * miedzymodulowy: strona aktu pyta klub o dyskusje na swoj temat, nie znajac
 * modelu klubu.
 */
export async function fetchClubThreadsForAnchor(params: {
  anchorType: string;
  anchorId: string;
  limit?: number;
}): Promise<ClubAnchorHit[]> {
  const { data, error } = await supabase.rpc("club_threads_for_anchor", {
    p_anchor_type: params.anchorType,
    p_anchor_id: params.anchorId,
    p_limit: params.limit ?? 5,
  });
  if (error) throw error;
  return data ?? [];
}
