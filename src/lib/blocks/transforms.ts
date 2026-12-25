// Transformacje bloków „Przekształć w …" (zachowanie WordPress Gutenberg):
// akapit ↔ nagłówek ↔ lista ↔ cytat ↔ kod itd. z zachowaniem treści.
// Czysty moduł (bez DOM) - transformacja to funkcja Block -> Block[].
//
// TABELA -> WYKRES (PR2). Zakres z Excela wklejony na kanwę bez zaznaczonego
// wykresu staje się blokiem tabeli; „Przekształć w wykres" robi z niego
// wykres tą samą drogą co import pliku (`tableToChartData`: rozpoznanie
// nagłówka, orientacji i konwencji liczb). Tabela -> mapa danych świadomie
// NIE istnieje: mapa rozwiązuje nazwy krajów skorowidzem zasobu geometrii,
// który dociąga się asynchronicznie, a transformacja jest synchroniczna.

import type { Block, BlockType, Json } from "./types";
import { newBlockId } from "./types";
import { escapeInlineText } from "./inlineHtml";
import { BLOCK_SPECS } from "./registry";
import { headingMarkup, listMarkup } from "./gutenberg";
import { fragmentToBlocks } from "./htmlBlocks";
import { containsInlineEntityMarkup } from "./inlineEntities/registry";
import { tableToChartData } from "@/lib/charts/importTable";
import type { ImportProblem } from "@/lib/charts/importTable";

/** Rodzina tekstowa - tylko między tymi typami oferujemy przekształcenia. */
const TEXT_FAMILY: readonly BlockType[] = [
  "paragraph",
  "heading",
  "list",
  "quote",
  "pullquote",
  "code",
  "preformatted",
  "verse",
  "callout",
  "details",
  "html",
];

const strip = (html: string): string =>
  html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    // Znacznik zaczyna się literą: „5 < 6 i 7 > 3" to nierówność, nie HTML.
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Tylko te bloki przyjmują HTML inline: linki, akcenty, wzmianki firm i osób. */
const INLINE_HTML: ReadonlySet<BlockType> = new Set(["paragraph", "heading", "list", "html"]);
/** Tylko w tych blokach strona zamienia `[fn]…[/fn]` w numer przypisu. */
const FOOTNOTES: ReadonlySet<BlockType> = new Set([...INLINE_HTML, "quote"]);
const LINK_OR_MEDIA = /<(?:a\s[^>]*href|img|picture|table|iframe|video|audio|object|embed|form)\b/i;
const MEDIA = /<(?:img|picture|table|iframe|video|audio|object|embed|form)\b/i;
const FOOTNOTE = /\[fn\][\s\S]*?\[\/fn\]/gi;

const hasFootnote = (value: string): boolean => /\[fn\][\s\S]*?\[\/fn\]/i.test(value);

/** Tekst ze wszystkich pól, które przekształcenie przenosi. */
const sourceMarkup = ({ data }: Block): string =>
  [data.html, data.text, data.cite, data.summary, data.body, data.code]
    .concat(Array.isArray(data.items) ? data.items : [])
    .map((value) => (typeof value === "string" ? value : ""))
    .join("\n");

/**
 * Czy cel przyjmie całą treść. Pole zwykłego tekstu zgubiłoby adres linku,
 * wzmiankę i obraz, a przypis pokazałoby czytelnikowi jako dosłowne „[fn]…".
 */
function keepsContent(block: Block, to: BlockType): boolean {
  const markup = sourceMarkup(block);
  if (hasFootnote(markup) && !FOOTNOTES.has(to)) return false;
  if (!INLINE_HTML.has(block.type) && block.type !== "quote") return true;
  const own = markup.replace(FOOTNOTE, "");
  if (block.type === "html" && MEDIA.test(own)) return false;
  return INLINE_HTML.has(to) || !(LINK_OR_MEDIA.test(own) || containsInlineEntityMarkup(own));
}

/** Zwykły tekst z nienaruszonymi przypisami - ich treść bywa linkiem do źródła. */
function textWithFootnotes(value: string): string {
  const notes: string[] = [];
  const kept = value.replace(FOOTNOTE, (note) => `\uE000${notes.push(note) - 1}\uE001`);
  return strip(kept).replace(/\uE000(\d+)\uE001/g, (_mark, index: string) => notes[Number(index)]);
}

/**
 * Tekst źródłowy bloku - wspólny punkt wyjścia dla większości transformacji.
 * Autor cytatu jest częścią tekstu, chyba że cel ma dla niego własne pole.
 */
function sourceText(block: Block, withCite = true): string {
  switch (block.type) {
    case "paragraph":
    case "html":
      return textWithFootnotes(String(block.data.html ?? ""));
    case "heading":
      return textWithFootnotes(String(block.data.text ?? ""));
    case "list": {
      const items = Array.isArray(block.data.items) ? (block.data.items as Json[]) : [];
      return items.map((i) => textWithFootnotes(String(i))).join("\n");
    }
    case "quote":
    case "pullquote":
      return [
        textWithFootnotes(String(block.data.text ?? "")),
        withCite && textWithFootnotes(String(block.data.cite ?? "")),
      ]
        .filter(Boolean)
        .join("\n");
    case "callout":
    case "verse":
      return strip(String(block.data.text ?? ""));
    case "preformatted":
      return String(block.data.text ?? "");
    case "code":
      return String(block.data.code ?? "");
    case "details":
      return [strip(String(block.data.summary ?? "")), strip(String(block.data.body ?? ""))]
        .filter(Boolean)
        .join("\n");
    default:
      return "";
  }
}

/** HTML inline bloku - zachowuje pogrubienia/linki tam, gdzie cel je przyjmie. */
function sourceInlineHtml(block: Block): string {
  switch (block.type) {
    case "paragraph":
    case "html":
      return String(block.data.html ?? "").replace(/^<p[^>]*>|<\/p>\s*$/gi, "");
    case "heading":
      return String(block.data.text ?? "");
    case "list":
      return listItems(block).join("<br>");
    default: {
      const text = sourceText(block);
      // Tekst z przypisem strona czyta jako HTML, więc zostaje bez zmian.
      return (hasFootnote(text) ? text : escapeInlineText(text)).replace(/\n/g, "<br>");
    }
  }
}

/** Pozycje listy: HTML inline, więc z pogrubieniami i linkami. */
function listItems(block: Block): string[] {
  const items = Array.isArray(block.data.items) ? block.data.items : [];
  return items.map(String).filter((item) => strip(item).length > 0);
}

/** Wiersze bloku jako HTML inline - każdy staje się pozycją listy. */
function inlineLines(block: Block): string[] {
  return sourceInlineHtml(block)
    .split(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/i)
    .map((line) => line.replace(/<\/?(?:p|div|ul|ol|li|h[1-6]|blockquote)\b[^>]*>/gi, "").trim())
    .filter((line) => strip(line).length > 0);
}

const textLines = (block: Block): string[] =>
  sourceText(block)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** Komórki bloku tabeli jako napisy (blok trzyma tekst komórek, nie HTML). */
function tableRows(block: Block): string[][] {
  const raw = Array.isArray(block.data.rows) ? block.data.rows : [];
  return raw.map((row) =>
    Array.isArray(row)
      ? row.map((cell) =>
          typeof cell === "string" ? cell : typeof cell === "number" ? String(cell) : "",
        )
      : [],
  );
}

/**
 * Tabela -> wykres. Ustawienia wykresu to DOMYŚLNE z rejestru (jedno źródło
 * z blokiem wstawianym z menu), dane - z tabeli. Flaga nagłówka tabeli jest
 * rozstrzygnięciem autora; bez niej nagłówek rozpoznaje `analyseTable`.
 *
 * TABELA BEZ LICZB NIE STAJE SIĘ WYKRESEM (`null`). Do tej poprawki tabela
 * samego tekstu zamieniała się w pusty wykres, a jej komórki ginęły bez
 * słowa; teraz tabela zostaje nietknięta. Menu „Przekształć w" liczy cele
 * po TYPIE bloku (pamięć podręczna kanwy), więc pozycji nie da się tu ukryć
 * dla jednej tabeli - komunikat o odmowie i o problemach odczytu (obcięcie
 * do limitów, komórki nieliczbowe) należy do kanwy (`BlockCanvas`).
 */
function tableChartData(block: Block): ReturnType<typeof tableToChartData> {
  return tableToChartData(tableRows(block), {
    header: block.data.header === true ? true : undefined,
  });
}

/**
 * Uwagi odczytu tabeli przy przekształceniu w wykres (obcięcie do limitów,
 * komórki nieliczbowe, nagłówek przyjęty) - kanwa pokazuje je po udanym
 * przekształceniu, tymi samymi zdaniami co import pliku.
 */
export function tableToChartProblems(block: Block): ImportProblem[] {
  return block.type === "table" ? tableChartData(block).problems : [];
}

function tableToChart(block: Block): Block | null {
  const dane = tableChartData(block);
  const maLiczbe = dane.series.some((s) =>
    s.values.some((v) => typeof v === "number" && Number.isFinite(v)),
  );
  if (!maLiczbe) return null;
  const base = BLOCK_SPECS.chart.create();
  return {
    ...base,
    data: {
      ...base.data,
      categories: dane.categories,
      series: dane.series.map((s) => ({
        name: s.name,
        values: s.values.map((v) => (v === null || v === undefined ? null : v)),
        colorSlot: s.colorSlot,
      })),
    },
  };
}

/**
 * Buduje blok docelowy z treści źródła. `null` = transformacja nieobsługiwana.
 * Ustawienia położenia (wyrównanie, odstępy, ukrycie) przechodzą na nowy blok:
 * bez tego blok ukryty na stronie pojawiał się na niej po przekształceniu.
 */
export function transformBlock(block: Block, to: BlockType): Block[] | null {
  if (!keepsContent(block, to)) return null;
  const next = convertBlock(block, to);
  if (!next || !block.style) return next;
  const { marginTop, marginBottom, ...shared } = block.style;
  return next.map((item, index) => {
    const style = {
      ...shared,
      ...(index === 0 && marginTop !== undefined ? { marginTop } : {}),
      ...(index === next.length - 1 && marginBottom !== undefined ? { marginBottom } : {}),
    };
    return Object.keys(style).length > 0 ? { ...item, style } : item;
  });
}

function convertBlock(block: Block, to: BlockType): Block[] | null {
  if (block.type === to) return null;
  if (block.type === "table") {
    const chart = to === "chart" ? tableToChart(block) : null;
    return chart === null ? null : [chart];
  }
  const text = sourceText(block);
  const inline = sourceInlineHtml(block);

  switch (to) {
    case "paragraph": {
      // Lista -> osobny akapit z każdej pozycji (jak w Gutenbergu); kod HTML
      // tak samo, bo jeden akapit nie pomieści kilku znaczników <p>.
      if (block.type === "list" || block.type === "html") {
        const lines = block.type === "list" ? listItems(block) : inlineLines(block);
        const blocks = lines.map((html) => ({
          id: newBlockId(),
          type: "paragraph" as const,
          data: { html },
        }));
        return blocks.length
          ? blocks
          : [{ id: newBlockId(), type: "paragraph", data: { html: "" } }];
      }
      return [
        {
          id: newBlockId(),
          type: "paragraph",
          data: { html: inline || escapeInlineText(text).replace(/\n/g, "<br>") },
        },
      ];
    }
    case "heading":
      return [
        {
          id: newBlockId(),
          type: "heading",
          data: {
            level: 2,
            // Wiersze, nie `inline`: kilka akapitów w jednym bloku zostawiało
            // w środku nagłówka osierocone `</p><p>`.
            text: inlineLines(block).join("<br>"),
            anchor: "",
          },
        },
      ];
    case "list": {
      // Kod HTML z samą listą zachowuje jej poziomy i numerację.
      const parsed = block.type === "html" ? fragmentToBlocks(String(block.data.html ?? "")) : [];
      if (parsed.length === 1 && parsed[0].type === "list") return parsed;
      const lines = inlineLines(block);
      return [
        {
          id: newBlockId(),
          type: "list",
          data: { ordered: false, items: lines.length ? lines : [""] },
        },
      ];
    }
    case "quote":
    case "pullquote":
      return [
        {
          id: newBlockId(),
          type: to,
          data: { text: sourceText(block, false), cite: String(block.data.cite ?? "") },
        },
      ];
    case "code":
      return [{ id: newBlockId(), type: "code", data: { lang: "", code: text } }];
    case "preformatted":
    case "verse":
      return [{ id: newBlockId(), type: to, data: { text } }];
    case "callout":
      return [{ id: newBlockId(), type: "callout", data: { variant: "info", text } }];
    case "details": {
      const [first, ...rest] = textLines(block);
      return [
        {
          id: newBlockId(),
          type: "details",
          data: { summary: first ?? "", body: rest.join("\n") },
        },
      ];
    }
    case "html":
      if (block.type === "list" || block.type === "heading") {
        const markup = block.type === "list" ? listMarkup(block.data) : headingMarkup(block.data);
        return [{ id: newBlockId(), type: "html", data: { html: markup } }];
      }
      return [
        {
          id: newBlockId(),
          type: "html",
          data: { html: inline ? `<p>${inline}</p>` : `<p>${escapeInlineText(text)}</p>` },
        },
      ];
    default:
      return null;
  }
}

/** Typy, na które blok da się przekształcić bez utraty treści (menu „Przekształć w"). */
export function getTransformTargets(block: Block): BlockType[] {
  if (block.type === "table") return ["chart"];
  if (!TEXT_FAMILY.includes(block.type)) return [];
  return TEXT_FAMILY.filter((t) => t !== block.type && keepsContent(block, t));
}
