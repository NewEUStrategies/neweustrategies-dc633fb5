// Kształt słownika silnika. Klucze wynikają z rejestrów (`CheckId`, powody,
// diagnozy), więc brak tekstu dla nowej reguły to błąd kompilacji, a nie goły
// klucz na ekranie redaktora.
import type { DiagnosisId, DiagnosisTone } from "@/lib/analytics/gscPerformance";
import type { KpiId } from "../norms";
import type {
  CheckGroup,
  CheckId,
  EvidenceLevel,
  FunnelStage,
  ReasonOf,
  SearchIntent,
} from "../types";
import type { VisibilityArea, VisibilityCheck } from "../visibilityAreas";

type RuleCopy<I extends CheckId> = {
  title: string;
  /** Dlaczego to ma znaczenie - mechanizm, nie slogan. */
  why: string;
  /** Co zrobić - jedna wykonalna czynność. */
  fix: string;
  ok: string;
} & Record<ReasonOf<I>, string>;

export interface AnalysisCopy {
  checks: { [I in CheckId]: RuleCopy<I> };
  groups: Record<CheckGroup, { title: string; hint: string }>;
  evidence: Record<EvidenceLevel, { label: string; hint: string }>;
  stages: Record<
    FunnelStage,
    { title: string; reader: string; goal: string; rules: string; react: string }
  >;
  kpis: Record<KpiId, string>;
  intents: Record<SearchIntent, { title: string; hint: string }>;
  diagnoses: Record<DiagnosisId, { title: string; why: string; steps: string[]; review: string }>;
  tones: Record<DiagnosisTone, string>;
  visibility: {
    title: string;
    intro: string;
    where: string;
    note: string;
    sources: string;
    areas: Record<VisibilityArea, { title: string; question: string }>;
    checks: Record<VisibilityCheck, { check: string; where: string }>;
  };
}
