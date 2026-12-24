// Zasoby i18n trasy /admin/related-posts (konfiguracja + wagi silnika rekomendacji).
import i18n from "@/lib/i18n";

const pl = {
  adminRelatedPosts: {
    pageTitle: "Powiązane wpisy",
    intro: "Wygląd sekcji pod wpisem i dobór wpisów. Każdy wpis może mieć własne ustawienia.",
    loadFailed: "Nie udało się wczytać konfiguracji. Zapis jest zablokowany.",
    tabs: {
      config: "Konfiguracja",
      engine: "Dobór wpisów",
      analytics: "Analiza",
    },
    actions: {
      save: "Zapisz",
      saveWeights: "Zapisz wagi",
      saving: "Zapisywanie…",
    },
    toast: {
      saved: "Zapisano konfigurację powiązanych wpisów",
      noTenant: "Brak obszaru roboczego w kontekście - nie mogę zapisać. Zaloguj się ponownie.",
      tenantLookupFailed: "Nie udało się ustalić obszaru roboczego. Spróbuj ponownie.",
      writeFailed: "Błąd zapisu: {{msg}}",
      notPersisted:
        "Zapis nie został potwierdzony przez bazę - nic nie zmieniono. Odśwież stronę i spróbuj ponownie.",
    },
    fields: {
      enabled: "Pokazuj powiązane wpisy",
      enabledHint: "Sekcja pojawia się przy każdym wpisie, który jej nie wyłączył",
      titlePl: "Tytuł (PL)",
      titleEn: "Tytuł (EN)",
      position: "Pozycja",
      afterParagraph: "Po którym akapicie",
      itemsLimit: "Liczba wpisów",
      layout: "Układ",
      columns: "Kolumny (siatka)",
      sourceStrategy: "Skąd brać wpisy",
      layoutPreview: "Podgląd układu",
      layoutPreviewHint: "Kliknij miniaturę, aby wybrać układ",
      showCover: "Pokaż miniaturę",
      showExcerpt: "Pokaż zajawkę",
      showMeta: "Pokaż datę / meta",
      recencyBoostDays: "Bonus świeżości (dni)",
      sliderIntervalMs: "Zmiana slajdu co (ms)",
      sliderAutoplay: "Autoplay",
      minScore: "Minimalny wynik",
      minScoreHint: "Kandydaci poniżej tej wartości nie wchodzą do listy - filtr jakości.",
      useIdf: "IDF (rzadkie terminy ważą więcej)",
      useIdfHint:
        "Kategoria lub tag dzielony przez WSZYSTKICH kandydatów nie pomaga ich uszeregować, więc waży mniej niż termin rzadki. Rzadkość liczy się w puli kandydatów danego wpisu, nie w całym serwisie. Uwaga: przełącznik zmienia SKALĘ wyniku, więc minimalny wynik może wymagać korekty.",
    },
    position: {
      end: "Na końcu wpisu",
      sidebar: "W sidebarze",
      afterParagraph: "Po akapicie",
    },
    layout: {
      grid: "Siatka",
      list: "Lista",
      slider: "Slider",
      cards: "Karty (kolor + ikona)",
      magazine: "Magazyn (hero + lista)",
      timeline: "Oś czasu",
    },
    source: {
      both: "Kategorie + Tagi",
      categories: "Tylko kategorie",
      tags: "Tylko tagi",
      author: "Ten sam autor",
    },
    engine: {
      heading: "Wagi doboru wpisów",
      intro:
        "Skala 0-10. Wynik wpisu to suma sygnałów pomnożonych przez wagi. Zero wyłącza sygnał.",
      categories: "Wspólne kategorie",
      categoriesHint: "Klasyczny sygnał: ile kategorii dzielą wpisy",
      tags: "Wspólne tagi",
      tagsHint: "Bardziej granularne niż kategorie, świetny sygnał dla content-hubów",
      author: "Ten sam autor",
      authorHint: "W strategii „ten sam autor” waga jest podnoszona x4",
      recency: "Świeżość",
      recencyHint: "Bonus dla wpisów opublikowanych w oknie „bonus świeżości”",
      popularity: "Popularność (odsłony)",
      popularityHint:
        "Bonus z odsłon w ostatnich 28 dniach, skalowany względem najpopularniejszego wpisu serwisu. Liczy się z listy 50 najczęściej czytanych - kandydat spoza niej dostaje 0.",
      dwell: "Czas czytania",
      dwellHint:
        "Bonus z mediany czasu aktywnego czytania wpisu w ostatnich 28 dniach (karta widoczna, czytelnik aktywny; tylko odsłony po zgodzie analitycznej), skalowany względem wpisu czytanego najdłużej. Liczy się z listy 500 najdłużej czytanych wpisów z co najmniej 5 pomiarami - kandydat spoza niej dostaje 0. Dłuższe teksty mają naturalnie dłuższą medianę.",
      personalization: "Personalizacja",
      personalizationHint:
        "Dopasowanie do profilu zainteresowań zalogowanego użytkownika (kategorie + tagi z historii). Działa wyłącznie po zgodzie na personalizację i przy braku sygnału GPC.",
    },
    notFound: "Nie znaleziono",
  },
};

const en = {
  adminRelatedPosts: {
    pageTitle: "Related posts",
    intro:
      "The look of the section below a post and how posts are picked. Each post can have its own settings.",
    loadFailed: "The configuration could not be loaded. Saving is blocked.",
    tabs: {
      config: "Configuration",
      engine: "Post selection",
      analytics: "Analytics",
    },
    actions: {
      save: "Save",
      saveWeights: "Save weights",
      saving: "Saving…",
    },
    toast: {
      saved: "Related posts configuration saved",
      noTenant: "No workspace in context - cannot save. Please sign in again.",
      tenantLookupFailed: "Could not resolve the workspace. Please try again.",
      writeFailed: "Save failed: {{msg}}",
      notPersisted:
        "The database did not confirm the write - nothing was changed. Reload the page and try again.",
    },
    fields: {
      enabled: "Show related posts",
      enabledHint: "The section appears with every post that has not turned it off",
      titlePl: "Title (PL)",
      titleEn: "Title (EN)",
      position: "Position",
      afterParagraph: "After which paragraph",
      itemsLimit: "Number of posts",
      layout: "Layout",
      columns: "Columns (grid)",
      sourceStrategy: "Where posts come from",
      layoutPreview: "Layout preview",
      layoutPreviewHint: "Click a thumbnail to pick a layout",
      showCover: "Show thumbnail",
      showExcerpt: "Show excerpt",
      showMeta: "Show date / meta",
      recencyBoostDays: "Recency boost (days)",
      sliderIntervalMs: "Slider interval (ms)",
      sliderAutoplay: "Autoplay",
      minScore: "Minimum score",
      minScoreHint: "Candidates below this value are dropped - a quality filter.",
      useIdf: "IDF (rare terms weigh more)",
      useIdfHint:
        "A category or tag shared by EVERY candidate does not help rank them, so it weighs less than a rare one. Rarity is measured within the post's candidate pool, not the whole site. Note: this toggle changes the score SCALE, so the minimum score may need adjusting.",
    },
    position: {
      end: "At the end of the post",
      sidebar: "In the sidebar",
      afterParagraph: "After a paragraph",
    },
    layout: {
      grid: "Grid",
      list: "List",
      slider: "Slider",
      cards: "Cards (colour + icon)",
      magazine: "Magazine (hero + list)",
      timeline: "Timeline",
    },
    source: {
      both: "Categories + Tags",
      categories: "Categories only",
      tags: "Tags only",
      author: "Same author",
    },
    engine: {
      heading: "Post selection weights",
      intro:
        "Scale 0-10. A post's score is the sum of signals multiplied by their weights. Zero turns a signal off.",
      categories: "Shared categories",
      categoriesHint: "The classic signal: how many categories the posts share",
      tags: "Shared tags",
      tagsHint: "More granular than categories, a great signal for content hubs",
      author: "Same author",
      authorHint: "Under the “same author” strategy this weight is multiplied by 4",
      recency: "Recency",
      recencyHint: "Bonus for posts published inside the recency-boost window",
      popularity: "Popularity (views)",
      popularityHint:
        "Bonus from views over the last 28 days, scaled against the site's most-read post. Drawn from the top 50 most-read - a candidate outside it scores 0.",
      dwell: "Reading time",
      dwellHint:
        "Bonus from the median engaged reading time on the article over the last 28 days (tab visible, reader active; only views with analytics consent), scaled against the site's longest-read post. Drawn from the 500 longest-read posts with at least 5 measurements - a candidate outside it scores 0. Longer texts naturally have a longer median.",
      personalization: "Personalization",
      personalizationHint:
        "Match against the signed-in reader's interest profile (categories + tags from history). Applies only with personalization consent and no GPC signal.",
    },
    notFound: "Not found",
  },
};

// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
