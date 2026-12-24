// Rozmiary czcionek motywu - część PANELU: odczyt formularza wprost z bazy
// i zapis samych zmian. Strona czyta wiersz z mapy ustawień
// (`<ThemeFontSizesStyle/>`), a zapis podmienia go w niej od razu.
import { editsOrWholeForm, useAdminSettingRow } from "@/lib/admin/useAdminSettingRow";
import { notifyError, notifySuccess } from "@/lib/notify";
import {
  FONT_SIZES_KEY,
  fontSizesFromRaw,
  isFontSizesReadable,
  validateFontSizes,
  type FontSizesSettings,
} from "@/lib/theme/fontSizes";

export function useAdminFontSizes() {
  const row = useAdminSettingRow(FONT_SIZES_KEY, fontSizesFromRaw, {
    onSaved: () => notifySuccess("Zapisano rozmiary czcionek"),
    onError: (error) => notifyError(error.message || "Błąd zapisu"),
  });
  return {
    query: row.query,
    isSaving: row.save.isPending,
    save: (next: FontSizesSettings) =>
      row.save.mutate((current, loaded) =>
        editsOrWholeForm(current, loaded, validateFontSizes(next), isFontSizesReadable),
      ),
  };
}
