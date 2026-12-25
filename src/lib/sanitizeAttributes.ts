// Wspólne reguły atrybutów dla OBU silników `sanitizeHtml`: DOMPurify
// (przeglądarka) i walkera allowlisty (serwer). Ta sama funkcja po obu stronach
// to jedyna gwarancja, że strona z serwera i strona po nawigacji są identyczne.
//
// `style` nigdy nie przechodzi w oryginale. Wynik jest SKŁADANY z listy znanych
// właściwości i sprawdzonych wartości, więc nieznany zapis nie ma jak przeżyć.

import { safeCssColor } from "@/lib/blocks/inlineHtml";
import { safeUrl } from "./sanitizePure";

const TEXT_ALIGN = new Set(["left", "center", "right", "justify", "start", "end"]);

/** Token motywu bez wartości zapasowej: w niej dałoby się przemycić dowolny tekst. */
const color = (value: string): string | undefined => {
  const safe = safeCssColor(value);
  return safe?.includes(",") ? undefined : safe;
};
const textAlign = (value: string): string | undefined => {
  const align = value.toLowerCase();
  return TEXT_ALIGN.has(align) ? align : undefined;
};

const STYLE_RULES: ReadonlyMap<string, (value: string) => string | undefined> = new Map([
  ["color", color],
  ["background-color", color],
  ["text-align", textAlign],
]);

/**
 * Kolor, zakreślenie i wyrównanie z paska tekstu; reszta `style` odpada. Ucieczki
 * (`\`) i komentarze CSS zmieniają podział na deklaracje, więc skreślają całość.
 */
export function safeInlineStyle(raw: string): string {
  if (/\\|\/\*/.test(raw)) return "";
  const kept = new Map<string, string>();
  for (const declaration of raw.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = STYLE_RULES.get(property)?.(declaration.slice(colon + 1).trim());
    // Powtórzona właściwość: jak w CSS wygrywa ostatnia POPRAWNA.
    if (value) kept.set(property, value);
  }
  return [...kept].map(([property, value]) => `${property}: ${value}`).join("; ");
}

export interface SafeLink {
  /** Pusty, gdy schemat jest niedozwolony. */
  href: string;
  target: string;
  rel: string;
}

/**
 * Link w treści. Adres bez schematu dostaje `https://`, tak jak w polach
 * widgetów: przeglądarka robiła z niego podstronę serwisu, a serwer go gubił.
 *
 * Dawny edytor dopisywał KAŻDEMU linkowi nową kartę i `nofollow`. Przy linku do
 * własnej podstrony nie był to niczyj wybór, a wyszukiwarkom odbierał linki
 * wewnętrzne, więc ten dokładny zestaw odpada. Linki zewnętrzne zostają, jakie
 * były zapisane.
 */
export function safeLink(raw: string, target: string, rel: string): SafeLink {
  const href = safeUrl(raw, "");
  const tokens = [...new Set(rel.toLowerCase().split(/\s+/).filter(Boolean))];
  const internal = /^(?:#|\/(?!\/))/.test(href);
  const editorDefault =
    target === "_blank" && [...tokens].sort().join(" ") === "nofollow noopener noreferrer";
  if (internal && editorDefault) return { href, target: "", rel: "" };

  const safeTarget = target === "_blank" || target === "_self" ? target : "";
  if (safeTarget === "_blank" && !tokens.includes("noopener")) tokens.push("noopener");
  return { href, target: safeTarget, rel: tokens.join(" ") };
}
