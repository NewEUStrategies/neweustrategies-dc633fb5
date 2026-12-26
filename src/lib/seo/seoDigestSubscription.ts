// Zapis zalogowanej osoby na cotygodniowe podsumowanie SEO. Osobę i obszar
// roboczy ustala baza (`seo_digest_subscriptions`), stąd wysyłamy sam język.
import { supabase } from "@/integrations/supabase/client";
import { isMigrationPending } from "@/lib/supabase/migrationPending";

/** `null` = baza nie ma jeszcze tej tabeli. */
export async function readDigestSubscription(): Promise<boolean | null> {
  const { data, error } = await supabase
    .from("seo_digest_subscriptions")
    .select("user_id")
    .maybeSingle();
  if (isMigrationPending(error)) return null;
  if (error) throw error;
  return data !== null;
}

export async function saveDigestSubscription(
  userId: string,
  on: boolean,
  lang: "pl" | "en",
): Promise<void> {
  const table = supabase.from("seo_digest_subscriptions");
  const { error } = on ? await table.insert({ lang }) : await table.delete().eq("user_id", userId);
  // Drugie włączenie z innej karty: zapis już jest, czyli stan jest właściwy.
  if (error && error.code !== "23505") throw error;
}
