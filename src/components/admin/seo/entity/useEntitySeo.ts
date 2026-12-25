// Odczyt i zapis pól SEO jednej encji (`entity_seo`) razem z jej treścią.
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { EntitySeo, SeoEntityType } from "@/lib/seo/entitySeo";
import { loadEntitySource, type EntitySource } from "@/lib/seo/entitySource";
import { useCurrentTenantId } from "@/lib/tenant";

/** Tabela jeszcze niewdrożona (kod wyprzedza migrację) - Postgres i PostgREST. */
const MISSING_TABLE: ReadonlySet<string> = new Set(["42P01", "PGRST205"]);

const EMPTY: EntitySeo = {
  seo_title_pl: null,
  seo_title_en: null,
  seo_description_pl: null,
  seo_description_en: null,
  seo_noindex: false,
};

interface Loaded {
  source: EntitySource;
  seo: EntitySeo;
  /** `false` - baza nie ma jeszcze tabeli pól SEO encji. */
  available: boolean;
}

async function load(type: SeoEntityType, id: string, tenantId: string): Promise<Loaded | null> {
  const source = await loadEntitySource(type, id, tenantId);
  if (!source) return null;
  const { data, error } = await supabase
    .from("entity_seo")
    .select("seo_title_pl, seo_title_en, seo_description_pl, seo_description_en, seo_noindex")
    .eq("tenant_id", tenantId)
    .eq("entity_type", type)
    .eq("entity_id", source.id)
    .maybeSingle();
  if (error && !MISSING_TABLE.has(error.code)) throw error;
  return { source, seo: data ?? EMPTY, available: !error };
}

/** `version` = znacznik zapisu encji; jego zmiana wczytuje świeżą treść. */
export function useEntitySeo(type: SeoEntityType, id: string, version?: string) {
  const tenantId = useCurrentTenantId() ?? "";
  const qc = useQueryClient();
  const queryKey = ["admin-entity-seo", tenantId, type, id, version ?? null];
  const query = useQuery({
    queryKey,
    enabled: Boolean(tenantId),
    // Po zapisie formularza encji pola zostają na ekranie do czasu odświeżenia.
    placeholderData: keepPreviousData,
    queryFn: () => load(type, id, tenantId),
  });
  const [draft, setDraft] = useState<Partial<EntitySeo>>({});
  const loaded = query.data ?? null;
  const saved = loaded?.seo ?? EMPTY;
  const value: EntitySeo = { ...saved, ...draft };
  const dirty = (Object.keys(EMPTY) as (keyof EntitySeo)[]).some(
    (key) => value[key] !== saved[key],
  );

  const save = useMutation({
    mutationFn: async (seo: EntitySeo) => {
      if (!loaded) return;
      // Najemcę i autora zmiany ustawia baza - nigdy przeglądarka.
      const { error } = await supabase
        .from("entity_seo")
        .upsert(
          { entity_type: type, entity_id: loaded.source.id, ...seo },
          { onConflict: "entity_type,entity_id" },
        );
      if (error) throw error;
    },
    onSuccess: (_result, seo) => {
      qc.setQueryData<Loaded | null>(queryKey, (before) => before && { ...before, seo });
      // Strona publiczna otwarta w tej samej karcie ma pokazać nowy tytuł.
      void qc.invalidateQueries({ queryKey: ["entity-seo", type] });
    },
  });

  return {
    query,
    loaded,
    value,
    dirty,
    save,
    change: (patch: Partial<EntitySeo>) => setDraft((before) => ({ ...before, ...patch })),
  };
}
