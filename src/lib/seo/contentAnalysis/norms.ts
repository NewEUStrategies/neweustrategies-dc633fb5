// Normy silnika w JEDNYM miejscu: progi, wagi grup dla etapów lejka i źródła.
// Komunikaty w edytorze, przewodnik i dokumentacja czytają te same stałe, więc
// „co mówimy redaktorowi" nie może się rozjechać z „co sprawdzamy".
//
// Skąd progi: patrz docs/CONTENT_ANALYSIS.md. Reguła redakcyjna: próg, którego
// wyszukiwarka NIE podaje, jest oznaczony `practice` albo `research` i nigdy nie
// jest przedstawiany jako wymóg.
import {
  SERP_DESCRIPTION_LIMIT_PX,
  SERP_DESCRIPTION_MIN_PX,
  SERP_TITLE_LIMIT_PX,
  SERP_TITLE_MIN_PX,
} from "@/lib/seo/serp";
import { ZERO_CLICK_BUDGETS } from "@/lib/seo/zeroClick";
import type { CheckGroup, CheckId, EvidenceLevel, FunnelStage } from "./types";

/**
 * Wersja silnika zapisywana przy ocenie. Podnieś ją po każdej zmianie reguł, norm
 * albo wag: zapisane oceny staną się nieaktualne i przegląd policzy je od nowa,
 * zamiast porównywać wyniki dwóch różnych miar.
 */
export const ENGINE_VERSION = 1;
/** Wynik ogólny przy naruszeniu krytycznym - zawsze poniżej progu „do poprawy". */
export const CRITICAL_SCORE_CAP = 49;

export const NORMS = {
  /** Poniżej tylu słów wskaźniki językowe są szumem, a nie pomiarem. */
  minWordsForLanguage: 100,
  /** Powyżej tylu słów tekst potrzebuje śródtytułów. */
  wordsNeedingHeadings: 300,

  keyphraseWordsMax: 4,
  keyphraseWordsHard: 8,
  /** Udział H2/H3 z frazą lub synonimem: pod dolnym progiem temat ginie, nad górnym jest upychany. */
  subheadingTopicMin: 0.3,
  subheadingTopicMax: 0.75,
  /** Gęstość frazy w % słów. Dolny próg jest orientacyjny, górny to ryzyko upychania. */
  densityMin: 0.5,
  densityMax: 3,
  densityCritical: 4,
  synonymsMin: 2,

  titlePxMin: SERP_TITLE_MIN_PX,
  titlePxMax: SERP_TITLE_LIMIT_PX,
  descriptionPxMin: SERP_DESCRIPTION_MIN_PX,
  descriptionPxMax: SERP_DESCRIPTION_LIMIT_PX,
  /** Udział wspólnych słów tytułu SEO i H1, poniżej którego Google częściej sam pisze tytuł. */
  titleH1OverlapMin: 0.3,
  slugWordsMax: 8,
  /** Tyle słów frazy wchodzi do proponowanego adresu. */
  slugWordsSuggested: 5,
  slugCharsMax: 75,
  altCharsMax: 200,
  /** Słowa na jeden link wewnętrzny (min. 1, maks. wymagane 5). */
  wordsPerInternalLink: 400,
  internalLinksRequiredMax: 5,

  leadWordsMin: ZERO_CLICK_BUDGETS.leadWordsMin,
  /** Strona ofertowa otwiera się propozycją wartości, nie akapitem definicyjnym. */
  leadWordsMinPage: 12,
  leadWordsMax: ZERO_CLICK_BUDGETS.leadWordsMax,
  questionHeadingsMin: ZERO_CLICK_BUDGETS.questionHeadingsRatioMin,
  /** Odpowiedź tuż pod nagłówkiem-pytaniem. */
  answerWordsMax: ZERO_CLICK_BUDGETS.faqAnswerWordsMax,
  takeawaysMin: ZERO_CLICK_BUDGETS.takeawaysMin,
  takeawaysMax: ZERO_CLICK_BUDGETS.takeawaysMax,

  entitiesMin: 3,
  /** Zdania z danymi liczbowymi na 1000 słów. */
  statisticsPer1000: 4,
  /** Słowa na jedno źródło zewnętrzne (min. 1, maks. wymagane 6). */
  wordsPerSource: 500,
  sourcesRequiredMax: 6,
  /** Po tylu miesiącach treść informacyjna wymaga przeglądu. */
  freshnessWarnMonths: 12,
  freshnessTodoMonths: 24,

  longSentenceWords: 20,
  longSentencesMax: { pl: 15, en: 25 },
  longSentencesHard: { pl: 25, en: 35 },
  paragraphWordsMax: 150,
  paragraphWordsHard: 200,
  sectionWordsMax: 300,
  sectionWordsHard: 450,
  passiveMax: 10,
  passiveHard: 20,
  transitionsMin: 20,
  sameOpeningMax: 2,

  /** Trafienia fraz perswazyjnych na 1000 słów. */
  spamPer1000Max: 2,
  spamPer1000Hard: 6,
  genericPer1000Max: 1,
  genericPer1000Hard: 4,
} as const;

/**
 * Treści filarowe. Obie granice są umowne: Google mówi, że nie ma idealnej
 * liczby linków (`links-crawlable`), a o dacie - żeby jej nie odświeżać bez
 * powodu. Pół roku to sygnał „sprawdź, czy dane są aktualne", nie „zmień datę".
 */
export const PILLAR_NORMS = { minInbound: 3, staleDays: 183 } as const;

/**
 * Od ilu punktów spadek oceny trafia do cotygodniowego podsumowania. Granica
 * umowna: mniejsza różnica to zwykle jedno zdanie, a nie zepsuty tekst.
 */
export const DIGEST_MIN_DROP = 5;

/**
 * Wskaźnik czytelności zależnie od etapu: tekst dla kogoś, kto dopiero poznaje
 * temat albo właśnie podejmuje decyzję, ma być łatwiejszy niż analiza dla
 * porównującego. FOG-PL: NIŻEJ = łatwiej; Flesch (EN): WYŻEJ = łatwiej.
 */
export const READABILITY_NORMS: Record<
  FunnelStage,
  { fogMax: number; fogHard: number; fleschMin: number; fleschHard: number }
> = {
  awareness: { fogMax: 13, fogHard: 16, fleschMin: 50, fleschHard: 30 },
  consideration: { fogMax: 15, fogHard: 18, fleschMin: 40, fleschHard: 20 },
  decision: { fogMax: 12, fogHard: 15, fleschMin: 55, fleschHard: 35 },
  retention: { fogMax: 13, fogHard: 16, fleschMin: 50, fleschHard: 30 },
};

/**
 * Wagi grup w wyniku ogólnym. Wagi są DECYZJĄ REDAKCYJNĄ, nie wartością z
 * badań: opisują, co na danym etapie decyduje o skutku treści.
 */
export const STAGE_WEIGHTS: Record<FunnelStage, Record<CheckGroup, number>> = {
  awareness: { seo: 30, aeo: 25, geo: 20, readability: 15, trust: 10 },
  consideration: { seo: 25, aeo: 20, geo: 30, readability: 10, trust: 15 },
  decision: { seo: 30, aeo: 10, geo: 15, readability: 20, trust: 25 },
  retention: { seo: 15, aeo: 15, geo: 15, readability: 35, trust: 20 },
};

/** Etapy, dla których brak wezwania do działania jest błędem, a nie uwagą. */
export const CTA_REQUIRED: ReadonlySet<FunnelStage> = new Set(["decision"]);

/** Źródła, na które powołują się reguły. Klucz → adres i opis bibliograficzny. */
export const ANALYSIS_SOURCES = {
  googleSpam: {
    label: "Google Search Central, Spam policies for Google web search",
    url: "https://developers.google.com/search/docs/essentials/spam-policies",
  },
  googleTitle: {
    label: "Google Search Central, Influencing your title links",
    url: "https://developers.google.com/search/docs/appearance/title-link",
  },
  googleSnippet: {
    label: "Google Search Central, Control your snippets",
    url: "https://developers.google.com/search/docs/appearance/snippet",
  },
  googleHelpful: {
    label: "Google Search Central, Creating helpful, reliable, people-first content",
    url: "https://developers.google.com/search/docs/fundamentals/creating-helpful-content",
  },
  googleLinks: {
    label: "Google Search Central, SEO link best practices",
    url: "https://developers.google.com/search/docs/crawling-indexing/links-crawlable",
  },
  googleUrl: {
    label: "Google Search Central, URL structure best practices",
    url: "https://developers.google.com/search/docs/crawling-indexing/url-structure",
  },
  googleImages: {
    label: "Google Search Central, Image SEO best practices",
    url: "https://developers.google.com/search/docs/appearance/google-images",
  },
  googleAi: {
    label: "Google Search Central, AI optimization guide",
    url: "https://developers.google.com/search/docs/fundamentals/ai-optimization-guide",
  },
  geoPaper: {
    label: "Aggarwal et al., GEO: Generative Engine Optimization, KDD 2024",
    url: "https://arxiv.org/abs/2311.09735",
  },
  semrushAi: {
    label: "Semrush, Content optimization for AI search study, 2025",
    url: "https://www.semrush.com/blog/content-optimization-ai-search-study",
  },
  semrushTactics: {
    label: "Semrush, Content optimization: 20 tactics, 2026",
    url: "https://www.semrush.com/blog/content-optimization",
  },
  semrushLayers: {
    label: "Lindley, AI search strategy: 4 layers of brand visibility, Semrush Blog, 2026",
    url: "https://www.semrush.com/blog/ai-search-strategy/",
  },
  broda: {
    label: "Broda et al., Measuring Readability of Polish Texts, LREC 2014",
    url: "http://www.lrec-conf.org/proceedings/lrec2014/pdf/427_Paper.pdf",
  },
  yoast: {
    label: "Yoast SEO, Content analysis scoring criteria",
    url: "https://github.com/Yoast/wordpress-seo/tree/trunk/packages/yoastseo/src/scoring/assessments",
  },
} as const;
export type AnalysisSourceId = keyof typeof ANALYSIS_SOURCES;

interface CheckMeta {
  group: CheckGroup;
  weight: 1 | 2 | 3;
  evidence: EvidenceLevel;
  source: AnalysisSourceId;
}

const meta = (
  group: CheckGroup,
  weight: CheckMeta["weight"],
  evidence: EvidenceLevel,
  source: AnalysisSourceId,
): CheckMeta => ({ group, weight, evidence, source });

/** Rejestr reguł: grupa, waga, siła dowodu i źródło. Kolejność = kolejność na liście. */
export const CHECKS: Record<CheckId, CheckMeta> = {
  indexable: meta("seo", 3, "official", "googleAi"),
  keyphraseSet: meta("seo", 3, "practice", "semrushTactics"),
  keyphraseLength: meta("seo", 1, "practice", "yoast"),
  keyphraseUnique: meta("seo", 2, "practice", "yoast"),
  keyphraseInTitle: meta("seo", 3, "practice", "semrushTactics"),
  keyphraseInH1: meta("seo", 3, "practice", "semrushTactics"),
  keyphraseInSlug: meta("seo", 1, "official", "googleUrl"),
  keyphraseInDescription: meta("seo", 1, "official", "googleSnippet"),
  keyphraseInIntro: meta("seo", 2, "practice", "semrushTactics"),
  keyphraseInSubheadings: meta("seo", 2, "practice", "yoast"),
  keyphraseInBody: meta("seo", 2, "practice", "yoast"),
  keyphraseInConclusion: meta("seo", 1, "practice", "semrushTactics"),
  synonyms: meta("seo", 1, "practice", "semrushTactics"),
  titleWidth: meta("seo", 2, "official", "googleTitle"),
  titleMatchesH1: meta("seo", 1, "official", "googleTitle"),
  titleYear: meta("seo", 1, "official", "googleTitle"),
  descriptionWidth: meta("seo", 2, "official", "googleSnippet"),
  slugQuality: meta("seo", 1, "official", "googleUrl"),
  singleH1: meta("seo", 2, "official", "googleTitle"),
  headingHierarchy: meta("seo", 1, "practice", "semrushAi"),
  imageAlt: meta("seo", 2, "official", "googleImages"),
  internalLinks: meta("seo", 2, "official", "googleLinks"),
  anchorText: meta("seo", 1, "official", "googleLinks"),

  intentMatch: meta("aeo", 3, "practice", "semrushTactics"),
  lead: meta("aeo", 3, "research", "semrushAi"),
  questionHeadings: meta("aeo", 2, "research", "semrushAi"),
  directAnswers: meta("aeo", 3, "research", "semrushAi"),
  structuredFormats: meta("aeo", 2, "research", "semrushAi"),
  takeaways: meta("aeo", 1, "research", "semrushAi"),

  statistics: meta("geo", 3, "research", "geoPaper"),
  sources: meta("geo", 3, "research", "geoPaper"),
  quotes: meta("geo", 2, "research", "geoPaper"),
  entities: meta("geo", 2, "practice", "semrushTactics"),
  selfContained: meta("geo", 2, "practice", "semrushTactics"),
  authorship: meta("geo", 2, "official", "googleHelpful"),
  // Waga 1: badanie Ahrefs nie wykazało premii za świeżość w AI Overviews,
  // tylko w asystentach spoza Google (docs/CONTENT_ANALYSIS.md).
  freshness: meta("geo", 1, "official", "googleHelpful"),

  readabilityIndex: meta("readability", 3, "research", "broda"),
  sentenceLength: meta("readability", 2, "practice", "yoast"),
  paragraphLength: meta("readability", 2, "practice", "yoast"),
  sectionLength: meta("readability", 2, "research", "semrushAi"),
  passiveVoice: meta("readability", 1, "practice", "yoast"),
  transitions: meta("readability", 1, "practice", "yoast"),
  sentenceOpenings: meta("readability", 1, "practice", "yoast"),

  keywordStuffing: meta("trust", 3, "official", "googleSpam"),
  hiddenText: meta("trust", 3, "official", "googleSpam"),
  clickbait: meta("trust", 3, "official", "googleHelpful"),
  spamPhrases: meta("trust", 2, "research", "semrushAi"),
  genericPhrases: meta("trust", 1, "official", "googleAi"),
  shouting: meta("trust", 1, "official", "googleHelpful"),
  callToAction: meta("trust", 2, "practice", "semrushTactics"),
};

/** Reguły, których fragmenty stoją w tekście, więc edytor umie je pokazać. */
export const TEXT_CHECKS: ReadonlySet<CheckId> = new Set([
  "keyphraseInIntro",
  "keyphraseInConclusion",
  "singleH1",
  "headingHierarchy",
  "anchorText",
  "lead",
  "directAnswers",
  "quotes",
  "selfContained",
  "sentenceLength",
  "paragraphLength",
  "sectionLength",
  "passiveVoice",
  "sentenceOpenings",
  "keywordStuffing",
  "clickbait",
  "spamPhrases",
  "genericPhrases",
  "shouting",
]);

/**
 * Reguły, które naprawia napisanie jednego zdania albo akapitu od nowa. Cytat bez
 * autora, brak źródła czy zły układ śródtytułów wymagają wiedzy redaktora, więc
 * AI niczego tam nie proponuje.
 */
export const REWRITE_CHECKS = [
  "lead",
  "selfContained",
  "sentenceLength",
  "passiveVoice",
  "clickbait",
  "spamPhrases",
  "genericPhrases",
  "shouting",
] as const satisfies readonly CheckId[];
export type RewriteCheckId = (typeof REWRITE_CHECKS)[number];

export type KpiId =
  | "impressions"
  | "aiImpressions"
  | "nonBrandedClicks"
  | "clicks"
  | "position"
  | "ctr"
  | "brandedClicks"
  | "engagedTime"
  | "newsletter"
  | "conversions"
  | "returning";

/** Wskaźniki, po których ocenia się treść na danym etapie. */
export const STAGE_KPIS: Record<FunnelStage, readonly KpiId[]> = {
  awareness: ["impressions", "aiImpressions", "nonBrandedClicks"],
  consideration: ["clicks", "position", "engagedTime", "newsletter"],
  decision: ["ctr", "conversions", "brandedClicks"],
  retention: ["returning", "newsletter", "brandedClicks"],
};
