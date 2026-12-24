// Współdzielone, czyste pomocniki renderera bloków: bezpieczne, otypowane
// czytniki `block.data` (Json) oraz drobne funkcje prezentacyjne. Zero `any` /
// `as any` - wszędzie zawężanie z `unknown`. Wydzielone z BlocksRenderer, żeby
// warstwy atoms / molecules / organisms miały jedno źródło prawdy.

import type { CSSProperties } from "react";
import type { Block, BlockType, Json } from "@/lib/blocks/types";
import { sanitizeHtml } from "@/lib/sanitize";
import { cn } from "@/lib/utils";
import { schemeOn } from "@/lib/a11y/contrast";
import { slugifyAnchor } from "@/lib/content/anchorSlug";
import { linkHref } from "@/lib/content/linkAddress";

// ---------------------------------------------------------------------------
// Otypowane czytniki Json (bez rzutowań na `any`)
// ---------------------------------------------------------------------------

/** Wartość `data[key]` jako string; `fallback` gdy brak / niewłaściwy typ. */
export function str(data: Record<string, Json>, key: string, fallback = ""): string {
  const v = data[key];
  return typeof v === "string" ? v : fallback;
}

/** Adres z `data[key]` gotowy do `href`; pusty = brak albo niedozwolony schemat. */
export const link = (data: Record<string, Json>, key: string): string => linkHref(data[key]);

/** Wartość `data[key]` jako skończona liczba; `fallback` gdy się nie da. */
export function num(data: Record<string, Json>, key: string, fallback: number): number {
  const v = data[key];
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** Liczba kolumn siatki z zapisu bloku: całkowita, od 1 do 6. */
export const columnCount = (data: Record<string, Json>, fallback = 3): number =>
  Math.min(6, Math.max(1, Math.round(num(data, "columns", fallback))));

/**
 * Wartość `data[key]` jako boolean z jawną wartością domyślną. Wzorzec
 * "domyślnie włączone" (`data.showX !== false`) uzyskuje się przez `bool(d,
 * "showX", true)`, a "domyślnie wyłączone" przez `bool(d, "showX", false)`.
 */
export function bool(data: Record<string, Json>, key: string, fallback: boolean): boolean {
  const v = data[key];
  return typeof v === "boolean" ? v : fallback;
}

/** Tablica stringów z `data[key]` (elementy nie-stringowe są pomijane). */
export function strList(data: Record<string, Json>, key: string): string[] {
  const v = data[key];
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

/** Surowa tablica Json z `data[key]` (lub pusta) - do przekazania widokom. */
export function jsonList(data: Record<string, Json>, key: string): Json[] {
  const v = data[key];
  return Array.isArray(v) ? v : [];
}

/**
 * Mapuje tablicę obiektów Json z `data[key]` na typ `T`. Elementy niebędące
 * obiektami (stringi, tablice, null) są pomijane.
 */
export function objList<T>(
  data: Record<string, Json>,
  key: string,
  map: (o: Record<string, Json>) => T,
): T[] {
  const v = data[key];
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v) {
    if (x && typeof x === "object" && !Array.isArray(x)) out.push(map(x));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pomocniki prezentacyjne
// ---------------------------------------------------------------------------

/**
 * Tło i odstęp grupy, wiersza, stosu i siatki. Bloki nie mają koloru tekstu, więc na
 * wybranym tle obowiązują kolory tego motywu, którego tekst jest na nim czytelny.
 */
export function containerBox({ type, data }: Block): { className: string; style: CSSProperties } {
  const background = str(data, "background");
  const scheme = schemeOn(background);
  const padding = Math.min(120, Math.max(0, num(data, "padding", type === "group" ? 16 : 0)));
  return {
    className: cn("rounded-lg", scheme && `${scheme} text-foreground`),
    style: {
      backgroundColor: background || undefined,
      colorScheme: scheme || undefined,
      padding: padding || type === "group" ? `${padding}px` : undefined,
    },
  };
}

const CALLOUT_TONES: Record<string, string> = {
  info: "bg-muted border-border text-foreground",
  warning: "bg-brand/10 border-brand/30 text-foreground",
  success: "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300",
  danger: "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300",
};

/** Wygląd bloku „ramka" - ten sam na stronie i w kanwie edytora. */
export const calloutClass = (block: Block): string =>
  `rounded-md border px-4 py-3 ${CALLOUT_TONES[str(block.data, "variant")] ?? CALLOUT_TONES.info}`;

/** Klasy wyrównania bloku wg `style.align`. */
export function alignClass(block: Block): string {
  const a = block.style?.align;
  if (a === "center") return "text-center mx-auto";
  if (a === "right") return "text-right ml-auto";
  if (a === "justify") return "text-justify";
  if (a === "wide") return "mx-auto w-full max-w-5xl";
  if (a === "full") return "w-full";
  return "";
}

/** Tekst artykułu i przerwy: odstępy ustala sama treść. */
const TEXT_BLOCKS: ReadonlySet<BlockType> = new Set([
  "paragraph",
  "heading",
  "list",
  "quote",
  "html",
  "separator",
  "spacer",
  "page-break",
  "read-more",
]);

/** Bloki, w których stoi tekst artykułu. */
const TEXT_CONTAINERS: ReadonlySet<BlockType> = new Set([
  "table",
  "spoiler",
  "columns",
  "group",
  "row",
  "stack",
  "grid",
]);

/**
 * Klasy elementu bloku: wyrównanie oraz
 * - `cms-block` - blok stoi od sąsiadów w odstępie akapitu, jeśli nie ma własnego (`styles.css`);
 * - `cms-composed` - blok ma własny układ (karta, hero, formularz), więc odstępy akapitów,
 *   nagłówków i list artykułu nie działają w jego wnętrzu (`ARTICLE_TEXT_ONLY`).
 */
export function blockClass(block: Block): string {
  if (TEXT_BLOCKS.has(block.type)) return alignClass(block);
  return cn(alignClass(block), "cms-block", !TEXT_CONTAINERS.has(block.type) && "cms-composed");
}

/** Atrybuty elementu bloku, przy którym nadpisano odstęp w opcjach. */
export interface BlockSpacing {
  /**
   * `top`, `bottom` - strony nadpisane w tym bloku; `yield` - własny odstęp z góry ma blok
   * następny, więc ten oddaje mu swój margines. Czytają je reguły `styles.css`, a sąsiada wskazuje
   * renderer, bo arkusz publiczny nie używa `:has()`.
   */
  "data-block-spacing": string;
  style: CSSProperties;
}

/** Blok ma własny odstęp z góry, więc blok przed nim oddaje mu swój margines. */
export function hasOwnTop(block: Block | undefined): boolean {
  return block?.style?.marginTop != null;
}

/** `undefined` = blok ma zwykłe odstępy treści. `yields` = `hasOwnTop` bloku następnego. */
export function blockSpacing(
  { style }: Pick<Block, "style">,
  yields = false,
): BlockSpacing | undefined {
  const { marginTop, marginBottom } = style ?? {};
  const sides = [
    marginTop != null ? "top" : "",
    marginBottom != null ? "bottom" : yields ? "yield" : "",
  ];
  if (!sides.some(Boolean)) return undefined;
  return {
    "data-block-spacing": sides.filter(Boolean).join(" "),
    style: {
      ...(marginTop != null ? { marginTop: `${marginTop}px` } : {}),
      ...(marginBottom != null ? { marginBottom: `${marginBottom}px` } : {}),
    },
  };
}

/**
 * Jedyny sanitizer HTML dla wszystkich sinków bloków. Deleguje do wspólnego
 * `sanitizeHtml` (lib/sanitize), które - w odróżnieniu od gołego profilu
 * DOMPurify {html:true} - zabrania też iframe/form/object/embed/style oraz
 * inline-handlerów. Dzięki temu polityka HTML silnika bloków jest identyczna z
 * silnikiem buildera, a autor CMS nie przemyci phishingowego <form> ani
 * clickjackingowego <iframe> do bloku paragraph/html/spoiler.
 */
export function sanitize(html: string): string {
  return sanitizeHtml(html);
}

/**
 * Slug do kotwic nagłówków. Deleguje do JEDNEGO kanonicznego slugifikatora
 * (lib/content/anchorSlug); wcześniej ten moduł miał własny pipeline BEZ
 * transliteracji liter atomowych, więc `<h2 id>` silnika bloków rozjeżdżał się
 * z kotwicą tego samego nagłówka wyemitowaną przez silnik richtext.
 */
export const slugify = slugifyAnchor;
