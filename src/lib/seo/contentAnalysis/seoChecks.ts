// Reguły SEO: czy wyszukiwarka i człowiek w wynikach rozpoznają temat strony.
import { analyzeHeadingList } from "@/lib/seo/headingValidation";
import { serpDescriptionMetric, serpTitleMetric } from "@/lib/seo/serp";
import { clamp, notApplicable, result, snippets, type AnalysisContext } from "./context";
import {
  contentWords,
  coverage,
  firstPosition,
  matches,
  occurrences,
  overlap,
  type KeyphraseMatcher,
} from "./keyphrase";
import { isGenericAnchor } from "./lexicon";
import { NORMS } from "./norms";
import { CHECK_REASONS, type AnalysisCheck } from "./types";

function indexable({ input }: AnalysisContext): AnalysisCheck {
  return input.noindex
    ? result("indexable", "todo", { critical: true })
    : result("indexable", "ok");
}

/* ── Fraza kluczowa ──────────────────────────────────────────────────────── */

function keyphraseSet({ input, keyphrase }: AnalysisContext): AnalysisCheck {
  if (!keyphrase) return result("keyphraseSet", "todo");
  return result("keyphraseSet", "ok", { snippets: [input.targets?.keyphrase?.trim() ?? ""] });
}

function keyphraseLength({ keyphrase }: AnalysisContext): AnalysisCheck {
  if (!keyphrase) return notApplicable("keyphraseLength");
  const value = keyphrase.variants[0].length;
  const norm = { max: NORMS.keyphraseWordsMax, unit: "words" as const };
  if (value <= NORMS.keyphraseWordsMax) return result("keyphraseLength", "ok", { value, norm });
  const status = value > NORMS.keyphraseWordsHard ? "todo" : "warn";
  return result("keyphraseLength", status, { value, norm });
}

function keyphraseUnique({ input, keyphrase }: AnalysisContext): AnalysisCheck {
  const used = input.targets?.keyphraseUsedBy;
  if (!keyphrase || !used) return notApplicable("keyphraseUnique");
  if (used.length === 0) return result("keyphraseUnique", "ok");
  return result("keyphraseUnique", used.length > 1 ? "todo" : "warn", {
    value: used.length,
    snippets: snippets(used),
  });
}

/** Wspólna ocena „fraza w polu": komplet słów / część / brak. */
function presence(
  id: "keyphraseInTitle" | "keyphraseInH1" | "keyphraseInDescription",
  matcher: KeyphraseMatcher | null,
  text: string,
): AnalysisCheck {
  if (!matcher) return notApplicable(id);
  if (!text) return notApplicable(id);
  const value = Math.round(coverage(matcher, text) * 100);
  if (value === 100) return result(id, "ok", { value });
  return value >= 50
    ? result(id, "warn", { value, reason: "partial" })
    : result(id, "todo", { value, reason: "missing" });
}

function keyphraseInTitle(ctx: AnalysisContext): AnalysisCheck {
  const check = presence("keyphraseInTitle", ctx.keyphrase, ctx.serpTitle);
  if (check.status !== "ok" || !ctx.keyphrase) return check;
  // Tytuł bywa przycinany od końca, więc fraza z drugiej połowy może zniknąć.
  const position = firstPosition(ctx.keyphrase, ctx.serpTitle);
  const total = contentWords(ctx.serpTitle, ctx.lang).length;
  return position > Math.max(2, total / 2) ? { ...check, status: "warn", reason: "late" } : check;
}

function keyphraseInSlug({ input, keyphrase, lang }: AnalysisContext): AnalysisCheck {
  const slug = (input.slug ?? "").trim();
  if (!keyphrase || !slug || input.isHomepage) return notApplicable("keyphraseInSlug");
  const share = coverage({ variants: [keyphrase.variants[0]], lang }, slug.replace(/[-_/]+/g, " "));
  const needed = keyphrase.variants[0].length > 2 ? 0.5 : 1;
  if (share >= needed) return result("keyphraseInSlug", "ok", { value: Math.round(share * 100) });
  // Zmiana adresu opublikowanej treści kosztuje przekierowanie i czas, więc
  // instrukcja dla szkicu i dla wpisu na żywo jest inna.
  return result("keyphraseInSlug", "warn", {
    value: Math.round(share * 100),
    reason: input.publishedAt ? "missingPublished" : "missing",
  });
}

function keyphraseInIntro(ctx: AnalysisContext): AnalysisCheck {
  const intro = ctx.prose[0] ?? "";
  if (!ctx.topic || !intro) return notApplicable("keyphraseInIntro");
  if (matches(ctx.topic, intro)) return result("keyphraseInIntro", "ok");
  const partial = coverage(ctx.topic, intro) >= 0.5;
  return result("keyphraseInIntro", partial ? "warn" : "todo", {
    reason: partial ? "partial" : "missing",
    snippets: snippets([intro]),
  });
}

function keyphraseInSubheadings({ topic, subheadings, words }: AnalysisContext): AnalysisCheck {
  const id = "keyphraseInSubheadings";
  if (!topic) return notApplicable(id);
  const total = subheadings.length;
  const norm = {
    min: NORMS.subheadingTopicMin * 100,
    max: NORMS.subheadingTopicMax * 100,
    unit: "percent" as const,
  };
  if (total === 0) {
    return words > NORMS.wordsNeedingHeadings
      ? result(id, "todo", { reason: "noHeadings", norm })
      : notApplicable(id);
  }
  const value = subheadings.filter((h) => coverage(topic, h) >= 0.5).length;
  const share = value / total;
  if (value === 0) return result(id, "todo", { reason: "missing", value, total, norm });
  if (total >= 4 && share > NORMS.subheadingTopicMax) {
    return result(id, "warn", { reason: "many", value, total, norm });
  }
  if (total >= 4 && share < NORMS.subheadingTopicMin) {
    return result(id, "warn", { reason: "few", value, total, norm });
  }
  return result(id, "ok", { value, total, norm });
}

/** Gęstość frazy głównej w % słów prozy i nagłówków. */
export function keyphraseDensity(ctx: AnalysisContext): { count: number; density: number } {
  if (!ctx.keyphrase || ctx.words === 0) return { count: 0, density: 0 };
  const matcher = ctx.keyphrase;
  const texts = [...ctx.sentences, ...ctx.headings.map((h) => h.text), ...listItems(ctx)];
  const count = texts.reduce((sum, s) => sum + occurrences(matcher, s), 0);
  return { count, density: Math.round((count / ctx.words) * 1000) / 10 };
}

const listItems = ({ outline }: AnalysisContext): string[] =>
  outline.nodes.flatMap((n) => (n.kind === "list" ? n.items : n.kind === "quote" ? [n.text] : []));

function keyphraseInBody(ctx: AnalysisContext): AnalysisCheck {
  const id = "keyphraseInBody";
  if (!ctx.keyphrase || ctx.words < NORMS.minWordsForLanguage) return notApplicable(id);
  const { count, density } = keyphraseDensity(ctx);
  const norm = { min: NORMS.densityMin, max: NORMS.densityMax, unit: "percent" as const };
  const base = { value: density, total: count, norm };
  if (count === 0) return result(id, "todo", { ...base, reason: "missing" });
  if (density > NORMS.densityMax) return result(id, "warn", { ...base, reason: "many" });
  // Długa analiza z frazą użytą 3 razy jest w porządku mimo niskiej gęstości.
  if (density < NORMS.densityMin && count < 3) {
    return result(id, "warn", { ...base, reason: "few" });
  }
  return result(id, "ok", base);
}

function keyphraseInConclusion(ctx: AnalysisContext): AnalysisCheck {
  const id = "keyphraseInConclusion";
  if (!ctx.topic || ctx.words < NORMS.wordsNeedingHeadings || ctx.prose.length < 3) {
    return notApplicable(id);
  }
  const { topic } = ctx;
  const ending = ctx.prose.slice(-2).join(" ");
  return coverage(topic, ending) >= 0.5
    ? result(id, "ok")
    : result(id, "warn", { snippets: snippets([ctx.prose[ctx.prose.length - 1]]) });
}

function synonyms(ctx: AnalysisContext): AnalysisCheck {
  const id = "synonyms";
  if (!ctx.keyphrase || ctx.words < NORMS.minWordsForLanguage) return notApplicable(id);
  const list = (ctx.input.targets?.synonyms ?? []).map((s) => s.trim()).filter(Boolean);
  if (list.length === 0) return result(id, "warn", { reason: "unset", value: 0 });
  const texts = [...ctx.sentences, ...ctx.headings.map((h) => h.text), ...listItems(ctx)];
  const missing = list.filter((phrase) => {
    const matcher = { variants: [contentWords(phrase, ctx.lang)], lang: ctx.lang };
    return !texts.some((t) => matches(matcher, t));
  });
  const value = list.length - missing.length;
  const needed = Math.min(NORMS.synonymsMin, list.length);
  const base = { value, total: list.length, norm: { min: needed, unit: "count" as const } };
  if (value >= needed) return result(id, "ok", base);
  return result(id, "warn", { ...base, reason: "unused", snippets: snippets(missing) });
}

/* ── Wynik w wyszukiwarce ────────────────────────────────────────────────── */

function titleWidth({ serpTitle }: AnalysisContext): AnalysisCheck {
  const metric = serpTitleMetric(serpTitle);
  const norm = { min: NORMS.titlePxMin, max: NORMS.titlePxMax, unit: "px" as const };
  if (metric.grade === "good") return result("titleWidth", "ok", { value: metric.px, norm });
  return result("titleWidth", metric.grade === "empty" ? "todo" : "warn", {
    value: metric.px,
    norm,
    reason: metric.grade,
  });
}

function descriptionWidth({ serpDescription }: AnalysisContext): AnalysisCheck {
  const metric = serpDescriptionMetric(serpDescription);
  const norm = { min: NORMS.descriptionPxMin, max: NORMS.descriptionPxMax, unit: "px" as const };
  if (metric.grade === "good") return result("descriptionWidth", "ok", { value: metric.px, norm });
  return result("descriptionWidth", metric.grade === "empty" ? "todo" : "warn", {
    value: metric.px,
    norm,
    reason: metric.grade,
  });
}

function titleMatchesH1({ h1, serpTitle, lang }: AnalysisContext): AnalysisCheck {
  if (!h1 || !serpTitle) return notApplicable("titleMatchesH1");
  const share = Math.max(overlap(h1, serpTitle, lang), overlap(serpTitle, h1, lang));
  const base = {
    value: Math.round(share * 100),
    norm: { min: NORMS.titleH1OverlapMin * 100, unit: "percent" as const },
  };
  return share >= NORMS.titleH1OverlapMin
    ? result("titleMatchesH1", "ok", base)
    : result("titleMatchesH1", "warn", { ...base, snippets: snippets([serpTitle, h1]) });
}

/** Rok w tytule poradnika lub rankingu; rok wydarzenia („wybory 2024") jest poprawny. */
const EVERGREEN_TITLE =
  /(?:przewodnik|poradnik|ranking|najleps\p{L}*|trendy|zestawienie|cennik|guide|best|top|trends|pricing|checklist)/iu;

function titleYear({ serpTitle, h1, now }: AnalysisContext): AnalysisCheck {
  const title = `${serpTitle} ${h1}`;
  const years = [...title.matchAll(/(?<!\d)(20\d{2})(?!\d)/g)].map((m) => Number(m[1]));
  if (years.length === 0 || !EVERGREEN_TITLE.test(title)) return notApplicable("titleYear");
  const value = Math.max(...years);
  return value >= now.getUTCFullYear()
    ? result("titleYear", "ok", { value })
    : result("titleYear", "warn", { value });
}

function slugQuality({ input }: AnalysisContext): AnalysisCheck {
  const id = "slugQuality";
  if (input.isHomepage) return notApplicable(id);
  const slug = (input.slug ?? "").trim();
  const norm = { max: NORMS.slugCharsMax, unit: "chars" as const };
  if (!slug) return result(id, "todo", { reason: "empty" });
  const parts = slug.split(/[-/]+/).filter(Boolean);
  const base = { value: slug.length, total: parts.length, norm };
  if (/[^a-z0-9\-/]/.test(slug)) return result(id, "warn", { ...base, reason: "chars" });
  if (slug.length > NORMS.slugCharsMax || parts.length > NORMS.slugWordsMax) {
    return result(id, "warn", { ...base, reason: "long" });
  }
  // `post-123`, `strona-2` - adres nic nie mówi o treści.
  if (
    parts.every((p) =>
      /^(?:\d+|post|wpis|page|strona|artykul|article|nowy|new|kopia|copy)$/.test(p),
    )
  ) {
    return result(id, "warn", { ...base, reason: "meaningless" });
  }
  return result(id, "ok", base);
}

/* ── Struktura ───────────────────────────────────────────────────────────── */

function singleH1({ input, headings, h1 }: AnalysisContext): AnalysisCheck {
  const bodyH1 = headings.filter((h) => h.level === 1);
  const layoutH1 = input.kind === "post" ? 1 : 0;
  const value = bodyH1.length + layoutH1;
  if (!h1) return result("singleH1", "todo", { reason: "missing" });
  if (value > 1) {
    return result("singleH1", "warn", {
      value,
      reason: "many",
      snippets: snippets(bodyH1.map((h) => h.text)),
    });
  }
  return result("singleH1", "ok", { value: 1 });
}

/** Problemy z walidatora nagłówków, które dotyczą hierarchii (H1 ma własną regułę). */
const HIERARCHY_REASONS = CHECK_REASONS.headingHierarchy.filter((r) => r !== "noHeadings");

function headingHierarchy({ input, lang, headings, words }: AnalysisContext): AnalysisCheck {
  const id = "headingHierarchy";
  if (headings.length === 0) {
    return words > NORMS.wordsNeedingHeadings
      ? result(id, "todo", { reason: "noHeadings", value: words })
      : notApplicable(id);
  }
  const { issues } = analyzeHeadingList(lang, headings, {
    rendersTitleAsH1: input.kind === "post",
  });
  const issue = issues.find((i) => HIERARCHY_REASONS.some((reason) => reason === i.kind));
  const reason = HIERARCHY_REASONS.find((r) => r === issue?.kind);
  if (!issue || !reason) return result(id, "ok", { value: headings.length });
  return result(id, "warn", {
    reason,
    value: issue.to,
    total: issue.from,
    snippets: issue.snippet ? [issue.snippet] : undefined,
  });
}

/* ── Obrazy i linki ──────────────────────────────────────────────────────── */

const MEANINGLESS_ALT =
  /^(?:image|img|photo|picture|zdjęcie|obraz|obrazek|grafika|dsc|screenshot|zrzut ekranu)[\s_\-\d]*$|\.(?:jpe?g|png|webp|gif|avif|svg)$/i;

function imageAlt({ input, outline, topic, words }: AnalysisContext): AnalysisCheck {
  const id = "imageAlt";
  const alts = outline.nodes.flatMap((n) => (n.kind === "image" ? [n.alt] : []));
  const total = alts.length;
  if (total === 0) {
    // Google zaleca obrazy przy tekście; na stronie kreatora obrazem bywa tło sekcji.
    return input.kind === "post" && words > NORMS.wordsNeedingHeadings && outline.dataViews === 0
      ? result(id, "warn", { reason: "noImages" })
      : notApplicable(id);
  }
  const missing = alts.filter((a) => !a).length;
  if (missing > 0) {
    const status = missing === total ? "todo" : "warn";
    return result(id, status, { reason: "missing", value: missing, total });
  }
  const weak = alts.filter((a) => MEANINGLESS_ALT.test(a));
  if (weak.length > 0) {
    return result(id, "warn", {
      reason: "meaningless",
      value: weak.length,
      total,
      snippets: snippets(weak),
    });
  }
  const long = alts.filter((a) => a.length > NORMS.altCharsMax);
  if (long.length > 0) {
    return result(id, "warn", {
      reason: "long",
      value: long.length,
      total,
      snippets: snippets(long),
    });
  }
  const onTopic = topic ? alts.filter((a) => matches(topic, a)).length : 0;
  if (total >= 3 && onTopic / total > NORMS.subheadingTopicMax) {
    return result(id, "warn", { reason: "stuffed", value: onTopic, total });
  }
  return result(id, "ok", { value: total, total });
}

function internalLinks(ctx: AnalysisContext): AnalysisCheck {
  const id = "internalLinks";
  if (!ctx.hasBody) return notApplicable(id);
  const value = ctx.internalLinks.length;
  const min = clamp(
    Math.ceil(ctx.words / NORMS.wordsPerInternalLink),
    1,
    NORMS.internalLinksRequiredMax,
  );
  const base = { value, norm: { min, unit: "count" as const } };
  if (value >= min || ctx.outline.dynamicLinks > 0) return result(id, "ok", base);
  return result(id, value === 0 ? "todo" : "warn", base);
}

function anchorText({ outline, lang }: AnalysisContext): AnalysisCheck {
  const total = outline.links.length;
  if (total === 0) return notApplicable("anchorText");
  const generic = outline.links.filter((l) => isGenericAnchor(l.text, lang));
  if (generic.length === 0) return result("anchorText", "ok", { value: 0, total });
  return result("anchorText", "warn", {
    value: generic.length,
    total,
    snippets: snippets(generic.map((l) => `${l.text} → ${l.href}`)),
  });
}

export function seoChecks(ctx: AnalysisContext): AnalysisCheck[] {
  return [
    indexable(ctx),
    keyphraseSet(ctx),
    keyphraseLength(ctx),
    keyphraseUnique(ctx),
    keyphraseInTitle(ctx),
    presence("keyphraseInH1", ctx.keyphrase, ctx.h1),
    keyphraseInSlug(ctx),
    presence("keyphraseInDescription", ctx.topic, ctx.serpDescription),
    keyphraseInIntro(ctx),
    keyphraseInSubheadings(ctx),
    keyphraseInBody(ctx),
    keyphraseInConclusion(ctx),
    synonyms(ctx),
    titleWidth(ctx),
    titleMatchesH1(ctx),
    titleYear(ctx),
    descriptionWidth(ctx),
    slugQuality(ctx),
    singleH1(ctx),
    headingHierarchy(ctx),
    imageAlt(ctx),
    internalLinks(ctx),
    anchorText(ctx),
  ];
}
