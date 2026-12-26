// Odczyt i zapis pomiarów treści (migracja 20261225113000): oceny, dziennik
// zmian i skutki czytania. Nazwy tabel i funkcji są literałami - sprawdza je
// bramka kontraktu TS-SQL.
//
// `null` ZAMIAST BŁĘDU oznacza jedno: baza nie ma jeszcze tych obiektów. Kod
// wdraża się przed migracją, a ekran ma to powiedzieć, nie wywrócić się.
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert } from "@/integrations/supabase/types";
import type { ContentChange } from "@/lib/analytics/contentEffect";
import type { Comparison } from "@/lib/analytics/gscPerformance";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis/types";
import { ENGINE_VERSION } from "@/lib/seo/contentAnalysis/norms";
import { parseScoreOverview, type ContentKey, type StoredScore } from "@/lib/seo/contentScores";

/** Postgres i PostgREST: nieznana tabela, nieznana funkcja. */
const NOT_DEPLOYED: ReadonlySet<string> = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);

export const contentScoresKey = (tenantId: string) => ["content-scores", tenantId] as const;
export const linkReportKey = (tenantId: string) => ["content-link-report", tenantId] as const;

export async function fetchScoreOverview(): Promise<Map<string, StoredScore> | null> {
  const { data, error } = await supabase.rpc("content_score_overview", {
    p_engine_version: ENGINE_VERSION,
  });
  if (error && NOT_DEPLOYED.has(error.code)) return null;
  if (error) throw error;
  return parseScoreOverview(data);
}

export async function saveScores(rows: TablesInsert<"content_scores">[]): Promise<void> {
  const { error } = await supabase
    .from("content_scores")
    .upsert(rows, { onConflict: "entity_type,entity_id,lang,scored_on" });
  if (error) throw error;
}

/** Ostatnia ocena sprzed dzisiaj - punkt odniesienia dla bieżącej. */
export async function fetchPreviousScore(
  { kind, id }: ContentKey,
  lang: AnalysisLang,
): Promise<{ score: number; date: string } | null> {
  const { data, error } = await supabase
    .from("content_scores")
    .select("score, scored_on")
    .eq("entity_type", kind)
    .eq("entity_id", id)
    .eq("lang", lang)
    .lt("scored_on", new Date().toISOString().slice(0, 10))
    .not("score", "is", null)
    .order("scored_on", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error && NOT_DEPLOYED.has(error.code)) return null;
  if (error) throw error;
  return data && data.score !== null ? { score: data.score, date: data.scored_on } : null;
}

export async function fetchChanges(
  { kind, id }: ContentKey,
  since: string,
): Promise<ContentChange[] | null> {
  const { data, error } = await supabase
    .from("content_changes")
    .select("changed_on, field")
    .eq("entity_type", kind)
    .eq("entity_id", id)
    .gte("changed_on", since);
  if (error && NOT_DEPLOYED.has(error.code)) return null;
  if (error) throw error;
  return data;
}

const outcomeSchema = z.object({
  visits: z.number(),
  newsletter: z.number(),
  forms: z.number(),
  checkouts: z.number(),
  readers: z.number(),
  returning: z.number(),
  timed: z.number(),
  median_dwell_ms: z.number().nullable(),
});
export type ContentOutcome = z.infer<typeof outcomeSchema>;
const outcomesSchema = z.object({ current: outcomeSchema, previous: outcomeSchema });

export async function fetchOutcomes(
  entity: ContentKey,
  path: string,
  days: number,
): Promise<Comparison<ContentOutcome> | null> {
  const { data, error } = await supabase.rpc("admin_content_outcomes", {
    p_paths: [path],
    p_days: days,
    // Czas czytania mierzą tylko wpisy.
    ...(entity.kind === "post" ? { p_post_id: entity.id } : {}),
  });
  if (error && NOT_DEPLOYED.has(error.code)) return null;
  if (error) throw error;
  return outcomesSchema.parse(data);
}
