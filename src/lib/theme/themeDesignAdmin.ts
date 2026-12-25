// Theme Design - część PANELU: odczyt formularza wprost z bazy, zapis samych
// zmian i podgląd szkicu na żywo. Schemat i generator CSS zostają w
// `themeDesign.ts`, a strona czyta wiersze z mapy ustawień
// (`<ThemeDesignStyle/>`).
import { useEffect } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import {
  adminSettingRowKey,
  editsOrWholeForm,
  useAdminSettingRow,
} from "@/lib/admin/useAdminSettingRow";
import { notifyError, notifySuccess } from "@/lib/notify";
import {
  isThemeDesignReadable,
  themeDesignFromRaw,
  themeDesignLangModeFromRaw,
  type ThemeDesign,
  type ThemeDesignLang,
  type ThemeDesignLangSettings,
} from "@/lib/theme/themeDesign";
import {
  THEME_DESIGN_KEY,
  THEME_DESIGN_KEY_EN,
  THEME_DESIGN_LANG_MODE_KEY,
  THEME_DESIGN_LANG_MODE_QUERY_KEY,
  THEME_DESIGN_QUERY_KEY,
  THEME_DESIGN_QUERY_KEY_EN,
} from "@/lib/theme/themeDesignKeys";

const ROWS: Record<ThemeDesignLang, { key: string; previewKey: QueryKey; saved: string }> = {
  pl: {
    key: THEME_DESIGN_KEY,
    previewKey: THEME_DESIGN_QUERY_KEY,
    saved: "Zapisano Theme Design",
  },
  en: {
    key: THEME_DESIGN_KEY_EN,
    previewKey: THEME_DESIGN_QUERY_KEY_EN,
    saved: "Zapisano Theme Design (EN)",
  },
};

const onError = (error: Error) => notifyError(error.message || "Błąd zapisu");

export function useAdminThemeDesign(lang: ThemeDesignLang) {
  const qc = useQueryClient();
  const { key, previewKey, saved } = ROWS[lang];
  const row = useAdminSettingRow(key, themeDesignFromRaw, {
    onSaved: (value) => {
      qc.setQueryData(previewKey, value);
      notifySuccess(saved);
    },
    onError,
  });
  return {
    query: row.query,
    isSaving: row.save.isPending,
    save: (next: ThemeDesign) =>
      row.save.mutate((current, loaded) =>
        // Szkic niesie cały wiersz: usunięte nadpisanie trybu ciemnego ma zniknąć.
        editsOrWholeForm(current, loaded, next, isThemeDesignReadable, { dropMissing: true }),
      ),
  };
}

export function useAdminThemeDesignLangMode() {
  const qc = useQueryClient();
  const row = useAdminSettingRow(THEME_DESIGN_LANG_MODE_KEY, themeDesignLangModeFromRaw, {
    onSaved: (value) => {
      qc.setQueryData(THEME_DESIGN_LANG_MODE_QUERY_KEY, value);
      notifySuccess(
        value.mode === "split"
          ? "Styl treści: osobno dla PL i EN"
          : "Styl treści: wspólny dla PL i EN",
      );
    },
    onError,
  });
  return {
    query: row.query,
    isSaving: row.save.isPending,
    save: (next: ThemeDesignLangSettings) =>
      row.save.mutate((current) => ({ ...current, ...next })),
  };
}

/**
 * Szkic pod kluczem podglądu, żeby płótna CMS i strona w tej karcie pokazały go
 * od razu. Po wyłączeniu wraca stan z BAZY (także zapisany w tym czasie), nie
 * migawka sprzed podglądu - ta druga cofała na ekranie świeżo zapisany motyw.
 */
export function useLiveThemeDesignPreview(
  draft: ThemeDesign | null,
  enabled: boolean,
  lang: ThemeDesignLang = "pl",
) {
  const qc = useQueryClient();
  const active = enabled && draft !== null;

  useEffect(() => {
    if (active) qc.setQueryData(ROWS[lang].previewKey, draft);
  }, [active, draft, lang, qc]);

  useEffect(() => {
    if (!active) return;
    const { key, previewKey } = ROWS[lang];
    return () => {
      const stored = qc.getQueryData(adminSettingRowKey(key));
      if (stored) qc.setQueryData(previewKey, stored);
      // Bez odczytu z bazy strona wraca do wiersza z mapy ustawień.
      else qc.removeQueries({ queryKey: previewKey, exact: true });
    };
  }, [active, lang, qc]);
}
