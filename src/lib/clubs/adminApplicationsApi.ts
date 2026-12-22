// Zgloszenia do klubow od strony PANELU: lista, liczniki, decyzja, ponowienie CRM.
//
// Osobno od `applyApi.ts`, ktory czyta formularz /club/apply - kandydat nie
// pobiera obslugi skrzynki administratora.
import { supabase } from "@/integrations/supabase/client";
import type {
  ClubApplicationAdminRow,
  ClubApplicationCountRow,
  ClubApplicationCrmRetryResult,
  ClubApplicationCrmStatus,
  ClubApplicationStatus,
} from "@/lib/clubs/applyApi";

/**
 * Bledy `admin_club_application_set_status` mapowane na klucze i18n.
 *
 * `duplicate_open` przychodzi z bazy przy COFANIU decyzji: indeks czesciowy
 * dopuszcza tylko jedno OTWARTE zgloszenie tej samej osoby w tej samej
 * specjalizacji, wiec powrot z `accepted`/`rejected` do `pending`/`review`/
 * `needs_info` moze naruszyc unikalnosc. RPC zamienia surowe 23505 na ten kod -
 * panel musi go nazwac, inaczej operator widzi wylacznie ogolne "nie udalo sie
 * zapisac statusu" i nie ma pojecia, ze przeszkoda jest drugie zgloszenie.
 */
export type ClubApplicationStatusError = "duplicate_open" | "application_anonymized" | "unknown";

/**
 * `application_anonymized` (I9d-Y1, SQL 20261020161600): zgłoszenie
 * zanonimizowane (pseudonim konta) albo osoby bez konta - decyzja nie ma
 * adresata, więc baza jej odmawia; panel nazywa powód (I9, Z-I9d-03).
 */
export function clubApplicationStatusErrorCode(message: string): ClubApplicationStatusError {
  if (message.includes("duplicate_open")) return "duplicate_open";
  if (message.includes("application_anonymized")) return "application_anonymized";
  return "unknown";
}

export async function fetchAdminClubApplications(filters: {
  specialization?: string | null;
  clubId?: string | null;
  status?: ClubApplicationStatus | null;
  search?: string | null;
}): Promise<ClubApplicationAdminRow[]> {
  const { data, error } = await supabase.rpc("admin_club_applications_list", {
    p_specialization: filters.specialization ?? undefined,
    p_club_id: filters.clubId ?? undefined,
    p_status: filters.status ?? undefined,
    p_search: filters.search ?? undefined,
    p_limit: 200,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as ClubApplicationAdminRow[];
}

export async function fetchAdminClubApplicationCounts(): Promise<ClubApplicationCountRow[]> {
  const { data, error } = await supabase.rpc("admin_club_applications_counts");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    specialization_slug: row.specialization_slug,
    total: Number(row.total),
    pending: Number(row.pending),
  }));
}

export async function setClubApplicationStatus(
  id: string,
  status: ClubApplicationStatus,
  note?: string,
): Promise<void> {
  const { error } = await supabase.rpc("admin_club_application_set_status", {
    p_id: id,
    p_status: status,
    p_note: note ?? undefined,
  });
  if (error) throw new Error(error.message);
}

/**
 * Ponowienie synchronizacji z CRM dla jednego zgloszenia.
 *
 * Blad synchronizacji nie moze byc niewidzialny: RPC zapisuje jego tresc przy
 * zgloszeniu i zwraca aktualny stan, zeby panel od razu pokazal wynik proby.
 */
export async function retryClubApplicationCrmSync(
  id: string,
): Promise<ClubApplicationCrmRetryResult> {
  const { data, error } = await supabase.rpc("admin_club_application_crm_retry", { p_id: id });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) throw new Error("not_found");
  return {
    crm_sync_status: row.crm_sync_status as ClubApplicationCrmStatus,
    crm_error: row.crm_error,
    crm_synced_at: row.crm_synced_at,
    crm_last_attempt_at: row.crm_last_attempt_at,
  };
}
