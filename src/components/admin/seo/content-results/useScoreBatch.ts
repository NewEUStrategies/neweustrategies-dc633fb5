// Ocenianie zaległych treści w przeglądarce, partiami. Silnik jest czystą
// funkcją i już tu mieszka - osobne zadanie serwerowe byłoby drugą jego kopią.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchEntityBodiesForEdit } from "@/lib/content/entityBodiesForEdit";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis";
import {
  TARGETS_COLUMNS,
  targetsFromRow,
  type ContentTargets,
} from "@/lib/seo/contentAnalysis/targets";
import { contentScoresKey, saveScores } from "@/lib/seo/contentMeasurements";
import type { SeoSettings } from "@/lib/seo/settings";
import type { ContentRow } from "./contentRows";
import { scoreContent, targetsKey } from "./scoreContent";

const BATCH = 20;
/** PostgREST oddaje najwyżej tyle wierszy naraz. */
const PAGE = 1000;

async function fetchAllTargets(): Promise<Map<string, ContentTargets>> {
  const out = new Map<string, ContentTargets>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("content_seo_targets")
      .select(`entity_type, entity_id, ${TARGETS_COLUMNS}`)
      .order("entity_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data) {
      const kind = row.entity_type === "page" ? "page" : "post";
      out.set(targetsKey({ kind, id: row.entity_id }), targetsFromRow(row));
    }
    if (data.length < PAGE) return out;
  }
}

/** Oddaje wątek między treściami - panel ma reagować na kliknięcia. */
const breathe = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));

export interface PendingScore {
  item: ContentRow;
  langs: AnalysisLang[];
}

export interface ScoreBatch {
  /** `null` = nic się nie liczy. */
  progress: { done: number; total: number } | null;
  failed: boolean;
  run: (pending: readonly PendingScore[]) => void;
  stop: () => void;
}

export function useScoreBatch({
  tenantId,
  settings,
  origin,
}: {
  tenantId: string;
  settings: SeoSettings;
  origin: string | null;
}): ScoreBatch {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<ScoreBatch["progress"]>(null);
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);

  const stop = useCallback(() => active.current?.abort(), []);
  useEffect(() => stop, [stop]);

  const run = (pending: readonly PendingScore[]) => {
    if (active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setFailed(false);
    setProgress({ done: 0, total: pending.length });

    const work = async () => {
      const context = { settings, origin, targets: await fetchAllTargets() };
      for (let from = 0; from < pending.length && !signal.aborted; from += BATCH) {
        const batch = pending.slice(from, from + BATCH);
        const idsOf = (kind: ContentRow["kind"]) =>
          batch.filter(({ item }) => item.kind === kind).map(({ item }) => item.id);
        const [posts, pages] = await Promise.all([
          fetchEntityBodiesForEdit(supabase, "post", idsOf("post")),
          fetchEntityBodiesForEdit(supabase, "page", idsOf("page")),
        ]);
        const scores = [];
        for (const { item, langs } of batch) {
          if (signal.aborted) break;
          // Brak treści = wiersz usunięto po wczytaniu listy.
          const body = (item.kind === "post" ? posts : pages).get(item.id);
          if (body) scores.push(...langs.map((lang) => scoreContent(item, body, lang, context)));
          await breathe();
        }
        if (scores.length > 0) await saveScores(scores);
        if (!signal.aborted) setProgress({ done: from + batch.length, total: pending.length });
      }
    };

    void work()
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      })
      .finally(() => {
        active.current = null;
        setProgress(null);
        // Także po przerwaniu: gotowe partie są już zapisane.
        void qc.invalidateQueries({ queryKey: contentScoresKey(tenantId) });
      });
  };

  return { progress, failed, run, stop };
}
