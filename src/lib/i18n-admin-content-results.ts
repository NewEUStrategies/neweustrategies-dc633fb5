// Słownik ekranu /admin/seo/results: ocena treści obok ruchu z Google.
import i18n from "@/lib/i18n";

const pl = {
  adminContentResults: {
    title: "Ocena i ruch",
    subtitle:
      "Każda opublikowana treść z oceną i wynikiem w Google. Zacznij od tych, które ludzie już widzą, a które mają braki.",
    digest: {
      label: "Podsumowanie co poniedziałek na mój e-mail",
      help: "Zepsute linki, spadki oceny, nowe teksty do dopracowania, treści filarowe i treści bez linków. Gdy nie ma nic do poprawy, wiadomość nie przychodzi. Danych z Google w niej nie ma, bo wymagają dodatkowego potwierdzenia tożsamości.",
      on: "Włączone. Pierwsza wiadomość przyjdzie w najbliższy poniedziałek.",
      off: "Podsumowanie wyłączone.",
      error: "Nie udało się zapisać. Spróbuj ponownie.",
    },
    language: "Wersja językowa",
    loadError: "Nie udało się wczytać listy treści i ocen.",
    notDeployed: "Oceny pojawią się po wdrożeniu migracji bazy danych. Ruch z Google już działa.",
    notScored: "bez oceny",
    noText: "brak tekstu do oceny",
    stale: "sprzed zmian w treści",
    scoreChange: "{{change}} od poprzedniej oceny",
    traffic: {
      loading: "Pobieram ruch z Google…",
      adminOnly: "Dane z Google widzi tylko administracja. Oceny treści są dostępne dla redakcji.",
      notConnected:
        "Ten adres serwisu nie jest podłączony w Search Console, więc lista pokazuje same oceny.",
    },
    tiles: {
      average: "Średnia ocena",
      averageHint: "ocenione: {{n}} z {{total}}",
      weak: "Do poprawy",
      weakHint: "ocena poniżej {{min}}",
    },
    help: {
      average: "Średnia ocena wszystkich ocenionych treści w tym języku, od 0 do 100.",
      weak: "Treści z oceną poniżej progu, od którego uznajemy tekst za gotowy.",
      score:
        "Jak dobrze przygotowany jest tekst, od 0 do 100. Składa się z pięciu grup reguł, które opisuje panel w edytorze. Google tej liczby nie zna.",
      queues:
        "Podział według tego, co z treścią zrobić. „Dużo wyświetleń” to co najmniej tyle, ile ma typowa treść w tym serwisie.",
      queueWhen: {
        improve: "ocena niska, wyświetleń dużo",
        losing: "wyraźnie mniej kliknięć niż wcześniej",
        promote: "ocena dobra, wyświetleń mało",
        unseen: "ani jednego wyświetlenia",
        fresh: "opublikowane w trakcie okresu",
        steady: "cała reszta",
      },
      validity:
        "Sprawdzamy, czy treści z wyższą oceną mają też więcej kliknięć. Kropka na prawo od środka znaczy, że tak. Gdy kreska przecina środek, to może być przypadek.",
      groups: {
        seo: "czytelny temat dla wyszukiwarki",
        aeo: "gotowa odpowiedź na pytanie",
        geo: "dane i źródła, które AI może zacytować",
        readability: "prosty język i układ",
        trust: "bez spamu i pustych obietnic",
      },
    },
    backlog: {
      title: "Treści bez aktualnej oceny: {{n}}",
      hint: "Serwis sam ocenia je w ciągu kilku minut od zapisu. Kliknij, jeśli nie chcesz czekać.",
      failed: "Ocenianie się nie powiodło. To, co już policzono, jest zapisane.",
      run: "Oceń teraz",
      stop: "Przerwij",
      running: "Oceniam treści: {{done}} z {{total}}",
      progress: "Postęp oceniania",
    },
    list: {
      title: "Treści",
      hint: "Kolejka zależy od oceny i ruchu w wybranym okresie. Wybierz ją, żeby zobaczyć, co zrobić.",
      filter: "Kolejka pracy",
      all: "Wszystkie",
      emptyLang: "Nie ma jeszcze opublikowanych treści w tym języku.",
      emptyQueue: "Ta kolejka jest pusta.",
    },
    queues: {
      improve: {
        label: "Popraw najpierw",
        action:
          "Google już je pokazuje, a ocena jest niska. Tu poprawka ma największą szansę dać wynik.",
      },
      losing: {
        label: "Tracą ruch",
        action:
          "Sprawdź datę spadku i porównaj treść z wynikami, które ją wyprzedziły. Uzupełnij dane i datę aktualizacji.",
      },
      promote: {
        label: "Podlinkuj",
        action:
          "Są dobrze przygotowane, a mało widoczne. Dodaj linki z popularnych treści i pokaż je w newsletterze.",
      },
      unseen: {
        label: "Niewidoczne",
        action:
          "Google ich nie pokazał ani razu. Sprawdź indeksację, blokadę noindex i linki wewnętrzne.",
      },
      fresh: {
        label: "Za młode",
        action:
          "Opublikowane w trakcie okresu. Oceń je po czterech tygodniach, wcześniej wynik jest przypadkowy.",
      },
      steady: {
        label: "Bez pilnych zadań",
        action: "Ruch jest stabilny albo zbyt mały na wnioski. Nie zmieniaj ich bez powodu.",
      },
    },
    columns: {
      title: "Treść",
      score: "Ocena",
      clicks: "Kliknięcia",
      impressions: "Wyświetlenia",
      ai: "W AI",
      discover: "Z Discover",
    },
    groups: {
      seo: "SEO",
      aeo: "AEO",
      geo: "GEO",
      readability: "Czytelność",
      trust: "Wiarygodność",
    },
    validity: {
      title: "Czy ocena przewiduje ruch",
      hint: "Związek oceny z liczbą kliknięć w tym serwisie. Kropka to jego siła, kreska to niepewność.",
      overall: "Ocena ogólna",
      axisLow: "wyższa ocena, mniej kliknięć",
      axisHigh: "wyższa ocena, więcej kliknięć",
      details: "związek {{rho}}, przedział od {{low}} do {{high}}, treści: {{n}}",
      noVariation: "Za mało różnic między treściami, żeby policzyć związek.",
      verdict: {
        predicts: "idzie w parze z ruchem",
        inverse: "idzie w przeciwną stronę",
        unclear: "nie rozstrzyga",
        none: "brak danych",
      },
      tooFew:
        "Potrzeba co najmniej {{min}} ocenionych treści, które nie zmieniły się w wybranym okresie. Teraz jest ich {{n}}.",
      caveat:
        "Policzone na {{n}} treściach bez zmian w wybranym okresie. Związek nie jest przyczyną: popularny temat zbiera ruch przy każdej ocenie. Sprawdzaj po 28 dniach i po 12 tygodniach.",
    },
  },
};

const en: typeof pl = {
  adminContentResults: {
    title: "Score and traffic",
    subtitle:
      "Every published text with its score and its result in Google. Start with those people already see and that still have gaps.",
    digest: {
      label: "Summary to my e-mail every Monday",
      help: "Broken links, score drops, new texts that need work, pillar content and content without links. When there is nothing to fix, no message is sent. It holds no Google data, because that requires an extra identity check.",
      on: "Turned on. The first message arrives next Monday.",
      off: "Summary turned off.",
      error: "Could not save. Try again.",
    },
    language: "Language version",
    loadError: "Could not load the list of content and scores.",
    notDeployed:
      "Scores appear once the database migration is deployed. Google traffic already works.",
    notScored: "not scored",
    noText: "no text to score",
    stale: "from before the content changed",
    scoreChange: "{{change}} since the previous score",
    traffic: {
      loading: "Loading Google traffic…",
      adminOnly: "Only administrators see Google data. Scores are available to editors.",
      notConnected:
        "This site address is not connected in Search Console, so the list shows scores only.",
    },
    tiles: {
      average: "Average score",
      averageHint: "scored: {{n}} of {{total}}",
      weak: "To improve",
      weakHint: "score below {{min}}",
    },
    help: {
      average: "The average score of all scored content in this language, from 0 to 100.",
      weak: "Content that scores below the level at which we treat a text as ready.",
      score:
        "How well the text is prepared, from 0 to 100. It is made of five rule groups described in the editor panel. Google does not know this number.",
      queues:
        "Sorted by what to do with the content. “Many impressions” means at least as many as a typical text on this site.",
      queueWhen: {
        improve: "low score, many impressions",
        losing: "clearly fewer clicks than before",
        promote: "good score, few impressions",
        unseen: "not a single impression",
        fresh: "published during the period",
        steady: "everything else",
      },
      validity:
        "We check whether content with a higher score also gets more clicks. A dot to the right of the middle means yes. When the line crosses the middle, it may be chance.",
      groups: {
        seo: "a topic a search engine can recognise",
        aeo: "a ready answer to a question",
        geo: "data and sources AI can quote",
        readability: "plain language and layout",
        trust: "no spam and no empty promises",
      },
    },
    backlog: {
      title: "Content without a current score: {{n}}",
      hint: "The site scores them within a few minutes of saving. Click if you do not want to wait.",
      failed: "Scoring failed. What was already calculated is saved.",
      run: "Score now",
      stop: "Stop",
      running: "Scoring content: {{done}} of {{total}}",
      progress: "Scoring progress",
    },
    list: {
      title: "Content",
      hint: "The queue depends on the score and on traffic in the chosen period. Pick one to see what to do.",
      filter: "Work queue",
      all: "All",
      emptyLang: "There is no published content in this language yet.",
      emptyQueue: "This queue is empty.",
    },
    queues: {
      improve: {
        label: "Fix first",
        action:
          "Google already shows them and the score is low. A fix has the best chance to pay off here.",
      },
      losing: {
        label: "Losing traffic",
        action:
          "Check the date of the drop and compare the text with the results that overtook it. Refresh the data and the update date.",
      },
      promote: {
        label: "Link to them",
        action:
          "Well prepared but hardly visible. Add links from popular content and feature them in the newsletter.",
      },
      unseen: {
        label: "Not visible",
        action:
          "Google has not shown them once. Check indexing, the noindex setting and internal links.",
      },
      fresh: {
        label: "Too young",
        action:
          "Published within the period. Judge them after four weeks; earlier results are chance.",
      },
      steady: {
        label: "Nothing urgent",
        action:
          "Traffic is stable or too small to draw conclusions. Do not change without a reason.",
      },
    },
    columns: {
      title: "Content",
      score: "Score",
      clicks: "Clicks",
      impressions: "Impressions",
      ai: "In AI",
      discover: "From Discover",
    },
    groups: {
      seo: "SEO",
      aeo: "AEO",
      geo: "GEO",
      readability: "Readability",
      trust: "Trust",
    },
    validity: {
      title: "Does the score predict traffic",
      hint: "How the score relates to clicks on this site. The dot is the strength, the line is the uncertainty.",
      overall: "Overall score",
      axisLow: "higher score, fewer clicks",
      axisHigh: "higher score, more clicks",
      details: "relation {{rho}}, range from {{low}} to {{high}}, items: {{n}}",
      noVariation: "Too little difference between items to calculate a relation.",
      verdict: {
        predicts: "goes with traffic",
        inverse: "goes the other way",
        unclear: "inconclusive",
        none: "no data",
      },
      tooFew:
        "At least {{min}} scored items that did not change in the chosen period are needed. There are {{n}} now.",
      caveat:
        "Based on {{n}} items unchanged in the chosen period. A relation is not a cause: a popular topic draws traffic at any score. Check after 28 days and after 12 weeks.",
    },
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
