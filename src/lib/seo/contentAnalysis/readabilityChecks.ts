// Reguły czytelności: ile wysiłku kosztuje przeczytanie i przeskanowanie tekstu.
import { countWords } from "@/lib/seo/zeroClick";
import { notApplicable, percent, result, snippets, type AnalysisContext } from "./context";
import {
  fleschEn,
  fogPl,
  longestSameOpening,
  passiveSentences,
  transitionSentences,
  words,
} from "./language";
import { NORMS, READABILITY_NORMS } from "./norms";
import { nodeText } from "./outline";
import type { AnalysisCheck, CheckId } from "./types";

const tooShort = (ctx: AnalysisContext): boolean =>
  ctx.proseWords < NORMS.minWordsForLanguage || ctx.sentences.length < 5;

/** Wskaźnik dla języka: FOG-PL (niżej = łatwiej) albo Flesch (wyżej = łatwiej). */
export function readabilityValue(ctx: AnalysisContext): number | null {
  if (tooShort(ctx)) return null;
  return ctx.lang === "pl" ? fogPl(ctx.sentences) : fleschEn(ctx.sentences);
}

function readabilityIndex(ctx: AnalysisContext): AnalysisCheck {
  const value = readabilityValue(ctx);
  if (value === null) return notApplicable("readabilityIndex");
  const { fogMax, fogHard, fleschMin, fleschHard } = READABILITY_NORMS[ctx.stage];
  if (ctx.lang === "pl") {
    const status = value <= fogMax ? "ok" : value <= fogHard ? "warn" : "todo";
    return result("readabilityIndex", status, {
      value,
      reason: "fog",
      norm: { max: fogMax, unit: "index" },
    });
  }
  const status = value >= fleschMin ? "ok" : value >= fleschHard ? "warn" : "todo";
  return result("readabilityIndex", status, {
    value,
    reason: "flesch",
    norm: { min: fleschMin, unit: "index" },
  });
}

/** Wspólny kształt reguł „udział zdań nie większy niż". */
function shareAtMost(
  id: CheckId,
  ctx: AnalysisContext,
  found: readonly string[],
  max: number,
  hard: number,
): AnalysisCheck {
  const value = percent(found.length, ctx.sentences.length);
  const base = { value, total: found.length, norm: { max, unit: "percent" as const } };
  if (value <= max) return result(id, "ok", base);
  return result(id, value > hard ? "todo" : "warn", { ...base, snippets: snippets(found) });
}

function sentenceLength(ctx: AnalysisContext): AnalysisCheck {
  if (tooShort(ctx)) return notApplicable("sentenceLength");
  const long = ctx.sentences
    .map((text) => ({ text, length: words(text).length }))
    .filter((s) => s.length > NORMS.longSentenceWords)
    .sort((a, b) => b.length - a.length)
    .map((s) => s.text);
  return shareAtMost(
    "sentenceLength",
    ctx,
    long,
    NORMS.longSentencesMax[ctx.lang],
    NORMS.longSentencesHard[ctx.lang],
  );
}

function paragraphLength(ctx: AnalysisContext): AnalysisCheck {
  if (ctx.prose.length === 0) return notApplicable("paragraphLength");
  const long = ctx.prose
    .map((text) => ({ text, length: countWords(text) }))
    .filter((p) => p.length > NORMS.paragraphWordsMax)
    .sort((a, b) => b.length - a.length);
  const norm = { max: NORMS.paragraphWordsMax, unit: "words" as const };
  if (long.length === 0) {
    const value = Math.max(...ctx.prose.map((p) => countWords(p)));
    return result("paragraphLength", "ok", { value, norm });
  }
  return result("paragraphLength", long[0].length > NORMS.paragraphWordsHard ? "todo" : "warn", {
    value: long[0].length,
    total: long.length,
    norm,
    snippets: snippets(long.map((p) => p.text)),
  });
}

function sectionLength(ctx: AnalysisContext): AnalysisCheck {
  const id = "sectionLength";
  if (ctx.words <= NORMS.wordsNeedingHeadings) return notApplicable(id);
  const measured = ctx.sections
    .map(({ heading, nodes }) => ({
      name: heading?.text ?? "",
      length: nodes.reduce((sum, n) => sum + countWords(nodeText(n)), 0),
    }))
    .sort((a, b) => b.length - a.length);
  const value = measured[0].length;
  const norm = { max: NORMS.sectionWordsMax, unit: "words" as const };
  if (value <= NORMS.sectionWordsMax) return result(id, "ok", { value, norm });
  const long = measured.filter((s) => s.length > NORMS.sectionWordsMax);
  return result(id, value > NORMS.sectionWordsHard ? "todo" : "warn", {
    value,
    total: long.length,
    norm,
    snippets: snippets(long.map((s) => s.name)),
  });
}

function passiveVoice(ctx: AnalysisContext): AnalysisCheck {
  if (tooShort(ctx)) return notApplicable("passiveVoice");
  const found = passiveSentences(ctx.sentences, ctx.lang);
  return shareAtMost("passiveVoice", ctx, found, NORMS.passiveMax, NORMS.passiveHard);
}

function transitions(ctx: AnalysisContext): AnalysisCheck {
  if (tooShort(ctx)) return notApplicable("transitions");
  const found = transitionSentences(ctx.sentences, ctx.lang);
  const value = percent(found.length, ctx.sentences.length);
  // Najsłabiej udokumentowana reguła grupy - nigdy nie schodzi poniżej „do poprawy".
  return result("transitions", value >= NORMS.transitionsMin ? "ok" : "warn", {
    value,
    norm: { min: NORMS.transitionsMin, unit: "percent" },
  });
}

function sentenceOpenings(ctx: AnalysisContext): AnalysisCheck {
  if (tooShort(ctx)) return notApplicable("sentenceOpenings");
  const { run, opening } = longestSameOpening(ctx.sentences);
  const base = { value: run, norm: { max: NORMS.sameOpeningMax, unit: "count" as const } };
  return run <= NORMS.sameOpeningMax
    ? result("sentenceOpenings", "ok", base)
    : result("sentenceOpenings", "warn", { ...base, snippets: [opening] });
}

export const readabilityChecks = (ctx: AnalysisContext): AnalysisCheck[] => [
  readabilityIndex(ctx),
  sentenceLength(ctx),
  paragraphLength(ctx),
  sectionLength(ctx),
  passiveVoice(ctx),
  transitions(ctx),
  sentenceOpenings(ctx),
];
