// Jedyna droga zapisu wiersza `site_settings` z ekranów ustawień.
import { supabase } from "@/integrations/supabase/client";
import { writeOnFreshRow } from "@/lib/admin/conditionalWrite";
import { isPlainObject, mergeEdits, type MergeEditsOptions } from "@/lib/admin/settingsMerge";

type Json = string | number | boolean | null | { [k: string]: Json } | Json[];
export type SettingsRecord = { [k: string]: Json };

/**
 * Nakłada `change` na bieżący wiersz i zapisuje wynik. Zwraca zapisaną wartość.
 * `change` bywa wołane kilka razy (ponowienie), więc musi być czyste.
 */
export function updateSiteSetting(
  key: string,
  change: (current: Record<string, unknown>) => unknown,
): Promise<SettingsRecord> {
  return writeOnFreshRow<{ value: unknown; updated_at: string }, SettingsRecord>({
    read: () =>
      supabase.from("site_settings").select("value, updated_at").eq("key", key).maybeSingle(),
    change: (row) => change(isPlainObject(row?.value) ? row.value : {}) as SettingsRecord,
    update: (value, updatedAt) =>
      supabase
        .from("site_settings")
        .update({ value })
        .eq("key", key)
        .eq("updated_at", updatedAt)
        .select("key"),
    insert: (value) => supabase.from("site_settings").insert({ key, value }).select("key"),
  });
}

/** Zapis samych zmian formularza: `base` to migawka odczytu, `next` - szkic. */
export function saveSiteSettingEdits(
  key: string,
  base: unknown,
  next: unknown,
  options?: MergeEditsOptions,
): Promise<SettingsRecord> {
  return updateSiteSetting(key, (current) => mergeEdits(current, base, next, options));
}
