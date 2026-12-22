// Agenda dla formularza spotkania. Osobny moduł, bo wiersz kalendarza jej nie
// niesie, a czytelnik (strona spotkania) dostaje ją razem z resztą wiersza.
import { supabase } from "@/integrations/supabase/client";
import type { ClubAgendaBlock } from "./meetingAgenda";

/**
 * Pyta wyłącznie o kolumnę `agenda`, więc odpowiedź mówi też, czy baza ją zna,
 * nawet gdy spotkania jeszcze nie ma (pusty slug, zero wierszy). `null` = nie zna
 * i formularz agendy nie proponuje.
 */
export async function fetchClubEventAgenda(
  clubId: string,
  slug: string,
): Promise<ClubAgendaBlock[] | null> {
  const { data, error } = await supabase
    .rpc("club_event_view", { p_club_id: clubId, p_slug: slug })
    .select("agenda");
  // 42703: „nie ma takiej kolumny", czyli widok sprzed migracji agendy.
  if (error?.code === "42703") return null;
  if (error) throw error;
  return (data[0]?.agenda ?? []) as unknown as ClubAgendaBlock[];
}
