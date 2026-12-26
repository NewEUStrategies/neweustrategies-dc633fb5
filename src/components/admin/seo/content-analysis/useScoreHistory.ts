// Ocena w czasie: zapis bieżącej i odczyt poprzedniej. Zapisujemy wyłącznie
// OPUBLIKOWANĄ, zapisaną treść - ocena szkicu nie ma ruchu, z którym można ją
// zestawić, a ocena niezapisanych zmian opisywałaby tekst, którego nikt nie widzi.
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ContentAnalysis } from "@/lib/seo/contentAnalysis";
import { contentScoresKey, fetchPreviousScore, saveScores } from "@/lib/seo/contentMeasurements";
import { scoreRow, type ContentKey } from "@/lib/seo/contentScores";
import { useCurrentTenantId } from "@/lib/tenant";

/** Tyle czekamy, aż dociągną się ustawienia i cele - każde z nich zmienia ocenę. */
const RECORD_DELAY_MS = 2500;

export function useScoreHistory({
  entity,
  analysis,
  updatedAt,
  ready,
}: {
  /** `null` - encja, dla której baza nie prowadzi historii ocen. */
  entity: ContentKey | null;
  analysis: ContentAnalysis;
  /** `updated_at` zapisanej wersji. */
  updatedAt: string | null;
  /** Treść opublikowana, zapisana, z wczytanym celem. */
  ready: boolean;
}): { score: number; date: string } | null {
  const tenantId = useCurrentTenantId() ?? "";
  const qc = useQueryClient();
  const kind = entity?.kind;
  const id = entity?.id;

  useEffect(() => {
    if (!ready || !updatedAt || !tenantId || !kind || !id) return;
    const timer = window.setTimeout(() => {
      // Pomiar w tle: brak tabeli albo uprawnienia nie przerywa pracy nad
      // tekstem, a przegląd ocen i tak pokaże tę treść jako nieocenioną.
      saveScores([scoreRow({ kind, id }, analysis, updatedAt)]).then(
        () => qc.invalidateQueries({ queryKey: contentScoresKey(tenantId) }),
        () => undefined,
      );
    }, RECORD_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [ready, updatedAt, tenantId, kind, id, analysis, qc]);

  const { lang } = analysis;
  const previous = useQuery({
    queryKey: ["content-score-previous", tenantId, kind, id, lang],
    enabled: Boolean(tenantId && entity),
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => (entity ? fetchPreviousScore(entity, lang) : null),
  });
  return previous.data ?? null;
}
