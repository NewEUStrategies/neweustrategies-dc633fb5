// Single source of truth for *which* render strategy owns a piece of content.
//
// The public site historically chose between three renderers with inline checks
// duplicated across routes (the post/page resolver, the homepage, …). Centralizing
// the decision here removes that duplication: the Elementor-style **builder** is
// the canonical page-composition engine; the **blocks** engine renders rich
// article bodies (and is also embeddable inside the builder via the `rich-text`
// widget); legacy/empty content falls back to sanitized **html**. These remain
// three distinct strategies behind one façade (ContentRenderer) - the
// "convergence" is the single dispatch point + shared cross-cutting infra
// (sanitization, footnotes, render-error isolation), not one literal engine.
import type { BuilderDocument } from "@/lib/builder/types";
import type { BlocksDoc } from "@/lib/blocks/types";

export type ContentEngine = "blocks" | "builder" | "html";

export interface ContentEngineInput {
  /** The content's stored editor kind: "builder" | "blocks" | "richtext" | "markdown" | … */
  editor?: string | null;
  builderDoc?: BuilderDocument | null;
  blocksDoc?: BlocksDoc | null;
}

/**
 * Decide the rendering engine for a piece of content:
 *  - an explicit `blocks` editor with at least one block → "blocks"
 *  - an explicit `builder` editor with at least one section → "builder"
 *  - everything else (richtext / markdown / legacy / empty) → "html"
 *
 * Hybrid model: posts default to the Gutenberg-style `blocks` editor (wrapped in
 * a post layout by PostLayoutRenderer); `builder` stays available as an option;
 * pages use `builder`.
 */
export function resolveContentEngine(input: ContentEngineInput): ContentEngine {
  const { editor, builderDoc, blocksDoc } = input;
  if (editor === "blocks" && (blocksDoc?.blocks?.length ?? 0) > 0) return "blocks";
  if (editor === "builder" && (builderDoc?.sections?.length ?? 0) > 0) return "builder";
  return "html";
}

export interface StoredContent {
  editor: string | null | undefined;
  html: { pl: string | null; en: string | null };
  blocks?: { pl?: BlocksDoc | null; en?: BlocksDoc | null } | null;
  builder?: BuilderDocument | null;
}

export interface ActiveContent {
  html: string | null;
  blocks: BlocksDoc | null;
  builder: BuilderDocument | null;
}

/**
 * Treść, którą czytelnik zobaczy w danym języku. Po zmianie edytora wiersz trzyma
 * dalej dokumenty pozostałych - ocena musi czytać ten sam, co strona publiczna.
 */
export function activeContent(stored: StoredContent, lang: "pl" | "en"): ActiveContent {
  const blocks = stored.blocks?.[lang] ?? null;
  const builder = stored.builder ?? null;
  const engine = resolveContentEngine({
    editor: stored.editor,
    builderDoc: builder,
    blocksDoc: blocks,
  });
  return {
    html: engine === "html" ? stored.html[lang] : null,
    blocks: engine === "blocks" ? blocks : null,
    builder: engine === "builder" ? builder : null,
  };
}
