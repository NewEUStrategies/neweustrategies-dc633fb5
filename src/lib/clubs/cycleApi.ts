// Discussion Club - cykle pracy klubu: jedno wywołanie RPC na funkcję.
// Tabela `club_cycles` nie ma grantów dla klienta, cała autoryzacja żyje w RPC.
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { currentUserIdFromSession } from "@/lib/auth/currentUser";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { parseClubCycle, type ClubCycle, type ClubCycleUpsertInput } from "./cycleTypes";

export interface ClubCyclesPage {
  /** `false` = baza nie ma jeszcze tych funkcji; ekran milczy, bez ponawiania. */
  available: boolean;
  rows: ClubCycle[];
  /** Dla kogo to odczytano: nazwiska i pytanie o zgodę zależą od osoby. */
  viewerId: string | null;
}

export async function fetchClubCycles(clubId: string): Promise<ClubCyclesPage> {
  // Równolegle, nie po kolei: zapytanie ma wyjść w tym samym takcie co reszta
  // strony klubu, bo pasek wchodzi razem ze strumieniem.
  const [{ data, error }, viewerId] = await Promise.all([
    supabase.rpc("club_cycles_list", { p_club_id: clubId }),
    currentUserIdFromSession(),
  ]);
  if (error) {
    if (isMigrationPending(error)) return { available: false, rows: [], viewerId };
    throw error;
  }
  const rows = (data ?? []).flatMap((row) => parseClubCycle(row) ?? []);
  return { available: true, rows, viewerId };
}

export async function upsertClubCycle(
  clubId: string,
  input: ClubCycleUpsertInput,
): Promise<string> {
  // Przejście przez JSON odsiewa `undefined`: brak klucza znaczy "bez zmian".
  const payload: Json = JSON.parse(JSON.stringify(input));
  const { data, error } = await supabase.rpc("club_cycle_upsert", {
    p_club_id: clubId,
    p_payload: payload,
  });
  if (error) throw error;
  return data;
}

/** Odpowiedź dotyczy OBU ról naraz, jeśli ta osoba ma obie. */
export async function respondClubCycleRole(cycleId: string, accept: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_cycle_respond_role", {
    p_cycle_id: cycleId,
    p_accept: accept,
  });
  if (error) throw error;
  return data === true;
}

export async function deleteClubCycle(cycleId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("club_cycle_delete", { p_cycle_id: cycleId });
  if (error) throw error;
  return data === true;
}
