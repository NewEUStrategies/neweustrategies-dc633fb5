// Wspólna taksonomia elementów treści dla OBU edytorów: widgetów „CMS
// Elementor" (`src/lib/builder/registry.tsx`) i bloków „CMS Gutenberg"
// (`src/lib/blocks/registry.tsx`).
//
// PO CO JEDEN SŁOWNIK. Każdy rejestr miał własny zestaw kategorii (siedem
// w builderze, osiem w blokach), więc ten sam element leżał w różnych szufladach
// zależnie od edytora: wykres w „Dynamicznych" i w „Danych", akordeon
// w „Blokach" i w „Układzie", cennik w „Blokach" i w „Marketingu". Redaktor
// przechodzący między edytorami uczył się menu od nowa.
//
// KOLEJNOŚĆ JEST ZNACZĄCA: biblioteka renderuje kategorie dokładnie tak, jak
// stoją w tablicy - najpierw to, co wstawia się w każdym dokumencie, na końcu
// elementy szkieletu serwisu.

export const ELEMENT_CATEGORIES = [
  /** Podstawowe klocki każdej strony i każdego wpisu. */
  "basic",
  /** Podział przestrzeni i elementy, które coś rozwijają lub przełączają. */
  "layout",
  /** Wyspecjalizowane formy tekstu (cytaty, kod, tabela, spis treści...). */
  "text",
  "media",
  /** Sekcje i karty promocyjne, cenniki, opinie, zespół. */
  "marketing",
  /** Wykresy, mapy, liczniki i moduły analityczne. */
  "data",
  /** Listy i karuzele wpisów, podcastów, kategorii. */
  "content",
  /** Elementy zależne od wpisu, na którym stoją. */
  "post",
  /** Wydarzenia, kluby, ankiety. */
  "community",
  /** Formularze i dostęp do konta. */
  "forms",
  /** Nawigacja, logo i pozostałe elementy szkieletu serwisu. */
  "site",
] as const;

export type ElementCategory = (typeof ELEMENT_CATEGORIES)[number];

/** Kategoria i jej elementy w kolejności renderowania. */
export interface ElementGroup<T> {
  category: ElementCategory;
  items: T[];
}

/**
 * Grupuje elementy po kategorii w kolejności `ELEMENT_CATEGORIES`; puste
 * kategorie odpadają, a elementy zachowują kolejność wejścia.
 */
export function groupByElementCategory<T extends { category: ElementCategory }>(
  items: readonly T[],
): ElementGroup<T>[] {
  const buckets = new Map<ElementCategory, T[]>();
  for (const item of items) {
    const bucket = buckets.get(item.category);
    if (bucket) bucket.push(item);
    else buckets.set(item.category, [item]);
  }
  return ELEMENT_CATEGORIES.flatMap((category) => {
    const bucket = buckets.get(category);
    return bucket ? [{ category, items: bucket }] : [];
  });
}
