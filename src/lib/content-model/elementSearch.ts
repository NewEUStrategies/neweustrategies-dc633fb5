// Wspólne wyszukiwanie elementów (widgetów i bloków) dla bibliotek obu edytorów
// oraz menu slash.
//
// CO BYŁO ŹLE. Biblioteka buildera porównywała zapytanie wyłącznie z etykietą
// w języku panelu, a wyszukiwarka bloków z etykietą, typem i polskim opisem -
// obie wrażliwe na znaki diakrytyczne. „naglowek" i „ogloszenie" nie znajdowały
// niczego, a redaktor szukający „linia" nie trafiał na separator.
//
// Dopasowanie jest celowo PROSTE (każde słowo zapytania musi wystąpić w tekście
// elementu), a nie rozmyte: przy ~100 elementach podciąg niespójny („sel" ->
// „section-label") dawałby więcej szumu niż pożytku.

import { foldDiacritics } from "@/lib/search/fuzzy";

/** Tekst w postaci porównywalnej: małe litery, bez znaków diakrytycznych. */
export function normalizeElementText(value: string): string {
  return foldDiacritics(value.normalize("NFC").toLowerCase()).replace(/\s+/g, " ").trim();
}

export interface SearchableElement {
  /** Nazwa w języku panelu - decyduje o kolejności wyników. */
  label: string;
  /** Pozostałe napisy, po których element ma się dać znaleźć. */
  terms: readonly string[];
  /** Jedno zdanie o tym, co element robi - też jest przeszukiwane. */
  description?: string;
}

/** Trafność: im mniej, tym wyżej. `null` = element nie pasuje. */
function rank(element: SearchableElement, tokens: readonly string[], query: string): number | null {
  const label = normalizeElementText(element.label);
  const rest = [...element.terms, element.description ?? ""].map(normalizeElementText);
  const haystack = [label, ...rest].join(" \n ");
  if (!tokens.every((token) => haystack.includes(token))) return null;
  if (label === query) return 0;
  if (label.startsWith(query)) return 1;
  if (label.split(/[\s/()-]+/).some((word) => word.startsWith(query))) return 2;
  if (label.includes(query)) return 3;
  return 4;
}

/**
 * Elementy pasujące do zapytania, od najtrafniejszych; przy równej trafności
 * zostaje kolejność wejścia (sortowanie jest stabilne). Puste zapytanie zwraca
 * wszystko bez zmian.
 */
export function searchElements<T extends SearchableElement>(
  elements: readonly T[],
  query: string,
): T[] {
  const normalized = normalizeElementText(query);
  if (!normalized) return [...elements];
  const tokens = normalized.split(" ");
  const hits: Array<{ element: T; score: number }> = [];
  for (const element of elements) {
    const score = rank(element, tokens, normalized);
    if (score !== null) hits.push({ element, score });
  }
  return hits.sort((a, b) => a.score - b.score).map((hit) => hit.element);
}
