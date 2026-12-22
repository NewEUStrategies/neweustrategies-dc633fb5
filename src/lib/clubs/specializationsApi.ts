// Dostęp do katalogu specjalizacji klubów dyskusyjnych (RPC).
//
// Odczyt publiczny idzie przez `club_specializations_public` - anon też go
// widzi, bo siatka specjalizacji jest wizytówką modułu i musi się indeksować.
// Zapis z panelu mieszka w `adminTaxonomyApi.ts`. Kluby w specjalizacji zwraca
// osobne RPC, które zachowuje dotychczasowe zasady widoczności (anonim - tylko
// `public`).
import { supabase } from "@/integrations/supabase/client";
import type { ClubListRow } from "@/lib/clubs/types";

export interface ClubSpecializationRow {
  slug: string;
  key: string;
  label_pl: string;
  label_en: string;
  lead_pl: string | null;
  lead_en: string | null;
  desc_pl: string | null;
  desc_en: string | null;
  icon: string;
  sort_order: number;
  club_count: number;
}

export interface ClubSpecializationAdminRow extends Omit<ClubSpecializationRow, "club_count"> {
  id: string;
  is_active: boolean;
  is_system: boolean;
  clubs_count: number;
}

export async function fetchPublicClubSpecializations(): Promise<ClubSpecializationRow[]> {
  const { data, error } = await supabase.rpc("club_specializations_public");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    slug: row.slug,
    key: row.key,
    label_pl: row.label_pl,
    label_en: row.label_en,
    lead_pl: row.lead_pl,
    lead_en: row.lead_en,
    desc_pl: row.desc_pl,
    desc_en: row.desc_en,
    icon: row.icon,
    sort_order: Number(row.sort_order),
    club_count: Number(row.club_count),
  }));
}

export interface ClubSpecializationClubsPage {
  rows: ClubListRow[];
  total: number;
}

export async function fetchClubsBySpecialization(
  slug: string,
  params: { limit?: number; offset?: number } = {},
): Promise<ClubSpecializationClubsPage> {
  const { data, error } = await supabase.rpc("club_list_by_specialization", {
    p_slug: slug,
    p_limit: params.limit ?? 60,
    p_offset: params.offset ?? 0,
  });
  if (error) throw error;
  const rows = data ?? [];
  return { rows, total: rows.length > 0 ? Number(rows[0].total_count) : 0 };
}
