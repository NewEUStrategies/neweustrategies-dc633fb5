// Shared hook + form helpers for site_settings sections.
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { deepMerge } from "@/lib/deepMerge";
import { adminToast } from "@/lib/adminToasts";
import i18n from "@/lib/i18n";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { mergeEdits, sameJson, type MergeEditsOptions } from "@/lib/admin/settingsMerge";
import { settingsSaveDenied } from "@/lib/admin/conditionalWrite";
import { saveSiteSettingEdits, type SettingsRecord } from "@/lib/admin/siteSettingWrite";
import { publishSiteSetting } from "@/lib/admin/useAdminSettingRow";

export type { SettingsRecord };

export function useSettings<T extends SettingsRecord>(key: string, defaults: T) {
  const qc = useQueryClient();
  const canSave = useCanSaveSettings("admin");

  const query = useQuery({
    queryKey: ["site_settings", key],
    queryFn: async (): Promise<T> => {
      const { data, error } = await supabase
        .from("site_settings")
        .select("value")
        .eq("key", key)
        .maybeSingle();
      if (error) throw error;
      // Stored settings evolve over time and may only contain selected nested
      // branches. A shallow spread can remove required defaults (for example
      // theme_options.header.search), which then crashes the whole admin pane.
      return deepMerge(defaults, data?.value);
    },
    // Formularz ma pokazywać bazę, nie wpis w cache sprzed kilku minut.
    refetchOnMount: "always",
  });

  const save = useMutation({
    mutationFn: async (next: T): Promise<T> => {
      if (!canSave) throw settingsSaveDenied();
      // Bez udanego odczytu szkic to same wartości domyślne - jego zapis
      // skasowałby konfigurację, której ekran nigdy nie zobaczył.
      if (query.data === undefined) throw new Error(i18n.t("adminSettingsGuard.notLoaded"));
      // Do bazy idą tylko pola zmienione względem odczytu, na świeżym wierszu:
      // ten sam klucz zapisuje kilka ekranów (`seo`, `theme_options`).
      return (await saveSiteSettingEdits(key, query.data, next)) as T;
    },
    onSuccess: (saved) => {
      const next = deepMerge(defaults, saved);
      qc.setQueryData(["site_settings", key], next);
      publishSiteSetting(qc, key, next);
      // Komunikat w języku INTERFEJSU - hook obsługuje wszystkie panele
      // `/admin/settings/*`, a te mają już wersję angielską.
      toast.success(adminToast.saved());
    },
    onError: (e: Error) => toast.error(e.message || adminToast.saveFailed()),
  });

  return { query, save };
}

/**
 * Szkic formularza nad wczytanym stanem.
 *
 * Nowszy odczyt (powrót na ekran, zapis w drugiej karcie) odświeża pola,
 * których administrator nie ruszył; jego własne edycje zostają. Dzięki temu
 * szkic zawsze różni się od `query.data` DOKŁADNIE o jego zmiany, a to jest
 * porównanie, z którego `save` bierze pola do zapisu.
 */
export function useDraft<T extends object>(loaded: T | undefined, options?: MergeEditsOptions) {
  const [draft, setDraft] = useState<T | null>(null);
  const base = useRef<T | undefined>(undefined);
  const dropMissing = options?.dropMissing ?? false;
  useEffect(() => {
    if (!loaded) return;
    const previous = base.current;
    base.current = loaded;
    if (!draft) {
      setDraft(loaded);
    } else if (previous !== loaded) {
      const rebased = mergeEdits(loaded, previous, draft, { dropMissing }) as T;
      if (!sameJson(rebased, draft)) setDraft(rebased);
    }
  }, [loaded, draft, dropMissing]);
  return [draft, setDraft] as const;
}
