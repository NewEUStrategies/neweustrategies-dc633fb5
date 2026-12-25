// Punktowa zmiana tekstu w zapisanej treści, wspólna dla wszystkich edytorów:
// link na wskazanych słowach, nowy adres linku, poprawione zdanie.
//
// Zmienia PIERWSZE pasujące miejsce i zwraca nowy dokument; oryginał zostaje
// nietknięty, więc zmiana przechodzi przez historię edytora i Ctrl+Z ją cofa.
import type { BlocksDoc } from "@/lib/blocks/types";
import type { BuilderDocument } from "@/lib/builder/types";
import type { ActiveContent } from "./contentEngine";
import { findText, withinOneBlock } from "./textRange";

/** Nowy HTML pola albo `null`, gdy nie ma w nim czego zmienić. */
export type HtmlEdit = (html: string) => string | null;

type Lang = "pl" | "en";

/** Pola techniczne: rejestr encji, wygląd i dostęp - nie tekst dla czytelnika. */
const SKIPPED_KEYS: ReadonlySet<string> = new Set(["meta", "advanced", "style", "settings"]);
const TAG = /<(?:p|br|ul|ol|li|strong|b|em|i|u|a|span|h[2-6]|blockquote)\b/i;

/**
 * Pole z HTML-em poznajemy po znacznikach. Zwykły tekst (tytuł, etykieta)
 * pokazałby wstawiony link jako surowe `<a href>`, więc go nie ruszamy.
 */
function editNode(value: unknown, key: string, otherLang: string, edit: HtmlEdit): unknown {
  if (typeof value === "string") {
    return key.startsWith("html") || TAG.test(value) ? (edit(value) ?? value) : value;
  }
  if (typeof value !== "object" || value === null) return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const next = editNode(value[i], key, otherLang, edit);
      if (next !== value[i]) return value.map((item: unknown, at) => (at === i ? next : item));
    }
    return value;
  }
  // Pozycje listy to HTML bez akapitów - poznajemy je po rodzaju bloku.
  const list = (value as { type?: unknown }).type === "list";
  for (const [name, child] of Object.entries(value)) {
    if (SKIPPED_KEYS.has(name) || name.endsWith(otherLang)) continue;
    const next = editNode(
      child,
      list && name === "data" ? "html-list" : key === "html-list" ? "html-list" : name,
      otherLang,
      edit,
    );
    if (next !== child) return { ...value, [name]: next };
  }
  return value;
}

/** `null`, gdy żadne pole nie pasowało. */
export function editDocText<D extends BlocksDoc | BuilderDocument>(
  doc: D,
  lang: Lang,
  edit: HtmlEdit,
): D | null {
  const next = editNode(doc, "", lang === "pl" ? "_en" : "_pl", edit) as D;
  return next === doc ? null : next;
}

/** Wszystkie pola z HTML-em w kolejności dokumentu. */
export function richTexts(doc: BlocksDoc | BuilderDocument, lang: Lang): string[] {
  const found: string[] = [];
  editDocText(doc, lang, (html) => {
    found.push(html);
    return null;
  });
  return found;
}

/** HTML treści, którą zobaczy czytelnik, niezależnie od edytora. */
export function contentHtml({ html, blocks, builder }: ActiveContent, lang: Lang): string[] {
  const doc = blocks ?? builder;
  return doc ? richTexts(doc, lang) : html ? [html] : [];
}

/** `<template>` jest martwy: obrazy się nie pobierają, a skrypty nie działają. */
function parse(html: string): HTMLTemplateElement {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template;
}

/** Miejsca, w których link do treści jest błędem albo już jest. */
const NO_LINKS = "a, h1, h2, h3, h4, h5, h6, button, code, pre, figcaption";

/** Fragmenty, na których można postawić link: bez nagłówków i istniejących linków. */
export function linkableTexts(html: string): string[] {
  const { content } = parse(html);
  for (const element of content.querySelectorAll(NO_LINKS)) element.replaceWith("\n");
  return (content.textContent ?? "").split(/\n+/).filter((text) => text.trim() !== "");
}

export const linkPhrase =
  (phrase: string, href: string): HtmlEdit =>
  (html) => {
    const template = parse(html);
    const range = findText(template.content, phrase, { skip: NO_LINKS });
    if (!range || !withinOneBlock(range)) return null;
    const link = template.content.ownerDocument.createElement("a");
    link.setAttribute("href", href);
    link.append(range.extractContents());
    range.insertNode(link);
    // Link wycięty z końca pogrubienia zostawia po sobie pusty znacznik.
    for (const rest of [link.previousElementSibling, link.nextElementSibling]) {
      if (
        rest?.matches("strong, b, em, i, u, span") &&
        !rest.textContent &&
        !rest.firstElementChild
      ) {
        rest.remove();
      }
    }
    return template.innerHTML;
  };

export const replaceHref =
  (from: string, to: string): HtmlEdit =>
  (html) => {
    const template = parse(html);
    const links = [...template.content.querySelectorAll("a[href]")].filter(
      (link) => link.getAttribute("href")?.trim() === from,
    );
    for (const link of links) link.setAttribute("href", to);
    return links.length > 0 ? template.innerHTML : null;
  };

/**
 * Podmienia zdanie. Fragmentu z linkiem albo formatowaniem nie rusza: zniknęłyby
 * bez słowa, a redaktor zobaczyłby to dopiero po publikacji.
 */
export const replaceText =
  (from: string, to: string): HtmlEdit =>
  (html) => {
    const template = parse(html);
    const range = findText(template.content, from);
    if (!range || !withinOneBlock(range)) return null;
    if (range.cloneContents().firstElementChild) return null;
    range.deleteContents();
    range.insertNode(template.content.ownerDocument.createTextNode(to));
    return template.innerHTML;
  };
