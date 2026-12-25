// Odczyt i autozapis celu treści (fraza, synonimy, etap, zamiar).
//
// Bieżąca wartość żyje w cache'u zapytania, nie w stanie komponentu: panel bywa
// odmontowany (zmiana zakładki, przejście do treści) w trakcie pisania, a po
// powrocie ma pokazać to samo. Zapis idzie z opóźnieniem; odmontowanie zapisuje
// od razu, więc ostatnie litery nie giną.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import i18n from "@/lib/i18n";
import "@/lib/i18n-admin-content-analysis";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useCurrentTenantId } from "@/lib/tenant";
import {
  EMPTY_TARGETS,
  rowFromTargets,
  TARGETS_COLUMNS,
  targetsFromRow,
  type ContentTargets,
} from "@/lib/seo/contentAnalysis/targets";
import type { AnalysisEntityKind, AnalysisLang } from "@/lib/seo/contentAnalysis/types";

const SAVE_DELAY_MS = 800;

/** Tabela jeszcze niewdrożona (kod wyprzedza migrację) - Postgres i PostgREST. */
const MISSING_TABLE: ReadonlySet<string> = new Set(["42P01", "PGRST205"]);

export type TargetsState =
  "loading" | "loadError" | "unavailable" | "idle" | "saving" | "saved" | "saveError";

export interface ContentTargetsApi {
  targets: ContentTargets;
  state: TargetsState;
  change: (patch: Partial<ContentTargets>) => void;
  retry: () => void;
}

interface Loaded {
  targets: ContentTargets;
  available: boolean;
}

const targetsKey = (tenantId: string, entity: { kind: AnalysisEntityKind; id: string }) =>
  ["content-seo-targets", tenantId, entity.kind, entity.id] as const;

export function useContentTargets(entity: {
  kind: AnalysisEntityKind;
  id: string;
}): ContentTargetsApi {
  const { kind, id } = entity;
  const tenantId = useCurrentTenantId() ?? "";
  const qc = useQueryClient();
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "saveError">("idle");
  const query = useQuery({
    queryKey: targetsKey(tenantId, { kind, id }),
    enabled: Boolean(tenantId),
    staleTime: 60_000,
    // Odświeżenie przy powrocie do karty nadpisałoby niezapisane litery.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async (): Promise<Loaded> => {
      const { data, error } = await supabase
        .from("content_seo_targets")
        .select(TARGETS_COLUMNS)
        .eq("entity_type", kind)
        .eq("entity_id", id)
        .maybeSingle();
      if (error && MISSING_TABLE.has(error.code))
        return { targets: EMPTY_TARGETS, available: false };
      if (error) throw error;
      return { targets: targetsFromRow(data), available: true };
    },
  });

  const pending = useRef<{ targets: ContentTargets; timer: number } | null>(null);
  // Zapisy idą po kolei: spóźniony starszy nie może nadpisać nowszego.
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());

  const save = useCallback(
    async (targets: ContentTargets): Promise<boolean> => {
      setSaveState("saving");
      const { error } = await supabase
        .from("content_seo_targets")
        .upsert(rowFromTargets({ kind, id }, targets), { onConflict: "entity_type,entity_id" });
      // Nowsza wersja czeka już na swój zapis - to ona ogłosi wynik.
      if (!pending.current) setSaveState(error ? "saveError" : "saved");
      if (!error) void qc.invalidateQueries({ queryKey: ["content-seo-keyphrase", tenantId] });
      return !error;
    },
    [kind, id, qc, tenantId],
  );

  const flush = useCallback(async (): Promise<boolean> => {
    const waiting = pending.current;
    if (!waiting) return true;
    window.clearTimeout(waiting.timer);
    pending.current = null;
    const run = lastSave.current.then(() => save(waiting.targets));
    lastSave.current = run;
    return run;
  }, [save]);
  useEffect(
    () => () => {
      // Po odmontowaniu nie ma już pola, przy którym pokazać błąd.
      void flush().then((saved) => {
        if (!saved) toast.error(i18n.t("adminContentAnalysis.targets.error"));
      });
    },
    [flush],
  );

  const loaded = query.data;
  const change = useCallback(
    (patch: Partial<ContentTargets>) => {
      const key = targetsKey(tenantId, { kind, id });
      const before = qc.getQueryData<Loaded>(key);
      if (!before) return;
      const targets = { ...before.targets, ...patch };
      qc.setQueryData<Loaded>(key, { ...before, targets });
      if (!before.available) return;
      if (pending.current) window.clearTimeout(pending.current.timer);
      pending.current = { targets, timer: window.setTimeout(() => void flush(), SAVE_DELAY_MS) };
      setSaveState("saving");
    },
    [flush, id, kind, qc, tenantId],
  );

  const retry = () => {
    if (loaded) void save(loaded.targets);
    else void query.refetch();
  };

  return {
    targets: loaded?.targets ?? EMPTY_TARGETS,
    state: loaded
      ? loaded.available
        ? saveState
        : "unavailable"
      : query.isError
        ? "loadError"
        : "loading",
    change,
    retry,
  };
}

const titleIn = (row: { title_pl: string; title_en: string }, lang: AnalysisLang): string =>
  lang === "en" ? row.title_en || row.title_pl : row.title_pl || row.title_en;

/** Nazwy tabel są literałami - bramka kontraktu TS-SQL sprawdza je statycznie. */
async function postTitles(ids: string[], lang: AnalysisLang): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("posts").select("title_pl, title_en").in("id", ids);
  if (error) throw error;
  return data.map((row) => titleIn(row, lang));
}

async function pageTitles(ids: string[], lang: AnalysisLang): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("pages").select("title_pl, title_en").in("id", ids);
  if (error) throw error;
  return data.map((row) => titleIn(row, lang));
}

/**
 * Tytuły innych treści obszaru roboczego z tą samą frazą. `undefined` = nie
 * sprawdzono (brak frazy, tabeli albo odczytu) - reguła wtedy milczy zamiast chwalić.
 */
export function useKeyphraseUsage(
  entity: { kind: AnalysisEntityKind; id: string },
  lang: AnalysisLang,
  keyphrase: string,
): readonly string[] | undefined {
  const tenantId = useCurrentTenantId() ?? "";
  const phrase = useDebouncedValue(keyphrase.trim().toLowerCase(), SAVE_DELAY_MS);
  const { data } = useQuery({
    queryKey: ["content-seo-keyphrase", tenantId, lang, phrase, entity.kind, entity.id],
    enabled: Boolean(tenantId) && phrase !== "",
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<string[]> => {
      // `ilike` bez znaków wieloznacznych = porównanie bez wielkości liter.
      const exact = phrase.replace(/[\\%_]/g, "\\$&");
      const { data: rows, error } = await supabase
        .from("content_seo_targets")
        .select("entity_type, entity_id")
        .ilike(lang === "pl" ? "keyphrase_pl" : "keyphrase_en", exact)
        .neq("entity_id", entity.id)
        .limit(5);
      if (error) throw error;
      const idsOf = (kind: AnalysisEntityKind) =>
        rows.filter((r) => r.entity_type === kind).map((r) => r.entity_id);
      const titles = await Promise.all([
        postTitles(idsOf("post"), lang),
        pageTitles(idsOf("page"), lang),
      ]);
      return titles.flat();
    },
  });
  return data;
}
