// Tokeny marki i kolory globalne - część PANELU: odczyt formularza (błąd
// RZUCA) i zapis samych zmian. Odczyt prezentacyjny żyje w `designTokens.ts`
// i `useGlobalColors.ts`, i te moduły NIE importują stąd niczego (chunk
// startowy, ten sam podział co `useFontScale` / `useFontScaleAdmin`).
//
// DLACZEGO NIE ODCZYT PREZENTACYJNY. Tamten zamienia awarię w pustą paletę i
// bierze wiersz z cache'u SSR. Dla arkusza CSS to właściwa degradacja, dla
// formularza utrata danych: „Zapisz" utrwalał pustkę albo stan sprzed zmian.
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { jsonColumn, toJson, type Json } from "@/lib/content-model/json";
import { settingsSaveDenied, writeOnFreshRow } from "@/lib/admin/conditionalWrite";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { isPlainObject, mergeEdits } from "@/lib/admin/settingsMerge";
import { refreshServerSettings } from "@/lib/admin/siteSettingsCache.functions";
import {
  designTokensQueryOptions,
  parseDesignTokens,
  type DesignTokens,
  type SiteDesignTokensRow,
} from "@/lib/builder/designTokens";
import { EMPTY_GLOBAL_COLORS, type GlobalColorsValue } from "@/lib/builder/globalColorsValue";
import { globalColorsQueryOptions } from "@/hooks/useGlobalColors";
import i18n from "@/lib/i18n";
import { notifyError, notifySuccess } from "@/lib/notify";

type TokensRow = SiteDesignTokensRow & { tenant_id: string; updated_at: string };
type TokensPatch = Partial<Record<keyof SiteDesignTokensRow, NonNullable<Json>>>;

/** Edycje formularza naniesione na kolumnę z bazy; szkic niesie całą kolumnę. */
export const mergeColumn = (fresh: unknown, base: unknown, next: unknown): NonNullable<Json> =>
  jsonColumn(toJson(mergeEdits(fresh, base, next, { dropMissing: true })));

const parseGlobalColors = (raw: unknown): GlobalColorsValue =>
  isPlainObject(raw) ? (raw as GlobalColorsValue) : EMPTY_GLOBAL_COLORS;

/** Nakłada `change` na bieżący wiersz najemcy; `change` musi być czyste. */
export function updateDesignTokensRow(
  change: (row: SiteDesignTokensRow | null) => TokensPatch,
): Promise<TokensPatch> {
  let tenantId = "";
  return writeOnFreshRow<TokensRow, TokensPatch>({
    read: () =>
      supabase
        .from("site_design_tokens")
        .select("tenant_id, colors, fonts, scale, global_colors, font_scale, updated_at")
        .maybeSingle(),
    change: (row) => {
      tenantId = row?.tenant_id ?? "";
      return change(row);
    },
    update: (patch, updatedAt) =>
      supabase
        .from("site_design_tokens")
        .update(patch)
        .eq("tenant_id", tenantId)
        .eq("updated_at", updatedAt)
        .select("tenant_id"),
    // `tenant_id` wypełnia default bazy (`current_tenant_id()`).
    insert: (patch) => supabase.from("site_design_tokens").insert(patch).select("tenant_id"),
  });
}

const adminDesignTokensQueryOptions = queryOptions({
  queryKey: [...designTokensQueryOptions.queryKey, "admin"] as const,
  queryFn: async (): Promise<DesignTokens> => {
    const { data, error } = await supabase
      .from("site_design_tokens")
      .select("colors, fonts, scale")
      .maybeSingle();
    if (error) throw error;
    return parseDesignTokens(data);
  },
  refetchOnMount: "always",
});

const adminGlobalColorsQueryOptions = queryOptions({
  queryKey: [...globalColorsQueryOptions.queryKey, "admin"] as const,
  queryFn: async (): Promise<GlobalColorsValue> => {
    const { data, error } = await supabase
      .from("site_design_tokens")
      .select("global_colors")
      .maybeSingle();
    if (error) throw error;
    return parseGlobalColors(data?.global_colors);
  },
  refetchOnMount: "always",
});

export function useAdminDesignTokens() {
  const qc = useQueryClient();
  const canSave = useCanSaveSettings("editor");
  const query = useQuery(adminDesignTokensQueryOptions);
  const save = useMutation({
    mutationFn: async (next: DesignTokens): Promise<DesignTokens> => {
      if (!canSave) throw settingsSaveDenied();
      const base = query.data;
      if (!base) throw new Error(i18n.t("adminSettingsGuard.notLoaded"));
      const saved = await updateDesignTokensRow((row) => ({
        colors: mergeColumn(row?.colors ?? [], base.colors, next.colors),
        fonts: mergeColumn(row?.fonts ?? {}, base.fonts, next.fonts),
        scale: mergeColumn(row?.scale ?? {}, base.scale, next.scale),
      }));
      return parseDesignTokens(saved);
    },
    onSuccess: (saved) => {
      qc.setQueryData(designTokensQueryOptions.queryKey, saved);
      qc.setQueryData(adminDesignTokensQueryOptions.queryKey, saved);
      refreshServerSettings();
      notifySuccess("Zapisano tokeny marki");
    },
    onError: (e: Error) => notifyError(e.message || "Błąd zapisu tokenów"),
  });
  return { query, save };
}

export function useAdminGlobalColors() {
  const qc = useQueryClient();
  const canSave = useCanSaveSettings("editor");
  const query = useQuery(adminGlobalColorsQueryOptions);
  const save = useMutation({
    mutationFn: async (next: GlobalColorsValue): Promise<GlobalColorsValue> => {
      if (!canSave) throw settingsSaveDenied();
      const base = query.data;
      if (!base) throw new Error(i18n.t("adminSettingsGuard.notLoaded"));
      const saved = await updateDesignTokensRow((row) => ({
        global_colors: mergeColumn(row?.global_colors ?? {}, base, next),
      }));
      return parseGlobalColors(saved.global_colors);
    },
    onSuccess: (saved) => {
      qc.setQueryData(globalColorsQueryOptions.queryKey, saved);
      qc.setQueryData(adminGlobalColorsQueryOptions.queryKey, saved);
      refreshServerSettings();
      notifySuccess("Zapisano kolory globalne");
    },
    onError: (e: Error) => notifyError(e.message || "Błąd zapisu kolorów"),
  });
  return { query, save };
}
