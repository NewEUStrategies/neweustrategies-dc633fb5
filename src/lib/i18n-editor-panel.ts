// Nakładka i18n `editorPanel.*` - wspólny lewy panel obu edytorów treści
// („CMS Elementor" i „CMS Gutenberg"): biblioteka elementów, opcje
// zaznaczonego elementu, struktura dokumentu.
//
// Własna nakładka, a nie dopisek do `builder.*` albo `blocks.*`: panel nie
// należy do żadnego z dwóch silników, a napis w dwóch słownikach to prosta
// droga do dwóch brzmień tej samej rzeczy - dokładnie tego, co ten panel
// usuwa.
//
// Ładowana wyłącznie z modułów edytora (`components/admin/**`); znacznik
// w `scripts/check-entry-purity.ts` pilnuje, żeby nie trafiła do paczki
// startowej strony publicznej.
import i18n from "@/lib/i18n";

export const editorPanelPl = {
  editorPanel: {
    label: "Panel edytora",
    tabs: {
      library: "Widgety",
      options: "Opcje",
      document: "Dokument",
    },
    collapse: "Zwiń panel",
    expand: "Rozwiń panel",
    selectionMark: "Zaznaczony: {{name}}",
    resize: "Szerokość panelu. Przeciągnij krawędź albo użyj strzałek; dwuklik przywraca domyślną.",
    structure: {
      title: "Struktura",
      expandNode: "Rozwiń: {{name}}",
      collapseNode: "Zwiń: {{name}}",
      showNode: "Pokaż: {{name}}",
      hideNode: "Ukryj: {{name}}",
      shortcut: "Shift+Alt+O",
    },
    library: {
      search: "Szukaj elementu",
      searchPh: "Szukaj, np. nagłówek, wykres, cennik",
      clear: "Wyczyść wyszukiwanie",
      modes: "Rodzaj zawartości biblioteki",
      elements: "Elementy",
      templates: "Szablony",
      hint: "Kliknij, aby dodać na końcu, albo przeciągnij w wybrane miejsce.",
      insert: "Wstaw: {{name}}",
      noResults: "Brak wyników dla „{{query}}”",
      noResultsHint: "Sprawdź pisownię albo wpisz inne słowo, np. rodzaj treści.",
      inTemplates: "Pokaż pasujące szablony ({{count}})",
      inElements: "Pokaż pasujące elementy ({{count}})",
      results: "Znalezione elementy: {{count}}",
      recent: "Ostatnio używane",
      target: "Miejsce wstawienia: {{place}}",
      targetClear: "Wróć do domyślnego miejsca wstawienia",
      targetBefore: "przed elementem „{{name}}”",
      targetAfter: "za elementem „{{name}}”",
      targetInside: "wewnątrz elementu „{{name}}”",
    },
    categories: {
      basic: "Podstawowe",
      layout: "Układ i interakcja",
      text: "Tekst",
      media: "Media",
      marketing: "Promocja i karty",
      data: "Dane, wykresy i mapy",
      content: "Treści serwisu",
      post: "Elementy wpisu",
      community: "Wydarzenia i społeczność",
      forms: "Formularze i konto",
      site: "Nawigacja i serwis",
    },
    options: {
      emptyTitle: "Nic nie jest zaznaczone",
      emptyHint:
        "Kliknij element na stronie albo wybierz go w strukturze - jego opcje pojawią się tutaj.",
      toLibrary: "Wróć do widgetów",
      path: "Położenie elementu",
      actions: "Działania na elemencie",
      more: "Więcej działań",
      tabs: "Grupy opcji",
      content: "Treść",
      layout: "Układ",
      style: "Styl",
      sectionTabs: "Zakładki",
      advanced: "Zaawansowane",
      modified: "Zmienione ustawienia",
    },
    context: {
      desktop: "Ustawiasz: komputer",
      tablet: "Ustawiasz: tablet",
      mobile: "Ustawiasz: telefon",
      deviceHint: "Zmiany wymiarów i odstępów dotyczą tego ekranu. Ekran zmienisz nad kanwą.",
      mode: "Tryb kolorów",
      light: "Jasny",
      dark: "Ciemny",
    },
    actions: {
      moveUp: "Przesuń wyżej",
      moveDown: "Przesuń niżej",
      moveLeft: "Przesuń w lewo",
      moveRight: "Przesuń w prawo",
      duplicate: "Duplikuj",
      hide: "Ukryj",
      show: "Pokaż",
      copy: "Kopiuj",
      cut: "Wytnij",
      paste: "Wklej",
      remove: "Usuń",
      selectParent: "Zaznacz element nadrzędny",
    },
    history: {
      label: "Historia zmian",
      undo: "Cofnij",
      redo: "Ponów",
    },
    list: {
      empty: "Lista jest pusta.",
      item: "Pozycja {{n}}",
    },
  },
} as const;

export const editorPanelEn = {
  editorPanel: {
    label: "Editor panel",
    tabs: {
      library: "Widgets",
      options: "Options",
      document: "Document",
    },
    collapse: "Collapse panel",
    expand: "Expand panel",
    selectionMark: "Selected: {{name}}",
    resize: "Panel width. Drag the edge or use the arrow keys; double-click restores the default.",
    structure: {
      title: "Structure",
      expandNode: "Expand: {{name}}",
      collapseNode: "Collapse: {{name}}",
      showNode: "Show: {{name}}",
      hideNode: "Hide: {{name}}",
      shortcut: "Shift+Alt+O",
    },
    library: {
      search: "Search for an element",
      searchPh: "Search, e.g. heading, chart, pricing",
      clear: "Clear search",
      modes: "Library content",
      elements: "Elements",
      templates: "Templates",
      hint: "Click to add at the end, or drag to the place you want.",
      insert: "Insert: {{name}}",
      noResults: "No results for “{{query}}”",
      noResultsHint: "Check the spelling or try another word, e.g. a type of content.",
      inTemplates: "Show matching templates ({{count}})",
      inElements: "Show matching elements ({{count}})",
      results: "Elements found: {{count}}",
      recent: "Recently used",
      target: "Insertion point: {{place}}",
      targetClear: "Return to the default insertion point",
      targetBefore: "before “{{name}}”",
      targetAfter: "after “{{name}}”",
      targetInside: "inside “{{name}}”",
    },
    categories: {
      basic: "Basic",
      layout: "Layout and interaction",
      text: "Text",
      media: "Media",
      marketing: "Promotion and cards",
      data: "Data, charts and maps",
      content: "Site content",
      post: "Post elements",
      community: "Events and community",
      forms: "Forms and account",
      site: "Navigation and site",
    },
    options: {
      emptyTitle: "Nothing is selected",
      emptyHint:
        "Click an element on the page or pick it in the structure - its options will appear here.",
      toLibrary: "Back to widgets",
      path: "Element location",
      actions: "Element actions",
      more: "More actions",
      tabs: "Option groups",
      content: "Content",
      layout: "Layout",
      style: "Style",
      sectionTabs: "Tabs",
      advanced: "Advanced",
      modified: "Changed settings",
    },
    context: {
      desktop: "Editing: desktop",
      tablet: "Editing: tablet",
      mobile: "Editing: mobile",
      deviceHint:
        "Size and spacing changes apply to this screen. Switch the screen above the canvas.",
      mode: "Color mode",
      light: "Light",
      dark: "Dark",
    },
    actions: {
      moveUp: "Move up",
      moveDown: "Move down",
      moveLeft: "Move left",
      moveRight: "Move right",
      duplicate: "Duplicate",
      hide: "Hide",
      show: "Show",
      copy: "Copy",
      cut: "Cut",
      paste: "Paste",
      remove: "Delete",
      selectParent: "Select the parent element",
    },
    history: {
      label: "Change history",
      undo: "Undo",
      redo: "Redo",
    },
    list: {
      empty: "The list is empty.",
      item: "Item {{n}}",
    },
  },
} as const;

let registered = false;

/** Idempotentna rejestracja; wołana też na końcu modułu (import = rejestracja). */
export function ensureEditorPanelI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", editorPanelPl, true, true);
  i18n.addResourceBundle("en", "translation", editorPanelEn, true, true);
}

ensureEditorPanelI18n();
