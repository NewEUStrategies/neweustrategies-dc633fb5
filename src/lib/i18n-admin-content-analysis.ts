// Słownik panelu analizy treści (`src/components/admin/seo/content-analysis`).
// Teksty reguł, etapów i diagnoz leżą przy silniku (`contentAnalysis/copy`), bo
// ich kształt wynika z rejestru reguł; tutaj dochodzi obudowa interfejsu. Tamte
// są kilka razy większe, więc dociąga się tylko język panelu
// (`contentAnalysis/loadCopy.ts`).
import i18n from "@/lib/i18n";

const pl = {
  adminContentAnalysis: {
    ui: {
      title: "Analiza treści",
      intro:
        "Ocena przygotowania treści pod wyszukiwarkę, odpowiedzi AI i czytelnika. Mierzy to, co widać w tekście - nie przewiduje pozycji w Google.",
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
      status: { ok: "W normie", warn: "Do poprawy", todo: "Brak lub daleko od normy" },
      fixFirst: "Zacznij od tego",
      fixFirstHint: "Kolejność według wpływu na wynik na wybranym etapie lejka.",
      nothingToFix:
        "Wszystkie sprawdzone reguły są w normie. Nie poprawiaj dalej - opublikuj i sprawdź wyniki w Google.",
      why: "Dlaczego",
      how: "Co zrobić",
      where: "Gdzie",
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
      synonymsHint: "Do {{max}} wyrażeń, których czytelnik użyje zamiennie.",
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
      readability: "Cel czytelności: FOG do {{fog}} (PL), Flesch od {{flesch}} (EN)",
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
      title: "Content analysis",
      intro:
        "How well the content is prepared for search, AI answers and the reader. It measures what is in the text - it does not predict a Google position.",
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
      status: { ok: "On target", warn: "To improve", todo: "Missing or far from the norm" },
      fixFirst: "Start here",
      fixFirstHint: "Ordered by effect on the score at the chosen funnel stage.",
      nothingToFix:
        "All checked rules are on target. Stop polishing - publish and check the results in Google.",
      why: "Why",
      how: "What to do",
      where: "Where",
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
      synonymsHint: "Up to {{max}} expressions the reader would use instead.",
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
      readability: "Readability target: FOG up to {{fog}} (PL), Flesch from {{flesch}} (EN)",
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
