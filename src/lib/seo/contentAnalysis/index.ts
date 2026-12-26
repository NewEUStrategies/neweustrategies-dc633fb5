// Publiczne API „NES SEO engine" - własnego silnika analizy. Opis reguł i źródeł: docs/CONTENT_ANALYSIS.md.
export { analyzeContent, prioritize } from "./analyze";
export { defaultStage, inferIntent } from "./context";
export { extractOutline } from "./extract";
export { outlineText } from "./outline";
export { suggestName, type NameSuggestion } from "./naming";
export {
  ANALYSIS_SOURCES,
  ENGINE_VERSION,
  CHECKS,
  NORMS,
  READABILITY_NORMS,
  STAGE_KPIS,
  STAGE_WEIGHTS,
  REWRITE_CHECKS,
  TEXT_CHECKS,
  type KpiId,
  type RewriteCheckId,
} from "./norms";
export * from "./types";
