// Reguły AEO: czy na pytanie czytelnika jest gotowa, wyodrębniona odpowiedź.
// Google nie wymaga pisania „pod AI" ani dzielenia tekstu na kawałki - te
// reguły sprawdzają zasadę odwróconej piramidy, która pomaga człowiekowi i
// przy okazji daje systemom fragment nadający się do zacytowania.
import { countWords, isQuestionHeading, startsWithFiller } from "@/lib/seo/zeroClick";
import { notApplicable, result, snippets, type AnalysisContext } from "./context";
import { overlap } from "./keyphrase";
import { NORMS } from "./norms";
import type { OutlineNode } from "./outline";
import type { AnalysisCheck, FunnelStage, SearchIntent } from "./types";

/** Zestawienia etapu i zamiaru, które się wykluczają - treść trafi do złej osoby. */
const CONFLICTS: ReadonlyArray<readonly [FunnelStage, SearchIntent]> = [
  ["decision", "informational"],
  ["awareness", "transactional"],
];

const COMPARISON =
  /(?:porówn\p{L}*|kontra|różnic\p{L}*|\bvs\b|versus|compar\p{L}*|differences?|alternatyw\p{L}*|alternatives?)/iu;

const hasKind = (ctx: AnalysisContext, ...kinds: OutlineNode["kind"][]): boolean =>
  ctx.outline.nodes.some((n) => kinds.includes(n.kind));

/** Czy forma treści odpowiada temu, czego szuka osoba z danym zamiarem. */
function formFits(ctx: AnalysisContext, intent: SearchIntent): boolean | null {
  switch (intent) {
    case "informational":
      return (
        ctx.prose[0] !== undefined &&
        !startsWithFiller(ctx.prose[0]) &&
        (hasKind(ctx, "list", "table", "faq") || ctx.subheadings.length > 0)
      );
    case "commercial":
      return hasKind(ctx, "table") || ctx.subheadings.some((h) => COMPARISON.test(h));
    case "transactional":
      return ctx.outline.actions > 0 || ctx.outline.links.some((l) => l.cta);
    case "navigational": {
      const brand = ctx.input.brand?.trim();
      return brand ? overlap(brand, `${ctx.serpTitle} ${ctx.h1}`, ctx.lang) === 1 : null;
    }
  }
}

function intentMatch(ctx: AnalysisContext): AnalysisCheck {
  const { intent, stage } = ctx;
  if (!intent) return notApplicable("intentMatch");
  if (CONFLICTS.some(([s, i]) => s === stage && i === intent)) {
    return result("intentMatch", "warn", { reason: "stage" });
  }
  if (!ctx.hasBody) return notApplicable("intentMatch");
  const fits = formFits(ctx, intent);
  if (fits === null) return notApplicable("intentMatch");
  return fits
    ? result("intentMatch", "ok", { reason: intent })
    : result("intentMatch", "todo", { reason: intent });
}

function lead({ input, prose, hasBody }: AnalysisContext): AnalysisCheck {
  if (!hasBody) return notApplicable("lead");
  const text = prose[0] ?? "";
  const value = countWords(text);
  const min = input.kind === "post" ? NORMS.leadWordsMin : NORMS.leadWordsMinPage;
  const norm = { min, max: NORMS.leadWordsMax, unit: "words" as const };
  if (value === 0) return result("lead", "todo", { reason: "missing", value, norm });
  const at = { value, norm, snippets: snippets([text]) };
  if (startsWithFiller(text)) return result("lead", "todo", { ...at, reason: "filler" });
  if (value < min) return result("lead", "warn", { ...at, reason: "short" });
  if (value > NORMS.leadWordsMax) return result("lead", "warn", { ...at, reason: "long" });
  return result("lead", "ok", { value, norm });
}

/** Strona ofertowa nazywa zakres usługi; śródtytuły-pytania są tam zbędne. */
const wantsQuestions = ({ stage, intent }: AnalysisContext): boolean =>
  stage !== "decision" && intent !== "transactional" && intent !== "navigational";

function questionHeadings(ctx: AnalysisContext): AnalysisCheck {
  const id = "questionHeadings";
  const total = ctx.subheadings.length;
  if (!wantsQuestions(ctx) || total < 2) return notApplicable(id);
  const value = ctx.subheadings.filter((h) => isQuestionHeading(h)).length;
  const base = {
    value,
    total,
    norm: { min: NORMS.questionHeadingsMin * 100, unit: "percent" as const },
  };
  if (value / total >= NORMS.questionHeadingsMin) return result(id, "ok", base);
  return result(id, value > 0 || ctx.input.kind === "page" ? "warn" : "todo", base);
}

function directAnswers(ctx: AnalysisContext): AnalysisCheck {
  const failing: string[] = [];
  let total = 0;
  for (const { heading, nodes } of ctx.sections) {
    if (!heading || heading.level > 3 || !isQuestionHeading(heading.text)) continue;
    const first = nodes.find((n) => n.kind === "paragraph" || n.kind === "list");
    // Pytanie, pod którym od razu stoi kolejny śródtytuł, jest tytułem działu.
    if (!first && nodes.length === 0) continue;
    total++;
    const text = first?.kind === "paragraph" ? first.text : (first?.items[0] ?? "");
    const tooLong = first?.kind === "paragraph" && countWords(text) > NORMS.answerWordsMax;
    const evasive = !text || text.endsWith("?") || startsWithFiller(text);
    if (tooLong || evasive) failing.push(heading.text);
  }
  for (const node of ctx.outline.nodes) {
    if (node.kind !== "faq") continue;
    total++;
    if (countWords(node.answer) > NORMS.answerWordsMax) failing.push(node.question);
  }
  if (total === 0) return notApplicable("directAnswers");
  const value = total - failing.length;
  const base = { value, total, norm: { max: NORMS.answerWordsMax, unit: "words" as const } };
  if (failing.length === 0) return result("directAnswers", "ok", base);
  return result("directAnswers", value / total >= 0.5 ? "warn" : "todo", {
    ...base,
    snippets: snippets(failing),
  });
}

function structuredFormats(ctx: AnalysisContext): AnalysisCheck {
  if (ctx.words <= NORMS.wordsNeedingHeadings) return notApplicable("structuredFormats");
  const value = ctx.outline.nodes.filter(
    (n) => n.kind === "list" || n.kind === "table" || n.kind === "faq",
  ).length;
  return result("structuredFormats", value > 0 ? "ok" : "todo", { value });
}

function takeaways({ input }: AnalysisContext): AnalysisCheck {
  if (input.kind !== "post" || !input.takeaways) return notApplicable("takeaways");
  const value = input.takeaways.filter((t) => t.trim()).length;
  const norm = { min: NORMS.takeawaysMin, max: NORMS.takeawaysMax, unit: "count" as const };
  if (value === 0) return result("takeaways", "todo", { reason: "missing", value, norm });
  if (value < norm.min) return result("takeaways", "warn", { reason: "few", value, norm });
  if (value > norm.max) return result("takeaways", "warn", { reason: "many", value, norm });
  return result("takeaways", "ok", { value, norm });
}

export const answerChecks = (ctx: AnalysisContext): AnalysisCheck[] => [
  intentMatch(ctx),
  lead(ctx),
  questionHeadings(ctx),
  directAnswers(ctx),
  structuredFormats(ctx),
  takeaways(ctx),
];
