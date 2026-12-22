// Zapis katalogow klubowych w PANELU: obszary tematyczne i specjalizacje.
//
// Wylacznie RPC z bramka `assert_admin_tenant()`, zeby panel nie polegal na
// samym RLS. Odczyt publiczny zostaje w `topicsApi.ts` i `specializationsApi.ts`,
// ktore pobiera kazda strona klubu.
import { supabase } from "@/integrations/supabase/client";
import type { ClubSpecializationAdminRow } from "@/lib/clubs/specializationsApi";
import type { ClubTopicAdminRow } from "@/lib/clubs/topicCatalog";

export async function fetchAdminClubTopics(): Promise<ClubTopicAdminRow[]> {
  const { data, error } = await supabase.rpc("admin_club_topics_list");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    key: row.key,
    label_pl: row.label_pl,
    label_en: row.label_en,
    sort_order: Number(row.sort_order),
    is_active: row.is_active,
    is_system: row.is_system,
    clubs_count: Number(row.clubs_count),
    threads_count: Number(row.threads_count),
  }));
}

export interface ClubTopicUpsertInput {
  id?: string | null;
  key: string;
  labelPl: string;
  labelEn: string;
  sortOrder: number;
  isActive: boolean;
}

export async function upsertClubTopic(input: ClubTopicUpsertInput): Promise<string> {
  const { data, error } = await supabase.rpc("admin_club_topic_upsert", {
    _id: input.id ?? undefined,
    _key: input.key,
    _label_pl: input.labelPl,
    _label_en: input.labelEn,
    _sort_order: input.sortOrder,
    _is_active: input.isActive,
  });
  if (error) throw error;
  return String(data);
}

export async function setClubTopicActive(id: string, isActive: boolean): Promise<boolean> {
  const { error } = await supabase.rpc("admin_club_topic_set_active", {
    _id: id,
    _is_active: isActive,
  });
  if (error) throw error;
  return true;
}

export async function deleteClubTopic(id: string): Promise<boolean> {
  const { error } = await supabase.rpc("admin_club_topic_delete", { _id: id });
  if (error) throw error;
  return true;
}

export async function fetchAdminClubSpecializations(): Promise<ClubSpecializationAdminRow[]> {
  const { data, error } = await supabase.rpc("admin_club_specializations_list");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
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
    is_active: row.is_active,
    is_system: row.is_system,
    clubs_count: Number(row.clubs_count),
  }));
}

export interface ClubSpecializationUpsertInput {
  id?: string | null;
  slug: string;
  key?: string;
  labelPl: string;
  labelEn: string;
  leadPl?: string;
  leadEn?: string;
  descPl?: string;
  descEn?: string;
  icon: string;
  sortOrder: number;
  isActive: boolean;
}

export async function upsertClubSpecialization(
  input: ClubSpecializationUpsertInput,
): Promise<string> {
  const { data, error } = await supabase.rpc("admin_club_specialization_upsert", {
    p_payload: {
      id: input.id ?? null,
      slug: input.slug,
      key: input.key ?? input.slug,
      label_pl: input.labelPl,
      label_en: input.labelEn,
      lead_pl: input.leadPl ?? "",
      lead_en: input.leadEn ?? "",
      desc_pl: input.descPl ?? "",
      desc_en: input.descEn ?? "",
      icon: input.icon,
      sort_order: input.sortOrder,
      is_active: input.isActive,
    },
  });
  if (error) throw error;
  return String(data);
}

export async function setClubSpecializationActive(id: string, isActive: boolean): Promise<boolean> {
  const { error } = await supabase.rpc("admin_club_specialization_set_active", {
    _id: id,
    _is_active: isActive,
  });
  if (error) throw error;
  return true;
}

export async function deleteClubSpecialization(id: string): Promise<boolean> {
  const { error } = await supabase.rpc("admin_club_specialization_delete", { _id: id });
  if (error) throw error;
  return true;
}
