// Silnik przypisów `[fn]…[/fn]` - JEDYNE źródło prawdy dla całej aplikacji.
// Obsługuje trzy silniki treści (builder / blocks / html) i widok kanwy admina.
//
// Kontrakt wyjścia - marker jest odsyłaczem, więc działa na dotyk i z klawiatury:
//
//   TREŚĆ DOKUMENTU (domyślnie; ma sekcję końcową `<FootnotesList>`):
//     <sup class="fn-ref"><a href="#fn-N" id="fnref-N" data-fn="N"
//          aria-describedby="footnotes-heading" role="doc-noteref">[N]</a></sup>
//
//   GLOBALNY WIDGET (`processWidgetFootnotes`): to samo z `data-fn-local="<id widgetu>"`.
//     Notę pokazuje dymek tego widgetu, a nie dymek strony, bo treść przychodzi z bazy
//     już po przygotowaniu dokumentu. Bez pozycji w sekcji końcowej (`anchored: false`)
//     marker wskazuje sam siebie, a jego `id` ma przedrostek widgetu.
//
// Reguły:
// - `[fn]  [/fn]` (pusto po trim) → drop bez zużycia numeru.
// - jeden kolektor = jedna ciągła numeracja; osobny kolektor = numeracja od nowa.
//   `prepareContentForRender` daje builderowi i HTML-owi OSOBNE kolektory, bo
//   renderowany jest zawsze dokładnie jeden silnik.
// - marker nie ma `title`: treść pokazuje wyłącznie wspólny tooltip aplikacji, bez
//   konkurującego natywnego dymka przeglądarki.
// - sanityzacja treści przypisu happens przy renderze `<FootnotesList>`, nie tu.

import type { BuilderDocument, ColumnNode, WidgetNode, Json } from "./builder/types";
import { WIDGET_TEXT_FIELDS, localizedKeys } from "./builder/widgetTextFields";

export type Footnote = { id: number; html: string };

const FN_RE = /\[fn\]([\s\S]*?)\[\/fn\]/g;

// --- Legacy WordPress (plugin "Footnotes Made Easy" / footnote_referrer) ---
//
// Zaimportowane wpisy niosą taki markup:
//   <span class="footnote_referrer"><a …><sup …>[12]</sup></a>
//     <span class="footnote_tooltip">A. Legucka, <em>…</em>, str. 33-34</span>
//   </span><script>…jQuery tooltip…</script>
//
// Bez normalizacji treść dymka renderuje się DOSŁOWNIE w akapicie (zaraz za
// numerem przypisu) - dokładnie ten defekt widać na produkcji. Zamieniamy więc
// całość na nasz shortcode `[fn]…[/fn]`, dzięki czemu dalsza część potoku
// (marker + tooltip + sekcja "Przypisy źródłowe") działa identycznie jak dla
// treści pisanej w edytorze - łącznie z kursywą tytułu w dymku.
const WP_FN_RE =
  /<span[^>]*class="[^"]*footnote_referrer[^"]*"[^>]*>[\s\S]*?<span[^>]*class="[^"]*footnote_tooltip[^"]*"[^>]*>([\s\S]*?)<\/span>\s*<\/span>/gi;
const WP_FN_SCRIPT_RE = /<script[^>]*>[\s\S]*?footnote_plugin[\s\S]*?<\/script>/gi;

// Stary plugin WP dopisywał na końcu wpisu osobny, rozwijany kontener źródeł.
// Po migracji jego fragmenty mogą znajdować się w kilku kolejnych blokach HTML
// (nagłówek, tabela i skrypt zamykający). Kanoniczną listę generuje renderer,
// dlatego każdy z tych fragmentów musi zostać pominięty, inaczej użytkownik
// widzi dwie sekcje przypisów.
const WP_REFERENCE_BLOCK_HINT_RE =
  /(?:footnotes_reference_container|footnote_references_container|footnotes_table|footnote-reference-container|footnotes_plugin_reference_row|footnote_plugin_reference_|footnote_(?:expand|collapse|moveToAnchor)_reference_container)/i;

/** Rozpoznaje wyłącznie stary, końcowy kontener listy przypisów WordPress. */
export function isLegacyFootnoteReferenceHtml(html: unknown): boolean {
  return typeof html === "string" && WP_REFERENCE_BLOCK_HINT_RE.test(html);
}

// Stary plugin skracał treść dymka ("… Czytaj dalej"), a PEŁNY tekst trzymał
// dopiero w końcowej tabeli źródeł (którą ukrywamy). Dlatego przed normalizacją
// zbieramy z tej tabeli mapę `id odsyłacza -> pełna treść` i to ona wygrywa.
const WP_REF_ROW_RE =
  /<a[^>]*\bid=["']footnote_plugin_reference_([\w-]+)["'][^>]*>[\s\S]*?<\/a>\s*<\/th>\s*<td[^>]*class=["'][^"']*footnote_plugin_text[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi;
const WP_TOOLTIP_ID_RE = /id=["']footnote_plugin_tooltip(?:_text)?_([\w-]+)["']/i;
const WP_CONTINUE_RE =
  /<span[^>]*class=["'][^"']*footnote_tooltip_continue[^"']*["'][^>]*>[\s\S]*?<\/span>/gi;

/** Buduje mapę pełnych treści przypisów z końcowej tabeli źródeł WordPressa. */
export function collectWpFootnoteTexts(sources: Iterable<unknown>): Map<string, string> {
  const map = new Map<string, string>();
  for (const src of sources) {
    if (typeof src !== "string" || !src.includes("footnote_plugin_reference_")) continue;
    WP_REF_ROW_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = WP_REF_ROW_RE.exec(src)) !== null) {
      const text = String(m[2] ?? "")
        .replace(/\s+/g, " ")
        .trim();
      if (m[1] && text) map.set(m[1], text);
    }
  }
  return map;
}

/** Zamienia stary markup przypisów WP na kanoniczne `[fn]…[/fn]`. */
export function normalizeWpFootnoteHtml(html: string, texts?: Map<string, string>): string {
  if (!html.includes("footnote_")) return html;
  // Najpierw wycinamy przycisk "Czytaj dalej" - jego zagniezdzony <span>
  // przedwczesnie zamykalby dopasowanie tresci dymka.
  return html
    .replace(WP_FN_SCRIPT_RE, "")
    .replace(WP_CONTINUE_RE, "")
    .replace(WP_FN_RE, (m: string, inner: string) => {
      const key = WP_TOOLTIP_ID_RE.exec(m)?.[1];
      const full = key ? texts?.get(key) : undefined;
      const text = (full ?? String(inner ?? ""))
        .replace(WP_CONTINUE_RE, "")
        .replace(/(?:&nbsp;|\s)*(?:&#x2026;|&hellip;|…)\s*$/i, "")
        .trim();
      return text ? `[fn]${text}[/fn]` : "";
    });
}

// --- Przypisy z edytorów biurowych (MS Word, LibreOffice, Google Docs, pandoc) ---
//
// Wszystkie te eksporty dzielą jeden wzorzec: w treści jest odsyłacz-kotwica do
// bloku definicji na końcu dokumentu. Różnią się tylko nazwami identyfikatorów:
//
//   MS Word        <a href="#_ftn1" name="_ftnref1">…</a>  +  <div id="ftn1">…</div>
//   LibreOffice    <a class="sdfootnoteanc" href="#sdfootnote1sym">…</a>
//                                                          +  <div id="sdfootnote1">…</div>
//   Google Docs    <sup><a href="#ftnt1" id="ftnt_ref1">…</a></sup>
//                                                          +  <p><a id="ftnt1">…</a> treść</p>
//   pandoc/docx    <a class="footnote-ref" href="#fn1">…</a> +  <li id="fn1">…</li>
//
// Normalizujemy KAŻDY z nich do `[fn]…[/fn]` w miejscu odsyłacza i usuwamy blok
// definicji - dzięki temu w jednym wklejonym dokumencie mogą współistnieć różne
// rodzaje przypisów (także obok WP i naszego shortcode'u), a wyjście jest jedno.

type FnKind = "ftnt" | "ftn" | "sd" | "fn";

function normalizeKind(raw: string): FnKind {
  const k = raw.toLowerCase();
  if (k === "ftnt") return "ftnt";
  if (k === "sdfootnote") return "sd";
  if (k === "fn") return "fn";
  return "ftn"; // "ftn" oraz "_ftn"
}

const OFFICE_HINT_RE = /(_ftnref|_ftn\d|id=["']?ftn|sdfootnote|footnote-ref|ftnt_ref|ftnt\d)/i;

// Bloki definicji na końcu dokumentu (jeden wzorzec na eksporter).
const DEF_BLOCK_RES: RegExp[] = [
  /<div[^>]*\bid=["']?(_?ftn|sdfootnote|ftnt)(\d+)["']?[^>]*>([\s\S]*?)<\/div>/gi,
  /<li[^>]*\bid=["']?(fn)(\d+)["']?[^>]*>([\s\S]*?)<\/li>/gi,
  /<p[^>]*>\s*<a[^>]*\bid=["']?(ftnt|_?ftn)(\d+)["']?[^>]*>[\s\S]*?<\/a>([\s\S]*?)<\/p>/gi,
];

// Backlinki w bloku definicji ("↩", "[1]", symbol) - nie są treścią przypisu.
const DEF_BACKLINK_RE =
  /<a\b[^>]*href=["']#(?:_?ftnref|fnref|ftnt_ref|sdfootnote\d+anc)[^"']*["'][^>]*>[\s\S]*?<\/a>/gi;
const DEF_NAMED_ANCHOR_RE =
  /<a\b[^>]*\b(?:name|id)=["']?(?:_?ftn|ftnt|sdfootnote)\d+[^"'>\s]*["']?[^>]*>[\s\S]*?<\/a>/gi;
const DEF_STRIP_TAGS_RE = /<\/?(?:p|div|li|ol|ul|section|span|font|sup|hr|br)\b[^>]*>/gi;

function cleanDefinition(inner: string): string {
  return inner
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(DEF_BACKLINK_RE, "")
    .replace(DEF_NAMED_ANCHOR_RE, "")
    .replace(DEF_STRIP_TAGS_RE, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^\s*(?:\[\d+\]|\d+[.)]?|[*†‡])\s*/, "")
    .trim();
}

// Odsyłacz w treści; opcjonalnie owinięty w <sup> (Google Docs, pandoc).
const REF_RE =
  /(?:<sup\b[^>]*>\s*)?<a\b[^>]*href=["']#(ftnt|_?ftn|sdfootnote|fn)(\d+)[^"']*["'][^>]*>[\s\S]*?<\/a>(?:\s*<\/sup>)?/gi;

/** Zamienia przypisy z Worda/LibreOffice/Google Docs/pandoc na `[fn]…[/fn]`. */
export function normalizeOfficeFootnoteHtml(html: string): string {
  if (!OFFICE_HINT_RE.test(html)) return html;

  const defs = new Map<string, string>();
  let out = html;
  for (const re of DEF_BLOCK_RES) {
    re.lastIndex = 0;
    out = out.replace(re, (match, kind: string, num: string, inner: string) => {
      const text = cleanDefinition(inner ?? "");
      if (!text) return match;
      defs.set(`${normalizeKind(kind)}:${num}`, text);
      return "";
    });
  }
  if (defs.size === 0) return html;

  REF_RE.lastIndex = 0;
  out = out.replace(REF_RE, (match, kind: string, num: string) => {
    const text = defs.get(`${normalizeKind(kind)}:${num}`);
    return text ? `[fn]${text}[/fn]` : match;
  });

  // Puste kontenery po usuniętych definicjach (Word: mso-element:footnote-list,
  // pandoc: <section class="footnotes">) - żeby nie zostawiać sierot w treści.
  return out
    .replace(/<section[^>]*class=["'][^"']*footnotes[^"']*["'][^>]*>[\s\S]*?<\/section>/gi, "")
    .replace(/<div[^>]*mso-element:\s*footnote-list[^>]*>\s*(?:<hr[^>]*>)?\s*<\/div>/gi, "")
    .replace(/<(div|ol|ul)[^>]*>\s*<\/\1>/gi, "");
}

// --- Przypisy zapisane w treści na stałe (migracja `htmlToBuilder`) ---
//
// Stare wpisy mają w tekście gotowe numery i listę. Same pokazują się bez zmian.
// Dopisany obok `[fn]` liczyłby się drugi raz od 1, więc:
// - w tej samej treści stare wracają do `[fn]…[/fn]`: jedna numeracja, jedna lista,
// - gdy to niemożliwe (lista w innym widgecie, zmieniona ręcznie), nowe liczą się
//   dalej od najwyższego zapisanego numeru (`reserveBaked`).
const BAKED_SECTION_RE =
  /<section\b[^>]*>\s*<h2\b[^>]*\bdata-footnotes-title\b[\s\S]*?<\/ol>\s*<\/section>/i;
const BAKED_NOTE_RE =
  /<li\b[^>]*\bid="fn-(\d+)"[^>]*>\s*<span\b[^>]*\bdata-fn-marker\b[^>]*>[^<]*<\/span>\s*<span>([\s\S]*?)<\/span>\s*<a\b[^>]*\bdata-footnote-backlink\b[^>]*>[^<]*<\/a>\s*<\/li>/gi;
const BAKED_REF_RE = /<sup\b[^>]*>\s*<a\b[^>]*\bhref="#fn-(\d+)"[^>]*>[^<]*<\/a>\s*<\/sup>/gi;

function unbakeFootnotes(html: string): string {
  const section = html.includes("[fn]") ? BAKED_SECTION_RE.exec(html)?.[0] : undefined;
  if (!section) return html;
  const notes = new Map(Array.from(section.matchAll(BAKED_NOTE_RE), (m) => [m[1], m[2]]));
  const used = new Set<string>();
  const out = html.replace(section, "").replace(BAKED_REF_RE, (ref, id: string) => {
    if (!notes.has(id)) return ref;
    used.add(id);
    return `[fn]${notes.get(id)}[/fn]`;
  });
  // Lista znika tylko wtedy, gdy każda jej pozycja ma odsyłacz w tej treści.
  return used.size === section.split("<li").length - 1 ? out : html;
}

/**
 * Zajmuje numery, które treść ma zapisane na stałe - nowe `[fn]` ich nie powtórzą.
 * Zwykły odnośnik autora („zob. <a href="#fn-3">przypis 3</a>”) nie jest odsyłaczem:
 * liczony, przesuwał numerację i sam prowadził donikąd.
 */
function reserveBaked(html: string, col: FootnoteCounter): void {
  for (const re of [/\bid="fn(?:ref)?-(\d+)"/g, BAKED_REF_RE]) {
    for (const m of html.matchAll(re)) col.counter = Math.max(col.counter, Number(m[1]) + 1);
  }
}

/**
 * Jedno wejście dla wszystkich odmian obcych przypisów. Kolejność ma znaczenie
 * tylko o tyle, że każdy krok jest no-op dla markupu, którego nie dotyczy -
 * dlatego jeden dokument może mieszać WP, Worda i nasz `[fn]`.
 */
export function normalizeLegacyFootnoteHtml(html: string, texts?: Map<string, string>): string {
  // Jeżeli wywołujący nie wykonał pre-passu (np. zwykły HTML wpisu), pełna
  // tabela źródeł nadal może znajdować się w tym samym dokumencie. Zbieramy ją
  // automatycznie przed usunięciem legacy markupu, aby tooltip i lista końcowa
  // nigdy nie dziedziczyły skrótu „… Czytaj dalej”.
  const resolvedTexts = texts ?? collectWpFootnoteTexts([html]);
  return unbakeFootnotes(normalizeOfficeFootnoteHtml(normalizeWpFootnoteHtml(html, resolvedTexts)));
}

/** Czy string zawiera jakikolwiek rozpoznawany zapis przypisu. */
export function containsFootnoteMarkup(v: string): boolean {
  return v.includes("[fn]") || v.includes("footnote_") || OFFICE_HINT_RE.test(v);
}

/** Escape HTML dla wartości atrybutu. */
export function escapeAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Stateful kolektor - pozwala jednemu counterowi zszywać wiele wywołań
 * w kolejności dokumentu (builder → blocks → html).
 */
export interface FootnoteCounter {
  counter: number;
  notes: Footnote[];
  /** Przedrostek identyfikatorów dokumentu, który nie jest główną treścią strony. */
  scope?: string;
}

export function createCounter(start = 1, scope = ""): FootnoteCounter {
  return { counter: start, notes: [], ...(scope && { scope }) };
}

export interface ExpandOptions {
  /** `false` - noty nie ma w sekcji końcowej, więc marker wskazuje sam siebie. */
  anchored?: boolean;
  /** Globalny widget, którego dymek pokazuje noty (`<FootnoteTooltips owner>`). */
  owner?: string;
}

/**
 * Rozwija `[fn]…[/fn]` w stringu do markera i dopisuje przypisy do kolektora.
 * Puste (po trim) przypisy są cicho pomijane i nie zużywają numeru - dzięki
 * temu numeracja jest stabilna między silnikami.
 */
export function expandFootnotes(
  html: string,
  col: FootnoteCounter,
  opts: ExpandOptions = {},
): string {
  const { anchored = true, owner } = opts;
  const scope = col.scope ?? "";
  const local = owner === undefined ? "" : ` data-fn-local="${escapeAttr(owner)}"`;
  const source = normalizeLegacyFootnoteHtml(html);
  reserveBaked(source, col);
  return source.replace(FN_RE, (_m, inner: string) => {
    const text = String(inner ?? "").trim();
    if (!text) return "";
    const id = col.counter++;
    col.notes.push({ id, html: text });
    const ref = `${scope}fnref-${id}`;
    const link = anchored
      ? `href="#${scope}fn-${id}" id="${ref}" data-fn="${id}"${local} aria-describedby="${scope}footnotes-heading"`
      : `href="#${ref}" id="${ref}" data-fn="${id}"${local}`;
    return `<sup class="fn-ref"><a ${link} role="doc-noteref">[${id}]</a></sup>`;
  });
}

/**
 * Legacy wrapper - zwraca `{ html, notes }` z liczeniem od `startIndex`.
 * Zachowany dla wywołań które nie potrzebują wspólnego kolektora.
 */
export function processHtmlFootnotes(
  html: string,
  startIndex: number,
): { html: string; notes: Footnote[] } {
  const col = createCounter(startIndex);
  const out = expandFootnotes(html, col);
  return { html: out, notes: col.notes };
}

/**
 * Odzyskiwanie przypisów z ALREADY-RENDERED markupu (baked output).
 * Kompatybilne wstecz z RichHtmlView i migracją WP.
 */
export function parseBakedFootnotes(root: ParentNode): Footnote[] {
  const out: Footnote[] = [];
  const items = root.querySelectorAll('[data-footnotes-list] > li[id^="fn-"]');
  items.forEach((li) => {
    const id = Number(li.id.replace(/^fn-/, ""));
    if (!Number.isInteger(id) || id <= 0) return;
    let html = "";
    for (const child of Array.from(li.children)) {
      if (child.tagName === "SPAN" && !child.hasAttribute("data-fn-marker")) {
        html = child.innerHTML;
      }
    }
    if (html.trim()) out.push({ id, html });
  });
  return out;
}

// -------------------- Builder document walker --------------------

type MapHtml = (html: string) => string;

const expander =
  (col: FootnoteCounter, opts?: ExpandOptions): MapHtml =>
  (html) =>
    containsFootnoteMarkup(html) ? expandFootnotes(html, col, opts) : html;

/**
 * Rozwija [fn] w polach tekstowych POJEDYNCZEGO widgetu globalnego według mapy
 * WIDGET_TEXT_FIELDS. Żywy rekord z bazy zawiera surowe shortcody, które muszą
 * zostać przetworzone tak samo jak migawka w dokumencie, inaczej czytelnik widzi
 * dosłowne `[fn]…[/fn]`. Domyślnie widget liczy przypisy od 1 we własnym zakresie.
 */
export function processWidgetFootnotes(
  w: WidgetNode,
  lang: "pl" | "en",
  col: FootnoteCounter = createCounter(1, `w-${escapeAttr(w.id)}-`),
  opts: ExpandOptions = { anchored: false, owner: w.id },
): { widget: WidgetNode; notes: Footnote[] } {
  const widget = mapWidget(w, lang, expander(col, opts));
  return { widget, notes: col.notes };
}

/**
 * Przypisy żywego rekordu, który zastępuje `snapshot` przetworzony już z dokumentem.
 * Numery i odsyłacze do sekcji końcowej zostają z migawki, gdy przypisów jest tyle samo
 * - inaczej po wczytaniu rekordu [2] zmieniałoby się w drugie na stronie [1].
 */
export function overlayWidgetFootnotes(
  live: WidgetNode,
  snapshot: WidgetNode,
  lang: "pl" | "en",
): { widget: WidgetNode; notes: Footnote[] } {
  const own = processWidgetFootnotes(live, lang);
  if (own.notes.length === 0) return own;
  // Tylko język, który widać: drugi może mieć zapisaną własną starą listę.
  const refs: RegExpExecArray[] = [];
  mapWidget(snapshot, lang, (html) => {
    refs.push(...html.matchAll(/href="#([\w-]*)fn-(\d+)" id=/g));
    return html;
  });
  // Inna liczba not niż w migawce: pozycje listy należałyby do innych odsyłaczy.
  if (own.notes.length !== refs.length) return own;
  const first = Math.min(...refs.map((ref) => Number(ref[2])));
  return processWidgetFootnotes(live, lang, createCounter(first, refs[0][1]), { owner: live.id });
}

/**
 * Które warianty językowe pola rozwijać: tylko ten, który czytelnik TEJ strony
 * zobaczy - bieżący język, a drugi dopiero jako fallback pustego (reguła `pickI18n`
 * rendererów). Przy rozwijaniu obu języków polska strona dwujęzycznego wpisu miała
 * w treści markery [1], [3], a w „Przypisach źródłowych” także angielskie noty 2 i 4.
 */
function variantKeys(
  base: string,
  lang: "pl" | "en",
  bag: { [k: string]: Json },
): readonly string[] {
  const own = `${base}_${lang}`;
  const current = bag[own];
  return typeof current === "string" && current.trim()
    ? [own]
    : localizedKeys(base, lang).filter((k) => k !== own);
}

/** Zmienia pola HTML `bases` w obiekcie treści; bez zmian oddaje ten sam obiekt. */
function mapFields<T extends { [k: string]: Json }>(
  bag: T,
  bases: readonly string[],
  lang: "pl" | "en",
  map: MapHtml,
): T {
  let next = bag;
  for (const base of bases) {
    for (const key of variantKeys(base, lang, bag)) {
      const before = bag[key];
      if (typeof before !== "string") continue;
      const after = map(before);
      if (after !== before) next = { ...next, [key]: after };
    }
  }
  return next;
}

function mapWidget(w: WidgetNode, lang: "pl" | "en", map: MapHtml): WidgetNode {
  const spec = WIDGET_TEXT_FIELDS[w.type];
  if (!spec) return w;
  // Skalarne pola (lokalizowane warianty).
  let content = mapFields(w.content, spec.scalar ?? [], lang, map);
  // Tablice obiektów (np. accordion.items[].title_pl).
  for (const { arrayKey, fields } of spec.arrays ?? []) {
    const items = content[arrayKey];
    if (!Array.isArray(items)) continue;
    const next = items.map((item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? mapFields(item, fields, lang, map)
        : item,
    );
    if (next.some((item, i) => item !== items[i])) content = { ...content, [arrayKey]: next };
  }
  return content === w.content ? w : { ...w, content };
}

function mapDocument(doc: BuilderDocument, lang: "pl" | "en", map: MapHtml): BuilderDocument {
  const column = (c: ColumnNode): ColumnNode => ({
    ...c,
    children: c.children.map((w) => mapWidget(w, lang, map)),
  });
  return {
    ...doc,
    sections: doc.sections.map((s) => ({
      ...s,
      children: s.children.map((ch) =>
        ch.kind === "column" ? column(ch) : { ...ch, columns: ch.columns.map(column) },
      ),
    })),
  };
}

/**
 * Przechodzi dokument buildera i rozwija `[fn]` we wszystkich zmapowanych
 * widgetach. Numeracja startuje od `col.counter` - można podać wspólny
 * kolektor, żeby zszyć builder + blocks + html w jedną ciągłą sekwencję.
 */
export function processDocFootnotes(
  doc: BuilderDocument,
  lang: "pl" | "en",
  col: FootnoteCounter = createCounter(1),
): { doc: BuilderDocument; notes: Footnote[]; counter: FootnoteCounter } {
  // Najpierw numery zapisane na stałe w całym dokumencie: zapisana lista może
  // stać niżej niż pierwszy nowy przypis.
  mapDocument(doc, lang, (html) => {
    if (html.includes("fn-")) reserveBaked(normalizeLegacyFootnoteHtml(html), col);
    return html;
  });
  return { doc: mapDocument(doc, lang, expander(col)), notes: col.notes, counter: col };
}
