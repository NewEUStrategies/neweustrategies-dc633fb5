// Ocena jednej zapisanej treści - ta sama droga, co w panelu edytora
// (`analysisInput` + `resolveSerpText`), więc obie dają tę samą liczbę.
import type { TablesInsert } from "@/integrations/supabase/types";
import type { LocalizedBlocks } from "@/lib/blocks/types";
import { parseBuilderDoc } from "@/lib/builder/parse";
import { activeContent } from "@/lib/content/contentEngine";
import type { EntityBodyForEdit } from "@/lib/content/entityBodiesForEdit";
import { analyzeContent, type AnalysisLang } from "@/lib/seo/contentAnalysis";
import { analysisInput } from "@/lib/seo/contentAnalysis/source";
import { EMPTY_TARGETS, type ContentTargets } from "@/lib/seo/contentAnalysis/targets";
import { scoreRow, type ContentKey } from "@/lib/seo/contentScores";
import { resolveSerpText } from "@/lib/seo/serpText";
import { effectiveSiteName, type SeoSettings } from "@/lib/seo/settings";
import type { ContentRow } from "./contentRows";

export interface ScoringContext {
  settings: SeoSettings;
  origin: string | null;
  /** Cele wszystkich treści obszaru roboczego, po `targetsKey`. */
  targets: ReadonlyMap<string, ContentTargets>;
}

export const targetsKey = ({ kind, id }: ContentKey): string => `${kind}/${id}`;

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
  row: ContentRow,
  body: EntityBodyForEdit,
  lang: AnalysisLang,
  { settings, origin, targets }: ScoringContext,
): TablesInsert<"content_scores"> {
  const { kind, slug, noindex, title, fields } = row;
  const homepage = row.path === "";
  const serp = resolveSerpText({ ...fields, title, slug, homepage, settings }, lang);
  const analysis = analyzeContent(
    analysisInput({
      lang,
      kind,
      title: title[lang],
      serpTitle: serp.title,
      serpDescription: serp.description,
      slug,
      homepage,
      noindex,
      content: activeContent(
        {
          editor: fields.editor,
          html: { pl: body.content_pl, en: body.content_en },
          blocks: body.blocks_data as unknown as LocalizedBlocks | null,
          builder: body.builder_data === null ? null : parseBuilderDoc(body.builder_data),
        },
        lang,
      ),
      takeaways: fields.takeaways[lang],
      authorCount: fields.authorCount,
      published: true,
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
      origin,
      brand: effectiveSiteName(settings),
      targets: targets.get(targetsKey(row)) ?? EMPTY_TARGETS,
      keyphraseUsedBy: sharedKeyphrase(targetsKey(row), lang, targets),
    }),
  );
  return scoreRow(row, analysis, row.updatedAt);
}
