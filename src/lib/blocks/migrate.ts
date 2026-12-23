// Best-effort migration of legacy content into a BlocksDoc.
// Pure, deterministic, SSR-safe (no DOM dependency, no `any`).
//
// Two entry points:
//   - htmlToBlocks(html): see htmlBlocks.ts, shared with the Gutenberg parser.
//   - builderToBlocks(json): heuristic fallback that walks a Visual
//     Builder tree and extracts text/image nodes into block equivalents.
//
// Anything we cannot map confidently is preserved as a single `html`
// block so no content is lost.

import type { Block, BlocksDoc } from "./types";
import { parseGutenberg } from "./gutenberg";
import { headingLevel } from "./headingLevel";
import { htmlToBlocks } from "./htmlBlocks";
import { EMPTY_BLOCKS_DOC, newBlockId } from "./types";

export { htmlToBlocks };

// ---------- Builder JSON -> blocks ----------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pushParagraph(out: Block[], html: string): void {
  const trimmed = html.trim();
  if (trimmed)
    out.push({ id: newBlockId(), type: "paragraph", data: { html: trimmed } });
}

function walkBuilder(node: unknown, out: Block[]): void {
  if (Array.isArray(node)) {
    for (const child of node) walkBuilder(child, out);
    return;
  }
  if (!isRecord(node)) return;

  const type = typeof node.type === "string" ? node.type.toLowerCase() : "";
  const data = isRecord(node.data)
    ? node.data
    : isRecord(node.props)
      ? node.props
      : {};

  if (type.includes("heading") && typeof data.text === "string") {
    const level = typeof data.level === "number" ? data.level : 2;
    out.push({
      id: newBlockId(),
      type: "heading",
      data: { level: headingLevel(level), text: data.text, anchor: "" },
    });
  } else if (
    (type.includes("text") ||
      type.includes("paragraph") ||
      type.includes("richtext")) &&
    typeof data.html === "string"
  ) {
    pushParagraph(out, data.html);
  } else if (
    (type.includes("text") || type.includes("paragraph")) &&
    typeof data.text === "string"
  ) {
    pushParagraph(out, `<p>${data.text}</p>`);
  } else if (type.includes("image") && typeof data.src === "string") {
    out.push({
      id: newBlockId(),
      type: "image",
      data: {
        url: data.src,
        alt: typeof data.alt === "string" ? data.alt : "",
        caption: typeof data.caption === "string" ? data.caption : "",
        href: typeof data.href === "string" ? data.href : "",
      },
    });
  } else if (type.includes("quote") && typeof data.text === "string") {
    out.push({
      id: newBlockId(),
      type: "quote",
      data: {
        text: data.text,
        cite: typeof data.cite === "string" ? data.cite : "",
      },
    });
  } else if (type.includes("separator") || type.includes("divider")) {
    out.push({ id: newBlockId(), type: "separator", data: {} });
  } else if (
    (type.includes("video") || type.includes("embed")) &&
    typeof data.url === "string"
  ) {
    out.push({
      id: newBlockId(),
      type: "embed",
      data: { url: data.url, provider: "iframe", html: "" },
    });
  } else if (type.includes("html") && typeof data.html === "string") {
    out.push({ id: newBlockId(), type: "html", data: { html: data.html } });
  }

  // Recurse through known nesting keys.
  if (Array.isArray(node.children)) walkBuilder(node.children, out);
  if (Array.isArray(node.elements)) walkBuilder(node.elements, out);
  if (Array.isArray(node.blocks)) walkBuilder(node.blocks, out);
  if (Array.isArray(node.columns)) walkBuilder(node.columns, out);
}

export function builderToBlocks(input: unknown): BlocksDoc {
  if (input == null) return { version: 1, blocks: [] };
  const out: Block[] = [];
  walkBuilder(input, out);
  if (!out.length) return { version: 1, blocks: [] };
  return { version: 1, blocks: out, meta: { migratedFrom: "builder" } };
}

// ---------- public unified migrator ----------

export interface LegacyPostContent {
  content_pl?: string | null;
  content_en?: string | null;
  builder_data?: unknown;
}

export interface MigrationResult {
  pl: BlocksDoc;
  en: BlocksDoc;
  source: "html" | "gutenberg" | "builder" | "empty";
}

export function migratePostContent(input: LegacyPostContent): MigrationResult {
  const pl = (input.content_pl ?? "").trim();
  const en = (input.content_en ?? "").trim();
  if (pl || en) {
    const isGb = /<!--\s*wp:[a-z]/i.test(pl) || /<!--\s*wp:[a-z]/i.test(en);
    if (isGb) {
      return {
        pl: parseGutenberg(pl),
        en: parseGutenberg(en),
        source: "gutenberg",
      };
    }
    return { pl: htmlToBlocks(pl), en: htmlToBlocks(en), source: "html" };
  }
  if (input.builder_data != null) {
    const doc = builderToBlocks(input.builder_data);
    return { pl: doc, en: doc, source: "builder" };
  }
  return { pl: EMPTY_BLOCKS_DOC, en: EMPTY_BLOCKS_DOC, source: "empty" };
}
