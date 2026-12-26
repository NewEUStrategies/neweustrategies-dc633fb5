// Cel treści zapisany w `content_seo_targets`: kształt, granice i mapowanie wiersza.
import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import type { SeoEntityType } from "@/lib/seo/entitySeo";
import {
  FUNNEL_STAGES,
  SEARCH_INTENTS,
  type AnalysisEntityKind,
  type FunnelStage,
  type SearchIntent,
} from "./types";

/** Granice zgodne z CHECK-ami tabeli. */
export const KEYPHRASE_MAX_CHARS = 120;
/** Ochrona przed wklejeniem w pole całego dokumentu, nie granica dla redakcji. */
export const SYNONYMS_MAX = 200;

export interface ContentTargets {
  keyphrase: { pl: string; en: string };
  synonyms: { pl: string[]; en: string[] };
  stage: FunnelStage | null;
  intent: SearchIntent | null;
  /** Jeden z najważniejszych tekstów serwisu - pilnowany osobno. */
  pillar: boolean;
}

export const EMPTY_TARGETS: ContentTargets = {
  keyphrase: { pl: "", en: "" },
  synonyms: { pl: [], en: [] },
  stage: null,
  intent: null,
  pillar: false,
};

/** Synonimy z pola tekstowego: przecinek albo średnik, bez powtórzeń. */
export function parseSynonyms(text: string): string[] {
  const seen = new Map<string, string>();
  for (const part of text.split(/[,;\n]/)) {
    const phrase = part.trim().slice(0, KEYPHRASE_MAX_CHARS);
    if (phrase && !seen.has(phrase.toLowerCase())) seen.set(phrase.toLowerCase(), phrase);
  }
  return [...seen.values()].slice(0, SYNONYMS_MAX);
}

type TargetsRow = Pick<
  Tables<"content_seo_targets">,
  | "keyphrase_pl"
  | "keyphrase_en"
  | "synonyms_pl"
  | "synonyms_en"
  | "funnel_stage"
  | "search_intent"
  | "pillar"
>;

export const TARGETS_COLUMNS =
  "keyphrase_pl, keyphrase_en, synonyms_pl, synonyms_en, funnel_stage, search_intent, pillar";

export function targetsFromRow(row: TargetsRow | null): ContentTargets {
  if (!row) return EMPTY_TARGETS;
  return {
    keyphrase: { pl: row.keyphrase_pl ?? "", en: row.keyphrase_en ?? "" },
    synonyms: { pl: row.synonyms_pl, en: row.synonyms_en },
    stage: FUNNEL_STAGES.find((s) => s === row.funnel_stage) ?? null,
    intent: SEARCH_INTENTS.find((s) => s === row.search_intent) ?? null,
    pillar: row.pillar,
  };
}

/** Cel ma każda treść z własnym adresem, nie tylko te, które silnik rozróżnia. */
export interface TargetEntity {
  kind: AnalysisEntityKind | SeoEntityType;
  id: string;
}

/** Najemcę i autora zmiany ustawia baza (DEFAULT i wyzwalacz) - nigdy przeglądarka. */
export function rowFromTargets(
  entity: TargetEntity,
  targets: ContentTargets,
): TablesInsert<"content_seo_targets"> {
  return {
    entity_type: entity.kind,
    entity_id: entity.id,
    keyphrase_pl: targets.keyphrase.pl.trim() || null,
    keyphrase_en: targets.keyphrase.en.trim() || null,
    synonyms_pl: targets.synonyms.pl,
    synonyms_en: targets.synonyms.en,
    funnel_stage: targets.stage,
    search_intent: targets.intent,
    pillar: targets.pillar,
  };
}
