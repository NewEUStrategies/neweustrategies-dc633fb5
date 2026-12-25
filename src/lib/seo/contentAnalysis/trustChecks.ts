// Reguły wiarygodności: spam, przynęty na kliknięcia i tekst-wypełniacz.
// Dwie z nich (upychanie słów, tekst ukryty) opisują wprost zakazane praktyki
// Google, więc ich naruszenie ogranicza wynik całej treści.
import { notApplicable, result, snippets, type AnalysisContext } from "./context";
import { contentWords, occurrences } from "./keyphrase";
import { clickbaitHits, genericHits, spamHits, type PhraseHit } from "./lexicon";
import { CTA_REQUIRED, NORMS } from "./norms";
import { keyphraseDensity } from "./seoChecks";
import type { AnalysisCheck } from "./types";

/** Udział jednego słowa znaczącego, od którego tekst brzmi jak lista fraz (w %). */
const WORD_SHARE_MAX = 6;

/** Najczęstsze słowo znaczące prozy i jego udział w %. */
function dominantWord(ctx: AnalysisContext): { word: string; share: number } {
  const counts = new Map<string, number>();
  let total = 0;
  for (const word of ctx.prose.flatMap((p) => contentWords(p, ctx.lang))) {
    if (word.length < 4) continue;
    total++;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  let best = { word: "", share: 0 };
  for (const [word, count] of counts) {
    const share = Math.round((count / total) * 1000) / 10;
    if (share > best.share) best = { word, share };
  }
  return best;
}

function keywordStuffing(ctx: AnalysisContext): AnalysisCheck {
  const id = "keywordStuffing";
  if (ctx.keyphrase) {
    const matcher = ctx.keyphrase;
    const repeated = [ctx.serpTitle, ctx.serpDescription].find((t) => occurrences(matcher, t) >= 3);
    if (repeated) {
      return result(id, "todo", {
        reason: "field",
        critical: true,
        snippets: snippets([repeated]),
      });
    }
  }
  if (ctx.words < NORMS.minWordsForLanguage) return notApplicable(id);
  const { density } = keyphraseDensity(ctx);
  const norm = { max: NORMS.densityMax, unit: "percent" as const };
  if (density > NORMS.densityCritical) {
    return result(id, "todo", { reason: "density", value: density, norm, critical: true });
  }
  if (density > NORMS.densityMax)
    return result(id, "warn", { reason: "density", value: density, norm });
  const { word, share } = dominantWord(ctx);
  if (ctx.proseWords >= 200 && share > WORD_SHARE_MAX) {
    return result(id, "warn", {
      reason: "word",
      value: share,
      norm: { max: WORD_SHARE_MAX, unit: "percent" },
      snippets: [word],
    });
  }
  return result(id, "ok", { value: density, norm });
}

function hiddenText({ outline, hasBody }: AnalysisContext): AnalysisCheck {
  if (!hasBody) return notApplicable("hiddenText");
  const suspicious = outline.hiddenText.filter((t) => t.split(" ").length >= 4);
  if (suspicious.length === 0) return result("hiddenText", "ok");
  return result("hiddenText", "todo", {
    value: suspicious.length,
    critical: true,
    snippets: snippets(suspicious),
  });
}

const headline = (ctx: AnalysisContext): string[] =>
  [...new Set([ctx.serpTitle, ctx.h1, ctx.serpDescription])].filter(Boolean);

const bodyTexts = (ctx: AnalysisContext): string[] => [
  ...ctx.headings.map((h) => h.text),
  ...ctx.sentences,
  ...ctx.outline.nodes.flatMap((n) =>
    n.kind === "label" ? [n.text] : n.kind === "list" ? n.items : [],
  ),
];

const phrasesOf = (hits: readonly PhraseHit[]): string[] => snippets(hits.map((h) => h.phrase));

function clickbait(ctx: AnalysisContext): AnalysisCheck {
  const inHeadline = clickbaitHits(headline(ctx), ctx.lang);
  if (inHeadline.length > 0) {
    return result("clickbait", "todo", {
      reason: "headline",
      value: inHeadline.length,
      snippets: phrasesOf(inHeadline),
    });
  }
  const inBody = clickbaitHits(bodyTexts(ctx), ctx.lang);
  if (inBody.length === 0) return result("clickbait", "ok", { value: 0 });
  return result("clickbait", "warn", {
    reason: "body",
    value: inBody.length,
    snippets: phrasesOf(inBody),
  });
}

/** Trafienia na 1000 słów; krótki tekst liczymy jak 250 słów, żeby jedno słowo nie dawało alarmu. */
const per1000 = (count: number, words: number): number =>
  Math.round((count / Math.max(words, 250)) * 10_000) / 10;

function spamPhrases(ctx: AnalysisContext): AnalysisCheck {
  const inHeadline = spamHits(headline(ctx), ctx.lang);
  const inBody = spamHits(bodyTexts(ctx), ctx.lang).filter(
    // „Zamów teraz" na stronie zakupu to zwykłe wezwanie, nie presja.
    (hit) => !(ctx.stage === "decision" && hit.category === "pressure"),
  );
  const all = [...inHeadline, ...inBody];
  const value = per1000(all.length, ctx.words);
  const norm = { max: NORMS.spamPer1000Max, unit: "count" as const };
  if (all.length === 0) return result("spamPhrases", "ok", { value: 0, norm });
  const base = {
    value,
    total: all.length,
    norm,
    snippets: phrasesOf(all),
    reason: all[0].category,
  };
  if (value > NORMS.spamPer1000Hard) return result("spamPhrases", "todo", base);
  if (inHeadline.length > 0 || value > NORMS.spamPer1000Max) {
    return result("spamPhrases", "warn", base);
  }
  return result("spamPhrases", "ok", base);
}

function genericPhrases(ctx: AnalysisContext): AnalysisCheck {
  if (!ctx.hasBody) return notApplicable("genericPhrases");
  const hits = genericHits(bodyTexts(ctx), ctx.lang);
  const value = per1000(hits.length, ctx.words);
  const base = {
    value,
    total: hits.length,
    norm: { max: NORMS.genericPer1000Max, unit: "count" as const },
    snippets: phrasesOf(hits),
  };
  if (value <= NORMS.genericPer1000Max) return result("genericPhrases", "ok", base);
  return result("genericPhrases", value > NORMS.genericPer1000Hard ? "todo" : "warn", base);
}

/** Dwa kolejne słowa wielkimi literami (akronim jest jeden) albo „!!", „?!". */
const SHOUTING = /(?:\p{Lu}{3,}[\s,]+){1,}\p{Lu}{3,}|[!?]*![!?]+|!{2,}/gu;

function shouting(ctx: AnalysisContext): AnalysisCheck {
  const texts = [...headline(ctx), ...ctx.headings.map((h) => h.text), ...ctx.sentences];
  const found = texts.flatMap((t) =>
    [...t.matchAll(SHOUTING)].map((m) => ({ hit: m[0], text: t })),
  );
  if (found.length === 0) return result("shouting", "ok", { value: 0 });
  return result("shouting", "warn", {
    value: found.length,
    snippets: snippets(found.map((f) => (/^[!?]+$/.test(f.hit) ? f.text : f.hit))),
  });
}

/** Tyle różnych wezwań na stronie decyzyjnej zaczyna ze sobą konkurować. */
const DECISION_CTA_MAX = 3;

function callToAction(ctx: AnalysisContext): AnalysisCheck {
  const id = "callToAction";
  if (!ctx.hasBody) return notApplicable(id);
  const targets = new Set(ctx.outline.links.filter((l) => l.cta).map((l) => l.href));
  const value = targets.size + ctx.outline.actions;
  if (value === 0) {
    const required = CTA_REQUIRED.has(ctx.stage);
    return result(id, required ? "todo" : "warn", {
      reason: required ? "required" : "soft",
      value,
    });
  }
  if (ctx.stage === "decision" && value > DECISION_CTA_MAX) {
    return result(id, "warn", {
      reason: "many",
      value,
      norm: { max: DECISION_CTA_MAX, unit: "count" },
    });
  }
  return result(id, "ok", { value });
}

export const trustChecks = (ctx: AnalysisContext): AnalysisCheck[] => [
  keywordStuffing(ctx),
  hiddenText(ctx),
  clickbait(ctx),
  spamPhrases(ctx),
  genericPhrases(ctx),
  shouting(ctx),
  callToAction(ctx),
];
