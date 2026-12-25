// Szkic panelu ustawień ze schematem: odczyt WIERSZA z bazy, nie mapy z SSR.
//
// Zbiorcza mapa `site_settings_public` przyjeżdża z pamięci dokumentu i po
// odświeżeniu strony bywa starsza niż ostatni zapis. Formularz startujący z niej
// pokazywał stare wartości, a kolejny zapis cofał poprzedni.
import { useMemo } from "react";
import { useDraft, useSettings, type SettingsRecord } from "@/lib/admin/useSettings";

interface SettingsSchema<T> {
  safeParse: (value: unknown) => { success: true; data: T } | { success: false };
}

export function useValidatedSettings<T extends SettingsRecord>(
  key: string,
  defaults: T,
  schema: SettingsSchema<T>,
) {
  const { query, save } = useSettings<T>(key, defaults);
  const loaded = useMemo(() => {
    if (query.data === undefined) return undefined;
    // Uszkodzony wiersz degraduje jak na stronie publicznej: do domyślnych.
    const parsed = schema.safeParse(query.data);
    return parsed.success ? parsed.data : defaults;
  }, [query.data, schema, defaults]);
  const [draft, setDraft] = useDraft(loaded);
  /** Zmiana szkicu; przed odczytem nie ma czego zmieniać. */
  const patchDraft = (change: (current: T) => T) => setDraft((d) => (d ? change(d) : d));
  return { query, save, loaded, draft, setDraft, patchDraft };
}
