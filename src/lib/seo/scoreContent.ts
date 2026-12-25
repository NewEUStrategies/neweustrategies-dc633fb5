// Ocena jednej zapisanej treści - ta sama droga, co w panelu edytora
// (`analysisInput` + `resolveSerpText`), więc obie dają tę samą liczbę.
import type { TablesInsert } from "@/integrations/supabase/types";
import { analyzeContent, type AnalysisLang } from "@/lib/seo/contentAnalysis";
import type { ActiveContent } from "@/lib/content/contentEngine";
import { analysisInput } from "@/lib/seo/contentAnalysis/source";
import { EMPTY_TARGETS, type ContentTargets } from "@/lib/seo/contentAnalysis/targets";
import { contentKey, scoreRow, type ContentKey } from "@/lib/seo/contentScores";
import { resolveSerpText } from "@/lib/seo/serpText";
import { effectiveSiteName, type SeoSettings } from "@/lib/seo/settings";

type Localized<T> = { pl: T; en: T };

/** Zapisana treść z tym, czego potrzebuje analiza. */
export interface ScorableContent extends ContentKey {
  slug: string;
  homepage: boolean;
  noindex: boolean;
  title: Localized<string>;
  excerpt: Localized<string | null>;
  seoTitle: Localized<string | null>;
  seoDescription: Localized<string | null>;
  takeaways: Localized<readonly string[] | null>;
  /** Tylko wpisy: strona nie ma autora w układzie. */
  authorCount?: number;
  publishedAt: string | null;
  updatedAt: string;
}

export interface ScoringContext {
  settings: SeoSettings;
  origin: string | null;
  /** Cele wszystkich treści obszaru roboczego, po `contentKey`. */
  targets: ReadonlyMap<string, ContentTargets>;
}

/**
 * Inne treści z tą samą frazą. Ocena liczy tylko, czy są, więc wystarczą
 * klucze - tytuły pokazuje dopiero panel edytora.
 */
function sharedKeyphrase(
  self: string,
  lang: AnalysisLang,
  targets: ScoringContext["targets"],
): string[] | undefined {
  const phraseOf = (t: ContentTargets | undefined) => t?.keyphrase[lang].trim().toLowerCase() ?? "";
  const phrase = phraseOf(targets.get(self));
  if (phrase === "") return undefined;
  return [...targets].flatMap(([key, t]) => (key !== self && phraseOf(t) === phrase ? [key] : []));
}

export function scoreContent(
  row: ScorableContent,
  content: ActiveContent,
  lang: AnalysisLang,
  { settings, origin, targets }: ScoringContext,
): TablesInsert<"content_scores"> {
  const key = contentKey(row);
  const serp = resolveSerpText({ ...row, settings }, lang);
  const analysis = analyzeContent(
    analysisInput({
      lang,
      kind: row.kind,
      title: row.title[lang],
      serpTitle: serp.title,
      serpDescription: serp.description,
      slug: row.slug,
      homepage: row.homepage,
      noindex: row.noindex,
      content,
      takeaways: row.takeaways[lang],
      authorCount: row.authorCount,
      published: true,
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
      origin,
      brand: effectiveSiteName(settings),
      targets: targets.get(key) ?? EMPTY_TARGETS,
      keyphraseUsedBy: sharedKeyphrase(key, lang, targets),
    }),
  );
  return scoreRow(row, analysis, row.updatedAt);
}
