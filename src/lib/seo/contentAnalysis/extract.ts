// Rozbiór dokumentów redakcyjnych na szkielet (`ContentOutline`).
//
// Bloki i widgety mają kilkadziesiąt typów, a nowe dochodzą. Dlatego rozbiór
// jest dwustopniowy: typy o szczególnej roli (nagłówek, lista, FAQ, tabela,
// obraz, przycisk) mają własną obsługę, a cała reszta przechodzi przez jedną
// ogólną ścieżkę po znanych nazwach pól. Nowy widget z polem `title_pl` jest
// więc od razu oceniany, zamiast po cichu wypaść z analizy.
import { headingLevel } from "@/lib/blocks/headingLevel";
import { blocksInOrder, visibleBlocks } from "@/lib/blocks/nested";
import type { Block, BlocksDoc } from "@/lib/blocks/types";
import { evaluateAccess, GUEST_ACCESS_CONTEXT } from "@/lib/builder/accessControl";
import type {
  AdvancedSettings,
  BuilderDocument,
  ColumnNode,
  WidgetNode,
} from "@/lib/builder/types";
import {
  addDisclosure,
  addHtml,
  addText,
  collapse,
  emptyOutline,
  fragmentText,
  hasContent,
  type ContentOutline,
} from "./outline";
import type { AnalysisLang } from "./types";

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);

/** Czyta pole w ocenianym języku. Drugi język NIE zastępuje pustego pola: brak tłumaczenia to brak treści. */
type Reader = (source: Rec, key: string) => unknown;
const readPlain: Reader = (source, key) => source[key];
const readLocalized =
  (lang: AnalysisLang): Reader =>
  (source, key) =>
    `${key}_pl` in source || `${key}_en` in source ? source[`${key}_${lang}`] : source[key];

/* ── Ogólna ścieżka ──────────────────────────────────────────────────────── */

/** Pola z tekstem dla czytelnika, w kolejności, w jakiej zwykle stoją w bloku. */
const TEXT_KEYS = [
  "eyebrow",
  "kicker",
  "badge",
  "category",
  "title",
  "label",
  "name",
  "role",
  "position",
  "subtitle",
  "intro",
  "before",
  "after",
  "date",
  "description",
  "desc",
  "summary",
  "excerpt",
  "html",
  "text",
  "body",
  "content",
  "message",
  "quote",
  "bio",
  "fullBio",
  "caption",
  "note",
  "feature",
  "doneText",
] as const;
const ITEM_KEYS = [
  "items",
  "entries",
  "tabs",
  "criteria",
  "plans",
  "members",
  "cards",
  "slides",
  "steps",
  "perks",
  "quotes",
  "stats",
  "logos",
  "images",
] as const;
const STRING_LIST_KEYS = ["features", "pros", "cons", "values", "points"] as const;

const CTA_LABELS = [
  "ctaLabel",
  "cta",
  "buttonLabel",
  "buttonText",
  "linkLabel",
  "action",
  "secondaryLabel",
] as const;
const CTA_HREFS = ["ctaHref", "ctaUrl", "buttonHref", "buttonUrl", "href", "url", "link"] as const;

const IMAGE_KEYS = ["image", "imageUrl", "src", "avatar", "photo", "bgImage"] as const;
const ALT_KEYS = ["alt", "imageAlt"] as const;

function hrefOf(value: unknown): string {
  if (isRec(value)) return str(value.href) || str(value.url);
  return str(value);
}

function addCta(source: Rec, read: Reader, out: ContentOutline, labels: readonly string[]): void {
  const href = CTA_HREFS.map((k) => hrefOf(read(source, k)).trim()).find(Boolean);
  if (!href) return;
  const text = labels.map((k) => fragmentText(str(read(source, k)))).find(Boolean);
  if (text) out.links.push({ text, href, cta: true });
}

/** Obraz liczymy tylko, gdy model ma pole na opis - inaczej redaktor nie ma czego poprawić. */
function addImage(source: Rec, read: Reader, out: ContentOutline): void {
  const altKey = ALT_KEYS.find((k) => k in source || `${k}_pl` in source || `${k}_en` in source);
  if (!altKey) return;
  const src = [...IMAGE_KEYS, "url"].map((k) => str(source[k]).trim()).find(Boolean);
  if (src) out.nodes.push({ kind: "image", alt: collapse(str(read(source, altKey))) });
}

function addGeneric(source: Rec, read: Reader, out: ContentOutline, depth = 0): void {
  for (const key of TEXT_KEYS) {
    const value = read(source, key);
    if (typeof value === "string" && value.trim()) addText(value, out);
  }
  for (const key of STRING_LIST_KEYS) {
    const value = read(source, key);
    if (!Array.isArray(value)) continue;
    const items = value.map((v) => fragmentText(str(v))).filter(Boolean);
    if (items.length > 0) out.nodes.push({ kind: "list", items, ordered: false });
  }
  addImage(source, read, out);
  addCta(source, read, out, CTA_LABELS);
  if (depth > 2) return;
  for (const key of ITEM_KEYS) {
    for (const item of recs(read(source, key))) addGeneric(item, read, out, depth + 1);
  }
}

/* ── Bloki (edytor artykułu) ─────────────────────────────────────────────── */

const ACTION_BLOCKS: ReadonlySet<string> = new Set([
  "newsletter",
  "contact-form",
  "register-form",
  "poll",
]);
const DYNAMIC_BLOCKS: ReadonlySet<string> = new Set([
  "latest-posts",
  "query-loop",
  "related-posts",
  "more-posts",
  "post-navigation-link",
  "navigation",
]);
const DATA_BLOCKS: ReadonlySet<string> = new Set([
  "chart",
  "data-map",
  "stats-counter",
  "progress",
  "post-stats",
]);
/** Narzędzia strony i dane bez tekstu redakcji. */
const SILENT_BLOCKS: ReadonlySet<string> = new Set([
  "code",
  "embed",
  "video",
  "separator",
  "spacer",
  "page-break",
  "toc",
  "social-icons",
  "search",
  "site-title",
  "site-tagline",
  "site-logo",
  "post-title",
  "breadcrumbs",
  "share-buttons",
  "loginout",
  "login-form",
  "lost-password-form",
  "reset-password-form",
]);

function addBlock(block: Block, out: ContentOutline): void {
  const data = block.data as Rec;
  const type: string = block.type;
  if (ACTION_BLOCKS.has(type)) out.actions++;
  if (DYNAMIC_BLOCKS.has(type)) out.dynamicLinks++;
  if (DATA_BLOCKS.has(type)) out.dataViews++;
  if (SILENT_BLOCKS.has(type)) return;
  switch (type) {
    case "heading":
      out.nodes.push({
        kind: "heading",
        level: headingLevel(data.level),
        text: fragmentText(str(data.text)),
      });
      return;
    case "paragraph":
    case "html":
      addHtml(str(data.html) || str(data.text), out);
      return;
    case "list": {
      const items = (Array.isArray(data.items) ? data.items : [])
        .map((item) => {
          const parsed = emptyOutline();
          addHtml(isRec(item) ? str(item.text) : str(item), parsed);
          out.links.push(...parsed.links);
          out.footnotes.push(...parsed.footnotes);
          return parsed.nodes
            .map((n) => ("text" in n ? n.text : ""))
            .join(" ")
            .trim();
        })
        .filter(Boolean);
      if (items.length > 0) out.nodes.push({ kind: "list", items, ordered: data.ordered === true });
      return;
    }
    case "quote":
    case "pullquote":
    case "xquote": {
      const text = fragmentText(str(data.text));
      const cite = fragmentText(str(data.cite) || str(data.via));
      if (text) out.nodes.push({ kind: "quote", text, cite });
      return;
    }
    case "faq":
      if (str(data.title)) addText(str(data.title), out);
      for (const item of recs(data.items)) {
        addDisclosure(
          str(item.q) || str(item.question),
          str(item.a) || str(item.answer),
          out,
          true,
        );
      }
      return;
    case "accordion":
    case "tabs":
      for (const item of recs(data.items)) {
        addDisclosure(str(item.title) || str(item.label), str(item.body), out);
      }
      return;
    case "spoiler":
    case "details":
      addDisclosure(str(data.summary), str(data.html) || str(data.body), out);
      return;
    case "table": {
      const cells = (Array.isArray(data.rows) ? data.rows : [])
        .flatMap((row) => (Array.isArray(row) ? row : []))
        .map((cell) => fragmentText(isRec(cell) ? str(cell.text) || str(cell.html) : str(cell)))
        .filter(Boolean);
      if (cells.length > 0) out.nodes.push({ kind: "table", cells });
      return;
    }
    case "comparison-table": {
      const columns = Array.isArray(data.columns) ? data.columns : [];
      const cells = [
        ...columns,
        ...recs(data.rows).flatMap((r) => [
          r.feature,
          ...(Array.isArray(r.values) ? r.values : []),
        ]),
      ]
        .map((cell) => fragmentText(str(cell)))
        .filter(Boolean);
      if (cells.length > 0) out.nodes.push({ kind: "table", cells });
      return;
    }
    case "step-list":
    case "timeline": {
      if (str(data.title)) addText(str(data.title), out);
      const items = recs(data.items)
        .map((i) =>
          collapse([i.date, i.title, i.description].map((v) => fragmentText(str(v))).join(" ")),
        )
        .filter(Boolean);
      if (items.length > 0) out.nodes.push({ kind: "list", items, ordered: type === "step-list" });
      return;
    }
    case "button":
      addCta(data, readPlain, out, ["label"]);
      return;
    case "buttons":
      for (const item of recs(data.items)) addCta(item, readPlain, out, ["label"]);
      return;
    case "image":
      addImage(data, readPlain, out);
      if (str(data.caption)) addText(str(data.caption), out);
      return;
    default:
      addGeneric(data, readPlain, out);
  }
}

export function addBlocks(doc: unknown, out: ContentOutline): void {
  const blocks = Array.isArray(doc)
    ? doc
    : isRec(doc)
      ? (doc as unknown as BlocksDoc).blocks
      : null;
  if (!Array.isArray(blocks)) return;
  const safe = blocks.filter(
    (b): b is Block => isRec(b) && typeof b.type === "string" && isRec(b.data),
  );
  for (const block of blocksInOrder(visibleBlocks(safe))) addBlock(block, out);
}

/* ── Kreator stron ───────────────────────────────────────────────────────── */

const ACTION_WIDGETS: ReadonlySet<string> = new Set([
  "newsletter",
  "contact",
  "contact-form",
  "join-us",
  "customize-interests",
  "onboarding-form",
  "register-form",
  "donations",
  "meeting-booking",
  "pricing",
]);
const DYNAMIC_WIDGETS: ReadonlySet<string> = new Set([
  "carousel",
  "post-list",
  "progress-carousel",
  "circular-carousel",
  "categories",
  "tags",
  "slider",
  "news-ticker",
  "trending-now",
  "rated-list",
  "tailored-must-reads",
  "event-list",
  "event-schedule",
  "podcast-latest",
  "club-card",
  "club-threads",
  "club-hub",
  "web-stories-carousel",
  "menu",
  "mega-menu",
  "hot-topic-bar",
  "dark-featured-card",
  "post-breadcrumbs",
  "speakers",
  "author-profile-card",
]);
const DATA_WIDGETS: ReadonlySet<string> = new Set([
  "chart",
  "data-map",
  "world-map",
  "counter",
  "feature-sankey",
  "feature-compare",
  "feature-risk-matrix",
  "feature-indicator",
  "feature-network",
]);
const SILENT_WIDGETS: ReadonlySet<string> = new Set([
  "divider",
  "spacer",
  "icon",
  "map",
  "video",
  "tts",
  "toc",
  "search-form",
  "search-button",
  "ad-slot",
  "lang-switcher",
  "theme-toggle",
  "account-link",
  "social-icons",
  "copyright",
  "login-form",
  "lost-password-form",
  "reset-password-form",
]);

const levelOf = (tag: unknown): number | null => {
  const m = /^h([1-6])$/i.exec(str(tag).trim());
  return m ? Number(m[1]) : null;
};

const firstOf = (value: unknown): string => (Array.isArray(value) ? str(value[0]) : "");

function addWidget(widget: WidgetNode, lang: AnalysisLang, out: ContentOutline): void {
  const content = (widget.content ?? {}) as Rec;
  const read = readLocalized(lang);
  const text = (key: string) => str(read(content, key));
  const heading = (value: string, level: number | null) => {
    const clean = fragmentText(value);
    if (!clean) return;
    out.nodes.push(
      level === null ? { kind: "label", text: clean } : { kind: "heading", level, text: clean },
    );
  };
  if (ACTION_WIDGETS.has(widget.type)) out.actions++;
  if (DYNAMIC_WIDGETS.has(widget.type)) out.dynamicLinks++;
  if (DATA_WIDGETS.has(widget.type)) out.dataViews++;
  if (SILENT_WIDGETS.has(widget.type)) return;

  switch (widget.type) {
    case "heading":
      // Puste pole `tag` renderuje się jako H2 (domyślna wartość widgetu).
      heading(text("text"), str(content.tag) ? levelOf(content.tag) : 2);
      return;
    case "animated-heading": {
      const middle =
        str(content.mode) === "rotate" ? firstOf(read(content, "rotateWords")) : text("highlight");
      heading(
        [text("textBefore"), middle, text("textAfter")].join(" "),
        str(content.tag) ? levelOf(content.tag) : 2,
      );
      return;
    }
    case "text-rotate":
      heading(
        [text("before"), firstOf(read(content, "texts")), text("after")].join(" "),
        str(content.tag) ? levelOf(content.tag) : 2,
      );
      return;
    case "text":
    case "feature-methodology":
      if (text("title")) addText(text("title"), out);
      addHtml(text("html"), out);
      return;
    case "rich-text": {
      const doc = isRec(content.doc) ? content.doc[lang] : null;
      addBlocks(doc, out);
      return;
    }
    case "accordion":
      for (const item of recs(content.items)) {
        addDisclosure(str(read(item, "q")), str(read(item, "a")), out);
      }
      return;
    case "tabs":
      for (const item of recs(content.tabs)) {
        addDisclosure(str(read(item, "label")), str(read(item, "html")), out);
      }
      return;
    case "timeline": {
      const items = recs(content.entries)
        .map((e) =>
          collapse(["date", "title", "desc"].map((k) => fragmentText(str(read(e, k)))).join(" ")),
        )
        .filter(Boolean);
      if (items.length > 0) out.nodes.push({ kind: "list", items, ordered: false });
      return;
    }
    case "testimonial": {
      const quote = fragmentText(text("quote"));
      const cite = collapse(`${str(content.author)} ${fragmentText(text("role"))}`);
      if (quote) out.nodes.push({ kind: "quote", text: quote, cite });
      return;
    }
    case "button":
      addCta(content, read, out, ["label"]);
      return;
    case "feature-sources":
      // Wiersz: „Typ; Rok; Tytuł; Wydawca; URL”, pola dwujęzyczne rozdziela `|`.
      if (text("title")) addText(text("title"), out);
      for (const line of str(content.entries).split("\n")) {
        const parts = line.split(";").map((p) => p.trim());
        const href = parts[4] ?? "";
        const [pl, en] = (parts[2] ?? "").split("|");
        const title = (lang === "en" ? en : pl) || pl || "";
        if (href && title) out.links.push({ text: title, href, cta: false });
      }
      return;
    default:
      heading(text("heading"), 2);
      addGeneric(content, read, out);
  }
}

/** Ukryte na każdym urządzeniu albo tylko dla zalogowanych = niewidoczne dla wyszukiwarki. */
function isPublic(advanced: AdvancedSettings | undefined): boolean {
  const hide = advanced?.hideOn;
  if (hide?.desktop && hide.tablet && hide.mobile) return false;
  return evaluateAccess(advanced?.access, GUEST_ACCESS_CONTEXT);
}

export function addBuilder(doc: unknown, lang: AnalysisLang, out: ContentOutline): void {
  const list = isRec(doc) ? (doc as unknown as BuilderDocument).sections : null;
  if (!Array.isArray(list)) return;
  const addColumn = (column: ColumnNode | null | undefined) => {
    if (!column || !isPublic(column.advanced)) return;
    for (const widget of Array.isArray(column.children) ? column.children : []) {
      if (widget && isPublic(widget.advanced)) addWidget(widget, lang, out);
    }
  };
  for (const section of list) {
    if (!section || !isPublic(section.advanced)) continue;
    for (const child of Array.isArray(section.children) ? section.children : []) {
      if (!child || !isPublic(child.advanced)) continue;
      if (child.kind === "column") addColumn(child);
      else
        for (const column of Array.isArray(child.columns) ? child.columns : []) addColumn(column);
    }
  }
}

export interface ContentSource {
  html?: string | null;
  blocks?: unknown;
  builder?: unknown;
}

/**
 * Szkielet treści jednego języka. Strona renderuje dokładnie jeden silnik,
 * więc bierzemy pierwszy niepusty: kreator, bloki, HTML.
 */
export function extractOutline(source: ContentSource, lang: AnalysisLang): ContentOutline {
  const builder = emptyOutline();
  addBuilder(source.builder, lang, builder);
  if (hasContent(builder)) return builder;
  const blocks = emptyOutline();
  addBlocks(source.blocks, blocks);
  if (hasContent(blocks)) return blocks;
  const html = emptyOutline();
  if (source.html) addHtml(source.html, html);
  return html;
}
