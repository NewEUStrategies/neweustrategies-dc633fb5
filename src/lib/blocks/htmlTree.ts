// Drzewo HTML bez DOM - import WordPressa działa na serwerze, gdzie nie ma
// `DOMParser`, a wyrażenia regularne nie znają zagnieżdżeń (lista w liście,
// `<figure>` w galerii). Każdy węzeł trzyma położenie w źródle, więc treść
// bierzemy dosłownie z oryginału, bez ponownej serializacji.
import { decodeHtmlEntities } from "@/lib/text/cleanExcerpt";

export interface HtmlElement {
  tag: string;
  /** Surowe atrybuty znacznika otwierającego. */
  attrs: string;
  start: number;
  innerStart: number;
  innerEnd: number;
  end: number;
  parent: HtmlElement | null;
  children: HtmlElement[];
}

export interface HtmlTree {
  html: string;
  children: HtmlElement[];
}

const COMMENT = "<!--[\\s\\S]*?-->";
const TAG_RE = new RegExp(
  `${COMMENT}|<(\\/?)([a-z][a-z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>`,
  "gi",
);
const VOID_TAGS = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" "),
);
/** Wnętrze tych elementów nie jest treścią HTML wpisu. */
const RAW_TAGS = new Set(["script", "style", "textarea", "iframe"]);
/** Element blokowy zamyka otwarty akapit - tak samo jak w przeglądarce. */
const CLOSES_PARAGRAPH = new Set(
  "p h1 h2 h3 h4 h5 h6 ul ol dl blockquote pre figure table div section article main header footer aside details hr form".split(
    " ",
  ),
);

export function parseHtml(html: string): HtmlTree {
  const roots: HtmlElement[] = [];
  const stack: HtmlElement[] = [];
  const closeFrom = (index: number, at: number, end = at) => {
    for (const open of stack.splice(index)) {
      open.innerEnd = at;
      open.end = at;
    }
    return end;
  };
  const openIndex = (tag: string, stopAt: readonly string[] = []): number => {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].tag === tag) return i;
      if (stopAt.includes(stack[i].tag)) return -1;
    }
    return -1;
  };

  const re = new RegExp(TAG_RE.source, TAG_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    if (!match[2]) continue; // komentarz
    const tag = match[2].toLowerCase();
    const at = match.index;
    const after = at + match[0].length;
    if (match[1]) {
      const index = openIndex(tag);
      if (index < 0) continue;
      const element = stack[index];
      closeFrom(index, at);
      element.end = after;
      continue;
    }
    if (tag === "li") {
      const index = openIndex("li", ["ul", "ol"]);
      if (index >= 0) closeFrom(index, at);
    } else if (CLOSES_PARAGRAPH.has(tag)) {
      const index = openIndex("p", ["td", "th", "li", "div", "blockquote", "button", "object"]);
      if (index >= 0) closeFrom(index, at);
    }
    const parent = stack[stack.length - 1] ?? null;
    const element: HtmlElement = {
      tag,
      attrs: match[3],
      start: at,
      innerStart: after,
      innerEnd: after,
      end: after,
      parent,
      children: [],
    };
    (parent?.children ?? roots).push(element);
    if (VOID_TAGS.has(tag)) continue;
    if (RAW_TAGS.has(tag)) {
      const close = new RegExp(`</${tag}\\s*>`, "gi");
      close.lastIndex = after;
      const found = close.exec(html);
      // `<iframe … />` bez pary nie może połknąć reszty wpisu.
      if (!found) continue;
      element.innerEnd = found.index;
      element.end = found.index + found[0].length;
      re.lastIndex = element.end;
      continue;
    }
    stack.push(element);
  }
  closeFrom(0, html.length);
  return { html, children: roots };
}

export const innerHtml = (tree: HtmlTree, el: HtmlElement): string =>
  tree.html.slice(el.innerStart, el.innerEnd);
export const outerHtml = (tree: HtmlTree, el: HtmlElement): string =>
  tree.html.slice(el.start, el.end);

/** Wszystkie elementy poddrzewa w kolejności dokumentu. */
export function descendants(node: { children: HtmlElement[] }): HtmlElement[] {
  const out: HtmlElement[] = [];
  const pending = [...node.children].reverse();
  let el: HtmlElement | undefined;
  while ((el = pending.pop())) {
    out.push(el);
    for (let i = el.children.length - 1; i >= 0; i -= 1) pending.push(el.children[i]);
  }
  return out;
}

export function findTag(
  node: { children: HtmlElement[] },
  ...tags: readonly string[]
): HtmlElement | undefined {
  return descendants(node).find((el) => tags.includes(el.tag));
}

/** Wartość atrybutu z rozwiniętymi encjami; `null`, gdy go nie ma. */
export function attribute(el: HtmlElement, name: string): string | null {
  const re = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (const match of el.attrs.matchAll(re)) {
    if (match[1].toLowerCase() !== name) continue;
    return decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return null;
}

export const hasClass = (el: HtmlElement, name: string): boolean =>
  (attribute(el, "class") ?? "").split(/\s+/).includes(name);

/** HTML bez wskazanych elementów (np. akapit bez ramki filmu, lista bez podlist). */
export function withoutElements(
  tree: HtmlTree,
  range: Pick<HtmlElement, "innerStart" | "innerEnd">,
  removed: readonly HtmlElement[],
): string {
  let out = "";
  let cursor = range.innerStart;
  for (const el of [...removed].sort((a, b) => a.start - b.start)) {
    if (el.start < cursor || el.end > range.innerEnd) continue;
    out += tree.html.slice(cursor, el.start);
    cursor = el.end;
  }
  return out + tree.html.slice(cursor, range.innerEnd);
}

export const stripComments = (html: string): string => html.replace(new RegExp(COMMENT, "g"), "");

const ANY_TAG = /<\/?[a-z][^>]*>/gi;

/** Czysty tekst w jednym wierszu. */
export function plainText(html: string): string {
  return decodeHtmlEntities(
    stripComments(html)
      .replace(/<br\b[^>]*>/gi, " ")
      .replace(ANY_TAG, ""),
  )
    .replace(/[\s\u00a0]+/g, " ")
    .trim();
}

/** Czysty tekst z zachowanym podziałem na wiersze i akapity. */
export function plainLines(html: string): string {
  const text = stripComments(html)
    .replace(/\s+/g, " ")
    .replace(/ ?<br\b[^>]*> ?/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr|figcaption)\s*>/gi, "\n")
    .replace(ANY_TAG, "");
  return decodeHtmlEntities(text)
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Tekst z zachowanymi odstępami i wierszami - kod, wiersz, preformatted. */
export function verbatimText(html: string): string {
  return decodeHtmlEntities(html.replace(/<br\b[^>]*>/gi, "\n").replace(ANY_TAG, ""));
}
