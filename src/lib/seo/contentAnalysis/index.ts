// Publiczne API silnika analizy treści. Opis reguł i źródeł: docs/CONTENT_ANALYSIS.md.
export { analyzeContent, prioritize } from "./analyze";
export { defaultStage, inferIntent } from "./context";
export { extractOutline } from "./extract";
export { suggestName, type NameSuggestion } from "./naming";
export {
  ANALYSIS_SOURCES,
  ENGINE_VERSION,
  CHECKS,
  NORMS,
  READABILITY_NORMS,
  STAGE_KPIS,
  STAGE_WEIGHTS,
  TEXT_CHECKS,
  type KpiId,
} from "./norms";
export * from "./types";
