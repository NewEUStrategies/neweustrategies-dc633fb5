// Wspólny kontrakt silnika analizy treści (SEO / AEO / GEO / czytelność /
// wiarygodność). Silnik jest czysty: przyjmuje treść i pola redakcyjne, oddaje
// pomiary z kodem przyczyny. Tekst dla redaktora powstaje w warstwie i18n -
// tutaj nie ma ani jednego zdania po polsku lub angielsku do pokazania.

export type AnalysisLang = "pl" | "en";

export type AnalysisEntityKind = "post" | "page";

/** Etap lejka, któremu służy treść. Steruje wagami grup i częścią norm. */
export const FUNNEL_STAGES = ["awareness", "consideration", "decision", "retention"] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

/** Zamiar użytkownika stojący za frazą. */
export const SEARCH_INTENTS = [
  "informational",
  "commercial",
  "transactional",
  "navigational",
] as const;
export type SearchIntent = (typeof SEARCH_INTENTS)[number];

export const CHECK_GROUPS = ["seo", "aeo", "geo", "readability", "trust"] as const;
export type CheckGroup = (typeof CHECK_GROUPS)[number];

/**
 * `ok` - norma spełniona, `warn` - do poprawy, `todo` - brak elementu albo
 * wynik daleko poza normą, `na` - reguła nie dotyczy tej treści (nie wchodzi
 * do wyniku). `na` jest osobnym stanem, bo „nie sprawdzono" pokazane jako „ok"
 * zawyżałoby ocenę dokładnie tam, gdzie brakuje danych.
 */
export type CheckStatus = "ok" | "warn" | "todo" | "na";

/**
 * Siła dowodu stojącego za regułą. Redaktor ma widzieć, czy łamie wymóg
 * wyszukiwarki, czy tylko odbiega od praktyki branżowej.
 */
export type EvidenceLevel = "official" | "research" | "practice";

export type CheckId =
  // SEO
  | "keyphraseSet"
  | "keyphraseLength"
  | "keyphraseUnique"
  | "keyphraseInTitle"
  | "keyphraseInH1"
  | "keyphraseInSlug"
  | "keyphraseInDescription"
  | "keyphraseInIntro"
  | "keyphraseInSubheadings"
  | "keyphraseInBody"
  | "keyphraseInConclusion"
  | "synonyms"
  | "titleWidth"
  | "titleMatchesH1"
  | "titleYear"
  | "descriptionWidth"
  | "slugQuality"
  | "singleH1"
  | "headingHierarchy"
  | "imageAlt"
  | "internalLinks"
  | "anchorText"
  | "indexable"
  // AEO
  | "intentMatch"
  | "lead"
  | "questionHeadings"
  | "directAnswers"
  | "structuredFormats"
  | "takeaways"
  // GEO
  | "entities"
  | "selfContained"
  | "statistics"
  | "sources"
  | "quotes"
  | "authorship"
  | "freshness"
  // Czytelność
  | "readabilityIndex"
  | "sentenceLength"
  | "paragraphLength"
  | "sectionLength"
  | "passiveVoice"
  | "transitions"
  | "sentenceOpenings"
  // Wiarygodność
  | "keywordStuffing"
  | "hiddenText"
  | "spamPhrases"
  | "clickbait"
  | "genericPhrases"
  | "shouting"
  | "callToAction";

/**
 * Warianty werdyktu poszczególnych reguł. Rejestr pilnuje typów z obu stron:
 * reguła nie zwróci powodu, którego tu nie ma, a słownik nie skompiluje się bez
 * tekstu dla każdego z nich. Reguła bez wariantów ma jeden komunikat (`bad`).
 */
export const CHECK_REASONS = {
  keyphraseInTitle: ["partial", "missing", "late"],
  keyphraseInH1: ["partial", "missing"],
  keyphraseInSlug: ["missing", "missingPublished"],
  keyphraseInDescription: ["partial", "missing"],
  keyphraseInIntro: ["partial", "missing"],
  keyphraseInSubheadings: ["noHeadings", "missing", "many", "few"],
  keyphraseInBody: ["missing", "many", "few"],
  synonyms: ["unset", "unused"],
  titleWidth: ["empty", "short", "long"],
  descriptionWidth: ["empty", "short", "long"],
  slugQuality: ["empty", "chars", "long", "meaningless"],
  singleH1: ["missing", "many"],
  headingHierarchy: [
    "noHeadings",
    "skipped_level",
    "empty_heading",
    "duplicate_heading",
    "too_long_heading",
  ],
  imageAlt: ["noImages", "missing", "meaningless", "long", "stuffed"],
  intentMatch: ["stage", "informational", "commercial", "transactional", "navigational"],
  lead: ["missing", "filler", "short", "long"],
  takeaways: ["missing", "few", "many"],
  quotes: ["none", "anonymous"],
  readabilityIndex: ["fog", "flesch"],
  keywordStuffing: ["field", "density", "word"],
  clickbait: ["headline", "body"],
  spamPhrases: ["pressure", "promise", "money", "superlative"],
  callToAction: ["required", "soft", "many"],
} as const satisfies Partial<Record<CheckId, readonly string[]>>;

/** Powody danej reguły; `bad` - reguła ma jeden komunikat o problemie. */
export type ReasonOf<I extends CheckId> = I extends keyof typeof CHECK_REASONS
  ? (typeof CHECK_REASONS)[I][number]
  : "bad";

export interface CheckNorm {
  min?: number;
  max?: number;
  unit: "words" | "px" | "chars" | "percent" | "count" | "index" | "months";
}

export interface AnalysisCheck {
  id: CheckId;
  group: CheckGroup;
  status: CheckStatus;
  /** Waga w grupie (1-3). */
  weight: number;
  evidence: EvidenceLevel;
  /** Kod przyczyny - warstwa i18n wybiera po nim instrukcję naprawy. */
  reason?: string;
  /** Zmierzona wartość. */
  value?: number;
  /** Wartość odniesienia (np. liczba wszystkich nagłówków). */
  total?: number;
  norm?: CheckNorm;
  /** Wszystkie fragmenty treści, których dotyczy uwaga, w pełnym brzmieniu. */
  snippets?: string[];
  /**
   * Naruszenie, którego nie wolno zrównoważyć innymi wynikami (zasady dotyczące
   * spamu, brak treści): ogranicza wynik ogólny do `CRITICAL_SCORE_CAP`.
   */
  critical?: boolean;
}

export interface GroupScore {
  group: CheckGroup;
  /** 0-100; `null`, gdy żadna reguła grupy nie miała czego mierzyć. */
  score: number | null;
  ok: number;
  warn: number;
  todo: number;
}

export interface ContentFacts {
  words: number;
  sentences: number;
  paragraphs: number;
  headings: number;
  images: number;
  internalLinks: number;
  externalLinks: number;
  /** FOG-PL albo Flesch Reading Ease - zależnie od języka; `null` poniżej progu słów. */
  readability: number | null;
}

export interface ContentAnalysis {
  lang: AnalysisLang;
  stage: FunnelStage;
  /** 0-100; `null`, gdy w tym języku nie ma jeszcze treści do oceny. */
  score: number | null;
  groups: GroupScore[];
  checks: AnalysisCheck[];
  facts: ContentFacts;
}

export interface AnalysisTargets {
  keyphrase?: string | null;
  synonyms?: readonly string[] | null;
  stage?: FunnelStage | null;
  intent?: SearchIntent | null;
  /** Inne treści z tą samą frazą (kanibalizacja); `undefined` = nie sprawdzono. */
  keyphraseUsedBy?: readonly string[];
}

export interface AnalysisInput {
  lang: AnalysisLang;
  kind: AnalysisEntityKind;
  /** Tytuł wpisu/strony (dla wpisu: H1 układu). */
  title?: string | null;
  /** Tytuł w wynikach wyszukiwania PO rozwinięciu fallbacku i sufiksu witryny. */
  serpTitle?: string | null;
  /** Opis meta PO rozwinięciu fallbacku. */
  serpDescription?: string | null;
  slug?: string | null;
  noindex?: boolean;
  /** Strona główna nie ma sluga ani jednej frazy w adresie. */
  isHomepage?: boolean;
  /** HTML edytora klasycznego. */
  html?: string | null;
  /** Dokument bloków jednego języka. */
  blocks?: unknown;
  /** Dokument kreatora stron (oba języki w jednym drzewie). */
  builder?: unknown;
  takeaways?: readonly string[] | null;
  /** Liczba przypisanych autorów; `undefined` = nie dotyczy (strony). */
  authorCount?: number;
  /** Data ostatniej istotnej zmiany opublikowanej treści. */
  updatedAt?: string | null;
  publishedAt?: string | null;
  /** Domeny własne - link do nich jest wewnętrzny. */
  siteHosts?: readonly string[];
  /** Nazwa witryny/marki - nie jest „wspomnianą encją" ani frazą. */
  brand?: string | null;
  targets?: AnalysisTargets;
  /** Wstrzykiwany zegar (testy, porównywalność). */
  now?: Date;
}
