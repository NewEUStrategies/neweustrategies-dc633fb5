// Słownik panelu analizy treści (`src/components/admin/seo/content-analysis`).
// Teksty reguł, etapów i diagnoz leżą przy silniku (`contentAnalysis/copy`), bo
// ich kształt wynika z rejestru reguł; tutaj dochodzi obudowa interfejsu. Tamte
// są kilka razy większe, więc dociąga się tylko język panelu
// (`contentAnalysis/loadCopy.ts`).
import i18n from "@/lib/i18n";

const pl = {
  adminContentAnalysis: {
    ui: {
      title: "NES SEO engine",
      intro:
        "Analiza SEO, AEO i GEO: ocenia przygotowanie treści pod wyszukiwarkę, odpowiedzi AI i czytelnika. Mierzy to, co widać w tekście - nie przewiduje pozycji w Google.",
      language: "Wersja językowa",
      views: {
        fix: "Do poprawy",
        rules: "Wszystkie reguły",
        google: "Wyniki w Google",
        guide: "Strategia i normy",
      },
      score: "Wynik",
      scoreOf: "{{score}} na 100",
      scorePrevious: "poprzednio {{score}} ({{date}})",
      noScore: "Brak treści do oceny",
      noScoreHint: "Dodaj treść w tej wersji językowej - same pola techniczne nie dają wyniku.",
      groupScore: "{{group}}: {{score}} na 100",
      groupEmpty: "nie dotyczy",
      grades: { good: "Gotowe do publikacji", warn: "Wymaga poprawek", poor: "Słabo przygotowane" },
      critical: "Wynik ograniczony do {{cap}}: jest naruszenie, którego nie równoważą inne plusy.",
      facts:
        "Słowa: {{words}} · śródtytuły: {{headings}} · obrazy: {{images}} · linki wewnętrzne: {{internal}} · źródła: {{external}}",
      factsTerm: "Liczby o tekście",
      status: { ok: "W normie", warn: "Do poprawy", todo: "Brak lub daleko od normy" },
      fixFirst: "Zacznij od tego",
      fixFirstHint: "Kolejność według wpływu na wynik na wybranym etapie lejka.",
      nothingToFix:
        "Wszystkie sprawdzone reguły są w normie. Nie poprawiaj dalej - opublikuj i sprawdź wyniki w Google.",
      why: "Dlaczego",
      how: "Co zrobić",
      where: "Gdzie",
      show: "Pokaż w tekście",
      showInText: "Pokaż w tekście: {{text}}",
      showAll: "Pokaż wszystkie ({{n}})",
      notInText: "Tego fragmentu nie ma w treści. Stoi w tytule, opisie albo w polu bez podglądu.",
      source: "Źródło",
      notApplicable: "Nie dotyczy tej treści ({{n}})",
      notApplicableHint:
        "Te reguły nie wchodzą do wyniku: brakuje frazy, tekst jest za krótki albo nie pasują do etapu.",
    },
    targets: {
      title: "Cel treści",
      hint: "Od tych pól zależy, które normy obowiązują. Zapisują się osobno od treści i widzi je tylko redakcja.",
      keyphrase: "Fraza główna",
      keyphrasePlaceholder: "np. strategia bezpieczeństwa UE",
      synonyms: "Synonimy",
      synonymsPlaceholder: "oddzielone przecinkami",
      synonymsHint: "Wyrażenia, których czytelnik użyje zamiennie.",
      pillar: "Treść filarowa",
      stage: "Etap lejka",
      stageAuto: "Domyślnie: {{stage}}",
      intent: "Zamiar",
      intentAuto: "Rozpoznany: {{intent}}",
      intentUnknown: "Automatycznie z frazy",
      saving: "Zapisuję…",
      saved: "Zapisano",
      error: "Nie udało się zapisać celu treści.",
      loadError: "Nie udało się wczytać celu treści.",
      unavailable:
        "Baza danych nie ma jeszcze tabeli celów treści, więc fraza działa tylko do zamknięcia tej strony. Potrzebne jest wdrożenie migracji.",
    },
    naming: {
      title: "Propozycja nazwy",
      pattern: "Wzór: fraza główna, dwukropek, co czytelnik dostaje. Zamiar: {{intent}}.",
      help: "Google ucina tytuł od końca, dlatego fraza stoi na początku. Druga część mówi, co jest w środku, i odróżnia ten tekst od podobnych. Części w nawiasach uzupełnij sam. Rok wpisuj tylko wtedy, gdy dane są z tego roku.",
      noKeyphrase: "Wpisz frazę główną, a wstawimy ją do przykładów i zbudujemy adres.",
      heading: { post: "Tytuł wpisu", page: "Tytuł strony" },
      tooLong: "Google utnie koniec",
      inGoogle: "Tak pokaże go Google",
      address: "Adres",
      addressHelp:
        "Same słowa frazy, bez „i”, „w” oraz daty. Taki adres nie starzeje się, gdy zaktualizujesz tekst. PL i EN mają wspólny adres.",
      addressGood: "Obecny adres zawiera frazę. Nie zmieniaj go.",
      addressPublished:
        "Treść jest już opublikowana, więc zostaw obecny adres. Zmiana kosztuje więcej, niż daje.",
      copy: "Kopiuj: {{text}}",
      copied: "Skopiowano",
      copyFailed: "Nie udało się skopiować",
    },
    help: {
      keyphrase:
        "Jedno wyrażenie, które ktoś wpisze w Google, żeby trafić na ten tekst. Zwykle 2-4 słowa. Szukamy go w tytule, adresie, opisie, śródtytułach i treści. Jedna fraza na jeden tekst.",
      synonyms:
        "Inne nazwy tego samego. Liczą się jak fraza główna, więc nie musisz jej powtarzać w każdym zdaniu.",
      stage:
        "Jak blisko decyzji jest czytelnik. Od etapu zależy, które reguły ważą najwięcej i po czym poznasz, że tekst działa.",
      intent:
        "Po co ktoś wpisuje tę frazę. Od tego zależy forma tekstu: na pytanie odpowiada przewodnik, a na „cennik” oferta.",
      pillar:
        "Jeden z kilku najważniejszych tekstów serwisu, do którego mają prowadzić pozostałe. Mapa linków pilnuje, czy ma ich dość i czy jest aktualny.",
      score:
        "Średnia pięciu grup reguł, ważona etapem lejka. Od 80 punktów tekst jest gotowy, poniżej 50 słaby. To nasza miara przygotowania; Google jej nie zna.",
      facts:
        "Policzone w treści, bez tytułu i opisu. Linki wewnętrzne prowadzą do Twoich stron, a źródła do cudzych.",
      queries:
        "Słowa wpisane w Google, po których ludzie zobaczyli tę stronę. Rzadkich zapytań Google nie ujawnia, więc suma wierszy jest mniejsza niż kafelki wyżej.",
      effect:
        "Dzielimy ruch po zmianie przez ruch przed nią i porównujemy z tym samym dla reszty serwisu. Dzięki temu sezon ani aktualizacja Google nie udają skutku zmiany.",
      visits: "Wizyty, w których otwarto ten tekst, z każdego źródła, nie tylko z Google.",
      newsletter: "Wizyty, w których po otwarciu tekstu ktoś zapisał się na newsletter.",
      forms: "Wizyty, w których po otwarciu tekstu ktoś wysłał formularz.",
      checkouts: "Wizyty, w których po otwarciu tekstu ktoś przeszedł do płatności.",
      readers: "Różne osoby, które otworzyły ten tekst.",
      returning: "Jaka część czytelników w ciągu 28 dni otworzyła innego dnia dowolny wpis.",
      dwell:
        "Połowa czytelników była na stronie dłużej, a połowa krócej. Porównaj z czasem potrzebnym na cały tekst.",
      weights: "Jaka część wyniku pochodzi z każdej grupy reguł na tym etapie.",
      kpis: "Liczby, po których na tym etapie poznasz, że tekst działa.",
      readability:
        "FOG mówi, ile lat nauki potrzeba, żeby swobodnie zrozumieć tekst: 8 to koniec podstawówki, 12 matura w liceum. Flesch to skala 0-100, gdzie więcej znaczy łatwiej.",
    },
    google: {
      adminOnly: "Wyniki z Google widzi administrator.",
      unpublished:
        "Treść nie jest opublikowana. Wyniki pojawią się po publikacji i zaindeksowaniu.",
      noProperty: "Search Console nie ma właściwości dla domeny tej treści.",
      diagnosis: "Diagnoza",
      nextSteps: "Co zrobić",
      review: "Kiedy sprawdzić",
      queries: "Zapytania",
      queriesHint:
        "Pracuj najwyżej nad {{max}} zapytaniami naraz - inaczej nie poznasz, co zadziałało.",
      noQueries:
        "Google nie podał żadnych zapytań. Rzadkie zapytania ukrywa ze względu na prywatność.",
      useAsKeyphrase: "Ustaw jako frazę",
      isKeyphrase: "Fraza główna",
      keyphraseAbsent:
        "Frazy „{{phrase}}” nie ma wśród zapytań tej strony. Google kojarzy ją z innym tematem albo pokazuje zbyt rzadko.",
    },
    effect: {
      title: "Czy zmiany coś dały",
      hint: "Ruch przed zmianą i po niej, na tle reszty serwisu. Wskazówka, nie dowód: w tym samym czasie mógł dojść link albo zmienić się popyt.",
      fields: {
        title: "tytuł",
        description: "opis lub zajawka",
        content: "treść",
        url: "adres",
        published: "publikacja",
        unpublished: "wycofanie z publikacji",
      },
      verdicts: {
        better: "Lepiej niż reszta serwisu o {{percent}}%",
        worse: "Gorzej niż reszta serwisu o {{percent}}%",
        unclear: "Różnica w granicach przypadku",
      },
      window: "{{days}} dni przed i po",
      mixed: "w tym czasie były też inne zmiany",
      tooEarly: "Za wcześnie na ocenę. Potrzeba jeszcze {{days}} dni danych.",
      outOfRange: "Za mało danych sprzed zmiany.",
      none: "Od uruchomienia dziennika nic się w tej wersji nie zmieniło. Kolejne zmiany pojawią się na wykresie same.",
      unavailable: "Dziennik zmian zacznie działać po wdrożeniu migracji bazy danych.",
      loadError: "Nie udało się wczytać dziennika zmian.",
    },
    outcomes: {
      title: "Co zrobili czytelnicy",
      hint: "Tylko osoby, które zgodziły się na analitykę. Konwersja liczy się, gdy zaszła w tej samej wizycie po otwarciu tekstu.",
      metrics: {
        visits: "Wizyty",
        newsletter: "Zapisy na newsletter",
        forms: "Wysłane formularze",
        checkouts: "Przejścia do zakupu",
        readers: "Czytelnicy",
        returning: "Wrócili innego dnia",
        dwell: "Czas czytania",
      },
      returningHint: "osoby: {{n}}",
      dwellHint: "połowa czyta dłużej · cały tekst: ok. {{expected}} · pomiary: {{n}}",
      unavailable: "Te liczby pojawią się po wdrożeniu migracji bazy danych.",
      loadError: "Nie udało się wczytać danych o czytelnikach.",
    },
    guide: {
      intro:
        "Etap lejka zmienia wagi i normy. Ta sama treść może być dobra na etapie świadomości i zła na etapie decyzji.",
      current: "Wybrany etap",
      reader: "Czytelnik",
      goal: "Cel",
      rules: "Normy",
      react: "Na co patrzeć",
      weights: "Udział w wyniku",
      readability: "Cel czytelności",
      readabilityValue: "FOG do {{fog}} (PL), Flesch od {{flesch}} (EN)",
      kpis: "Wskaźniki",
      goodTitle: "Gdy wynik jest dobry",
      good: [
        "Nie dopieszczaj. Powyżej 80 punktów kolejne poprawki zmieniają mniej niż jedna nowa treść albo link z mocnej strony.",
        "Opublikuj i odczekaj 28 dni, zanim cokolwiek zmienisz - inaczej nie odróżnisz skutku zmiany od startu.",
        "Gdy rosną kliknięcia, zostaw adres, tytuł i H1. Rozbudowuj temat osobnymi treściami.",
        "Zapisz datę i zakres każdej zmiany; oceń ją po 2-3 miesiącach.",
      ],
      poorTitle: "Gdy wynik jest słaby",
      poor: [
        "Zacznij od naruszeń krytycznych: noindex, tekst ukryty, upychanie słów kluczowych.",
        "Potem zgodność z zamiarem. Jeśli forma nie pasuje do zapytania, poprawianie zdań nic nie da.",
        "Dalej odpowiedź w pierwszym akapicie, tytuł, opis - małym kosztem dają najwięcej.",
        "Zmieniaj jeden rodzaj rzeczy naraz i porównuj równe okresy, najlepiej rok do roku.",
        "Wysoki wynik i słaby ruch oznaczają brak popytu, linków albo silniejszą konkurencję - nie dokładaj wtedy słów kluczowych.",
      ],
      limitsTitle: "Czego ten wynik nie mówi",
      limits:
        "Wagi grup to decyzja redakcyjna, nie wzór Google. Google nie publikuje wyniku treści, idealnej liczby słów ani gęstości frazy. Badania nad cytowaniem przez AI pokazują korelacje albo testy laboratoryjne, a część z nich publikują sprzedawcy narzędzi SEO.",
    },
  },
};

const en: typeof pl = {
  adminContentAnalysis: {
    ui: {
      title: "NES SEO engine",
      intro:
        "SEO, AEO and GEO analysis: how well the content is prepared for search, AI answers and the reader. It measures what is in the text - it does not predict a Google position.",
      language: "Language version",
      views: {
        fix: "To improve",
        rules: "All rules",
        google: "Results in Google",
        guide: "Strategy and norms",
      },
      score: "Score",
      scoreOf: "{{score}} out of 100",
      scorePrevious: "previously {{score}} ({{date}})",
      noScore: "No content to assess",
      noScoreHint: "Add content in this language - technical fields alone do not give a score.",
      groupScore: "{{group}}: {{score}} out of 100",
      groupEmpty: "not applicable",
      grades: { good: "Ready to publish", warn: "Needs work", poor: "Poorly prepared" },
      critical: "Score capped at {{cap}}: there is a violation that other strengths do not offset.",
      facts:
        "Words: {{words}} · subheadings: {{headings}} · images: {{images}} · internal links: {{internal}} · sources: {{external}}",
      factsTerm: "Numbers about the text",
      status: { ok: "On target", warn: "To improve", todo: "Missing or far from the norm" },
      fixFirst: "Start here",
      fixFirstHint: "Ordered by effect on the score at the chosen funnel stage.",
      nothingToFix:
        "All checked rules are on target. Stop polishing - publish and check the results in Google.",
      why: "Why",
      how: "What to do",
      where: "Where",
      show: "Show in the text",
      showInText: "Show in the text: {{text}}",
      showAll: "Show all ({{n}})",
      notInText:
        "This fragment is not in the content. It is in the title, the description or a field without a preview.",
      source: "Source",
      notApplicable: "Not applicable to this content ({{n}})",
      notApplicableHint:
        "These rules are left out of the score: there is no keyphrase, the text is too short, or they do not fit the stage.",
    },
    targets: {
      title: "Content goal",
      hint: "These fields decide which norms apply. They are saved separately from the content and only the editorial team sees them.",
      keyphrase: "Focus keyphrase",
      keyphrasePlaceholder: "e.g. EU security strategy",
      synonyms: "Synonyms",
      synonymsPlaceholder: "separated by commas",
      synonymsHint: "Expressions the reader would use instead.",
      pillar: "Pillar content",
      stage: "Funnel stage",
      stageAuto: "Default: {{stage}}",
      intent: "Intent",
      intentAuto: "Detected: {{intent}}",
      intentUnknown: "Automatic, from the keyphrase",
      saving: "Saving…",
      saved: "Saved",
      error: "Could not save the content goal.",
      loadError: "Could not load the content goal.",
      unavailable:
        "The database does not have the content goals table yet, so the keyphrase works only until you close this page. The migration needs to be deployed.",
    },
    naming: {
      title: "Suggested name",
      pattern: "Pattern: focus keyphrase, colon, what the reader gets. Intent: {{intent}}.",
      help: "Google cuts a title from the end, so the keyphrase comes first. The second part says what is inside and sets this text apart from similar ones. Fill in the bracketed parts yourself. Add a year only when the data is from that year.",
      noKeyphrase:
        "Enter a focus keyphrase and we will put it in the examples and build the address.",
      heading: { post: "Post title", page: "Page title" },
      tooLong: "Google will cut the end",
      inGoogle: "How Google will show it",
      address: "Address",
      addressHelp:
        "Only the words of the keyphrase, without “and”, “in” or a date. Such an address does not age when you update the text. PL and EN share one address.",
      addressGood: "The current address contains the keyphrase. Leave it as it is.",
      addressPublished:
        "The content is already published, so keep the current address. A change costs more than it gives.",
      copy: "Copy: {{text}}",
      copied: "Copied",
      copyFailed: "Could not copy",
    },
    help: {
      keyphrase:
        "One expression someone types into Google to find this text. Usually 2-4 words. We look for it in the title, address, description, subheadings and body. One keyphrase per text.",
      synonyms:
        "Other names for the same thing. They count like the focus keyphrase, so you do not have to repeat it in every sentence.",
      stage:
        "How close the reader is to a decision. The stage sets which rules weigh the most and how you will know the text works.",
      intent:
        "Why someone types this keyphrase. It decides the form of the text: a guide answers a question, an offer answers “pricing”.",
      pillar:
        "One of the few most important texts on the site, which the others should link to. The link map watches whether it has enough links and is up to date.",
      score:
        "The average of five rule groups, weighted by funnel stage. From 80 points the text is ready, below 50 it is weak. This is our measure of preparation; Google does not know it.",
      facts:
        "Counted in the content, without the title and description. Internal links lead to your pages, sources lead to other sites.",
      queries:
        "What people typed into Google before they saw this page. Google does not reveal rare queries, so the rows add up to less than the tiles above.",
      effect:
        "We divide the traffic after the change by the traffic before it and compare with the same for the rest of the site. That way neither the season nor a Google update passes for the effect of the change.",
      visits: "Visits in which this text was opened, from any source, not only Google.",
      newsletter: "Visits in which someone subscribed to the newsletter after opening the text.",
      forms: "Visits in which someone sent a form after opening the text.",
      checkouts: "Visits in which someone went on to payment after opening the text.",
      readers: "Different people who opened this text.",
      returning: "The share of readers who opened any post on another day within 28 days.",
      dwell:
        "Half of the readers stayed longer and half shorter. Compare it with the time the whole text needs.",
      weights: "How much of the score comes from each rule group at this stage.",
      kpis: "The numbers that tell you a text works at this stage.",
      readability:
        "FOG says how many years of education are needed to follow the text easily: 12 is the end of high school. Flesch is a 0-100 scale where more means easier.",
    },
    google: {
      adminOnly: "Results from Google are visible to administrators.",
      unpublished: "The content is not published. Results appear after publication and indexing.",
      noProperty: "Search Console has no property for this content's domain.",
      diagnosis: "Diagnosis",
      nextSteps: "What to do",
      review: "When to check",
      queries: "Queries",
      queriesHint:
        "Work on at most {{max}} queries at once - otherwise you will not know what worked.",
      noQueries: "Google returned no queries. It hides rare queries for privacy reasons.",
      useAsKeyphrase: "Set as keyphrase",
      isKeyphrase: "Focus keyphrase",
      keyphraseAbsent:
        "“{{phrase}}” is not among this page's queries. Google links the page to another topic or shows it too rarely.",
    },
    effect: {
      title: "Did the changes help",
      hint: "Traffic before and after a change, against the rest of the site. A hint, not proof: a new link or a shift in demand may have come at the same time.",
      fields: {
        title: "title",
        description: "description or excerpt",
        content: "content",
        url: "address",
        published: "published",
        unpublished: "unpublished",
      },
      verdicts: {
        better: "Better than the rest of the site by {{percent}}%",
        worse: "Worse than the rest of the site by {{percent}}%",
        unclear: "Difference within chance",
      },
      window: "{{days}} days before and after",
      mixed: "other changes fell in the same time",
      tooEarly: "Too early to judge. {{days}} more days of data are needed.",
      outOfRange: "Too little data from before the change.",
      none: "Nothing in this version has changed since the log started. Further changes will appear on the chart by themselves.",
      unavailable: "The change log starts working once the database migration is deployed.",
      loadError: "Could not load the change log.",
    },
    outcomes: {
      title: "What readers did",
      hint: "Only people who agreed to analytics. A conversion counts when it happened in the same visit, after opening the text.",
      metrics: {
        visits: "Visits",
        newsletter: "Newsletter sign-ups",
        forms: "Forms sent",
        checkouts: "Checkouts started",
        readers: "Readers",
        returning: "Came back another day",
        dwell: "Reading time",
      },
      returningHint: "people: {{n}}",
      dwellHint: "half read longer · whole text: about {{expected}} · measurements: {{n}}",
      unavailable: "These numbers appear once the database migration is deployed.",
      loadError: "Could not load reader data.",
    },
    guide: {
      intro:
        "The funnel stage changes weights and norms. The same content can be good at the awareness stage and bad at the decision stage.",
      current: "Chosen stage",
      reader: "Reader",
      goal: "Goal",
      rules: "Norms",
      react: "What to watch",
      weights: "Share of the score",
      readability: "Readability target",
      readabilityValue: "FOG up to {{fog}} (PL), Flesch from {{flesch}} (EN)",
      kpis: "Metrics",
      goodTitle: "When the result is good",
      good: [
        "Do not polish. Above 80 points further edits change less than one new piece or a link from a strong page.",
        "Publish and wait 28 days before changing anything - otherwise you cannot tell the effect of a change from the launch.",
        "When clicks grow, leave the address, title and H1 alone. Extend the topic with separate pieces.",
        "Record the date and scope of each change; judge it after 2-3 months.",
      ],
      poorTitle: "When the result is poor",
      poor: [
        "Start with critical violations: noindex, hidden text, keyword stuffing.",
        "Then the match with intent. If the form does not fit the query, polishing sentences achieves nothing.",
        "Next the answer in the first paragraph, the title and the description - they give the most for the least effort.",
        "Change one kind of thing at a time and compare equal periods, ideally year on year.",
        "A high score with little traffic means no demand, no links or stronger competitors - do not add keywords then.",
      ],
      limitsTitle: "What this score does not say",
      limits:
        "Group weights are an editorial decision, not Google's formula. Google publishes no content score, ideal word count or keyphrase density. Studies on citation by AI show correlations or lab tests, and some are published by vendors of SEO tools.",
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
