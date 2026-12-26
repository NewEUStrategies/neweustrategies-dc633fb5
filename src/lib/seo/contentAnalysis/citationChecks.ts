// Reguły GEO: czy fragment tekstu nadaje się do zacytowania jako źródło -
// konkretne dane, wskazane źródła, nazwane podmioty, podpisany autor.
import { fold, words as wordList } from "./language";
import { clamp, notApplicable, result, snippets, type AnalysisContext } from "./context";
import { startsWithDanglingReference } from "./lexicon";
import { NORMS } from "./norms";
import type { AnalysisCheck, AnalysisLang } from "./types";

/** Na stronie decyzyjnej każdy link i wywód odciąga od działania, więc brak nie jest błędem. */
const evidenceOptional = ({ stage }: AnalysisContext): boolean =>
  stage === "decision" || stage === "retention";

const MEASURED =
  /\d[\d\s.,]*\s?(?:%|‰|proc\.|procent|pkt|punkt\p{L}*|tys\.|mln|mld|bln|zł|pln|euro?|usd|gbp|€|\$|£|km|gw|mw|gwh|twh|ton|million|billion|trillion|thousand|percent|per cent|percentage)/iu;
const PLAIN_NUMBER = /(?<![\p{L}\d.,])\d{1,3}(?:[\s.,]?\d{3})*(?:[.,]\d+)?(?![\p{L}\d])/gu;

/** Czy zdanie niesie daną liczbową; sam rok albo numer porządkowy nią nie jest. */
export function hasStatistic(sentence: string): boolean {
  if (MEASURED.test(sentence)) return true;
  return [...sentence.matchAll(PLAIN_NUMBER)].some((m) => {
    const digits = m[0].replace(/[\s.,]/g, "");
    if (/^(?:19|20)\d{2}$/.test(digits)) return false;
    return digits.length >= 2 || /[.,]\d/.test(m[0]);
  });
}

function statistics(ctx: AnalysisContext): AnalysisCheck {
  const id = "statistics";
  if (ctx.words < NORMS.minWordsForLanguage) return notApplicable(id);
  const units = [
    ...ctx.sentences,
    ...ctx.outline.nodes.flatMap((n) =>
      n.kind === "list" ? n.items : n.kind === "table" ? n.cells : [],
    ),
  ];
  // Wykres lub tablica wskaźników to wiele danych pokazanych jednym blokiem.
  const value = units.filter(hasStatistic).length + ctx.outline.dataViews * 3;
  const min = Math.max(1, Math.round((ctx.words / 1000) * NORMS.statisticsPer1000));
  const base = { value, norm: { min, unit: "count" as const } };
  if (value >= min) return result(id, "ok", base);
  if (value === 0 && evidenceOptional(ctx)) return notApplicable(id);
  return result(id, value === 0 ? "todo" : "warn", base);
}

const SOCIAL_HOSTS =
  /^(?:www\.)?(?:facebook|instagram|tiktok|x|twitter|linkedin|youtube|pinterest|threads)\.(?:com|net)$/i;

const hostOf = (url: string): string => {
  try {
    return new URL(url.startsWith("//") ? `https:${url}` : url).hostname.toLowerCase();
  } catch {
    return "";
  }
};

function sources(ctx: AnalysisContext): AnalysisCheck {
  const id = "sources";
  if (ctx.words < NORMS.minWordsForLanguage) return notApplicable(id);
  const cited = ctx.externalLinks.filter((url) => !SOCIAL_HOSTS.test(hostOf(url)));
  // Przypis bez adresu (książka, ustawa) też jest źródłem; z adresem - liczymy raz, przez link.
  const printed = ctx.outline.footnotes.filter((note) => !/https?:\/\//i.test(note)).length;
  const value = cited.length + printed;
  const min = clamp(Math.ceil(ctx.words / NORMS.wordsPerSource), 1, NORMS.sourcesRequiredMax);
  const base = { value, norm: { min, unit: "count" as const } };
  if (value >= min) return result(id, "ok", base);
  if (value === 0 && evidenceOptional(ctx)) return notApplicable(id);
  return result(id, value === 0 ? "todo" : "warn", base);
}

/** Wypowiedź w cudzysłowie o długości zdania, nie pojedyncze słowo w cudzysłowie. */
const INLINE_QUOTE = /[„“"«]([^„“”"«»]{40,600})[”"»“]/gu;

function quotes(ctx: AnalysisContext): AnalysisCheck {
  const id = "quotes";
  if (ctx.words < NORMS.wordsNeedingHeadings) return notApplicable(id);
  const blocks = ctx.outline.nodes.filter((n) => n.kind === "quote");
  const inline = ctx.prose.reduce((sum, p) => sum + [...p.matchAll(INLINE_QUOTE)].length, 0);
  const value = blocks.length + inline;
  if (value === 0) {
    return evidenceOptional(ctx)
      ? notApplicable(id)
      : result(id, "warn", { reason: "none", value });
  }
  const anonymous = blocks.filter(
    (n) => n.kind === "quote" && !n.cite && !/[–—-]\s*\p{Lu}/u.test(n.text),
  );
  if (blocks.length > 0 && anonymous.length === blocks.length && inline === 0) {
    return result(id, "warn", {
      reason: "anonymous",
      value,
      snippets: snippets(anonymous.map((n) => (n.kind === "quote" ? n.text : ""))),
    });
  }
  return result(id, "ok", { value });
}

const CAPITALIZED_NOT_NAMES: Record<AnalysisLang, ReadonlySet<string>> = {
  pl: new Set<string>(),
  en: new Set(
    (
      "i monday tuesday wednesday thursday friday saturday sunday january february march april may june " +
      "july august september october november december"
    ).split(" "),
  ),
};

/**
 * Nazwy własne bez modelu językowego: ciągi słów wielką literą poza początkiem
 * zdania oraz akronimy. Zaniża (nazwa tylko na początku zdania przepada), ale
 * nie zmyśla - dla progu „czy w ogóle nazwano podmioty" to właściwy kierunek.
 */
export function namedEntities(
  sentences: readonly string[],
  lang: AnalysisLang,
  brand?: string | null,
): string[] {
  const ignored = new Set(wordList(brand ?? "").map(fold));
  const found = new Map<string, string>();
  for (const sentence of sentences) {
    const tokens = wordList(sentence);
    let run: string[] = [];
    const flush = (startsSentence: boolean) => {
      const name = run.join(" ");
      const single = run.length === 1;
      const acronym = single && /^\p{Lu}{2,6}$/u.test(name);
      if (run.length > 0 && (acronym || !startsSentence || run.length > 1)) {
        const key = run.map(fold).join(" ");
        if (!run.every((w) => ignored.has(fold(w)))) found.set(key, name);
      }
      run = [];
    };
    let runStart = 0;
    tokens.forEach((token, i) => {
      const isName =
        /^\p{Lu}/u.test(token) && !CAPITALIZED_NOT_NAMES[lang].has(token.toLowerCase());
      if (isName) {
        if (run.length === 0) runStart = i;
        run.push(token);
      } else {
        flush(runStart === 0);
      }
    });
    flush(runStart === 0);
  }
  return [...found.values()];
}

function entities(ctx: AnalysisContext): AnalysisCheck {
  if (ctx.words < NORMS.minWordsForLanguage) return notApplicable("entities");
  const names = namedEntities(ctx.sentences, ctx.lang, ctx.input.brand);
  const value = names.length;
  const base = { value, norm: { min: NORMS.entitiesMin, unit: "count" as const } };
  if (value >= NORMS.entitiesMin) {
    return result("entities", "ok", { ...base, snippets: snippets(names) });
  }
  return result("entities", value === 0 ? "todo" : "warn", { ...base, snippets: snippets(names) });
}

function selfContained(ctx: AnalysisContext): AnalysisCheck {
  const openings = ctx.sections.flatMap(({ heading, nodes }) => {
    if (!heading || heading.level < 2 || heading.level > 3) return [];
    const first = nodes.find((n) => n.kind === "paragraph");
    return first?.kind === "paragraph" ? [first.text] : [];
  });
  if (openings.length === 0) return notApplicable("selfContained");
  const dangling = openings.filter((text) => startsWithDanglingReference(text, ctx.lang));
  const base = { value: dangling.length, total: openings.length };
  return dangling.length === 0
    ? result("selfContained", "ok", base)
    : result("selfContained", "warn", { ...base, snippets: snippets(dangling) });
}

function authorship({ input }: AnalysisContext): AnalysisCheck {
  if (input.authorCount === undefined) return notApplicable("authorship");
  return result("authorship", input.authorCount > 0 ? "ok" : "todo", { value: input.authorCount });
}

const MONTH_MS = 30.44 * 24 * 60 * 60 * 1000;

function freshness({ input, now, hasBody }: AnalysisContext): AnalysisCheck {
  const dates = [input.publishedAt, input.updatedAt]
    .map((d) => (d ? Date.parse(d) : Number.NaN))
    .filter(Number.isFinite);
  // Szkic nie ma jeszcze wieku - `updated_at` samego szkicu nic nie mówi czytelnikowi.
  if (!hasBody || !input.publishedAt || dates.length === 0) return notApplicable("freshness");
  const value = Math.max(0, Math.floor((now.getTime() - Math.max(...dates)) / MONTH_MS));
  const norm = { max: NORMS.freshnessWarnMonths, unit: "months" as const };
  if (value < NORMS.freshnessWarnMonths) return result("freshness", "ok", { value, norm });
  return result("freshness", value >= NORMS.freshnessTodoMonths ? "todo" : "warn", { value, norm });
}

export const citationChecks = (ctx: AnalysisContext): AnalysisCheck[] => [
  statistics(ctx),
  sources(ctx),
  quotes(ctx),
  entities(ctx),
  selfContained(ctx),
  authorship(ctx),
  freshness(ctx),
];
