// Query + mutation dla `expert_layout_settings` (per tenant). Wzorowane
// na `usePostLayoutSettings` - jedna publiczna opcja + hook zapisu dla
// panelu admin. Zapisujący jest staffem: RLS wymusza dostęp.
//
// `expertLayoutSettingsQueryOptions(tenantId?)`:
//   - bez argumentu: RLS zwraca wiersz dla bieżącego tenanta hosta
//     (public_tenant_id() dla anonima, current_tenant_id() dla staffu).
//   - z tenantId: jawnie filtrujemy po tenant_id (np. profil eksperta,
//     którego tenant NIE jest bieżącym hostem - wystawiony przez subdomenę
//     innego tenanta lub udostępniony publicznie).
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  defaultExpertLayoutSettings,
  findExpertPreset,
  type ExpertLayoutOverrides,
  type ExpertLayoutSettings,
} from "@/lib/expertLayouts";
import type { Json } from "@/integrations/supabase/types";
import { edgeTtlCache } from "@/lib/ssrCache";

export const expertLayoutSettingsQueryOptions = (tenantId?: string | null) =>
  queryOptions({
    queryKey: ["expert-layout-settings", tenantId ?? "__current__"] as const,
    queryFn: async (): Promise<ExpertLayoutSettings> =>
      // Per-isolate TTL (per tenant host): publiczny profil eksperta doklejał
      // ten odczyt do każdego renderu; wariant bez tenantId rozstrzyga RLS po
      // hoście żądania, co pokrywa się ze scope'em klucza cache (na kliencie
      // przezroczyste - panel admina zapisuje przez invalidateQueries).
      edgeTtlCache(`expert-layout:${tenantId ?? "current"}`, 60_000, async () => {
        let q = supabase.from("expert_layout_settings").select("*");
        if (tenantId) q = q.eq("tenant_id", tenantId);
        const { data, error } = await q.maybeSingle();
        if (error && error.code !== "PGRST116") throw error;
        if (!data) return defaultExpertLayoutSettings(tenantId ?? "");
        const row = data as unknown as ExpertLayoutSettings;
        // Kolumna `default_preset` ma w bazie DEFAULT 'portrait-left' (id
        // sprzed remapu presetów), a remap 20260731210001 objął wyłącznie
        // `author_profiles` - wiersze zasiane dla istniejących tenantów niosą
        // więc legacy id. Renderer i tak rozwiązuje je aliasem, ale panel
        // admina (aktywna karta, "Wybrany:") i edytor profilu porównują id
        // wprost: bez normalizacji żadna karta nie była zaznaczona, a zapis
        // odsyłał legacy id z powrotem do bazy. `findExpertPreset` to ta sama
        // rezolucja (alias + fallback na pierwszy preset), której używa renderer.
        return { ...row, default_preset: findExpertPreset(row.default_preset).id };
      }),
    staleTime: 5 * 60_000,
  });

export function useExpertLayoutSettings(tenantId?: string | null) {
  return useQuery(expertLayoutSettingsQueryOptions(tenantId));
}

export function useSaveExpertLayoutSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<ExpertLayoutSettings>) => {
      const { data: tRow, error: tErr } = await supabase.rpc("current_tenant_id");
      if (tErr) throw tErr;
      const tenant_id = (tRow as string | null) ?? undefined;
      if (!tenant_id) throw new Error("Brak tenanta w kontekście - nie mogę zapisać layoutu.");
      const payload = { ...patch, tenant_id };
      const { error } = await supabase
        .from("expert_layout_settings")
        .upsert(payload, { onConflict: "tenant_id" });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["expert-layout-settings"] }),
  });
}

/**
 * Serializacja ExpertLayoutOverrides -> jsonb `author_profiles.layout_overrides`.
 * `preset` NIE wchodzi do jsonb - żyje w dedykowanej kolumnie `layout_preset`
 * (CHECK w bazie). Klucze bez nadpisania są pomijane, więc kształt w bazie
 * zawiera wyłącznie faktyczne odstępstwa od ustawień tenanta.
 */
export function expertLayoutOverridesToJson(overrides: ExpertLayoutOverrides | null): Json {
  const out: { [key: string]: Json } = {};
  if (!overrides) return out;
  if (overrides.section_order) out.section_order = [...overrides.section_order];
  if (typeof overrides.center_hero === "boolean") out.center_hero = overrides.center_hero;
  if (typeof overrides.center_details === "boolean") out.center_details = overrides.center_details;
  if (typeof overrides.accent_color === "string") out.accent_color = overrides.accent_color;
  if (typeof overrides.accent_color_dark === "string") {
    out.accent_color_dark = overrides.accent_color_dark;
  }
  if (overrides.visibility) {
    const visibility: { [key: string]: Json } = {};
    for (const [key, value] of Object.entries(overrides.visibility)) {
      if (typeof value === "boolean") visibility[key] = value;
    }
    if (Object.keys(visibility).length > 0) out.visibility = visibility;
  }
  return out;
}

export interface SaveExpertLayoutOverridesInput {
  /** Ekspert, którego stronę nadpisujemy (author_profiles.user_id). */
  userId: string;
  /** Tenant profilu - wymagany przy INSERT pierwszego wiersza autora. */
  tenantId: string;
  /** `null` = wyczyść wszystkie nadpisania (pełny powrót do dziedziczenia). */
  overrides: ExpertLayoutOverrides | null;
}

/**
 * Czy właściciel ma już wiersz `author_profiles` w tenancie profilu. Pyta
 * wyłącznie bramka inline-edytora na /author/$slug, i to tylko dla
 * właściciela BEZ roli redakcyjnej: od 20261130230300 taki właściciel nie
 * założy wiersza (polityka INSERT wymaga roli author/editor/admin/super_admin),
 * ale istniejący zmieni zwykłym UPDATE - edytor ma sens tylko przy wierszu.
 * Predykat = filtr UPDATE-u w `useSaveExpertLayoutOverrides` (user_id +
 * tenant_id); RLS "Owners can view own author profile" i tak zawęża odczyt
 * do własnego wiersza w tenancie domowym.
 */
export const ownAuthorProfileExistsQueryOptions = (userId: string, tenantId: string) =>
  queryOptions({
    queryKey: ["own-author-profile-exists", userId, tenantId] as const,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase
        .from("author_profiles")
        .select("user_id")
        .eq("user_id", userId)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (error) throw error;
      return data !== null;
    },
    staleTime: 5 * 60_000,
  });

/**
 * Zapis nadpisań per-ekspert z inline-edytora na /author/$slug. RLS: wiersz
 * zmieni właściciel profilu lub admin/super_admin tego samego tenanta -
 * dokładnie ci, którym strona w ogóle pokazuje edytor.
 *
 * Najpierw UPDATE (po user_id + tenant_id), INSERT wyłącznie, gdy żaden wiersz
 * nie został zmieniony (ekspert bez wiersza author_profiles - nowy startuje
 * jako niepubliczny, DEFAULT false z 20260730120000). NIE upsert: PostgreSQL
 * sprawdza WITH CHECK polityki INSERT także dla `INSERT ... ON CONFLICT DO
 * UPDATE`, gdy wygrywa gałąź UPDATE, a od 20261130230300 polityka INSERT
 * właściciela wymaga roli redakcyjnej - ekspert zaproszony z rolą 'user'
 * (ma wiersz z provisioningu) nie zapisałby swojego layoutu.
 */
export function useSaveExpertLayoutOverrides() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, tenantId, overrides }: SaveExpertLayoutOverridesInput) => {
      const patch = {
        layout_preset: overrides?.preset ?? null,
        layout_overrides: expertLayoutOverridesToJson(overrides),
      };
      // `.select("user_id")` = RETURNING: pusta lista to "brak wiersza", a nie
      // sukces - bez tego UPDATE na zero wierszy wyglądałby jak zapis.
      const { data: updated, error: updateError } = await supabase
        .from("author_profiles")
        .update(patch)
        .eq("user_id", userId)
        .eq("tenant_id", tenantId)
        .select("user_id");
      if (updateError) throw updateError;
      if (updated && updated.length > 0) return;
      const { error: insertError } = await supabase
        .from("author_profiles")
        .insert({ user_id: userId, tenant_id: tenantId, ...patch });
      if (insertError) throw insertError;
    },
    onSuccess: () => {
      // Hub /author/$slug niesie nadpisania w payloadzie - po zapisie strona
      // musi je zaciągnąć na świeżo (tak samo profil w adminie).
      qc.invalidateQueries({ queryKey: ["public", "expert"] });
      qc.invalidateQueries({ queryKey: ["public", "resolved"] });
    },
  });
}
