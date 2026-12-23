// WordPress Gutenberg + Foxiz compatibility layer.
//
// - parseGutenberg(html): parses Gutenberg serialized HTML (with
//   `<!-- wp:xxx {json} -->` delimiters) into our BlocksDoc.
// - blocksToGutenberg(doc): serializes our BlocksDoc back to
//   Gutenberg-compatible HTML so posts stay portable (export / re-import
//   in WordPress, Foxiz, or any block.json consumer).
// - stripFoxizShortcodes(html): unwraps the most common Foxiz shortcodes
//   ([su_box], [foxiz_*], [ruby_toc], ...) so the regular HTML pipeline
//   can pick them up as paragraphs / lists / embeds.
//
// Pure, deterministic, no DOM. HTML inside and between the `wp:` comments goes
// through htmlBlocks.ts, so pasted, imported and classic content map alike.

import type { Block, BlocksDoc, BlockStyle, BlockType, Json } from "./types";
import { parseEmbedUrl } from "./embed";
import { headingLevel } from "./headingLevel";
import {
  buttonBlocks,
  detailsBlocks,
  fileBlocks,
  fragmentToBlocks,
  galleryBlocks,
  htmlToBlocks,
  listBlocks,
  makeBlock,
  preBlocks,
  quoteBlocks,
  spacerBlock,
} from "./htmlBlocks";
import {
  attribute,
  descendants,
  findTag,
  hasClass,
  innerHtml,
  outerHtml,
  parseHtml,
  plainLines,
  plainText,
  stripComments,
  type HtmlElement,
  type HtmlTree,
} from "./htmlTree";
import { looksLikeInlineHtml } from "./inlineHtml";
import { containerLists, readChildBlocks } from "./nested";
import { isBlocksDoc } from "./schema";
import { displayText } from "@/lib/content-model/displayText";
import { toJson } from "@/lib/content-model/json";
import {
  normalizeShortcodeQuotes,
  shortcodeAttr,
  shortcodeEmbedUrl,
  type Shortcode,
} from "@/lib/content/shortcodes";

// ---------- shared ----------

function safeJson(input: string): Record<string, Json> {
  try {
    const parsed: unknown = JSON.parse(input);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, Json>;
    }
  } catch {
    // ignore
  }
  return {};
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripTags(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- Foxiz / Shortcodes Ultimate ----------

// Helper for attribute extraction inside a single shortcode tag body. WordPress
// zapisuje cudzysłowy atrybutów jako `”“″` albo encje - wspólny parser
// (`lib/content/shortcodes`) normalizuje je tak samo jak ścieżka renderu.
function scAttr(body: string, name: string): string {
  return shortcodeAttr(body, name);
}

/**
 * `[infogram id="…"]` -> `<iframe>`, który `htmlToBlocks` / `tokenToBlocks`
 * zamieniają w blok `embed` (sanitizer usuwa surowy `<iframe>` z akapitu).
 * Tylko shortcode SAMODZIELNY (cały akapit, linia albo blok `wp:shortcode`):
 * w środku zdania `<iframe>` zostałby wycięty i zostawił dziurę w tekście.
 * Adres powstaje wyłącznie z walidowanego `id` i listy dostawców
 * `parseEmbedUrl`; niepoprawny `id` zostawia shortcode bez zmian (render go
 * ukrywa).
 */
function infogramIframe(m: RegExpMatchArray): string {
  const attrs: Record<string, string> = { id: scAttr(m[3], "id") };
  const sc: Shortcode = { name: "infogram", attrs, content: "" };
  const url = shortcodeEmbedUrl(sc);
  return url ? `${m[1]}<iframe src="${esc(url)}"></iframe>` : m[0];
}

// Foxiz and Shortcodes Ultimate ship dozens of shortcodes; we normalise the
// most common ones to inline HTML so the regular HTML -> blocks pipeline can
// absorb them. Unknown shortcodes are left untouched (lossless).
const SHORTCODE_RULES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  // [su_quote cite="x"]text[/su_quote] -> blockquote
  [
    /\[su_quote(?:\s+cite="([^"]*)")?\]([\s\S]*?)\[\/su_quote\]/gi,
    (m) => `<blockquote><p>${m[2]}</p>${m[1] ? `<cite>${esc(m[1])}</cite>` : ""}</blockquote>`,
  ],
  // [su_note] / [su_box] / [su_spoiler title="x"] -> callout-like wrapper
  [
    /\[su_(?:note|box)[^\]]*\]([\s\S]*?)\[\/su_(?:note|box)\]/gi,
    (m) => `<div class="callout">${m[1]}</div>`,
  ],
  [
    /\[su_spoiler(?:\s+title="([^"]*)")?[^\]]*\]([\s\S]*?)\[\/su_spoiler\]/gi,
    (m) => `<details class="callout"><summary>${esc(m[1] || "Details")}</summary>${m[2]}</details>`,
  ],
  // [su_heading]Title[/su_heading] -> h2
  [/\[su_heading[^\]]*\]([\s\S]*?)\[\/su_heading\]/gi, (m) => `<h2>${esc(stripTags(m[1]))}</h2>`],
  // [su_divider] -> hr
  [/\[su_divider[^\]]*\]/gi, () => "<hr>"],
  // [su_button url="x" target="blank"]Label[/su_button]
  [
    /\[su_button\s+([^\]]*)\]([\s\S]*?)\[\/su_button\]/gi,
    (m) => {
      const href = scAttr(m[1], "url") || scAttr(m[1], "href") || "#";
      return `<p><a class="wp-block-button__link" href="${esc(href)}">${esc(stripTags(m[2]))}</a></p>`;
    },
  ],
  // [su_youtube|vimeo|video|audio url="x"] -> iframe-style embed
  [
    /\[su_(?:youtube|vimeo|video|audio)\s+([^\]]*)\](?:\s*\[\/su_(?:youtube|vimeo|video|audio)\])?/gi,
    (m) => {
      const url = scAttr(m[1], "url") || scAttr(m[1], "src");
      return url ? `<iframe src="${esc(url)}"></iframe>` : "";
    },
  ],
  // [su_list]<ul>...</ul>[/su_list] -> unwrap
  [/\[su_list[^\]]*\]([\s\S]*?)\[\/su_list\]/gi, (m) => m[1]],
  // [su_highlight]text[/su_highlight] -> <mark>
  [/\[su_highlight[^\]]*\]([\s\S]*?)\[\/su_highlight\]/gi, (m) => `<mark>${m[1]}</mark>`],
  // [su_table]...[/su_table] -> keep table-ish html
  [
    /\[su_table[^\]]*\]([\s\S]*?)\[\/su_table\]/gi,
    (m) => `<div class="wp-block-table">${m[1]}</div>`,
  ],
  // [caption ...]<img>caption[/caption] -> figure
  [
    /\[caption[^\]]*\]([\s\S]*?)\[\/caption\]/gi,
    (m) => {
      const img = m[1].match(/<img[^>]+>/i)?.[0] ?? "";
      const cap = stripTags(m[1].replace(/<img[^>]+>/i, ""));
      return `<figure>${img}${cap ? `<figcaption>${esc(cap)}</figcaption>` : ""}</figure>`;
    },
  ],
  // [embed]url[/embed] / [video src=""] / [audio src=""]
  [
    /\[embed[^\]]*\]([\s\S]*?)\[\/embed\]/gi,
    (m) => `<iframe src="${esc(stripTags(m[1]))}"></iframe>`,
  ],
  [
    /\[(?:video|audio)\s+([^\]]*)\](?:\s*\[\/(?:video|audio)\])?/gi,
    (m) => {
      const src = scAttr(m[1], "src") || scAttr(m[1], "url");
      return src ? `<iframe src="${esc(src)}"></iframe>` : "";
    },
  ],
  // Foxiz-specific: [ruby_button], [ruby_alert], [ruby_review] -> callout fallback
  [
    /\[ruby_button\s+([^\]]*)\](?:([\s\S]*?)\[\/ruby_button\])?/gi,
    (m) => {
      const href = scAttr(m[1], "url") || scAttr(m[1], "href") || "#";
      const label = stripTags(m[2] ?? scAttr(m[1], "label"));
      return `<p><a class="wp-block-button__link" href="${esc(href)}">${esc(label)}</a></p>`;
    },
  ],
  [
    /\[ruby_(?:alert|review|box|cta)[^\]]*\]([\s\S]*?)\[\/ruby_(?:alert|review|box|cta)\]/gi,
    (m) => `<div class="callout">${m[1]}</div>`,
  ],
  // [foxiz_ads], [foxiz_subscribe], etc. -> drop standalone widget shortcodes
  [/\[foxiz_[^\]]+\](?:[\s\S]*?\[\/foxiz_[^\]]+\])?/gi, () => ""],
  // [ruby_toc] / [toc] / [su_table_of_contents] -> marker; renderer can decide
  [/\[(?:ruby_)?toc[^\]]*\]/gi, () => "<!-- toc -->"],
  [/\[su_table_of_contents[^\]]*\]/gi, () => "<!-- toc -->"],
  // [gallery ids="1,2,3"] -> drop (image refs unresolvable on import)
  [/\[gallery[^\]]*\]/gi, () => ""],
  // [infogram id="…" prefix="…" format="interactive"] -> embed e.infogram.com
  [
    /(^|<p(?:\s[^>]*)?>|-->|\n)((?:\s|&nbsp;|\u00a0)*)\[infogram\s+([^\]]*)\](?:\s*\[\/infogram\])?(?=(?:\s|&nbsp;|\u00a0|<br\s*\/?>)*(?:<\/p>|<!--|\n|$))/gi,
    infogramIframe,
  ],
];

export function stripFoxizShortcodes(html: string): string {
  let out = normalizeShortcodeQuotes(html);
  for (const [re, fn] of SHORTCODE_RULES) {
    out = out.replace(re, (...args) => fn(args as unknown as RegExpMatchArray));
  }
  return out;
}

// ---------- Gutenberg parser ----------

interface GbToken {
  name: string; // e.g. "core/paragraph", "core/heading"
  attrs: Record<string, Json>;
  inner: string; // HTML between open / close comments
  source: string; // the whole token, delimiters included
}

const NAME = "[a-z][a-z0-9-]*(?:\\/[a-z][a-z0-9-]*)?";
// Atrybuty nie mogą przekroczyć końca komentarza: uszkodzony JSON jednego bloku
// nie może wciągnąć w siebie następnego.
const DELIMITER = `<!--\\s*(\\/)?wp:(${NAME})(?![a-z0-9-])\\s*(\\{(?:(?!-->)[\\s\\S])*?\\})?\\s*(\\/)?-->`;

const fullName = (name: string): string => (name.includes("/") ? name : `core/${name}`);

/** Domknięcie bloku `name` z liczeniem zagnieżdżeń bloków o tej samej nazwie. */
function findClose(html: string, name: string, from: number): RegExpExecArray | null {
  const re = new RegExp(DELIMITER, "gi");
  re.lastIndex = from;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (fullName(m[2].toLowerCase()) !== name || m[4]) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return m;
  }
  return null;
}

/**
 * Bloki najwyższego poziomu i HTML między nimi, w kolejności dokumentu. Wpis
 * z WordPressa bywa mieszany: treść klasyczna stoi poza komentarzami `wp:`.
 */
function segments(html: string): (GbToken | string)[] {
  const out: (GbToken | string)[] = [];
  const re = new RegExp(DELIMITER, "gi");
  let cursor = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const after = m.index + m[0].length;
    const name = fullName(m[2].toLowerCase());
    const close = m[1] || m[4] ? null : findClose(html, name, after);
    if (m.index > cursor) out.push(html.slice(cursor, m.index));
    cursor = after;
    // Znacznik bez pary nie niesie treści - ta, którą miał otaczać, zostaje.
    if (m[1] || (!m[4] && !close)) continue;
    if (close) {
      cursor = close.index + close[0].length;
      re.lastIndex = cursor;
    }
    out.push({
      name,
      attrs: m[3] ? safeJson(m[3]) : {},
      inner: close ? html.slice(after, close.index).trim() : "",
      source: html.slice(m.index, cursor),
    });
  }
  if (cursor < html.length) out.push(html.slice(cursor));
  return out;
}

const mixedBlocks = (html: string): Block[] =>
  segments(html).flatMap((part) =>
    typeof part === "string" ? fragmentToBlocks(part) : tokenToBlocks(part),
  );

const text = (value: Json | undefined): string => (typeof value === "string" ? value : "");

/** Zawartość bloku kontenera - także kontenera bez bloków w środku. */
const childrenOf = (inner: string): Block[] => {
  if (!inner) return [];
  const blocks = mixedBlocks(inner);
  return blocks.length > 0 ? blocks : htmlToBlocks(inner).blocks;
};

/** Akapit z samym tekstem - jedyne dziecko, które zmieści pole zwykłego tekstu. */
const plainParagraph = (block: Block): boolean =>
  block.type === "paragraph" && !/<(?!br\b)/i.test(text(block.data.html));

/** Osadzenie znanego serwisu albo plik wideo z adresu w atrybutach bloku. */
function backgroundVideo(url: string): Block {
  const known = parseEmbedUrl(url);
  return known && known.provider !== "unknown"
    ? makeBlock("embed", { url, provider: known.provider, html: "" })
    : makeBlock("video", { url, poster: "", caption: "" });
}

/**
 * Okładka ma u nas jeden tytuł. Gdy w środku jest coś więcej, tytułem zostaje
 * pierwszy nagłówek, a reszta trafia pod okładkę.
 */
function coverBlocks(attrs: Record<string, Json>, inner: string): Block[] {
  const tree = parseHtml(inner);
  const background = descendants(tree).find((el) =>
    ["wp-block-cover__image-background", "wp-block-cover__video-background"].some((name) =>
      hasClass(el, name),
    ),
  );
  const url = text(attrs.url) || (background ? (attribute(background, "src") ?? "") : "");
  const content = background
    ? inner.slice(0, background.start) + inner.slice(background.end)
    : inner;
  const children = childrenOf(content).filter(
    (block) => block.type !== "image" || block.data.url !== url,
  );
  if (!url) return children;
  if (text(attrs.backgroundType) === "video") return [backgroundVideo(url), ...children];
  const heading = children.findIndex(
    (block) => block.type === "heading" || (children.length === 1 && plainParagraph(block)),
  );
  const title = heading < 0 ? undefined : children[heading];
  return [
    makeBlock("cover", {
      url,
      title: title ? plainText(text(title.data.text) || text(title.data.html)) : "",
      overlay: typeof attrs.dimRatio === "number" ? attrs.dimRatio : 50,
      minHeight: typeof attrs.minHeight === "number" ? attrs.minHeight : 360,
    }),
    ...children.filter((block) => block !== title),
  ];
}

/** Medium z tekstem obok; treść z formatowaniem nie zmieści się w polu tekstu. */
function mediaTextBlocks(attrs: Record<string, Json>, inner: string): Block[] {
  const tree = parseHtml(inner);
  const media = descendants(tree).find((el) => hasClass(el, "wp-block-media-text__media"));
  if (!media) return childrenOf(inner);
  const first = fragmentToBlocks(outerHtml(tree, media));
  const children = childrenOf(inner.slice(0, media.start) + inner.slice(media.end)).filter(
    (block) => plainText(text(block.data.html)) || block.type !== "paragraph",
  );
  const image = first[0];
  if (first.length !== 1 || image.type !== "image" || !children.every(plainParagraph)) {
    return [...first, ...children];
  }
  return [
    makeBlock("media-text", {
      url: image.data.url,
      text: children.map((block) => plainLines(text(block.data.html))).join("\n\n"),
      mediaPosition: attrs.mediaPosition === "right" ? "right" : "left",
      ...(image.data.alt ? { alt: image.data.alt } : {}),
    }),
  ];
}

function embedBlocks(tok: GbToken): Block[] {
  const tree = parseHtml(tok.inner);
  const url =
    text(tok.attrs.url) ||
    (tok.inner.match(/src="([^"]+)"/i)?.[1] ??
      tok.inner.match(/href="([^"]+)"/i)?.[1] ??
      tok.inner.match(/https?:\/\/[^\s<]+/)?.[0] ??
      "");
  const caption = findTag(tree, "figcaption");
  const captionHtml = caption ? stripComments(innerHtml(tree, caption)).trim() : "";
  const provider =
    text(tok.attrs.providerNameSlug) ||
    tok.name.replace(/^core-embed\//, "").replace(/^core\//, "");
  return [
    ...(url ? [makeBlock("embed", { url, provider, html: "" })] : []),
    ...(plainText(captionHtml) ? [makeBlock("paragraph", { html: captionHtml })] : []),
  ];
}

/** Całe wnętrze bloku jako jeden element. */
const rootElement = ({ html, children }: HtmlTree): HtmlElement => ({
  tag: "div",
  attrs: "",
  start: 0,
  innerStart: 0,
  innerEnd: html.length,
  end: html.length,
  parent: null,
  children,
});

const styleOf = (value: Json | undefined): BlockStyle | undefined =>
  value === "left" || value === "center" || value === "right" ? { align: value } : undefined;

function withStyle(blocks: Block[], style: BlockStyle | undefined): Block[] {
  return style && blocks[0] ? [{ ...blocks[0], style }, ...blocks.slice(1)] : blocks;
}

function tokenToBlocks(tok: GbToken): Block[] {
  if (tok.name.startsWith(OWN_PREFIX)) return ownBlock(tok);
  const patch = readPatch(tok.attrs.nes);
  if (patch?.type && containerLists(patch.type).length > 0) return [ownContainer(tok, patch)];
  const blocks = coreBlocks(tok);
  if (patch) return applyPatch(blocks, patch);
  // Żaden zapisany tekst nie znika tylko dlatego, że blok miał nietypowe wnętrze.
  return blocks.length === 0 && plainText(tok.inner)
    ? [makeBlock("html", { html: stripComments(tok.inner).trim() })]
    : blocks;
}

function coreBlocks(tok: GbToken): Block[] {
  const { attrs, inner, name } = tok;
  const clean = stripComments(inner).trim();
  const tree = parseHtml(clean);
  const first = (...tags: string[]) => findTag(tree, ...tags);

  switch (name) {
    case "core/group":
    case "core/columns":
    case "core/column":
    case "core/list-item":
      return childrenOf(inner);
    case "core/cover":
      return coverBlocks(attrs, inner);
    case "core/media-text":
      return mediaTextBlocks(attrs, inner);
    case "core/details": {
      const el = first("details");
      if (!el) return childrenOf(inner);
      const blocks = detailsBlocks(tree, el);
      return blocks.length > 0 ? blocks : htmlToBlocks(clean).blocks;
    }
    case "core/gallery":
      return first("img") ? galleryBlocks(tree, tree) : fragmentToBlocks(clean);
    case "core/paragraph": {
      const style = styleOf(attrs.align);
      if (readPatch(attrs.nes)?.p) {
        const html = inner.replace(/^<p class="has-text-align-\w+">/, "<p>");
        return [makeBlock("paragraph", { html }, style)];
      }
      const blocks = fragmentToBlocks(clean);
      return blocks.length > 0
        ? withStyle(blocks, style ?? blocks[0].style)
        : [makeBlock("paragraph", { html: "" }, style)];
    }
    case "core/heading": {
      const anchor = text(attrs.anchor);
      const level = headingLevel(attrs.level);
      const [heading, ...rest] = fragmentToBlocks(clean);
      if (heading?.type !== "heading") return heading ? [heading, ...rest] : [];
      const data = { level, text: heading.data.text, anchor: anchor || heading.data.anchor };
      const style = styleOf(attrs.textAlign) ?? styleOf(attrs.align) ?? heading.style;
      return [makeBlock("heading", data, style), ...rest];
    }
    case "core/list": {
      const list = first("ul", "ol");
      if (!list) return fragmentToBlocks(clean);
      const start = typeof attrs.start === "number" ? attrs.start : undefined;
      return listBlocks(tree, attrs.ordered === true ? { ...list, tag: "ol" } : list, start);
    }
    case "core/quote":
    case "core/pullquote": {
      const quote = first("blockquote");
      return quote
        ? quoteBlocks(tree, quote, name === "core/quote" ? "quote" : "pullquote")
        : fragmentToBlocks(clean);
    }
    case "core/verse":
    case "core/preformatted":
    case "core/code":
    case "core/syntaxhighlighter-code":
    case "syntaxhighlighter/code": {
      const type =
        name === "core/verse" ? "verse" : name === "core/preformatted" ? "preformatted" : "code";
      const pre = first("pre");
      return pre ? preBlocks(tree, pre, type, text(attrs.language)) : fragmentToBlocks(clean);
    }
    case "core/image": {
      const [image, ...rest] = first("img") ? fragmentToBlocks(clean) : [];
      const align = styleOf(attrs.align)?.align;
      if (image?.type === "image") {
        return [align ? { ...image, data: { ...image.data, align } } : image, ...rest];
      }
      const url = text(attrs.url);
      if (!url) return fragmentToBlocks(clean);
      const href = attrs.linkDestination ? text(attrs.href) : "";
      return [makeBlock("image", { url, alt: "", caption: "", href })];
    }
    case "core/separator": {
      const variant = /\bis-style-(dots|wide)\b/.exec(`${text(attrs.className)} ${clean}`)?.[1];
      return [makeBlock("separator", { variant: variant ?? "line" })];
    }
    case "core/spacer":
      return [
        spacerBlock(
          typeof attrs.height === "number"
            ? attrs.height
            : text(attrs.height) || (/height\s*:\s*([^;"]+)/i.exec(clean)?.[1] ?? null),
        ),
      ];
    case "core/embed":
      return embedBlocks(tok);
    case "core/buttons":
    case "core/button": {
      const align = styleOf(readRecord(attrs.layout).justifyContent)?.align;
      return buttonBlocks(tree, rootElement(tree), align);
    }
    case "core/file":
      return fileBlocks(tree, rootElement(tree));
    case "core/more":
    case "core/nextpage":
      return [];
    case "core/html":
    case "core/shortcode":
    case "core/freeform":
      if (!inner) return [];
      // Strona wycina ramki z kodu HTML, więc wychodzą z niego jako osadzenia.
      return first("iframe", "object", "embed")
        ? fragmentToBlocks(inner)
        : [makeBlock("html", { html: inner })];
    case "core/table":
      return clean ? [makeBlock("html", { html: clean })] : [];
    case "core/video":
    case "core/audio":
      return fragmentToBlocks(clean);
    default: {
      if (name.startsWith("core-embed/")) return embedBlocks(tok);
      // Blok wtyczki: jego dzieci i osadzenia wracają jako bloki, reszta jako kod.
      if (/<!--\s*wp:/i.test(inner) || first("iframe", "object", "embed")) return childrenOf(inner);
      return [makeBlock("html", { html: clean || tok.source })];
    }
  }
}

export function isGutenbergHtml(html: string | null | undefined): boolean {
  return Boolean(html && /<!--\s*wp:[a-z]/i.test(html));
}

export function parseGutenberg(html: string | null | undefined): BlocksDoc {
  const src = stripFoxizShortcodes((html ?? "").trim());
  if (!src) return { version: 1, blocks: [] };
  // Plain HTML coming from WP Classic editor or Foxiz: reuse our HTML parser.
  if (!new RegExp(DELIMITER, "i").test(src)) return htmlToBlocks(src);
  const blocks = mixedBlocks(src);
  if (!blocks.length) return htmlToBlocks(src);
  return { version: 1, blocks, meta: { migratedFrom: "gutenberg" } };
}

// ---------- Bezstratny zapis ----------
//
// Markup WordPressa nie unosi wszystkich naszych pól (wariant cytatu, ukrycie,
// odstępy). To, czego nie da się z niego odczytać, jedzie w atrybucie `nes`
// komentarza bloku; WordPress pomija atrybuty, których nie zna. Typy bez
// odpowiednika w WordPressie zapisuje komentarz `wp:nes/<typ>` z całymi danymi.

const OWN_PREFIX = "nes/";

interface Patch {
  /** Typ bloku, gdy markup WordPressa czyta się jako inny. */
  type?: BlockType;
  /** Pola, których markup nie niesie albo niesie inaczej. */
  set?: Record<string, Json>;
  /** Pola, które dokłada odczyt markupu, a blok ich nie miał. */
  drop?: string[];
  style?: BlockStyle;
  /** Akapit zapisany razem ze swoim znacznikiem `<p>`. */
  p?: true;
}

const isRecord = (value: Json | undefined): value is Record<string, Json> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const readRecord = (value: Json | undefined): Record<string, Json> =>
  isRecord(value) ? value : {};

/** Typ i ustawienia z cudzego komentarza muszą przejść schemat dokumentu. */
function validBlock(type: Json | undefined, style?: Json): Block | undefined {
  const doc: unknown = {
    version: 1,
    blocks: [{ id: "x", type, data: {}, ...(style === undefined ? {} : { style }) }],
  };
  return isBlocksDoc(doc) ? doc.blocks[0] : undefined;
}
const readBlockType = (value: Json | undefined): BlockType | undefined => validBlock(value)?.type;
const readBlockStyle = (value: Json | undefined): BlockStyle | undefined =>
  value === undefined ? undefined : validBlock("paragraph", value)?.style;

function readPatch(value: Json | undefined): Patch | null {
  if (!isRecord(value)) return null;
  return {
    type: readBlockType(value.type),
    set: readRecord(value.set),
    drop: Array.isArray(value.drop) ? value.drop.map(String) : [],
    style: readBlockStyle(value.style),
    p: value.p === true ? true : undefined,
  };
}

function patched(block: Block, patch: Patch): Block {
  const data = { ...block.data, ...patch.set };
  for (const key of patch.drop ?? []) delete data[key];
  return makeBlock(patch.type ?? block.type, data, patch.style ?? block.style);
}

/** Markup zmieniony ręcznie tak, że czyta się jako kilka bloków, wygrywa z łatką. */
function applyPatch(blocks: Block[], patch: Patch): Block[] {
  if (blocks.length === 1) return [patched(blocks[0], patch)];
  if (blocks.length === 0 && patch.type) return [patched(makeBlock(patch.type, {}), patch)];
  return blocks;
}

function ownBlock(tok: GbToken): Block[] {
  const type = readBlockType(tok.name.slice(OWN_PREFIX.length));
  if (!type) return [makeBlock("html", { html: tok.source })];
  return [makeBlock(type, readRecord(tok.attrs.data), readBlockStyle(tok.attrs.style))];
}

function ownContainer(tok: GbToken, patch: Patch): Block {
  const type = patch.type ?? "group";
  const lists = containerLists(type);
  const columns = segments(tok.inner).filter(
    (part): part is GbToken => typeof part !== "string" && part.name === "core/column",
  );
  const children = Object.fromEntries(
    lists.map((key, index) => [
      key,
      toJson(mixedBlocks(lists.length === 1 ? tok.inner : (columns[index]?.inner ?? ""))),
    ]),
  );
  return patched(makeBlock(type, children), patch);
}

/** `JSON` w komentarzu HTML: bez `--`, znaczników i nawiasów shortcode'ów. */
function commentJson(value: unknown): string {
  return JSON.stringify(value).replace(/"(?:[^"\\]|\\.)*"/g, (literal) =>
    literal
      .replace(/--/g, "\\u002d\\u002d")
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026")
      .replace(/\[/g, "\\u005b"),
  );
}

const compact = (value: object): Record<string, Json> =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) =>
        item !== undefined &&
        !(typeof item === "object" && item !== null && Object.keys(item).length === 0),
    ),
  );

function comment(name: string, attrs: Record<string, Json>, html: string): string {
  const json = Object.keys(attrs).length > 0 ? ` ${commentJson(attrs)}` : "";
  return `<!-- wp:${name}${json} -->\n${html}\n<!-- /wp:${name} -->`;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Różnica między blokiem a tym, co odczyta się z jego markupu. */
function patchFor(block: Block, read: Block | undefined): Patch {
  const base = read?.data ?? {};
  const set = Object.entries(block.data).filter(
    ([key, value]) => value !== undefined && !same(value, base[key]),
  );
  return {
    ...(read?.type === block.type ? {} : { type: block.type }),
    set: Object.fromEntries(set),
    drop: Object.keys(base).filter((key) => block.data[key] === undefined),
    ...(block.style && !same(block.style, read?.style) ? { style: block.style } : {}),
  };
}

interface Markup {
  name: string;
  html: string;
  attrs?: Record<string, Json>;
  /** `html` niesie komentarze bloków wewnętrznych, które sami złożyliśmy. */
  nested?: true;
  p?: true;
}

const inlineMarkup = (value: string): string => (looksLikeInlineHtml(value) ? value : esc(value));
const linesMarkup = (value: string): string => esc(value).replace(/\n/g, "<br>");
const paragraphMarkup = (value: string): string =>
  comment("paragraph", {}, `<p>${linesMarkup(value)}</p>`);
const tagAttr = (name: string, value: string): string => (value ? ` ${name}="${esc(value)}"` : "");
const figcaption = (value: string): string =>
  value ? `<figcaption>${esc(value)}</figcaption>` : "";
const citeMarkup = (value: string): string => (value ? `<cite>${esc(value)}</cite>` : "");

function imageMarkup(data: Record<string, Json>): string {
  const img = `<img src="${esc(text(data.url))}" alt="${esc(text(data.alt))}" />`;
  const href = text(data.href);
  const linked = href ? `<a href="${esc(href)}">${img}</a>` : img;
  return `<figure class="wp-block-image">${linked}${figcaption(text(data.caption))}</figure>`;
}

export function listMarkup(data: Record<string, Json>): string {
  const items = Array.isArray(data.items) ? data.items.map((item) => displayText(item)) : [];
  const levels = Array.isArray(data.levels) ? data.levels : [];
  const kinds = Array.isArray(data.itemsOrdered) ? data.itemsOrdered : [];
  const isOrdered = (index: number) => (kinds[index] ?? data.ordered ?? false) === true;
  const open: string[] = [];
  let html = "";
  items.forEach((item, index) => {
    const wanted = Math.max(1, Math.floor(Number(levels[index] ?? 1)) || 1);
    const level = Math.min(wanted, open.length + 1);
    while (open.length > level) html += `</li></${open.pop()}>`;
    if (open.length === level) html += "</li>";
    else {
      const tag = (level === 1 ? data.ordered === true : isOrdered(index)) ? "ol" : "ul";
      const start = level === 1 && tag === "ol" && Number(data.start) > 1;
      open.push(tag);
      html += start ? `<${tag} start="${Number(data.start)}">` : `<${tag}>`;
    }
    html += `<li>${inlineMarkup(item)}`;
  });
  while (open.length > 0) html += `</li></${open.pop()}>`;
  const tag = data.ordered === true ? "ol" : "ul";
  return html || `<${tag}></${tag}>`;
}

export function headingMarkup(data: Record<string, Json>, attrs = ""): string {
  const tag = `h${headingLevel(data.level)}`;
  return `<${tag}${attrs}${tagAttr("id", text(data.anchor))}>${inlineMarkup(text(data.text))}</${tag}>`;
}

function buttonMarkup(item: Record<string, Json>): string {
  const outline = item.variant === "outline";
  const label = text(item.label) || text(item.text);
  return comment(
    "button",
    outline ? { className: "is-style-outline" } : {},
    `<div class="wp-block-button${outline ? " is-style-outline" : ""}">` +
      `<a class="wp-block-button__link" href="${esc(text(item.href) || "#")}">${esc(label)}</a></div>`,
  );
}

function buttonsMarkup(items: Record<string, Json>[], align: string): Markup {
  return {
    name: "buttons",
    attrs: align ? { layout: { type: "flex", justifyContent: align } } : {},
    html: `<div class="wp-block-buttons">${items.map(buttonMarkup).join("\n")}</div>`,
    nested: true,
  };
}

function tableMarkup(data: Record<string, Json>): string {
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const html = rows.map((row, index) => {
    const tag = data.header === true && index === 0 ? "th" : "td";
    const cells = (Array.isArray(row) ? row : []).map(
      (cell) => `<${tag}>${inlineMarkup(displayText(cell))}</${tag}>`,
    );
    return `<tr>${cells.join("")}</tr>`;
  });
  const head = data.header === true ? `<thead>${html.shift() ?? ""}</thead>` : "";
  return `<figure class="wp-block-table"><table>${head}<tbody>${html.join("")}</tbody></table></figure>`;
}

function playerMarkup(type: "video" | "audio", data: Record<string, Json>): Markup {
  const flags = ["autoplay", "loop", "muted"].filter((name) => data[name] === true);
  const attrs =
    tagAttr("poster", type === "video" ? text(data.poster) : "") +
    flags.map((name) => ` ${name}`).join("") +
    tagAttr("src", text(data.url));
  return {
    name: type,
    html: `<figure class="wp-block-${type}"><${type} controls${attrs}></${type}>${figcaption(text(data.caption))}</figure>`,
  };
}

/** Najbliższy odpowiednik w WordPressie; `null`, gdy go nie ma. */
function wordpressMarkup({ type, data, style }: Block): Markup | null {
  const align = style?.align;
  const aligned = align === "left" || align === "center" || align === "right" ? align : undefined;
  const alignClass = aligned ? ` class="has-text-align-${aligned}"` : "";
  switch (type) {
    case "paragraph": {
      const html = text(data.html);
      const attrs: Record<string, Json> = aligned ? { align: aligned } : {};
      if (/^<p>(?:(?!<\/?p\b)[\s\S])*<\/p>$/i.test(html)) {
        return {
          name: "paragraph",
          attrs,
          html: html.replace(/^<p>/i, `<p${alignClass}>`),
          p: true,
        };
      }
      // Kilka akapitów w jednym bloku to dla WordPressa kod HTML, nie akapit.
      if (/<(?:p|div|ul|ol|table|h[1-6]|blockquote|figure|pre)\b/i.test(html)) {
        return { name: "html", html };
      }
      return { name: "paragraph", attrs, html: `<p${alignClass}>${html}</p>` };
    }
    case "heading": {
      const level = headingLevel(data.level);
      const anchor = text(data.anchor);
      return {
        name: "heading",
        attrs: {
          level,
          ...(anchor ? { anchor } : {}),
          ...(aligned ? { textAlign: aligned } : {}),
        },
        html: headingMarkup(data, alignClass),
      };
    }
    case "list":
      return {
        name: "list",
        attrs: {
          ...(data.ordered === true ? { ordered: true } : {}),
          ...(data.ordered === true && Number(data.start) > 1 ? { start: Number(data.start) } : {}),
        },
        html: listMarkup(data),
      };
    case "quote":
      return {
        name: "quote",
        html: `<blockquote class="wp-block-quote"><p>${linesMarkup(text(data.text))}</p>${citeMarkup(text(data.cite))}</blockquote>`,
      };
    case "pullquote":
      return {
        name: "pullquote",
        html: `<figure class="wp-block-pullquote"><blockquote><p>${linesMarkup(text(data.text))}</p>${citeMarkup(text(data.cite))}</blockquote></figure>`,
      };
    case "code": {
      const language = text(data.lang) || text(data.language);
      return {
        name: "code",
        attrs: language ? { language } : {},
        html: `<pre class="wp-block-code"><code>${esc(text(data.code))}</code></pre>`,
      };
    }
    case "preformatted":
    case "verse":
      return {
        name: type,
        html: `<pre class="wp-block-${type}">${esc(text(data.text))}</pre>`,
      };
    case "image": {
      const url = text(data.url);
      const side = text(data.align);
      return {
        name: "image",
        attrs: { ...(url ? { url } : {}), ...(styleOf(side) ? { align: side } : {}) },
        html: imageMarkup(data),
      };
    }
    case "gallery": {
      const images = Array.isArray(data.images) ? data.images.filter(isRecord) : [];
      const inner = images.map((image) => comment("image", {}, imageMarkup(image))).join("\n");
      return {
        name: "gallery",
        html: `<figure class="wp-block-gallery has-nested-images">${inner}</figure>`,
        nested: true,
      };
    }
    case "separator": {
      const className =
        data.variant === "dots" || data.variant === "wide" ? `is-style-${data.variant}` : "";
      return {
        name: "separator",
        attrs: className ? { className } : {},
        html: `<hr class="wp-block-separator${className ? ` ${className}` : ""}"/>`,
      };
    }
    case "spacer": {
      const height = `${Number(data.height) || 40}px`;
      return {
        name: "spacer",
        attrs: { height },
        html: `<div style="height:${height}" aria-hidden="true" class="wp-block-spacer"></div>`,
      };
    }
    case "embed": {
      const url = text(data.url);
      return {
        name: "embed",
        attrs: { url },
        html: `<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">${esc(url)}</div></figure>`,
      };
    }
    case "video":
    case "audio":
      return playerMarkup(type, data);
    case "file": {
      const href = tagAttr("href", text(data.url));
      const button =
        data.showButton === false
          ? ""
          : `<a${href} class="wp-block-file__button" download>Download</a>`;
      return {
        name: "file",
        html: `<div class="wp-block-file"><a${href}>${esc(text(data.label))}</a>${button}</div>`,
      };
    }
    case "button":
      return buttonsMarkup([data], "");
    case "buttons":
      return buttonsMarkup(
        Array.isArray(data.items) ? data.items.filter(isRecord) : [],
        text(data.align),
      );
    case "table":
      return { name: "table", html: tableMarkup(data) };
    case "cover": {
      const url = text(data.url);
      const image = `<img class="wp-block-cover__image-background" alt=""${tagAttr("src", url)}/>`;
      const attrs: Record<string, Json> = { url };
      if (typeof data.overlay === "number") attrs.dimRatio = data.overlay;
      if (typeof data.minHeight === "number") attrs.minHeight = data.minHeight;
      return {
        name: "cover",
        attrs,
        html: `<div class="wp-block-cover">${image}<div class="wp-block-cover__inner-container">${paragraphMarkup(text(data.title))}</div></div>`,
        nested: true,
      };
    }
    case "media-text": {
      const right = data.mediaPosition === "right";
      const media = `<figure class="wp-block-media-text__media"><img${tagAttr("src", text(data.url))}${` alt="${esc(text(data.alt))}"`}/></figure>`;
      return {
        name: "media-text",
        attrs: { mediaType: "image", ...(right ? { mediaPosition: "right" } : {}) },
        html: `<div class="wp-block-media-text">${media}<div class="wp-block-media-text__content">${paragraphMarkup(text(data.text))}</div></div>`,
        nested: true,
      };
    }
    case "details":
    case "spoiler": {
      const body =
        type === "details"
          ? paragraphMarkup(text(data.body))
          : comment("html", {}, text(data.html));
      const open = data.defaultOpen === true ? " open" : "";
      return {
        name: "details",
        html: `<details class="wp-block-details"${open}><summary>${esc(text(data.summary))}</summary>${body}</details>`,
        nested: true,
      };
    }
    case "html":
      return { name: "html", html: text(data.html) };
    default:
      return null;
  }
}

/** Komentarz bloku wpisany w treść rozbiłby zapis dokumentu na części. */
const BLOCK_COMMENT = /<!--\s*\/?wp:/i;
/** Import rozwija te shortcode'y w całym źródle, także między blokami. */
const IMPORTED_SHORTCODE =
  /\[\/?(?:su_|ruby_|foxiz_|toc\b|gallery\b|caption\b|embed\b|video\b|audio\b|infogram\b)/i;

function isSafeMarkup({ data }: Block, markup: Markup): boolean {
  if (markup.nested ? BLOCK_COMMENT.test(text(data.html)) : BLOCK_COMMENT.test(markup.html)) {
    return false;
  }
  return (
    !IMPORTED_SHORTCODE.test(markup.html) && normalizeShortcodeQuotes(markup.html) === markup.html
  );
}

const GROUP_LAYOUT: Record<string, Json> = {
  row: { type: "flex", flexWrap: "nowrap" },
  stack: { type: "flex", orientation: "vertical" },
  grid: { type: "grid" },
};

function containerToGutenberg(block: Block): string {
  const lists = containerLists(block.type);
  const inside = lists.map((key) =>
    readChildBlocks(block.data, key).map(blockToGutenberg).join("\n\n"),
  );
  const data = { ...block.data };
  for (const key of lists) if (data[key] !== undefined) data[key] = [];
  const nes = compact({
    ...patchFor(
      { ...block, data },
      { id: block.id, type: block.type, data: Object.fromEntries(lists.map((key) => [key, []])) },
    ),
    type: block.type,
  });
  if (block.type === "columns") {
    const columns = inside.map((html) =>
      comment("column", {}, `<div class="wp-block-column">\n${html}\n</div>`),
    );
    return comment("columns", { nes }, `<div class="wp-block-columns">${columns.join("\n")}</div>`);
  }
  const layout = GROUP_LAYOUT[block.type];
  return comment(
    "group",
    { ...(layout ? { layout } : {}), nes },
    `<div class="wp-block-group">\n${inside.join("\n\n")}\n</div>`,
  );
}

function blockToGutenberg(block: Block): string {
  if (containerLists(block.type).length > 0) return containerToGutenberg(block);
  const markup = wordpressMarkup(block);
  if (markup && isSafeMarkup(block, markup)) {
    const { name, html, p } = markup;
    const attrs = { ...markup.attrs, ...(p ? { nes: { p } } : {}) };
    const read = coreBlocks({ name: fullName(name), attrs, inner: html.trim(), source: "" });
    const patch = compact({
      ...(p ? { p } : {}),
      ...patchFor(block, read.length === 1 ? read[0] : undefined),
    });
    if (read.length < 2) {
      const own: Record<string, Json> = Object.keys(patch).length > 0 ? { nes: patch } : {};
      return comment(name, { ...markup.attrs, ...own }, html);
    }
  }
  const attrs = compact({ data: block.data, style: block.style });
  const json = Object.keys(attrs).length > 0 ? ` ${commentJson(attrs)}` : "";
  return `<!-- wp:${OWN_PREFIX}${block.type}${json} /-->`;
}

export function blocksToGutenberg(doc: BlocksDoc | null | undefined): string {
  if (!doc?.blocks?.length) return "";
  return doc.blocks.map(blockToGutenberg).join("\n\n");
}
