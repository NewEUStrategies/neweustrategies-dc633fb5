// Domyślne ustawienia karuzeli - część PANELU: odczyt formularza wprost z bazy
// i zapis samych zmian. Widgety czytają je z `carouselDefaults.ts`, który
// NIE importuje stąd niczego.
import { useQueryClient } from "@tanstack/react-query";
import { editsOrWholeForm, useAdminSettingRow } from "@/lib/admin/useAdminSettingRow";
import { notifyError, notifySuccess } from "@/lib/notify";
import {
  CAROUSEL_DEFAULTS_KEY,
  CAROUSEL_DEFAULTS_QUERY_KEY,
  normalizeCarouselDefaults,
  type CarouselDefaults,
} from "@/lib/theme/carouselDefaults";

export function useAdminCarouselDefaults() {
  const qc = useQueryClient();
  const row = useAdminSettingRow(CAROUSEL_DEFAULTS_KEY, normalizeCarouselDefaults, {
    onSaved: (value) => {
      qc.setQueryData(CAROUSEL_DEFAULTS_QUERY_KEY, value);
      notifySuccess("Zapisano domyślne ustawienia karuzeli");
    },
    onError: (error) => notifyError(error.message || "Błąd zapisu"),
  });
  return {
    query: row.query,
    isSaving: row.save.isPending,
    save: (next: CarouselDefaults) =>
      row.save.mutate((current, loaded) => editsOrWholeForm(current, loaded, next)),
  };
}
