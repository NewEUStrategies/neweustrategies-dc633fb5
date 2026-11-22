// Podpowiedzi zawężania wyszukiwania - JEDNA lista dla nakładki wyszukiwarki,
// autosugestii i widżetu wyszukiwania. Użytkownik widzi ludzkie nazwy
// („Dokładna fraza", „Bez słowa"), a do zapytania trafia składnia, którą
// rozumie wyszukiwarka (cudzysłów, AND, OR, minus). Teksty PL/EN mieszkają
// tutaj, a nie w pakiecie i18n, bo nakładka ładuje się bez pełnego pakietu
// wyszukiwarki - inaczej na ekranie zostawały surowe klucze tłumaczeń.

export type SearchLang = "pl" | "en";

export interface SearchOperator {
  /** Stabilny identyfikator (klucz React, testy). */
  id: "phrase" | "all" | "any" | "exclude";
  /** Tekst wstawiany do pola wyszukiwania. */
  insert: string;
  /** Pozycja kursora po wstawieniu (domyślnie koniec wstawki). */
  caret?: number;
  label: Record<SearchLang, string>;
  hint: Record<SearchLang, string>;
}

export const SEARCH_OPERATORS: readonly SearchOperator[] = [
  {
    id: "phrase",
    insert: '"" ',
    caret: 1,
    label: { pl: "Dokładna fraza", en: "Exact phrase" },
    hint: {
      pl: 'Szuka słów dokładnie w tej kolejności, np. "bezpieczeństwo energetyczne"',
      en: 'Finds the words in exactly this order, e.g. "energy security"',
    },
  },
  {
    id: "all",
    insert: " AND ",
    label: { pl: "Wszystkie słowa", en: "All words" },
    hint: {
      pl: "Wyniki muszą zawierać każde z wpisanych słów",
      en: "Results must contain every word you type",
    },
  },
  {
    id: "any",
    insert: " OR ",
    label: { pl: "Dowolne słowo", en: "Any word" },
    hint: {
      pl: "Wystarczy, że wynik zawiera jedno z wpisanych słów",
      en: "A result only needs one of the words you type",
    },
  },
  {
    id: "exclude",
    insert: " -",
    label: { pl: "Bez słowa", en: "Without word" },
    hint: {
      pl: "Pomija wyniki z wpisanym po minusie słowem, np. -Rosja",
      en: "Skips results containing the word after the minus, e.g. -Russia",
    },
  },
];

export const SEARCH_OPERATORS_HEADING: Record<SearchLang, string> = {
  pl: "Zawęź wyniki",
  en: "Refine results",
};

export const ADVANCED_SEARCH_LABEL: Record<SearchLang, string> = {
  pl: "Wyszukiwanie zaawansowane",
  en: "Advanced search",
};
