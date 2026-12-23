// HTML -> bloki, bez DOM (import działa na serwerze). Znany element staje się
// swoim blokiem, a nieznany blokiem `html` z oryginalnym znacznikiem - nic nie
// znika po cichu. Sanityzacja należy do renderera bloku.
import { parseEmbedUrl } from "./embed";
import { looksLikeInlineHtml } from "./inlineHtml";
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
  verbatimText,
  withoutElements,
  type HtmlElement,
  type HtmlTree,
} from "./htmlTree";
import type { Block, BlocksDoc, BlockStyle, BlockType, Json } from "./types";
import { newBlockId } from "./types";
import { decodeHtmlEntities } from "@/lib/text/cleanExcerpt";

export function makeBlock(type: BlockType, data: Record<string, Json>, style?: BlockStyle): Block {
  return { id: newBlockId(), type, data, ...(style ? { style } : {}) };
}

const MEDIA_TAGS: readonly string[] = ["iframe", "video", "audio", "object", "embed"];
const CONTAINER_TAGS: ReadonlySet<string> = new Set(
  "div section article main header footer aside center nav address fieldset noscript".split(" "),
);
const BLOCK_TAGS: ReadonlySet<string> = new Set([
  ...CONTAINER_TAGS,
  ...MEDIA_TAGS,
  ..."p h1 h2 h3 h4 h5 h6 ul ol dl blockquote pre figure table hr img form details script style".split(
    " ",
  ),
]);
/** Skrypty, które tylko rozwijają osadzenia zamienione tu na blok `embed`. */
const EMBED_SCRIPT = /platform\.(?:twitter|x)\.com|instagram\.com\/embed|tiktok\.com\/embed/i;
const IMAGE_FILE = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i;

/** Tekst, gdy treść nie ma formatowania; inaczej HTML inline (nagłówek, pozycja listy). */
export function inlineOrText(html: string): string {
  const source = stripComments(html).trim();
  if (/<\/?[a-z]/i.test(source)) return source;
  const text = decodeHtmlEntities(source).replace(/\u00a0/g, " ");
  return looksLikeInlineHtml(text) ? source : text;
}

/** Nagłówek zostawia akcenty i linki, ale nie kolory i kroje edytora źródłowego. */
function headingText(html: string): string {
  const kept = stripComments(html)
    .replace(/<(?!\/?(?:a|b|strong|i|em|u|s|del|sub|sup|code|mark|br)\b)\/?[a-z][^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const wholeBold = /^<(b|strong)\b[^>]*>((?:(?!<\/?\1\b)[\s\S])*)<\/\1>$/i.exec(kept);
  return inlineOrText(wholeBold ? wholeBold[2] : kept);
}

/** Adres medium; wtyczki leniwego ładowania trzymają prawdziwy w `data-*`. */
function mediaSrc(el: HtmlElement): string {
  const src = attribute(el, "src") ?? attribute(el, "data") ?? "";
  if (src && !/^(?:data:|about:)/i.test(src)) return src;
  for (const name of ["data-src", "data-lazy-src", "data-litespeed-src"]) {
    const lazy = attribute(el, name);
    if (lazy) return lazy;
  }
  return src;
}

const embedBlock = (url: string, provider = "iframe"): Block =>
  makeBlock("embed", { url, provider, html: "" });

/** Podpis medium. Pole podpisu to zwykły tekst, więc link trafia do źródła. */
function captionData(tree: HtmlTree, caption: HtmlElement | undefined): Record<string, Json> {
  if (!caption) return { caption: "" };
  const text = plainText(innerHtml(tree, caption));
  const link = findTag(caption, "a");
  const sourceUrl = link ? (attribute(link, "href") ?? "") : "";
  const source = link ? plainText(innerHtml(tree, link)) : "";
  if (!source || !sourceUrl) return { caption: text };
  return { caption: source === text ? "" : text, source, sourceUrl };
}

function linkAround(el: HtmlElement): string {
  for (let up = el.parent; up; up = up.parent) {
    if (up.tag === "a") return attribute(up, "href") ?? "";
  }
  return "";
}

function imageBlock(tree: HtmlTree, img: HtmlElement, caption?: HtmlElement): Block | null {
  const url = mediaSrc(img);
  if (!url) return null;
  const { caption: text, ...source } = captionData(tree, caption);
  return makeBlock("image", {
    url,
    alt: attribute(img, "alt") ?? "",
    caption: text,
    href: linkAround(img),
    ...source,
  });
}

/** Najbliższy `<figure>` obrazu w galerii niesie jego własny podpis. */
function ownCaption(img: HtmlElement): HtmlElement | undefined {
  for (let up = img.parent; up; up = up.parent) {
    if (up.tag !== "figure" && up.tag !== "li") continue;
    return descendants(up).filter((el) => el.tag === "img").length === 1
      ? findTag(up, "figcaption")
      : undefined;
  }
  return undefined;
}

/**
 * Blok galerii zna tylko adres i opis obrazu, więc zdjęcia z podpisami lub
 * linkami zostają osobnymi obrazami. Link do samego pliku to powiększenie,
 * które galeria ma własne.
 */
export function galleryBlocks(tree: HtmlTree, scope: { children: HtmlElement[] }): Block[] {
  const elements = descendants(scope);
  const images = elements
    .filter((el) => el.tag === "img")
    .flatMap((img) => imageBlock(tree, img, ownCaption(img)) ?? []);
  const shared = elements.filter(
    (el) =>
      el.tag === "figcaption" &&
      !elements.some((img) => img.tag === "img" && ownCaption(img) === el),
  );
  const plain = images.every(({ data }) => {
    const href = String(data.href);
    return !data.caption && !data.source && (!href || IMAGE_FILE.test(href));
  });
  const blocks =
    images.length > 1 && plain
      ? [
          makeBlock("gallery", {
            images: images.map(({ data }) => ({ url: data.url, alt: data.alt })),
          }),
        ]
      : images;
  return [...blocks, ...shared.flatMap((el) => captionParagraph(tree, el))];
}

function captionParagraph(tree: HtmlTree, caption: HtmlElement | undefined): Block[] {
  const html = caption ? stripComments(innerHtml(tree, caption)).trim() : "";
  return plainText(html) ? [makeBlock("paragraph", { html })] : [];
}

function mediaBlock(tree: HtmlTree, el: HtmlElement, caption?: HtmlElement): Block[] {
  const sourceTag = el.tag === "video" || el.tag === "audio" ? findTag(el, "source") : undefined;
  const url = mediaSrc(el) || (sourceTag ? mediaSrc(sourceTag) : "");
  if (!url) return [];
  const known = parseEmbedUrl(url);
  if (el.tag === "video" || el.tag === "audio") {
    if (known && known.provider !== "unknown") {
      return [embedBlock(url, known.provider), ...captionParagraph(tree, caption)];
    }
    const flags: Record<string, Json> = {};
    for (const name of ["autoplay", "loop", "muted"]) {
      if (attribute(el, name) !== null) flags[name] = true;
    }
    const data: Record<string, Json> = { url, ...captionData(tree, caption), ...flags };
    if (el.tag === "video") data.poster = attribute(el, "poster") ?? "";
    return [makeBlock(el.tag, data)];
  }
  // Osadzenie nie ma pola podpisu - zostaje on akapitem pod ramką.
  return [embedBlock(url), ...captionParagraph(tree, caption)];
}

/** Osadzenie serwisu społecznościowego zapisane jako cytat i skrypt. */
function socialEmbedUrl(el: HtmlElement): string {
  if (hasClass(el, "twitter-tweet")) {
    const links = descendants(el).flatMap((a) =>
      a.tag === "a" ? [attribute(a, "href") ?? ""] : [],
    );
    return links.filter((href) => /\/status(?:es)?\/\d+/.test(href)).pop() ?? "";
  }
  if (hasClass(el, "instagram-media")) return attribute(el, "data-instgrm-permalink") ?? "";
  if (hasClass(el, "tiktok-embed")) return attribute(el, "cite") ?? "";
  return "";
}

/**
 * Cytat przechowuje zwykły tekst. Z linkiem, listą, tabelą albo obrazem w środku
 * zostaje kodem HTML, bo pole tekstu zgubiłoby je bez śladu.
 */
export function quoteBlocks(
  tree: HtmlTree,
  el: HtmlElement,
  type: "quote" | "pullquote" = "quote",
): Block[] {
  const url = socialEmbedUrl(el);
  if (url) return [embedBlock(url)];
  if (findTag(el, "a", "ul", "ol", "table", "img", ...MEDIA_TAGS)) {
    return richBlocks(tree, el);
  }
  const cite = findTag(el, "cite", "footer");
  return [
    makeBlock(type, {
      text: plainLines(withoutElements(tree, el, cite ? [cite] : [])),
      cite: cite ? plainText(innerHtml(tree, cite)) : "",
    }),
  ];
}

/** Element z formatowaniem, którego żaden blok nie przyjmie: HTML, a filmy obok. */
function richBlocks(tree: HtmlTree, el: HtmlElement): Block[] {
  const media = descendants(el).filter((child) => MEDIA_TAGS.includes(child.tag));
  const inner = withoutElements(tree, el, media);
  const html = stripComments(
    tree.html.slice(el.start, el.innerStart) + inner + tree.html.slice(el.innerEnd, el.end),
  ).trim();
  const keep = media.length === 0 || plainText(inner) !== "" || Boolean(findTag(el, "img"));
  return [
    ...(keep ? [makeBlock("html", { html })] : []),
    ...media.flatMap((child) => mediaBlock(tree, child)),
  ];
}

function codeLanguage(el: HtmlElement): string {
  const code = findTag(el, "code");
  const cls = (code && attribute(code, "class")) || "";
  const named = /\blang(?:uage)?-([\w+#-]+)/i.exec(`${cls} ${attribute(el, "class") ?? ""}`);
  return named ? named[1] : cls;
}

export function preBlocks(
  tree: HtmlTree,
  el: HtmlElement,
  type: "code" | "preformatted" | "verse",
  language = "",
): Block[] {
  if (type !== "code") {
    if (findTag(el, "a", "img", ...MEDIA_TAGS)) return richBlocks(tree, el);
    return [makeBlock(type, { text: verbatimText(innerHtml(tree, el)) })];
  }
  const code = findTag(el, "code");
  const lang = language || codeLanguage(el);
  // `lang` czyta strona i panel; `language` zostaje dla dokumentów sprzed tej nazwy.
  return [
    makeBlock("code", {
      code: verbatimText(innerHtml(tree, code ?? el)),
      lang,
      language: lang,
    }),
  ];
}

export function listBlocks(tree: HtmlTree, el: HtmlElement, startAttr?: number): Block[] {
  const items: string[] = [];
  const levels: number[] = [];
  const itemsOrdered: boolean[] = [];
  const media: HtmlElement[] = [];
  const collect = (list: HtmlElement, level: number) => {
    for (const li of list.children) {
      if (li.tag !== "li") {
        // Podlista wstawiona wprost do listy (stary Word, edytory www).
        if (li.tag === "ul" || li.tag === "ol") collect(li, level + 1);
        continue;
      }
      const nested = nestedLists(li);
      const frames = descendants(li).filter((child) => MEDIA_TAGS.includes(child.tag));
      const html = stripComments(withoutElements(tree, li, [...nested, ...frames]))
        .replace(/<\/p>\s*<p\b[^>]*>/gi, "<br>")
        .replace(/<\/?(?:p|div)\b[^>]*>/gi, "")
        .replace(/\s+/g, " ");
      items.push(inlineOrText(html));
      levels.push(level);
      itemsOrdered.push(list.tag === "ol");
      media.push(...frames.filter((frame) => !nested.some((sub) => contains(sub, frame))));
      for (const sub of nested) collect(sub, level + 1);
    }
  };
  collect(el, 1);
  const ordered = el.tag === "ol";
  const start = startAttr ?? Number(attribute(el, "start") ?? 1);
  return [
    makeBlock("list", {
      ordered,
      items,
      ...(levels.some((level) => level > 1) ? { levels } : {}),
      ...(itemsOrdered.some((value) => value !== ordered) ? { itemsOrdered } : {}),
      ...(ordered && Number.isInteger(start) && start > 1 ? { start } : {}),
    }),
    ...media.flatMap((frame) => mediaBlock(tree, frame)),
  ];
}

const contains = (outer: HtmlElement, inner: HtmlElement): boolean =>
  outer.start <= inner.start && inner.end <= outer.end;

function nestedLists(li: HtmlElement): HtmlElement[] {
  return li.children.flatMap((child) =>
    child.tag === "ul" || child.tag === "ol" ? [child] : nestedLists(child),
  );
}

export function buttonBlocks(tree: HtmlTree, el: HtmlElement, align = "left"): Block[] {
  const links = el.tag === "a" ? [el] : descendants(el).filter((child) => child.tag === "a");
  const items = (links.length ? links : [el]).flatMap((link) => {
    const label = plainText(innerHtml(tree, link));
    const href = link.tag === "a" ? (attribute(link, "href") ?? "") : "";
    const outline = [link, link.parent].some((node) => node && hasClass(node, "is-style-outline"));
    return label || href ? [{ label, href, variant: outline ? "outline" : "default" }] : [];
  });
  if (items.length === 0) return [];
  return items.length === 1
    ? [makeBlock("button", items[0])]
    : [makeBlock("buttons", { items, align })];
}

export function fileBlocks(tree: HtmlTree, el: HtmlElement): Block[] {
  const links = descendants(el).filter((child) => child.tag === "a");
  const isButton = (link: HtmlElement) => hasClass(link, "wp-block-file__button");
  const main = links.find((link) => !isButton(link)) ?? links[0];
  const url = main ? (attribute(main, "href") ?? "") : "";
  if (!main || !url) return [];
  return [
    makeBlock("file", {
      url,
      label: plainText(innerHtml(tree, main)),
      showButton: links.some(isButton),
    }),
  ];
}

export function spacerBlock(height: string | number | null): Block {
  const px = typeof height === "number" ? height : Number.parseFloat(height ?? "");
  const unit = typeof height === "string" && /r?em\b/.test(height) ? 16 : 1;
  return makeBlock("spacer", {
    height: Number.isFinite(px) && px > 0 ? Math.round(px * unit) : 40,
  });
}

export function detailsBlocks(tree: HtmlTree, el: HtmlElement): Block[] {
  const summaryEl = el.children.find((child) => child.tag === "summary");
  const summary = summaryEl ? plainText(innerHtml(tree, summaryEl)) : "";
  const media = descendants(el).filter((child) => MEDIA_TAGS.includes(child.tag));
  const body = stripComments(
    withoutElements(tree, el, summaryEl ? [summaryEl, ...media] : media),
  ).trim();
  const text = plainText(body);
  const after = media.flatMap((child) => mediaBlock(tree, child));
  if (!summary && !text) return after;
  const formatted = /<(?!\/?(?:p|br)\b)\/?[a-z]/i.test(body);
  return [
    formatted
      ? makeBlock("spoiler", { summary, html: body, defaultOpen: attribute(el, "open") !== null })
      : makeBlock("details", { summary, body: plainLines(body) }),
    ...after,
  ];
}

function figureBlocks(tree: HtmlTree, el: HtmlElement): Block[] {
  const all = descendants(el);
  const caption = all.find((child) => child.tag === "figcaption");
  const quote = all.find((child) => child.tag === "blockquote");
  if (quote) {
    const social = socialEmbedUrl(quote);
    if (social) return [embedBlock(social), ...captionParagraph(tree, caption)];
    if (hasClass(el, "wp-block-pullquote")) return quoteBlocks(tree, quote, "pullquote");
  }
  const table = all.some((child) => child.tag === "table");
  const media = table ? [] : all.filter((child) => MEDIA_TAGS.includes(child.tag));
  const framed = media.flatMap((child, index) =>
    mediaBlock(tree, child, index === 0 ? caption : undefined),
  );
  if (framed.length > 0) return framed;
  const images = table ? [] : all.filter((child) => child.tag === "img");
  if (images.length === 1) {
    const image = imageBlock(tree, images[0], caption);
    return image ? [image] : captionParagraph(tree, caption);
  }
  if (images.length > 1) return galleryBlocks(tree, el);
  if (hasClass(el, "wp-block-embed")) {
    const url = plainText(withoutElements(tree, el, caption ? [caption] : []));
    if (/^https?:\/\/\S+$/.test(url)) {
      return [embedBlock(url), ...captionParagraph(tree, caption)];
    }
  }
  return [makeBlock("html", { html: outerHtml(tree, el) })];
}

function textAlign(el: HtmlElement): BlockStyle | undefined {
  const cls = /\bhas-text-align-(left|center|right)\b/.exec(attribute(el, "class") ?? "");
  const css = /text-align\s*:\s*(center|right|justify)/i.exec(attribute(el, "style") ?? "");
  const align = cls?.[1] ?? css?.[1].toLowerCase();
  // Wyjustować da się tylko akapit.
  if (align === "justify") return el.tag === "p" ? { align } : undefined;
  return align === "left" || align === "center" || align === "right" ? { align } : undefined;
}

/** Akapit albo luźny tekst: ramki i filmy wychodzą obok, bo strona wycina je z akapitu. */
function textBlocks(
  tree: HtmlTree,
  range: Pick<HtmlElement, "innerStart" | "innerEnd" | "children">,
  style?: BlockStyle,
): Block[] {
  const inside = descendants(range);
  const media = inside.filter((child) => MEDIA_TAGS.includes(child.tag));
  const html = stripComments(withoutElements(tree, range, media)).trim();
  const after = media.flatMap((child) => mediaBlock(tree, child));
  if (plainText(html)) {
    const links = inside.filter((child) => child.tag === "a");
    if (
      links.length === 1 &&
      hasClass(links[0], "wp-block-button__link") &&
      plainText(html) === plainText(innerHtml(tree, links[0]))
    ) {
      return [...buttonBlocks(tree, links[0]), ...after];
    }
    return [makeBlock("paragraph", { html }, style), ...after];
  }
  const images = inside
    .filter((child) => child.tag === "img")
    .flatMap((img) => imageBlock(tree, img) ?? []);
  return [...images, ...after];
}

function elementBlocks(tree: HtmlTree, el: HtmlElement): Block[] {
  const { tag } = el;
  if (tag === "p") return textBlocks(tree, el, textAlign(el));
  if (/^h[1-6]$/.test(tag)) {
    const images = descendants(el)
      .filter((child) => child.tag === "img")
      .flatMap((img) => imageBlock(tree, img) ?? []);
    const text = headingText(innerHtml(tree, el));
    if (!text && images.length > 0) return images;
    const level = Math.min(5, Math.max(2, Number(tag[1])));
    const data = { level, text, anchor: attribute(el, "id") ?? "" };
    return [makeBlock("heading", data, textAlign(el)), ...images];
  }
  if (tag === "ul" || tag === "ol") {
    if (hasClass(el, "blocks-gallery-grid")) return galleryBlocks(tree, el);
    const list = listBlocks(tree, el);
    return el.children.length > 0 ? list : [];
  }
  if (tag === "blockquote") return quoteBlocks(tree, el);
  if (tag === "pre") {
    const type = hasClass(el, "wp-block-verse")
      ? "verse"
      : hasClass(el, "wp-block-preformatted")
        ? "preformatted"
        : "code";
    return preBlocks(tree, el, type);
  }
  if (tag === "figure") return figureBlocks(tree, el);
  if (tag === "details") return detailsBlocks(tree, el);
  if (tag === "hr") return [makeBlock("separator", {})];
  if (tag === "img") return [imageBlock(tree, el) ?? []].flat();
  if (MEDIA_TAGS.includes(tag)) return mediaBlock(tree, el);
  if (tag === "script" && EMBED_SCRIPT.test(attribute(el, "src") ?? "")) return [];
  if (CONTAINER_TAGS.has(tag)) {
    if (hasClass(el, "wp-block-buttons") || hasClass(el, "wp-block-button")) {
      return buttonBlocks(tree, el);
    }
    if (hasClass(el, "wp-block-file")) return fileBlocks(tree, el);
    if (hasClass(el, "wp-block-spacer")) {
      return [spacerBlock(/height\s*:\s*([^;]+)/i.exec(attribute(el, "style") ?? "")?.[1] ?? null)];
    }
    return walk(tree, el);
  }
  if (BLOCK_TAGS.has(tag)) return [makeBlock("html", { html: outerHtml(tree, el) })];
  // Element inline owijający bloki. Link obejmujący całą kartę zostaje kodem HTML,
  // bo rozwinięty na bloki straciłby adres.
  if (tag === "a" && plainText(innerHtml(tree, el))) return richBlocks(tree, el);
  return walk(tree, el);
}

const isBlockLevel = (el: HtmlElement): boolean =>
  BLOCK_TAGS.has(el.tag) || descendants(el).some((child) => BLOCK_TAGS.has(child.tag));

const TOC_MARKER = /<!--\s*toc\s*-->/i;

/** Tekst między blokami; pusty wiersz rozdziela akapity, jak w edytorze klasycznym. */
function runBlocks(tree: HtmlTree, start: number, end: number, children: HtmlElement[]): Block[] {
  const breaks: { start: number; end: number }[] = [];
  for (const match of tree.html.slice(start, end).matchAll(/\n[ \t\r]*\n\s*/g)) {
    const at = start + match.index;
    if (!children.some((el) => el.start < at && at < el.end)) {
      breaks.push({ start: at, end: at + match[0].length });
    }
  }
  let from = start;
  return [...breaks, { start: end, end }].flatMap((stop) => {
    const range = {
      innerStart: from,
      innerEnd: stop.start,
      children: children.filter((el) => el.start >= from && el.end <= stop.start),
    };
    const toc = TOC_MARKER.test(tree.html.slice(from, stop.start))
      ? [makeBlock("toc", { title: "", maxLevel: 3, ordered: false, sticky: false })]
      : [];
    from = stop.end;
    return [...toc, ...textBlocks(tree, range)];
  });
}

function walk(
  tree: HtmlTree,
  node: Pick<HtmlElement, "innerStart" | "innerEnd" | "children">,
): Block[] {
  const out: Block[] = [];
  let cursor = node.innerStart;
  let inline: HtmlElement[] = [];
  const flush = (end: number) => {
    if (end > cursor) out.push(...runBlocks(tree, cursor, end, inline));
    inline = [];
  };
  for (const child of node.children) {
    if (!isBlockLevel(child)) {
      inline.push(child);
      continue;
    }
    flush(child.start);
    out.push(...elementBlocks(tree, child));
    cursor = child.end;
  }
  flush(node.innerEnd);
  return out;
}

/** Bloki z fragmentu HTML; pusta tablica, gdy fragment nie niesie treści. */
export function fragmentToBlocks(html: string): Block[] {
  const tree = parseHtml(html);
  return walk(tree, { innerStart: 0, innerEnd: html.length, children: tree.children });
}

export function htmlToBlocks(input: string | null | undefined): BlocksDoc {
  const html = (input ?? "").trim();
  if (!html) return { version: 1, blocks: [] };
  const blocks = fragmentToBlocks(html);
  return {
    version: 1,
    // Pusty dokument strona traktuje jak brak wpisu, więc zostaje surowe źródło.
    blocks: blocks.length > 0 ? blocks : [makeBlock("paragraph", { html })],
    meta: { migratedFrom: "html" },
  };
}
