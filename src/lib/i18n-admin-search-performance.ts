// Słownik wyników z Google Search Console wspólny dla panelu analizy treści
// i ekranu /admin/seo/search-console.
import i18n from "@/lib/i18n";

const pl = {
  adminSearchPerformance: {
    period: "Okres",
    days: { "7": "Ostatnie 7 dni", "28": "Ostatnie 28 dni", "84": "Ostatnie 12 tygodni" },
    compare: "Porównanie",
    compareWith: { previous: "Poprzedni okres", year: "Rok wcześniej" },
    market: "Rynek",
    markets: {
      all: "Wszystkie kraje",
      pl: "Polska",
      eu: "UE bez Polski",
      outside: "Spoza UE",
    },
    range: "{{from}} - {{to}}, porównanie z {{prevFrom}} - {{prevTo}}",
    loading: "Pobieram dane z Google…",
    notConfigured: "Konektor Search Console nie jest podłączony.",
    loadFailed: "Nie udało się pobrać danych z Google.",
    metrics: {
      clicks: "Kliknięcia",
      impressions: "Wyświetlenia",
      ctr: "CTR",
      position: "Średnia pozycja",
      aiImpressions: "Wyświetlenia w AI",
      aiClicks: "Kliknięcia z AI",
      discoverImpressions: "Wyświetlenia w Discover",
      discoverClicks: "Kliknięcia z Discover",
      nonBrandedClicks: "Kliknięcia bez marki",
      brandedClicks: "Kliknięcia z marką",
    },
    before: "było {{value}}",
    noise: "zmiana w granicach przypadku",
    aiHint: "Przeglądy AI i tryb AI. Google nie podaje dla nich pozycji ani zapytań.",
    aiUnavailable: "Google nie udostępnia raportu AI dla tej właściwości.",
    weekly: {
      title: "{{metric}} tydzień po tygodniu",
      max: "najwięcej: {{value}}",
      table: "Pokaż liczby w tabeli",
      week: "Tydzień",
    },
    views: {
      results: "Wyniki",
      opportunities: "Okazje",
      sources: "AI i Discover",
      sitemaps: "Mapy witryn",
    },
    aiPagesTitle: "Strony w odpowiedziach AI",
    aiPagesHint:
      "Najczęściej pokazywane w przeglądach AI i w trybie AI. Kliknięć jest tu z natury mało - liczy się obecność.",
    aiPagesEmpty: "Google nie pokazał żadnej strony w odpowiedziach AI.",
    discoverPagesTitle: "Strony w Discover",
    discoverPagesHint:
      "Kanał poleceń w telefonie. Ruch przychodzi falą przez kilka dni po publikacji i nie da się na nim opierać planu.",
    discoverPagesEmpty: "Żadna strona nie trafiła do Discover w tym okresie.",
    sourceUnavailable: "Google nie udostępnia tych danych dla tej właściwości.",
    colQuery: "Zapytanie",
    colPage: "Strona",
    colPotential: "Możliwy zysk",
    potential: "+{{clicks}} kliknięć",
    opportunitiesTitle: "Gdzie najmniejszy wysiłek da najwięcej",
    opportunitiesHint:
      "Szacunek dodatkowych kliknięć w tym samym okresie, liczony z krzywej CTR tego serwisu. To kolejność pracy, nie prognoza.",
    opportunitiesEmpty: "Brak zapytań z co najmniej 50 wyświetleniami, przy których widać rezerwę.",
    kind: { snippet: "Popraw tytuł i opis", content: "Rozbuduj treść i linki" },
    kindHint: {
      snippet: "Dobra pozycja, mniej niż połowa spodziewanych kliknięć.",
      content: "Pozycje 4-20: do pierwszej trójki brakuje treści lub linków.",
    },
    movementsTitle: "Strony, które zmieniły wynik",
    movementsHint: "Tylko zmiany większe, niż tłumaczy przypadek (95%).",
    movementsEmpty: "Żadna strona nie zmieniła wyniku bardziej, niż tłumaczy przypadek.",
    trend: {
      growing: "Rośnie",
      visibility: "Więcej wyświetleń, kliknięcia bez zmian",
      answeredAbove: "Mniej kliknięć przy tej samej widoczności",
      losing: "Traci widoczność i kliknięcia",
      focusing: "Mniej wyświetleń, kliknięcia bez zmian",
    },
    trendAction: {
      growing: "Nie zmieniaj adresu ani tytułu. Dodaj następny krok i linki do pokrewnych treści.",
      visibility: "Znajdź nowe zapytania i odpowiedz na najwyżej trzy.",
      answeredAbove: "Sprawdź, czy nad wynikiem stoi odpowiedź AI. Dodaj to, czego nie streści.",
      losing:
        "Sprawdź indeksację i datę spadku, potem porównaj treść z wynikami, które ją wyprzedziły.",
      focusing: "Nic nie naprawiaj - odpadły zapytania nie na temat.",
    },
    sharedTitle: "Zapytania, o które walczy kilka stron",
    sharedHint:
      "Każda z tych stron zbiera co najmniej 20% wyświetleń zapytania. Połącz je albo rozdziel tematy.",
    sharedEmpty: "Żadne zapytanie nie jest dzielone między strony.",
    sharedPage: "{{page}} - pozycja {{position}}, wyświetlenia: {{impressions}}",
  },
};

const en: typeof pl = {
  adminSearchPerformance: {
    period: "Period",
    days: { "7": "Last 7 days", "28": "Last 28 days", "84": "Last 12 weeks" },
    compare: "Comparison",
    compareWith: { previous: "Previous period", year: "A year earlier" },
    market: "Market",
    markets: {
      all: "All countries",
      pl: "Poland",
      eu: "EU without Poland",
      outside: "Outside the EU",
    },
    range: "{{from}} - {{to}}, compared with {{prevFrom}} - {{prevTo}}",
    loading: "Fetching data from Google…",
    notConfigured: "The Search Console connector is not connected.",
    loadFailed: "Could not fetch data from Google.",
    metrics: {
      clicks: "Clicks",
      impressions: "Impressions",
      ctr: "CTR",
      position: "Average position",
      aiImpressions: "Impressions in AI",
      aiClicks: "Clicks from AI",
      discoverImpressions: "Impressions in Discover",
      discoverClicks: "Clicks from Discover",
      nonBrandedClicks: "Clicks without brand",
      brandedClicks: "Clicks with brand",
    },
    before: "was {{value}}",
    noise: "change within chance",
    aiHint: "AI Overviews and AI Mode. Google gives no position or queries for them.",
    aiUnavailable: "Google does not provide the AI report for this property.",
    weekly: {
      title: "{{metric}} week by week",
      max: "highest: {{value}}",
      table: "Show the numbers in a table",
      week: "Week",
    },
    views: {
      results: "Results",
      opportunities: "Opportunities",
      sources: "AI and Discover",
      sitemaps: "Sitemaps",
    },
    aiPagesTitle: "Pages in AI answers",
    aiPagesHint:
      "Shown most often in AI Overviews and AI Mode. Clicks are few here by nature - presence is what counts.",
    aiPagesEmpty: "Google showed no page in AI answers.",
    discoverPagesTitle: "Pages in Discover",
    discoverPagesHint:
      "The recommendation feed on phones. Traffic comes in a wave for a few days after publication and cannot carry a plan.",
    discoverPagesEmpty: "No page reached Discover in this period.",
    sourceUnavailable: "Google does not provide this data for this property.",
    colQuery: "Query",
    colPage: "Page",
    colPotential: "Possible gain",
    potential: "+{{clicks}} clicks",
    opportunitiesTitle: "Where the least effort brings the most",
    opportunitiesHint:
      "Estimated extra clicks in the same period, from this site's own CTR curve. An order of work, not a forecast.",
    opportunitiesEmpty: "No queries with at least 50 impressions show room to grow.",
    kind: { snippet: "Improve title and description", content: "Extend content and links" },
    kindHint: {
      snippet: "Good position, fewer than half the expected clicks.",
      content: "Positions 4-20: content or links are missing to reach the top three.",
    },
    movementsTitle: "Pages whose result changed",
    movementsHint: "Only changes larger than chance explains (95%).",
    movementsEmpty: "No page changed more than chance explains.",
    trend: {
      growing: "Growing",
      visibility: "More impressions, same clicks",
      answeredAbove: "Fewer clicks at the same visibility",
      losing: "Losing visibility and clicks",
      focusing: "Fewer impressions, same clicks",
    },
    trendAction: {
      growing: "Do not change the address or title. Add a next step and links to related content.",
      visibility: "Find the new queries and answer at most three.",
      answeredAbove: "Check whether an AI answer sits above the result. Add what it cannot sum up.",
      losing:
        "Check indexing and the date of the drop, then compare the content with the results that overtook it.",
      focusing: "Fix nothing - off-topic queries fell away.",
    },
    sharedTitle: "Queries several pages compete for",
    sharedHint:
      "Each of these pages gets at least 20% of the query's impressions. Merge them or separate the topics.",
    sharedEmpty: "No query is shared between pages.",
    sharedPage: "{{page}} - position {{position}}, impressions: {{impressions}}",
  },
};

let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", pl, true, true);
  i18n.addResourceBundle("en", "translation", en, true, true);
}
ensureI18n();
