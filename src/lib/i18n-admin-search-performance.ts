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
    whatIs: "Co znaczy: {{term}}",
    controls: "Okres, porównanie i rynek",
    help: {
      controls: "Te trzy listy decydują, z jakich danych Google powstają wszystkie liczby niżej.",
      period: "Pełne tygodnie. Trzech ostatnich dni nie liczymy, bo Google jeszcze je uzupełnia.",
      compare:
        "Z czym zestawiamy wynik. „Rok wcześniej” usuwa wpływ sezonu, na przykład wakacji albo wyborów.",
      market: "Kraj, z którego ktoś szukał w Google.",
      clicks: "Ile razy ktoś kliknął wynik w Google i wszedł na stronę.",
      impressions:
        "Ile razy strona pojawiła się w wynikach Google, także gdy nikt w nią nie kliknął.",
      ctr: "Ile procent wyświetleń skończyło się kliknięciem. Zależy głównie od pozycji, więc porównuj z poprzednim okresem, a nie z inną stroną.",
      position:
        "Średnie miejsce w wynikach. 1 to góra, więc mniejsza liczba jest lepsza. Może się pogorszyć tylko dlatego, że doszły nowe zapytania.",
      aiImpressions:
        "Ile razy strona pojawiła się w odpowiedzi AI w Google: w przeglądzie nad wynikami albo w trybie AI.",
      aiClicks:
        "Wejścia z linków w odpowiedzi AI. Jest ich mało, bo czytelnik często dostaje odpowiedź od razu.",
      discoverImpressions:
        "Discover to polecane artykuły w telefonie, w aplikacji Google i w Chrome. Google podsuwa je sam, bez wyszukiwania.",
      discoverClicks: "Wejścia z poleceń Discover. Przychodzą falami i trudno je zaplanować.",
      nonBrandedClicks:
        "Wejścia z zapytań bez nazwy Twojej marki, czyli od osób, które szukały tematu, a nie Ciebie. Po nich poznasz, czy działa SEO.",
      brandedClicks:
        "Wejścia z zapytań z nazwą Twojej marki. Mówią o rozpoznawalności, a nie o SEO.",
      potential:
        "O ile więcej kliknięć dałby typowy wynik na tej pozycji, a dla miejsc 4-20 wejście na trzecie miejsce. Szacunek, nie prognoza.",
      movements:
        "Pokazujemy tylko zmiany tak duże, że przypadkiem zdarzają się rzadziej niż raz na dwadzieścia razy.",
      shared:
        "Gdy kilka Twoich stron odpowiada na to samo pytanie, Google waha się, którą pokazać, i żadna nie zbiera całego ruchu.",
    },
    before: "było {{value}}",
    noise: "zmiana w granicach przypadku",
    aiHint: "Przeglądy AI i tryb AI. Google nie podaje dla nich pozycji ani zapytań.",
    aiUnavailable: "Google nie udostępnia raportu AI dla tej właściwości.",
    history: {
      title: "Pozycja na frazę „{{phrase}}”",
      hint: "Średnia pozycja tej strony w Google, tydzień po tygodniu przez rok. Wyżej na wykresie znaczy bliżej pierwszego miejsca, a przerywana linia to koniec pierwszej strony wyników.",
      help: "Liczymy też odmianę i inny szyk słów frazy. Przerwa w linii oznacza tydzień bez wyświetleń. Google ukrywa rzadkie zapytania, więc mała liczba wyświetleń może dać skoki.",
      now: "Teraz",
      nowHint: "średnia z 4 tygodni",
      best: "Najlepiej",
      yearAgo: "Rok temu",
      empty:
        "Google nie pokazał tej strony na tę frazę w ostatnim roku albo ukrył zbyt rzadkie zapytania.",
      queries: "Zapytania w tej linii ({{n}})",
    },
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
    whatIs: "What it means: {{term}}",
    controls: "Period, comparison and market",
    help: {
      controls: "These three lists decide which Google data all the numbers below come from.",
      period:
        "Full weeks. The last three days are left out because Google is still filling them in.",
      compare:
        "What the result is compared with. “A year earlier” removes the effect of the season, such as holidays or elections.",
      market: "The country someone searched Google from.",
      clicks: "How many times someone clicked the result in Google and came to the page.",
      impressions:
        "How many times the page appeared in Google results, even when nobody clicked it.",
      ctr: "The share of impressions that ended in a click. It depends mostly on position, so compare it with the previous period, not with another page.",
      position:
        "The average place in the results. 1 is the top, so a smaller number is better. It can get worse just because new queries were added.",
      aiImpressions:
        "How many times the page appeared in an AI answer in Google: in the overview above the results or in AI Mode.",
      aiClicks:
        "Visits from links in the AI answer. There are few, because the reader often gets the answer right away.",
      discoverImpressions:
        "Discover is the feed of suggested articles on a phone, in the Google app and in Chrome. Google offers them on its own, without a search.",
      discoverClicks: "Visits from Discover suggestions. They come in waves and are hard to plan.",
      nonBrandedClicks:
        "Visits from queries without your brand name: people who looked for the topic, not for you. They tell you whether SEO works.",
      brandedClicks: "Visits from queries with your brand name. They show recognition, not SEO.",
      potential:
        "How many more clicks a typical result at this position would get or, for places 4-20, a move to third place. An estimate, not a forecast.",
      movements:
        "Only changes so large that chance alone produces them less than one time in twenty.",
      shared:
        "When several of your pages answer the same question, Google wavers between them and none collects all the traffic.",
    },
    before: "was {{value}}",
    noise: "change within chance",
    aiHint: "AI Overviews and AI Mode. Google gives no position or queries for them.",
    aiUnavailable: "Google does not provide the AI report for this property.",
    history: {
      title: "Position for “{{phrase}}”",
      hint: "This page's average position in Google, week by week for a year. Higher on the chart means closer to first place; the dashed line is the end of the first results page.",
      help: "Inflected forms and other word orders of the keyphrase count too. A gap in the line is a week without impressions. Google hides rare queries, so few impressions can cause jumps.",
      now: "Now",
      nowHint: "4-week average",
      best: "Best",
      yearAgo: "A year ago",
      empty:
        "Google did not show this page for this keyphrase in the last year, or hid queries that are too rare.",
      queries: "Queries in this line ({{n}})",
    },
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
