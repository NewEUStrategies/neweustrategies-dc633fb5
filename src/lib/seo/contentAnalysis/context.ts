// Wspólne pomiary, z których korzystają wszystkie grupy reguł. Liczone raz na
// analizę - żadna reguła nie rozbiera treści ponownie.
import { countWords } from "@/lib/seo/zeroClick";
import { CHECKS, SNIPPETS_MAX } from "./norms";
import { extractOutline } from "./extract";
import { buildMatcher, type KeyphraseMatcher } from "./keyphrase";
import { sentences } from "./language";
import {
  hasContent,
  headingsOf,
  nodeText,
  proseOf,
  sections,
  type ContentOutline,
  type OutlineSection,
} from "./outline";
import type {
  AnalysisCheck,
  AnalysisInput,
  AnalysisLang,
  CheckId,
  CheckStatus,
  FunnelStage,
  ReasonOf,
  SearchIntent,
} from "./types";

export interface AnalysisContext {
  input: AnalysisInput;
  lang: AnalysisLang;
  stage: FunnelStage;
  intent: SearchIntent | null;
  outline: ContentOutline;
  /** Czy w tym języku jest już treść (nie tylko pola). */
  hasBody: boolean;
  sections: OutlineSection[];
  headings: Array<{ level: number; text: string }>;
  /** H2/H3 - śródtytuły niosące strukturę. */
  subheadings: string[];
  h1: string;
  serpTitle: string;
  serpDescription: string;
  prose: string[];
  sentences: string[];
  /** Wszystkie słowa widoczne w treści. */
  words: number;
  /** Słowa samej prozy - podstawa wskaźników czytelności. */
  proseWords: number;
  /** Fraza główna. */
  keyphrase: KeyphraseMatcher | null;
  /** Fraza główna razem z synonimami. */
  topic: KeyphraseMatcher | null;
  internalLinks: string[];
  externalLinks: string[];
  now: Date;
}

const INTENT_PATTERNS: ReadonlyArray<readonly [SearchIntent, RegExp]> = [
  [
    "transactional",
    /(?:^|\s)(?:kup|kupić|zamów|cena|ceny|cennik|koszt|rejestracja|zapisy|bilet|bilety|subskrypcja|buy|price|prices|pricing|order|register|registration|tickets?|subscribe)(?:\s|$)/i,
  ],
  [
    "commercial",
    /(?:^|\s)(?:najleps\p{L}*|ranking|porównanie|vs|opinie|recenzj\p{L}*|alternatyw\p{L}*|best|top|compare|comparison|reviews?|alternatives?)(?:\s|$)/iu,
  ],
];

/** Zamiar odczytany z frazy, gdy redaktor go nie wskazał. */
export function inferIntent(keyphrase: string | null | undefined): SearchIntent | null {
  const phrase = keyphrase?.trim();
  if (!phrase) return null;
  return INTENT_PATTERNS.find(([, re]) => re.test(phrase))?.[0] ?? "informational";
}

/** Domyślny etap: wpis buduje świadomość, strona prowadzi do rozważenia oferty. */
export const defaultStage = (kind: AnalysisInput["kind"]): FunnelStage =>
  kind === "post" ? "awareness" : "consideration";

function classifyLinks(
  outline: ContentOutline,
  siteHosts: readonly string[],
): { internal: string[]; external: string[] } {
  const own = new Set(siteHosts.map((h) => h.toLowerCase().replace(/^www\./, "")));
  const internal = new Set<string>();
  const external = new Set<string>();
  const add = (href: string) => {
    const url = href.trim();
    if (/^(?:#|mailto:|tel:|javascript:|data:)/i.test(url)) return;
    const absolute = /^(?:https?:)?\/\//i.test(url);
    if (!absolute) {
      internal.add(url.split("#")[0] || "/");
      return;
    }
    try {
      const host = new URL(url.startsWith("//") ? `https:${url}` : url).hostname
        .toLowerCase()
        .replace(/^www\./, "");
      if (own.has(host)) internal.add(url.split("#")[0]);
      else external.add(url);
    } catch {
      // Zepsuty adres nie jest ani źródłem, ani linkiem wewnętrznym.
    }
  };
  for (const link of outline.links) add(link.href);
  for (const note of outline.footnotes) {
    for (const m of note.matchAll(/https?:\/\/[^\s"'<>)\]]+/gi)) add(m[0]);
  }
  return { internal: [...internal], external: [...external] };
}

export function buildContext(input: AnalysisInput): AnalysisContext {
  const { lang } = input;
  const outline = extractOutline(input, lang);
  const headings = headingsOf(outline);
  const prose = proseOf(outline);
  const targets = input.targets ?? {};
  const title = (input.title ?? "").trim();
  const bodyH1 = headings.find((h) => h.level === 1 && h.text)?.text ?? "";
  const links = classifyLinks(outline, input.siteHosts ?? []);
  return {
    input,
    lang,
    stage: targets.stage ?? defaultStage(input.kind),
    intent: targets.intent ?? inferIntent(targets.keyphrase),
    outline,
    hasBody: hasContent(outline),
    sections: sections(outline),
    headings,
    subheadings: headings
      .filter((h) => (h.level === 2 || h.level === 3) && h.text)
      .map((h) => h.text),
    // Wpis ma H1 z tytułu; strona kreatora - własny, a gdy go nie ma, także z tytułu.
    h1: input.kind === "page" ? bodyH1 || title : title,
    serpTitle: (input.serpTitle ?? title).trim(),
    serpDescription: (input.serpDescription ?? "").trim(),
    prose,
    sentences: prose.flatMap((p) => sentences(p, lang)),
    words: outline.nodes.reduce((sum, n) => sum + countWords(nodeText(n)), 0),
    proseWords: prose.reduce((sum, p) => sum + countWords(p), 0),
    keyphrase: buildMatcher(lang, [targets.keyphrase]),
    topic: buildMatcher(lang, [targets.keyphrase, ...(targets.synonyms ?? [])]),
    internalLinks: links.internal,
    externalLinks: links.external,
    now: input.now ?? new Date(),
  };
}

export function snippet(text: string, max = 90): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 3 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export const snippets = (list: readonly string[]): string[] =>
  [...new Set(list.map((s) => snippet(s)).filter(Boolean))].slice(0, SNIPPETS_MAX);

type Details<I extends CheckId> = Omit<
  AnalysisCheck,
  "id" | "group" | "weight" | "evidence" | "status" | "reason"
> & { reason?: ReasonOf<I> };

/** Jedyny konstruktor wyniku: grupa, waga i siła dowodu zawsze z rejestru. */
export function result<I extends CheckId>(
  id: I,
  status: CheckStatus,
  details: Details<I> = {},
): AnalysisCheck {
  const { group, weight, evidence } = CHECKS[id];
  return { id, group, weight, evidence, status, ...details };
}

export const notApplicable = (id: CheckId): AnalysisCheck => result(id, "na");

export const percent = (part: number, whole: number): number =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
