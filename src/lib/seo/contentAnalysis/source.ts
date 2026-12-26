// Wejście silnika z zapisanej treści - jedna droga dla edytora i dla przeglądu
// wszystkich treści. Dwie kopie tego mapowania dawałyby dwie różne oceny tej
// samej strony.
import type { ActiveContent } from "@/lib/content/contentEngine";
import type { ContentTargets } from "./targets";
import type { AnalysisEntityKind, AnalysisInput, AnalysisLang } from "./types";

/** Treść jednej wersji językowej, z tekstem wyniku wyszukiwania po rozwinięciu. */
export interface AnalysisSource {
  lang: AnalysisLang;
  kind: AnalysisEntityKind;
  title: string;
  /** Tytuł i opis z `resolveSerpText`. */
  serpTitle: string;
  serpDescription: string;
  slug: string;
  homepage: boolean;
  noindex: boolean;
  content: ActiveContent;
  takeaways: readonly string[] | null | undefined;
  authorCount?: number;
  published: boolean;
  publishedAt: string | null;
  updatedAt: string | null;
  /** Publiczny adres witryny - jej domena odróżnia linki wewnętrzne. */
  origin: string | null;
  brand: string;
  targets: ContentTargets;
  keyphraseUsedBy: readonly string[] | undefined;
}

export function analysisInput(source: AnalysisSource): AnalysisInput {
  const { lang, targets, origin, content } = source;
  return {
    lang,
    kind: source.kind,
    title: source.title,
    serpTitle: source.serpTitle,
    serpDescription: source.serpDescription,
    slug: source.slug,
    noindex: source.noindex,
    isHomepage: source.homepage,
    html: content.html,
    blocks: content.blocks,
    builder: content.builder,
    takeaways: source.takeaways,
    authorCount: source.authorCount,
    updatedAt: source.updatedAt,
    publishedAt: source.published ? source.publishedAt : null,
    siteHosts: origin ? [new URL(origin).hostname] : [],
    brand: source.brand,
    targets: {
      keyphrase: targets.keyphrase[lang],
      synonyms: targets.synonyms[lang],
      stage: targets.stage,
      intent: targets.intent,
      keyphraseUsedBy: source.keyphraseUsedBy,
    },
  };
}
