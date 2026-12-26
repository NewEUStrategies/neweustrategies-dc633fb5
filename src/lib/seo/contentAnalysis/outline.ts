// Jeden znormalizowany szkielet treści dla trzech modeli zapisu (HTML, bloki,
// kreator stron). Reguły silnika widzą WYŁĄCZNIE szkielet, więc ta sama treść
// dostaje ten sam wynik niezależnie od edytora, w którym powstała.
import {
  attribute,
  descendants,
  innerHtml,
  parseHtml,
  withoutElements,
} from "@/lib/blocks/htmlTree";
import type { HtmlElement, HtmlTree } from "@/lib/blocks/htmlTree";
import { decodeHtmlEntities, visibleHtml } from "@/lib/seo/headingValidation";
import { isQuestionHeading } from "@/lib/seo/zeroClick";
import { containsFootnoteMarkup, normalizeLegacyFootnoteHtml } from "@/lib/footnotes";

export type OutlineNode =
  | { kind: "heading"; level: number; text: string }
  /** Proza - tylko ona wchodzi do wskaźników czytelności. */
  | { kind: "paragraph"; text: string }
  /** Krótki napis interfejsu (podpis, etykieta, komórka): liczy się do tematu, nie do prozy. */
  | { kind: "label"; text: string }
  | { kind: "list"; items: string[]; ordered: boolean }
  | { kind: "table"; cells: string[] }
  | { kind: "quote"; text: string; cite: string }
  | { kind: "image"; alt: string }
  | { kind: "faq"; question: string; answer: string };

export interface OutlineLink {
  text: string;
  href: string;
  /** Przycisk albo link w bloku wezwania do działania. */
  cta: boolean;
}

export interface ContentOutline {
  nodes: OutlineNode[];
  links: OutlineLink[];
  /** Treść przypisów `[fn]…[/fn]` - to także wskazanie źródła. */
  footnotes: string[];
  /** Tekst ukryty stylem - czytelnik go nie widzi, a wyszukiwarka tak. */
  hiddenText: string[];
  /** Formularze i widgety, które same są działaniem (zapis, kontakt, rezerwacja). */
  actions: number;
  /** Listy treści składane przy wyświetleniu - dają linki wewnętrzne, których tu nie znamy. */
  dynamicLinks: number;
  /** Wykresy, mapy i tablice wskaźników - dane pokazane poza zdaniami. */
  dataViews: number;
}

export const emptyOutline = (): ContentOutline => ({
  nodes: [],
  links: [],
  footnotes: [],
  hiddenText: [],
  actions: 0,
  dynamicLinks: 0,
  dataViews: 0,
});

export const collapse = (text: string): string => text.replace(/[\s\u00a0]+/g, " ").trim();

const ANY_TAG = /<\/?[a-z][^<>]*>/gi;
/** Tekst fragmentu: znacznik blokowy i `<br>` rozdzielają słowa, znacznik w środku słowa - nie. */
const SEPARATORS =
  /<(?:br|hr|\/(?:p|div|li|h[1-6]|blockquote|t[dhr]|figcaption|summary))\b[^<>]*>/gi;

export function fragmentText(html: string): string {
  if (!html.includes("<") && !html.includes("&")) return collapse(html);
  return collapse(decodeHtmlEntities(html.replace(SEPARATORS, " ").replace(ANY_TAG, "")));
}

const FOOTNOTE = /\[fn\]([\s\S]*?)\[\/fn\]/g;

/** Wyjmuje przypisy z tekstu: nie są prozą, ale ich treść jest źródłem. */
export function takeFootnotes(html: string, outline: ContentOutline): string {
  if (!containsFootnoteMarkup(html)) return html;
  return normalizeLegacyFootnoteHtml(html).replace(FOOTNOTE, (_raw, note: string) => {
    if (fragmentText(note)) outline.footnotes.push(note);
    return "";
  });
}

const HIDDEN_STYLE =
  /(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px|em|rem|%)?\s*(?:;|$)|opacity\s*:\s*0\s*(?:;|$)|text-indent\s*:\s*-\d{3,})/i;

function isHiddenElement(el: HtmlElement): boolean {
  const style = attribute(el, "style");
  return (style !== null && HIDDEN_STYLE.test(style)) || attribute(el, "hidden") !== null;
}

const SKIPPED = new Set([
  "pre",
  "code",
  "svg",
  "math",
  "canvas",
  "audio",
  "video",
  "object",
  "form",
]);
const TRANSPARENT = new Set(
  "div section article main header footer aside figure center body html details".split(" "),
);

const NAMED_LISTS = new Set(["ul", "ol"]);

/** Tekst elementu listy bez list zagnieżdżonych (te są osobnym węzłem). */
function itemText(tree: HtmlTree, li: HtmlElement): string {
  const nested = descendants(li).filter((d) => NAMED_LISTS.has(d.tag));
  return fragmentText(withoutElements(tree, li, nested));
}

function pushImages(el: { children: HtmlElement[] }, out: ContentOutline): void {
  for (const img of descendants(el)) {
    if (img.tag === "img")
      out.nodes.push({ kind: "image", alt: collapse(attribute(img, "alt") ?? "") });
  }
}

function pushParagraph(text: string, out: ContentOutline): void {
  if (text) out.nodes.push({ kind: "paragraph", text });
}

function walkHtml(tree: HtmlTree, node: { children: HtmlElement[] }, out: ContentOutline): void {
  for (const el of node.children) {
    if (isHiddenElement(el)) {
      const text = fragmentText(innerHtml(tree, el));
      if (text) out.hiddenText.push(text);
      continue;
    }
    const heading = /^h([1-6])$/.exec(el.tag);
    if (heading) {
      out.nodes.push({
        kind: "heading",
        level: Number(heading[1]),
        text: fragmentText(innerHtml(tree, el)),
      });
    } else if (el.tag === "p") {
      pushParagraph(fragmentText(innerHtml(tree, el)), out);
      pushImages(el, out);
    } else if (NAMED_LISTS.has(el.tag)) {
      const items = el.children
        .filter((c) => c.tag === "li")
        .map((li) => itemText(tree, li))
        .filter(Boolean);
      if (items.length > 0) out.nodes.push({ kind: "list", items, ordered: el.tag === "ol" });
      for (const li of el.children) {
        walkHtml(tree, { children: li.children.filter((c) => NAMED_LISTS.has(c.tag)) }, out);
      }
      pushImages(el, out);
    } else if (el.tag === "table") {
      const cells = descendants(el)
        .filter((c) => c.tag === "td" || c.tag === "th")
        .map((c) => fragmentText(innerHtml(tree, c)))
        .filter(Boolean);
      if (cells.length > 0) out.nodes.push({ kind: "table", cells });
    } else if (el.tag === "blockquote") {
      const cites = descendants(el).filter((c) => c.tag === "cite" || c.tag === "footer");
      const text = fragmentText(withoutElements(tree, el, cites));
      const cite = cites.length > 0 ? fragmentText(innerHtml(tree, cites[0])) : "";
      if (text) out.nodes.push({ kind: "quote", text, cite });
    } else if (el.tag === "img") {
      out.nodes.push({ kind: "image", alt: collapse(attribute(el, "alt") ?? "") });
    } else if (el.tag === "figcaption" || el.tag === "summary") {
      const text = fragmentText(innerHtml(tree, el));
      if (text) out.nodes.push({ kind: "label", text });
    } else if (SKIPPED.has(el.tag)) {
      continue;
    } else if (TRANSPARENT.has(el.tag)) {
      // Tekst wpisany wprost w `<div>` (wklejka) też jest akapitem.
      const own = fragmentText(withoutElements(tree, el, el.children.filter(isBlock)));
      if (own) pushParagraph(own, out);
      walkHtml(tree, { children: el.children.filter((c) => isBlock(c) || c.tag === "img") }, out);
    }
  }
}

const BLOCK_TAGS = new Set([
  ..."p h1 h2 h3 h4 h5 h6 ul ol table blockquote figcaption summary".split(" "),
  ...SKIPPED,
  ...TRANSPARENT,
]);
const isBlock = (el: HtmlElement): boolean => BLOCK_TAGS.has(el.tag);

/** Dokłada treść z HTML-a (albo zwykłego tekstu) do szkieletu. */
export function addHtml(raw: string, out: ContentOutline): void {
  const source = takeFootnotes(visibleHtml(raw), out);
  if (!source.trim()) return;
  const tree = parseHtml(source);
  // Tekst poza blokami (edytor klasyczny, wklejka bez `<p>`): akapit na wiersz.
  const loose = withoutElements(
    tree,
    { innerStart: 0, innerEnd: source.length },
    tree.children.filter(isBlock),
  );
  const looseParagraphs = loose
    .split(/\n{2,}|(?:<br\b[^<>]*>\s*){2,}/i)
    .map(fragmentText)
    .filter(Boolean);
  const startsLoose = tree.children.findIndex(isBlock) !== 0;
  if (startsLoose) for (const text of looseParagraphs) pushParagraph(text, out);
  walkHtml(tree, { children: tree.children.filter((c) => isBlock(c) || c.tag === "img") }, out);
  if (!startsLoose) for (const text of looseParagraphs) pushParagraph(text, out);
  for (const el of descendants(tree)) {
    if (el.tag !== "a") continue;
    const href = attribute(el, "href")?.trim();
    if (href) out.links.push({ text: fragmentText(innerHtml(tree, el)), href, cta: false });
  }
}

/** Ile słów odróżnia zdanie od napisu interfejsu, gdy pole nie mówi, czym jest. */
const PROSE_WORDS = 9;

/** Tekst pola o nieznanej roli: HTML → pełny rozbiór, zdanie → proza, reszta → napis. */
export function addText(value: string, out: ContentOutline): void {
  if (/<[a-z]/i.test(value) || value.includes("[fn]")) {
    addHtml(value, out);
    return;
  }
  const text = fragmentText(value);
  if (!text) return;
  const prose = text.split(" ").length >= PROSE_WORDS;
  out.nodes.push(prose ? { kind: "paragraph", text } : { kind: "label", text });
}

/** Para pytanie-odpowiedź; tytuł, który nie jest pytaniem, to zwykła sekcja rozwijana. */
export function addDisclosure(
  title: string,
  body: string,
  out: ContentOutline,
  alwaysFaq = false,
): void {
  const question = fragmentText(title);
  const parsed = emptyOutline();
  addHtml(body, parsed);
  const answer = parsed.nodes
    .map((node) => nodeText(node))
    .filter(Boolean)
    .join(" ");
  if (question && answer && (alwaysFaq || isQuestionHeading(question))) {
    out.nodes.push({ kind: "faq", question, answer });
  } else {
    if (question) out.nodes.push({ kind: "label", text: question });
    out.nodes.push(...parsed.nodes);
  }
  out.links.push(...parsed.links);
  out.footnotes.push(...parsed.footnotes);
  out.hiddenText.push(...parsed.hiddenText);
}

/** Cały tekst węzła jednym ciągiem. */
export function nodeText(node: OutlineNode): string {
  switch (node.kind) {
    case "list":
      return node.items.join(" ");
    case "table":
      return node.cells.join(" ");
    case "quote":
      return node.cite ? `${node.text} ${node.cite}` : node.text;
    case "faq":
      return `${node.question} ${node.answer}`;
    case "image":
      return "";
    default:
      return node.text;
  }
}

/** Cała treść do czytania, węzeł w wierszu. */
export const outlineText = (outline: ContentOutline): string =>
  outline.nodes.map(nodeText).filter(Boolean).join("\n");

export interface OutlineSection {
  /** Nagłówek otwierający; `null` dla wstępu. */
  heading: { level: number; text: string } | null;
  nodes: OutlineNode[];
}

/** Dzieli szkielet na sekcje po nagłówkach dowolnego poziomu. */
export function sections(outline: ContentOutline): OutlineSection[] {
  const out: OutlineSection[] = [{ heading: null, nodes: [] }];
  for (const node of outline.nodes) {
    if (node.kind === "heading") out.push({ heading: node, nodes: [] });
    else out[out.length - 1].nodes.push(node);
  }
  return out;
}

export const headingsOf = (outline: ContentOutline): Array<{ level: number; text: string }> =>
  outline.nodes.flatMap((n) => (n.kind === "heading" ? [{ level: n.level, text: n.text }] : []));

/** Akapity prozy razem z odpowiedziami FAQ - to, co czytelnik czyta zdaniami. */
export const proseOf = (outline: ContentOutline): string[] =>
  outline.nodes.flatMap((n) =>
    n.kind === "paragraph" ? [n.text] : n.kind === "faq" ? [n.answer] : [],
  );

/** Czy szkielet ma cokolwiek do oceny. */
export const hasContent = (outline: ContentOutline): boolean =>
  outline.nodes.some((n) => n.kind !== "image" && nodeText(n).length > 0);
