// Ustawienia logowania - część PANELU (`/admin/login-settings`): odczyt wprost
// z bazy i zapis samych zmian.
//
// Awaria odczytu to NIE to samo, co „ustawienia nie były nigdy zapisane": przy
// pierwszej panel nie wie, co jest w bazie, więc nie wolno mu pokazać domyślnych
// z czynnym „Zapisz". Dlatego błąd RZUCA, a domyślne daje tylko brak wiersza.
import { editsOrWholeForm, useAdminSettingRow } from "@/lib/admin/useAdminSettingRow";
import { AUTH_SETTINGS_KEY, type AuthSettings } from "@/lib/authSettings";
import { readAuthSettings } from "@/lib/authSettingsRules";
import { useQueryClient } from "@tanstack/react-query";

const noop = () => undefined;

export function useAdminAuthSettings() {
  const qc = useQueryClient();
  const row = useAdminSettingRow(AUTH_SETTINGS_KEY, readAuthSettings, {
    onSaved: () =>
      void qc.invalidateQueries({ queryKey: ["site_settings_public", AUTH_SETTINGS_KEY] }),
    // Komunikat dobiera trasa (`authSettingsSaveErrorKey`), po kodzie błędu.
    onError: noop,
  });
  return {
    query: row.query,
    isSaving: row.save.isPending,
    save: (next: AuthSettings) =>
      row.save.mutateAsync((current, loaded) => editsOrWholeForm(current, loaded, next)),
  };
}
