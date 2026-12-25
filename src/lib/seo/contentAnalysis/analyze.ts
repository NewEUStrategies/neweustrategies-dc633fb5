// Orkiestracja: kontekst → reguły → wynik. Jedyne wejście dla interfejsu.
import { answerChecks } from "./answerChecks";
import { citationChecks } from "./citationChecks";
import { buildContext } from "./context";
import { CRITICAL_SCORE_CAP, STAGE_WEIGHTS } from "./norms";
import { readabilityChecks, readabilityValue } from "./readabilityChecks";
import { seoChecks } from "./seoChecks";
import { trustChecks } from "./trustChecks";
import {
  CHECK_GROUPS,
  type AnalysisCheck,
  type AnalysisInput,
  type CheckGroup,
  type CheckStatus,
  type ContentAnalysis,
  type FunnelStage,
  type GroupScore,
} from "./types";

const POINTS: Record<Exclude<CheckStatus, "na">, number> = { ok: 1, warn: 0.5, todo: 0 };

export function scoreGroup(group: CheckGroup, checks: readonly AnalysisCheck[]): GroupScore {
  const counts = { ok: 0, warn: 0, todo: 0 };
  let earned = 0;
  let possible = 0;
  for (const check of checks) {
    if (check.group !== group || check.status === "na") continue;
    counts[check.status]++;
    earned += POINTS[check.status] * check.weight;
    possible += check.weight;
  }
  return { group, score: possible > 0 ? Math.round((earned / possible) * 100) : null, ...counts };
}

/** Średnia grup ważona etapem lejka; grupa bez pomiaru nie obniża ani nie podnosi wyniku. */
export function overallScore(
  groups: readonly GroupScore[],
  stage: FunnelStage,
  hasCritical: boolean,
): number | null {
  let earned = 0;
  let possible = 0;
  for (const { group, score } of groups) {
    if (score === null) continue;
    earned += score * STAGE_WEIGHTS[stage][group];
    possible += STAGE_WEIGHTS[stage][group];
  }
  if (possible === 0) return null;
  const score = Math.round(earned / possible);
  return hasCritical ? Math.min(score, CRITICAL_SCORE_CAP) : score;
}

export function analyzeContent(input: AnalysisInput): ContentAnalysis {
  const ctx = buildContext(input);
  const checks = [
    ...seoChecks(ctx),
    ...answerChecks(ctx),
    ...citationChecks(ctx),
    ...readabilityChecks(ctx),
    ...trustChecks(ctx),
  ];
  const groups = CHECK_GROUPS.map((group) => scoreGroup(group, checks));
  const hasCritical = checks.some((c) => c.critical);
  return {
    lang: ctx.lang,
    stage: ctx.stage,
    // Bez treści same pola techniczne dałyby wysoki wynik pustej stronie.
    score: ctx.hasBody ? overallScore(groups, ctx.stage, hasCritical) : null,
    groups,
    checks,
    facts: {
      words: ctx.words,
      sentences: ctx.sentences.length,
      paragraphs: ctx.prose.length,
      headings: ctx.headings.length,
      images: ctx.outline.nodes.filter((n) => n.kind === "image").length,
      internalLinks: ctx.internalLinks.length,
      externalLinks: ctx.externalLinks.length,
      readability: readabilityValue(ctx),
    },
  };
}

const STATUS_ORDER: Record<CheckStatus, number> = { todo: 0, warn: 1, ok: 2, na: 3 };

/**
 * Kolejka pracy: co poprawić najpierw. Najpierw naruszenia krytyczne, potem
 * strata punktów (waga reguły × waga grupy na danym etapie).
 */
export function prioritize(analysis: ContentAnalysis, limit = 5): AnalysisCheck[] {
  const weights = STAGE_WEIGHTS[analysis.stage];
  const loss = (c: AnalysisCheck) =>
    c.status === "todo" || c.status === "warn"
      ? (1 - POINTS[c.status]) * c.weight * weights[c.group]
      : 0;
  return analysis.checks
    .filter((c) => c.status === "todo" || c.status === "warn")
    .sort(
      (a, b) =>
        Number(b.critical ?? false) - Number(a.critical ?? false) ||
        loss(b) - loss(a) ||
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
    )
    .slice(0, limit);
}
