// Jeden wiersz `site_settings` w ekranie, który ma własny kształt danych:
// odczyt WPROST z bazy (błąd rzuca) i zapis zmiany na świeżym wierszu.
//
// Klucz z sufiksem `admin`, bo `["site_settings", <klucz>]` bywa wpisem
// podglądu na żywo (Theme Design, karuzela). Odczyt publiczny bierze te wiersze
// z mapy sprzed zapisu (cache SSR), więc formularz na nim stojący pokazywał po
// F5 stare wartości i kolejnym „Zapisz" je przywracał.
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { settingsSaveDenied } from "@/lib/admin/conditionalWrite";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import {
  isPlainObject,
  mergeEdits,
  type MergeEditsOptions,
  type SettingsObject,
} from "@/lib/admin/settingsMerge";
import { updateSiteSetting } from "@/lib/admin/siteSettingWrite";
import { refreshServerSettings } from "@/lib/admin/siteSettingsCache.functions";
import { emitSiteSettingsInvalidate } from "@/lib/builder/siteSettingsLiveSync";
import i18n from "@/lib/i18n";
import { siteSettingsQueryOptions } from "@/lib/useSiteSetting";

export const adminSettingRowKey = (key: string) => ["site_settings", key, "admin"] as const;

/** Wiersz bez schematu, z którego ekran edytuje jedną gałąź. */
export const settingRowObject = (raw: unknown): SettingsObject => (isPlainObject(raw) ? raw : {});

/** Zapisany wiersz od razu na stronie w tej karcie, w innych kartach i w SSR. */
export function publishSiteSetting(qc: QueryClient, key: string, value: unknown): void {
  qc.setQueryData(siteSettingsQueryOptions.queryKey, (prev: SettingsObject | undefined) => ({
    ...(prev ?? {}),
    [key]: value,
  }));
  emitSiteSettingsInvalidate();
  refreshServerSettings();
}

/** Zmiana wiersza: bieżąca wartość z bazy i to, co formularz wczytał. */
export type SettingRowEdit<T> = (current: SettingsObject, loaded: T) => unknown;

/**
 * Edycje formularza na bieżącej wartości. Gdy wynik nadal nie przechodzi
 * `readable` (w bazie stoi pole, które wywraca schemat, więc strona i tak
 * czyta same domyślne), wchodzi cały formularz - inaczej ekranu nie dałoby się
 * naprawić z panelu.
 */
export function editsOrWholeForm(
  current: unknown,
  loaded: unknown,
  next: unknown,
  readable: (value: unknown) => boolean = () => true,
  options?: MergeEditsOptions,
): unknown {
  const merged = mergeEdits(settingRowObject(current), loaded, next, options);
  return readable(merged) ? merged : next;
}

export function useAdminSettingRow<T extends object>(
  key: string,
  parse: (raw: unknown) => T,
  events: { onSaved: (value: T) => void; onError: (error: Error) => void },
) {
  const qc = useQueryClient();
  const canSave = useCanSaveSettings("admin");
  const queryKey = adminSettingRowKey(key);

  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<T> => {
      const { data, error } = await supabase
        .from("site_settings")
        .select("value")
        .eq("key", key)
        .maybeSingle();
      if (error) throw error;
      return parse(data?.value);
    },
    refetchOnMount: "always",
  });

  const save = useMutation({
    mutationFn: async (edit: SettingRowEdit<T>) => {
      if (!canSave) throw settingsSaveDenied();
      const loaded = query.data;
      if (loaded === undefined) throw new Error(i18n.t("adminSettingsGuard.notLoaded"));
      return updateSiteSetting(key, (current) => edit(current, loaded));
    },
    onSuccess: (saved) => {
      const value = parse(saved);
      qc.setQueryData<T>(queryKey, value);
      publishSiteSetting(qc, key, saved);
      events.onSaved(value);
    },
    onError: events.onError,
  });

  return { query, save };
}
