// AUTO-GENERATED admin/CRM i18n overlay (PL/EN) for keys that were used in
// components/routes but never defined in any dictionary - they previously
// rendered as raw keys or as a hardcoded, often Polish-only defaultValue.
// Registered via addResourceBundle (deep-merge) so it only fills the missing
// leaves without touching existing admin bundles. Loaded via the named
// ensureI18n() binding from the /admin layout route (covers every admin page),
// matching the lib/i18n-* overlay pattern.
//
// TYLKO PANEL. Żaden moduł osiągalny z trasy publicznej nie importuje tej
// nakładki - inaczej cały słownik (~19 KB gzip) liczy się do sumy PUBLIC
// `check:bundle`. Gałąź `company.*` (jedyny czytelnik: publiczny
// `profile/CompanyPickerDialog`) wyjechała dlatego do `i18n-company.ts`.
import i18n from "./i18n";

export const adminExtrasPl = {
  admin: {
    // Pulpit `/admin/analytics` - siedem zakładek, trzy pastylki statusu,
    // cztery karty trybów GA4, mini-panel RUM i warstwa wniosków. Cały ten
    // tekst żył wcześniej jako literał polski w JSX, więc ŻADNA bramka i18n go
    // nie mierzyła: parytet porównuje klucze między PL i EN (a tych napisów nie
    // było w żadnym słowniku), ratchet `check:i18n-hardcoded` mierzy
    // rozgałęzienie po języku (tekst jednojęzyczny się nie rozgałęzia),
    // a `check:i18n-default-value` szuka `defaultValue` przy `t()` (a tu nie
    // było nawet wywołania `t`). Klucze są więc jedynym sposobem, w który ten
    // ekran da się zmierzyć.
    analyticsPanel: {
      embed: {
        // Tytul ramki czyta CZYTNIK EKRANU - bez niego osadzony raport jest
        // dla niewidomego bezimiennym oknem. Byl tu literalem, przez co
        // ratchet `monolingualUserText` liczyl ten plik jako nowy dlug.
        frameTitle: "Raport Google Analytics osadzony z Looker Studio",
        open: "Otwórz w nowej karcie",
        title: "Raport osadzony (Looker Studio)",
      },
      ga4Modes: {
        active: "Aktywny",
        embed: {
          step1:
            "Zbuduj raport w Looker Studio na źródle GA4 i użyj File → Embed report → skopiuj URL.",
          step2: "(pełen URL iframe do raportu, np. z lookerstudio.google.com)",
          step3: "Zero uwierzytelniania po naszej stronie - raport renderuje się jako iframe.",
          title: "4. Embed (Looker Studio / iframe)",
        },
        inactive: "Nieaktywne",
        intro:
          "Wybierz dowolny tryb - sekrety dodaj w sekretach środowiska wdrożeniowego. Priorytet dla raportów Data API: Service Account → OAuth refresh token.",
        measurement: {
          secretHint: "(tylko klucz API - poufny)",
          step1:
            "GA4 → Admin → Data Streams → wybierz strumień web → Measurement Protocol API secrets → utwórz nowy sekret.",
          step2After: "(pole Measurement ID, np. G-XXXXXXX) - jest współdzielony z tym panelem.",
          step2Before: "Measurement ID ustaw w",
          step2Link: "Ustawienia → Analityka",
          step3: "Ten tryb służy do wysyłania eventów server-side, nie do czytania raportów.",
          title: "3. Measurement Protocol (server-side events)",
        },
        oauth: {
          step1:
            "Google Cloud Console → OAuth consent screen + Credentials → utwórz OAuth Client ID typu Desktop app.",
          step2After: "(np. OAuth Playground - Use your own OAuth credentials).",
          step2Before: "Wygeneruj token odświeżający dla zakresu",
          title: "2. OAuth 2.0 (refresh token)",
        },
        fromConnector: "Z konektora",
        ready: "Gotowe",
        secretProject: "Sekret projektu:",
        secretSingle: "Sekret:",
        secrets: "Sekrety:",
        serviceAccount: {
          step1: "Google Cloud Console → utwórz Service Account, wygeneruj klucz JSON.",
          step2: "GA4 → Admin → Property access management → dodaj e-mail SA jako Viewer.",
          title: "1. Service Account (JSON)",
        },
        testEvent: "Wyślij testowy event",
        title: "Sposoby podłączenia GA4",
      },
      insights: {
        ga4: {
          detailOff:
            "Bez GA4 nie ma pomiaru zachowań usera po wejściu (bounce, engagement, conversions).",
          detailOk:
            "Data API odpowiada - masz sesje, źródła, urządzenia, konwersje na dashboardzie GA4.",
          element: "Google Analytics 4",
          fixOffSecrets: "Dodaj sekret GA4_SERVICE_ACCOUNT_JSON + GA4_PROPERTY_ID.",
          fixOffServiceAccount:
            "Zbierz service account JSON z Google Cloud Console (rola Viewer w GA4).",
          fixOkConversions:
            "Skonfiguruj konwersje (kontakt, newsletter) - bez nich engagement rate nie ma kontekstu.",
          fixOkEvents: "Zdefiniuj mikroeventy (scroll_75, cta_click) - lepsze segmenty.",
          fixPartialProperty: "Dodaj sekret GA4_PROPERTY_ID (numer property, nie tag pomiaru).",
          titleOff: "GA4 nie jest podłączony",
          titleOk: "GA4 aktywny (property {{propertyId}})",
          titlePartial: "Service account jest, brak GA4_PROPERTY_ID",
        },
        gsc: {
          detailOff:
            "Bez GSC nie ma widoczności SERP: brak zapytań, pozycji, CTR i sitemap health.",
          detailOk:
            "OAuth aktywny - dashboard GSC ma dostęp do wszystkich zweryfikowanych właściwości.",
          element: "Search Console",
          fixOffConnector:
            "Otwórz Ustawienia → Konektory → Google Search Console i podłącz konto z dostępem do właściwości.",
          fixOffRefresh:
            "Po podłączeniu odśwież ten panel - dashboard GSC zacznie zbierać dane w ciągu godziny.",
          fixOkSitemap:
            "Wgraj świeży sitemap.xml raz w tygodniu (możesz zautomatyzować przez pg_cron).",
          fixOkVariants:
            "Zweryfikuj że wszystkie warianty domeny (http/https, www/apex) są dodane w GSC.",
          titleOff: "Brak połączenia z GSC",
          titleOk: "GSC podłączony i zbiera dane",
        },
        subtitle: "Analiza gotowości: GSC · GA4 · Web Vitals",
        title: "Stan integracji i rekomendacje",
        vitals: {
          detailOff:
            "Brak próbek zwykle oznacza, że ruch jest zbyt niski lub RUM został wyłączony w consent bannerze.",
          detailOk:
            "Beacon /api/public/vitals odbiera LCP/INP/CLS/FCP/TTFB. Web Vitals BI atrybuuje je per podstrona.",
          element: "Web Vitals",
          fixOffConsent:
            "Sprawdź w Consent Banner, że kategoria Analityczne jest opcjonalna z domyślnie akceptowaną (jeśli prawnie OK).",
          fixOffDev: "W dev otwórz kilka podstron - konsola powinna pokazać [web-vitals].",
          fixOkLcp: "Jeśli LCP > 2.5 s: preload obrazu bohatera + AVIF/WebP.",
          fixOkTab:
            "Otwórz zakładkę Web Vitals - konkretne rekomendacje per metryka są tam wygenerowane.",
          titleOff: "Brak próbek RUM w oknie",
          titleOk: "RUM zbierany z realnego ruchu",
        },
      },
      keys: {
        ga4: "dodaj sekrety poniżej, a service account dopisz jako Viewer w GA4:",
        gsc: "konektor łączy przez OAuth. Otwórz Ustawienia projektu → Konektory → Google Search Console.",
        title: "Jak podłączyć klucze Google?",
        vitals: "dane RUM zbierane automatycznie z rzeczywistego ruchu.",
      },
      loadingDashboard: "Ładowanie dashboardu…",
      loadingStatus: "Ładowanie statusu…",
      // Nagłówek drugiego poziomu w przeglądzie. Trasa daje `<h1>`, a wspólny
      // `InsightSection` renderuje `<h3>` - bez tego poziomu axe zgłasza
      // `heading-order`, a nawigacja po nagłówkach pokazuje sekcję jako
      // pod-pod-sekcję czegoś, czego nie ma.
      overviewHeading: "Stan pomiaru",
      pill: {
        connected: "Połączone",
        ga4: "Google Analytics 4",
        ga4NoProperty: "Brak GA4_PROPERTY_ID",
        ga4NoServiceAccount: "Brak service accounta",
        ga4Property: "Property {{propertyId}}",
        gsc: "Google Search Console",
        gscConnected: "Podłączone (OAuth)",
        gscNeedsConnector: "Wymaga podłączenia konektora",
        notConfigured: "Nie skonfigurowane",
        vitals: "Web Vitals",
        vitalsDetail: "Monitoring realnych użytkowników",
      },
      refresh: "Odśwież status",
      subtitle: "Google Analytics 4, Search Console oraz Web Vitals w jednym miejscu.",
      tabs: {
        audience: "Audytorium",
        footer: "Stopka",
        ga4: "GA4",
        gsc: "Search Console",
        overview: "Przegląd",
        vitals: "Web Vitals",
      },
      vitals: {
        details: "Szczegóły",
        empty: "Brak próbek.",
        fullView: "Pełny widok RUM z rozkładem per ścieżka:",
        loading: "Ładowanie…",
        // AWARIA ODCZYTU TO NIE „BRAK PRÓBEK" - dwa stany, dwie decyzje (napraw
        // odczyt kontra sprawdź ruch i zgodę RUM).
        readFailed: "Nie udało się odczytać próbek RUM - to awaria odczytu, nie brak ruchu.",
        readFailedReason: "Przyczyna: {{reason}}",
        // Formy mnogie, bo „12 próbka" i „2 próbek" to dwa różne błędy w tym
        // samym miejscu - liczebnik przychodzi z opcji `count`.
        samples_few: "{{count}} próbki",
        samples_many: "{{count}} próbek",
        samples_one: "{{count}} próbka",
        samples_other: "{{count}} próbek",
        title: "Web Vitals ({{days}} dni)",
      },
    },
    // Panel `/admin/settings/analytics`. Rdzeń słownika ma cztery stany
    // wskaźnika; brakowało piątego - AWARII diagnostyki - i nazwy AKCJI dla
    // przycisku, który dotąd nosił napis stanu („Sprawdzanie…").
    analyticsSettings: {
      status: {
        error: "Awaria diagnostyki",
        refresh: "Sprawdź ponownie",
      },
    },
    // Podgląd przypisów w edytorze bloków. Formy mnogie zamiast dawnych
    // "problem(y)" / "przypis(y)" - liczebnik przychodzi z opcji `count`,
    // więc skrót w nawiasie nie miał jak się odmienić.
    autoFootnotes: {
      badge: "auto z [fn]…[/fn]",
      blockLabel: "Blok #{{n}} ({{type}})",
      count_one: "{{count}} przypis",
      count_few: "{{count}} przypisy",
      count_many: "{{count}} przypisów",
      count_other: "{{count}} przypisów",
      editLabel: "Treść przypisu nr {{n}}",
      editableHint: "Kliknij ikonę ołówka, aby edytować - zmiany trafiają do treści.",
      hint: "Zbierane automatycznie z [fn]…[/fn] w treści.",
      hotkey: "⌘/Ctrl+Enter zapisuje",
      jumpAria: "Przejdź do przypisu nr {{n}} w treści",
      jumpHint: "Przejdź do miejsca [fn] w kanwie",
      jumpToBlock: "Przejdź do bloku w kanwie",
      removeLabel: "Usuń przypis nr {{n}}",
      warningsTitle_one: "Wykryto {{count}} problem z markerami [fn]…[/fn]",
      warningsTitle_few: "Wykryto {{count}} problemy z markerami [fn]…[/fn]",
      warningsTitle_many: "Wykryto {{count}} problemów z markerami [fn]…[/fn]",
      warningsTitle_other: "Wykryto {{count}} problemu z markerami [fn]…[/fn]",
    },
    autosave: {
      dirty: "Niezapisane zmiany",
      discard: "Anuluj zmiany",
      discardConfirm: "Odrzucić niezapisane zmiany?",
      error: "Błąd zapisu",
      idle: "Gotowe",
      redo: "Ponów",
      saved: "Zapisano",
      saving: "Zapisywanie...",
      undo: "Cofnij",
    },
    calendar: {
      backlog: "Bez terminu (szkice i recenzje)",
      backlogEmpty: "Brak wpisów bez terminu.",
      backToList: "Lista wpisów",
      dragHint: "Przeciągnij zaplanowany wpis lub szkic na dzień, aby ustawić termin.",
      nextMonth: "Następny miesiąc",
      prevMonth: "Poprzedni miesiąc",
      rescheduled: "Przeniesiono termin publikacji",
      title: "Kalendarz redakcyjny",
      today: "Dziś",
    },
    cancelHint: "Odrzuć niezapisane zmiany i przywróć wersję z serwera",
    contentArea: {
      // Nieudany odczyt edytora: formularz czeka na wiersz najemcy, zamiast
      // pokazywać domyślne jak jego stan.
      loadError:
        "Nie udało się wczytać ustawień obszaru treści. Formularz pojawi się po udanym odczycie.",
      spacingMovedHint:
        "- tam ustawiasz odstępy akapitów, nagłówków, list i cytatów (jedno źródło prawdy dla frontu i Gutenberga).",
      spacingMovedLink: "Opcje motywu → Rozmiary czcionek",
    },
    discussion: {
      moderateHint:
        "Nowe komentarze trafiają do kolejki (status oczekujący) i publikują się po zatwierdzeniu w Komentarzach; autor widzi swój wpis z plakietką moderacji.",
      requireLoginHint:
        "Po wyłączeniu goście komentują z podpisem (bez konta) - z limitem tempa i filtrem antyspamowym; wymóg egzekwuje baza, nie tylko interfejs.",
    },
    glossary: {
      add: "Dodaj termin",
      added: "Dodano termin",
      defEn: "Definicja (EN, opcjonalna)",
      defPl: "Definicja (PL)",
      deleteConfirm: "Usuń",
      deleteTitle: "Usunąć termin?",
      empty: "Brak terminów - dodaj pierwszy.",
      hint: "Pierwsze wystąpienie terminu w treści wpisu dostaje tooltip z definicją; całość publikuje się na /glossary.",
      termEn: "Termin (EN)",
      termPl: "Termin (PL)",
      title: "Słowniczek pojęć",
    },
    gsc: {
      backToSeo: "Wróć do przeglądu SEO",
      clicks: "Kliknięcia",
      ctr: "CTR",
      impressions: "Wyświetlenia",
      noData: "Brak danych w tym okresie",
      noSites: "Brak zweryfikowanych właściwości w podłączonym koncie Google Search Console.",
      notConfigured:
        "Konektor Google Search Console nie jest podłączony. Podłącz go w ustawieniach integracji.",
      page: "Strona",
      position: "Śr. pozycja",
      positionShort: "Poz.",
      query: "Zapytanie",
      range28d: "Ostatnie 28 dni",
      range7d: "Ostatnie 7 dni",
      range90d: "Ostatnie 90 dni",
      subtitle:
        "Top zapytania, CTR, średnia pozycja oraz najlepsze strony z Twojej zweryfikowanej właściwości.",
      title: "Google Search Console",
      topPages: "Top strony",
      topQueries: "Top zapytania",
    },
    imageUrlTitle: "Adres URL obrazka",
    insert: "Wstaw",
    linkedSource: {
      empty: "Brak wartości w źródle.",
      label: "Źródło",
      manage: "Zarządzaj",
      overrideHint:
        "Puste pole = użyj wartości ze źródła. Wpisz URL, aby nadpisać dla tej witryny.",
      themeOptionsBookmark: "Opcje motywu - Zakładka (bookmark)",
      themeOptionsLogo: "Opcje motywu - Logo główne",
      themeOptionsOrgLogo: "Opcje motywu - Logo organizacji",
    },
    linkMonitor: {
      alertBody:
        "Administratorzy dostali powiadomienie. Podmień odnośniki na migawki archiwum - martwe przypisy podważają wiarygodność analiz i psują ocenę E-E-A-T.",
      alertTitle: "Przekroczony próg zepsutych linków ({{count}} ≥ {{threshold}})",
      archiveCopy: "Skopiuj adres migawki",
      archiveCopyFailed: "Nie udało się skopiować",
      archiveCopied: "Adres migawki skopiowany",
      archiveSearch: "Szukaj migawki",
      archiveSnapshot: "Migawka",
      colChecked: "Sprawdzono",
      colPost: "Wpis",
      colStatus: "Status",
      colSuggestion: "Sugerowana zamiana",
      colUrl: "Link",
      empty: "Brak zepsutych linków - wszystko działa.",
      hint: "Tło sprawdza rotacyjnie linki zewnętrzne opublikowanych wpisów (re-skan co 7 dni). Poniżej wyłącznie zepsute - z sugerowaną migawką Internet Archive do podmiany w przypisie.",
      scanDone:
        "Przeskanowano {{posts}} wpisów, {{links}} linków, zepsutych: {{broken}}, migawek: {{archived}}",
      scanNow: "Skanuj teraz (10 wpisów)",
      title: "Monitor linków wychodzących",
    },
    list: {
      alreadyHome: "Już ustawiona jako strona główna",
      author: {
        all: "Wszyscy autorzy",
        col: "Autor",
      },
      clear: "Wyczyść",
      deletedAt: "Usunięto",
      deletedFrom: "Usunięto od",
      deletedTo: "Usunięto do",
      duplicate: "Duplikuj",
      duplicated: "Utworzono kopię wpisu",
      enParityGap: "Parytet PL/EN: {{count}} opublikowanych wpisów bez wersji angielskiej",
      enParityShow: "pokaż",
      home: "Strona główna",
      homeNeedsPublish: "Opublikuj stronę, aby ustawić ją jako główną",
      lang: {
        all: "Wszystkie języki",
        col: "Tłumaczenia",
        complete: "PL + EN",
        enOnly: "Tylko EN",
        hasEn: "Angielski (EN)",
        hasPl: "Polski (PL)",
        help: "Pokrycie tłumaczeniami: PL = wypełniona nazwa polska, EN = wypełniona nazwa angielska",
        missingAny: "Brak tłumaczenia",
        missingEn: "Brak wersji EN",
        missingPl: "Brak wersji PL",
        plOnly: "Tylko PL",
      },
      noResults: "Brak wyników dla filtrów",
      purge: "Usuń trwale",
      restore: "Przywróć",
      search: "Szukaj…",
      searchCategories: "Szukaj kategorii…",
      searchPages: "Szukaj stron…",
      searchPosts: "Szukaj wpisów…",
      searchTags: "Szukaj tagów…",
      select: "Zaznacz",
      selectAll: "Zaznacz wszystkie",
      selected: "Zaznaczono",
      setHome: "Ustaw jako stronę główną",
      status: {
        all: "Wszystkie statusy",
      },
      tabs: {
        all: "Wszystkie",
        trash: "Kosz",
      },
      toTrash: "Do kosza",
      trashEmpty: "Kosz jest pusty",
      untitled: "bez tytułu",
    },
    marketing: {
      customBody: "Własny HTML w <body>",
      customHead: "Własny HTML w <head>",
      hint: "Piksele i tagi reklamowe startują dopiero, gdy odwiedzający wyrazi zgodę na kategorię Marketingowe.",
      google: {
        accountHint:
          "Konto Google Ads 251-385-9854 (Google Ad Grants). Tag ładuje się dopiero po zgodzie na kategorię Marketingowe, a konwersja idzie po potwierdzeniu akcji przez serwer.",
        adsId: "Identyfikator tagu Google Ads",
        adsIdHint:
          "Google Ads -> Cele -> Konwersje -> akcja -> Konfiguracja tagu -> Zainstaluj samodzielnie. Wklej AW-… albo cały fragment tagu. Puste pole wyłącza Google Ads na stronie.",
        conversionsHint:
          "Przy każdej akcji wklej etykietę konwersji albo cały fragment zdarzenia z send_to: 'AW-…/etykieta'. Puste pole - Google Ads tej konwersji nie liczy.",
        conversionsTitle: "Konwersje Google Ads (tag strony)",
        conversionLabelSuffix: "(Etykieta konwersji)",
        counting: {
          every: "Każda, z wartością - okno 30 dni",
          one: "Jedna na kliknięcie - okno 90 dni",
        },
        countingLabel: "Liczenie w Google Ads: {{counting}}",
        goals: {
          account_signup: "Rejestracja konta",
          club_application: "Wniosek do klubu",
          contact_form: "Formularz kontaktowy",
          event_registration: "Zapis na wydarzenie",
          newsletter: "Zapis do newslettera",
          purchase: "Zakup / bilet / darowizna",
        },
        invalid: "Nie rozpoznano etykiety - wklej samą etykietę albo fragment z send_to.",
        invalidId: "Nie rozpoznano identyfikatora - wpisz AW- i 9-12 cyfr.",
        otherHint: "GA4, Tag Manager i Microsoft Clarity ustawisz w Analityce.",
      },
      linkedin: {
        partnerId: "LinkedIn Insight Partner ID",
      },
      linkedinConversions: {
        categories: {
          account_signup: "Rejestracja",
          add_to_cart: "Dodanie do koszyka",
          club_application: "Przesłanie aplikacji",
          contact_form: "Kontakt",
          download: "Pobierz",
          event_registration: "Zarejestruj wydarzenie",
          newsletter: "Potencjalny klient",
          page_view: "Wyświetlenie głównej strony",
          purchase: "Zakup",
          schedule: "Umówienie wizyty",
          video_view: "Wyświetlenie wideo",
        },
        categoryLabel: "Kategoria w LinkedIn: {{category}} - liczenie: {{counting}}",
        counting: {
          every: "Każda",
          one: "Jedna",
        },
        goals: {
          account_signup: "Rejestracja konta",
          add_to_cart: "Dodanie biletu do koszyka",
          club_application: "Wniosek do klubu",
          contact_form: "Formularz kontaktowy",
          download: "Pobranie pliku (PDF, MP3)",
          event_registration: "Zapis na wydarzenie",
          newsletter: "Zapis do newslettera",
          page_view: "Wyświetlenie strony",
          purchase: "Zakup / bilet / darowizna",
          schedule: "Umówienie spotkania na wydarzeniu",
          video_view: "Wyświetlenie wideo",
        },
        hint: "W LinkedIn Campaign Manager: Analiza -> Śledzenie konwersji -> Utwórz konwersję -> Insight Tag -> Ręczna konfiguracja -> Określonego zdarzenia. Wybierz kategorię podaną pod polem i wklej numer conversion_id albo cały fragment window.lintrk(...). Puste pole - LinkedIn tej konwersji nie liczy.",
        conversionIdSuffix: "(conversion_id)",
        invalid: "Nie rozpoznano numeru konwersji - wklej sam numer albo fragment z conversion_id.",
        qualifiedNote:
          "Kategorie „Kwalifikowany potencjalny klient” (także marketingowy i sprzedażowy) nadaje CRM po ocenie kontaktu, a nie strona. LinkedIn przyjmuje je tylko przez API konwersji, dlatego nie mają tu pól.",
        stages: {
          bottom: "Dolny lejek - duże zainteresowanie",
          closed: "Zamknięta transakcja",
          middle: "Środkowy lejek - poznawanie oferty",
          top: "Górny lejek - zdobywanie wiedzy o organizacji",
        },
        title: "Konwersje LinkedIn Ads",
      },
      meta: {
        events:
          "PageView, ViewContent, Search, Lead, CompleteRegistration, Subscribe, SubmitApplication, Contact, Schedule, AddToWishlist, AddToCart, InitiateCheckout, AddPaymentInfo, Purchase, Donate, StartTrial.",
        eventsTitle: "Zdarzenia wysyłane automatycznie",
        hint: "Numer zestawu danych z Menedżera zdarzeń Meta. Każde zdarzenie wysyłamy z przeglądarki i z serwera (API konwersji) z tym samym identyfikatorem, więc Meta liczy je raz.",
        pixelId: "Meta Pixel ID",
      },
      other: {
        googleHint:
          "Google Analytics i Microsoft Clarity ustawisz w Analityce, a Google Ads w zakładce Google Ads.",
        googleLink: "Przejdź do Analityki",
        tiktok: "TikTok Pixel ID",
      },
      x: {
        baseInstalled:
          "Wdrożony automatycznie dla piksela {{id}} - nie wklejasz go na stronę. Startuje po zgodzie marketingowej i liczy każdą odsłonę, także przejścia między podstronami.",
        baseOff: "Brak identyfikatora piksela - kod bazowy X nie jest ładowany.",
        baseTitle: "Kod bazowy X (Base pixel)",
        eventInvalid:
          "Nie rozpoznano zdarzenia - wklej identyfikator tw-…-… albo cały kod twq('event', ...).",
        eventOtherPixel:
          "To zdarzenie należy do innego piksela niż {{id}} - X go nie przypisze. Utwórz zdarzenie w pikselu {{id}}.",
        capiHint:
          "Każde zdarzenie X wysyłamy także z serwera (X Conversion API) z tym samym conversion_id, więc X liczy je raz, a konwersja nie ginie przy blokadzie reklam. Token API trzymamy w sekretach serwera - nie wpisujesz go tutaj.",
        capiTitle: "API konwersji X (kopia serwerowa)",
        eventSent: "Platforma wyśle po potwierdzonej akcji:",
        eventTypeLabel: "Typ zdarzenia w X: {{type}}",
        eventIdSuffix: "(Event ID)",
        eventsHint:
          "W X Ads: Tools -> Events Manager -> piksel -> Add events -> Define event -> wybierz typ podany pod polem, metoda „Define event with code”. Wklej identyfikator zdarzenia (tw-…-…) albo cały kod twq('event', ...) - zapiszemy tylko identyfikator, a kod platforma wywoła sama po potwierdzonej akcji i zgodzie marketingowej. Puste pole - X tej konwersji nie liczy.",
        pixelHint:
          "Identyfikator piksela z X Ads Managera (Events Manager -> X Pixel), np. rjppz. Możesz wkleić sam identyfikator albo cały kod bazowy - zapiszemy tylko identyfikator. Puste pole - piksel X wyłączony.",
        pixelId: "X Pixel ID",
        pixelInvalid:
          "Nie rozpoznano identyfikatora piksela X - wklej sam identyfikator (np. rjppz) albo kod z twq('config', ...).",
      },
      tabs: {
        google: "Google Ads",
        linkedin: "LinkedIn",
        meta: "Meta",
        other: "Pozostałe",
        x: "X Ads",
      },
      title: "Pixels",
    },
    menu: {
      addColumn: "Dodaj kolumnę",
      addItem: "Dodaj element menu",
      addToMenu: "Dodaj do menu",
      autoDerivedHint:
        "Brak konfiguracji kolumn - front automatycznie buduje mega menu z dzieci tej pozycji (poniżej podgląd 1:1).",
      autoFromTree: "auto z drzewa",
      brokenLink: "Martwy link",
      brokenLinkHint:
        "Wskazana strona, wpis, kategoria lub tag nie istnieje albo nie jest opublikowany. Pozycja jest ukryta w menu serwisu - popraw adres albo ją usuń.",
      cssClass: "Klasa CSS",
      dragHint: "Przeciągnij elementy, aby zmienić kolejność i hierarchię (max 3 poziomy).",
      empty: "Brak wyników",
      emptyMenu:
        "Brak elementów. Dodaj strony, wpisy, kategorie lub własne odnośniki z panelu po lewej.",
      icon: "Ikona",
      importFromTree: "Wygeneruj kolumny z drzewa menu",
      importFromTreeHint:
        "Skopiuj kolumny z aktualnej struktury drzewa (dzieci = kolumny, wnuki = linki).",
      indent: "Podepnij w prawo",
      labelEn: "Etykieta (EN)",
      labelPl: "Etykieta (PL)",
      megaColumns: "Kolumny mega-panelu",
      megaOff: "Wyłączony",
      megaOn: "Włączony",
      megaToggle: "Mega panel",
      outdent: "Cofnij w lewo",
      overwriteFromTree: "Nadpisz kolumny z drzewa menu",
      preview: "Podgląd na żywo (front)",
      previewAria: "Podgląd mega-menu",
      previewEmpty: "Dodaj co najmniej jedną kolumnę, aby zobaczyć podgląd.",
      saved: "Menu zapisane",
      saveError: "Nie udało się zapisać menu",
      searchPlaceholder: "Szukaj...",
      sections: {
        categories: "Kategorie",
        custom: "Własne odnośniki",
        pages: "Strony",
        posts: "Wpisy",
        tags: "Tagi",
      },
      structure: "Struktura menu",
      subtitle:
        "Dodaj strony, wpisy, kategorie lub własne odnośniki i ułóż je metodą przeciągnij-i-upuść. Menu jest automatycznie synchronizowane z nagłówkiem (widget MegaMenu).",
      target: "Cel",
      targetBlank: "Nowa karta",
      visibility: "Widoczność",
      visibilityAll: "Wszyscy",
      visibilityAuth: "Tylko zalogowani",
      visibilityGuest: "Tylko niezalogowani",
      targetSelf: "To samo okno",
      title: "Menu witryny",
      typeCategory: "Kategoria",
      typeCustom: "Własny",
      typePage: "Strona",
      typePost: "Wpis",
      typeTag: "Tag",
      untitledItem: "Pozycja bez nazwy",
    },
    metabox: {
      subtitle: "Nadpisania globalnych opcji tylko dla tego wpisu.",
      tabs: {
        membership: "Ochrona treści",
        takeaways: "Dowiesz się…",
        toc: "Spis treści",
      },
      takeaways: {
        hint: "Max {{max}} punktów. Rekomendacja: jedno zdanie = jedna myśl, ok. {{min}}-{{rec}} znaków ze spacjami na punkt (limit można przekroczyć).",
        title: "Z tego materiału dowiesz się, że…",
        variant: {
          legend: "Wariant wizualny",
          globalPrefix: "Globalny:",
          inheritLabel: "Globalny",
          inheritDesc: "Użyj ustawienia globalnego",
          card: "Karta",
          heading: "Nagłówek + kropki",
          ghost: "Ghost",
        },
        preview: {
          title: "Podgląd na żywo (obie wersje językowe)",
          activeVariant: "Aktywny wariant:",
          empty: "Dodaj przynajmniej jeden punkt (PL lub EN), aby zobaczyć podgląd sekcji.",
        },
        row: {
          placeholder: "Jedno zdanie, jedna myśl...",
          counter: "{{len}}/{{max}} znaków ze spacjami · rekom. {{min}}-{{rec}}",
          tooShort: "Za krótkie - dodaj kontekst (min. {{min}} znaków)",
          ok: "Dobra długość",
          tooLong: "Powyżej rekomendacji - dopuszczalne, ale krótsze zdanie działa lepiej",
          remove: "Usuń punkt",
        },
      },
      title: "Ustawienia strony",
      toc: {
        enabled: "Włącz ToC dla tego wpisu",
        hint: "Dziedziczy z globalnych ustawień. Nadpisz tylko to, co ma być inne dla tego wpisu.",
        layout: "Wygląd karty",
        position: "Pozycja (po ilu akapitach)",
        resetAll: "Przywróć wszystkie ustawienia globalne",
        showInBody: "Pokaż ToC w treści (pod przyciskiem odsłuchu)",
        sticky: "Sticky przy scrollu",
        title: "Spis treści (ToC)",
      },
    },
    nav: {
      analytics: "Analityka (GA4 / GSC)",
      pixelsGoogleAds: "Google Ads",
      pixelsLinkedIn: "LinkedIn Insight",
      pixelsMeta: "Meta Pixel",
      pixelsOther: "Pozostałe tagi",
      pixelsX: "X Ads",
      trackingSettings: "Google i Clarity",
      audience: "Audytorium / retencja",
      authors: "Autorzy",
      billing: "Rozliczenia",
      billingAudit: "Audyt rozliczeń",
      billingReconcile: "Uzgadnianie płatności",
      billingSettlements: "Stany rozliczeń i zwrotów",
      clubApplications: "Klub - zgłoszenia",
      clubElements: "Klub - elementy",
      clubSpecializations: "Klub - specjalizacje",
      clubTopics: "Klub - obszary tematyczne",
      careers: "Rekrutacja",
      clubs: "Kluby dyskusyjne",
      comments: "Komentarze",
      community: "Społeczność",
      companies: "Firmy CRM",
      contact: "Centrum kontaktu",
      // Zapożyczenie, którym zespół posługuje się tak samo po polsku - ten sam
      // tekst stoi już w `admin.settingsNav.cookieBanner` w obu słownikach.
      cookieBanner: "Cookie banner",
      coupons: "Kupony B2B",
      crm: "Kontakty CRM",
      crmFunnel: "CRM - Lejek marketingowy",
      donations: "Darowizny",
      monetizationLedger: "Monetyzacja - rejestr",
      eventAccountBindings: "Wydarzenia - dowiązania kont",
      eventAgenda: "Wydarzenia - agenda",
      eventMeetings: "Wydarzenia - giełda spotkań",
      eventOnsite: "Wydarzenia - na miejscu",
      eventRegistrations: "Wydarzenia - rejestracja",
      eventSponsors: "Wydarzenia - sponsorzy",
      eventTerms: "Wydarzenia - zgody i grupy",
      eventTypes: "Wydarzenia - rodzaje",
      events: "Wydarzenia",
      emailOutbox: "Skrzynka wysyłek",
      members: "Członkowie",
      expertRequests: "Zapytania do ekspertów",
      externalNewTab: "Otwiera się w nowej karcie",
      gifting: "Podaruj artykuł",
      glossary: "Słowniczek",
      // Moduł przejrzystości instytucjonalnej (finansowanie, organy, raporty roczne).
      transparency: "Przejrzystość",
      // Treść strony /zatrudniamy (oferty + sekcje). Zgłoszenia kandydatów
      // mają osobny wpis `careers`.
      hiring: "Oferty pracy",
      i18nAudit: "Tłumaczenia widgetów",
      integrations: "Integracje",
      keyTakeaways: "Sekcja „Dowiesz się…”",
      library: "Biblioteka",
      liveBlog: "Live blog",
      loginSettings: "Strona logowania",
      membership: "Członkostwo",
      mobileBottomBar: "Pasek mobilny",
      mobileDrawer: "Mobilne menu",
      monetization: "Dashboard monetyzacji",
      organizations: "Organizacje",
      pendingItems: "Elementy oczekujące",
      permissions: "Uprawnienia (role)",
      pricing: "Cennik i segmenty",
      readingTime: "Czas czytania",
      regions: "Regiony",
      researchPrograms: "Programy - landing",
      socialPreview: "Podgląd linków (OG)",
      toc: "Spis treści (ToC)",
      tracker: "Tracker UE",
      versions: "Wersje i polityki",
      workflows: "Automatyzacje",
    },
    pages: {
      codePage: {
        badge: "Z kodu",
        hint: "Treść i układ tej strony pochodzą z kodu aplikacji - builder jej nie renderuje.",
        title: "Strona renderowana z kodu",
        body: "Publiczny adres {{path}} obsługuje trasa React w kodzie aplikacji. Edytowalne są tutaj wyłącznie tytuł, opis i metadane SEO - zawartość buildera nie jest publikowana pod tym adresem.",
        open: "Otwórz stronę publiczną",
      },
      editor: {
        builderLocked:
          "Strony używają wspólnej struktury dla PL i EN - przełącznik języka zmienia tylko teksty.",
        loadError:
          "Nie udało się wczytać strony - mogła zostać usunięta, zmienić adres albo nie masz do niej dostępu.",
      },
      importWp: "Import z WordPress",
      preview: "Podgląd strony w nowej karcie",
      step: {
        content: "Treść",
        details: "Szczegóły",
      },
      topic: "Temat",
    },
    pagination: {
      first: "Pierwsza",
      last: "Ostatnia",
      next: "Następna",
      // ETYKIETA POLA NUMERU STRONY, osobna od `pageOf`. Tamto jest gotowym
      // odczytem „3 / 7”, a to napisem PRZED kontrolką wyboru strony -
      // bez niego pole numeru stoi w stopce bez nazwy i czytnik ogłasza sam
      // numer.
      page: "Strona",
      pageOf: "{{page}} / {{count}}",
      perPage: "Na stronę",
      prev: "Poprzednia",
      // Spacje wokół myślnika są celowe: „1-6 z 6” przy czterocyfrowych
      // numerach czyta się jak jedna liczba („1000-1020”).
      range: "{{start}} - {{end}} z {{total}}",
    },
    paywall: {
      badgeEn: "Badge (EN)",
      badgePl: "Plakietka (PL)",
      featuresEn: "Features (EN, one per line)",
      featuresPl: "Funkcje (PL, jedna na linię)",
      groupFeatures: "Lista funkcji",
      groupNaming: "Nazewnictwo",
      groupPricing: "Cennik i rozliczenie",
      groupVisibility: "Widoczność i akcenty",
      highlighted: "Wyróżniony",
      kpiActive: "Aktywne",
      kpiConfigured: "Skonfigurowane",
      kpiCurrencies: "Waluty",
      // "Metering" i "Checkout" to terminy, którymi zespół posługuje się tak
      // samo po polsku - stoją już w `admin.paywall.meteringTitle` i
      // `checkoutTitle` w obu słownikach, więc przekład rozjechałby zakładki.
      kpiMetering: "Metering",
      kpiPlans: "Plany",
      newPlanDesc:
        "Uzupełnij treści dwujęzycznie (PL/EN). Cenę podajesz w najmniejszej jednostce - groszach lub centach.",
      plansListDesc:
        "Kolejność, ceny i status widoczności planów subskrypcyjnych. Edytuj wiersz, aby zmienić szczegóły.",
      plansListTitle: "Katalog planów",
      tabCheckout: "Checkout",
      tabMetering: "Metering",
      tabOverrides: "Wyjątki",
      tabPlans: "Plany",
      trialDays: "Dni okresu próbnego",
    },
    popups: {
      builtInName: "Popup rejestracji",
      builtInTag: "wbudowany",
      colViews: "Wyświetlenia",
      colConversions: "Konwersje",
      deleteDialog: {
        desc: "Popup",
        title: "Usunąć popup?",
      },
      newDialog: {
        desc: "Podaj nazwe roboczą - bedzie widoczna wylacznie w panelu admina.",
        name: "Nazwa",
        placeholder: "np. Wiosenna promocja",
        submit: "Utwórz i edytuj",
        title: "Nowy popup",
      },
    },
    posts: {
      coverEmpty: "Brak obrazka wyróżniającego",
      coverLibrary: "Biblioteka",
      coverLibraryTitle: "Wybierz obrazek wyróżniający",
      coverUpload: "Wgraj plik",
      editorBlocks: "Block editor (zalecane)",
      editorBuilder: "Visual Builder (Elementor)",
      editorMarkdown: "Markdown (legacy)",
      editorRichtext: "Rich text (legacy)",
      import_wp: "Import z WordPress",
      migrateOk: "Skonwertowano na bloki (źródło: {{src}})",
      migrateToBlocks: "Konwertuj na bloki",
      noPrograms: "Brak projektów - dodaj je w /admin/programs",
      noRegions: "Brak regionów - dodaj je w /admin/regions",
      readMinutesAuto: "auto",
      readMinutesHint: "Auto: PL {{pl}} min · EN {{en}} min. Puste pole = automat.",
    },
    preview: "Podgląd",
    readingTime: {
      advanced: "Parametry zaawansowane (super admin)",
      basic: "Parametry podstawowe",
      codeFactor: "Mnożnik prędkości dla bloków kodu",
      codeFactorHint: "0.5 = kod czytany 2x wolniej niż proza.",
      disabledNote: "Czas czytania jest wyłączony na stronie publicznej.",
      enabled: "Pokazuj czas czytania na stronie publicznej",
      imgCount: "Ile obrazów liczy się po stawce pełnej (N)",
      imgHead: "Sekundy na obraz (pierwsze N)",
      imgTail: "Sekundy na każdy kolejny obraz",
      invalid: "Popraw wartości poza zakresem przed zapisem.",
      min: "Minimum (min)",
      preview: "Podgląd na żywo - PL i EN symultanicznie",
      previewValue: "{{min}} min ({{words}} słów)",
      reset: "Domyślne",
      rounding: "Zaokrąglanie",
      roundingCeil: "W górę (1.1 → 2)",
      roundingFloor: "W dół (1.9 → 1)",
      roundingRound: "Matematyczne (1.5 → 2)",
      sampleEn: "Próbka treści EN",
      sampleImages: "Liczba obrazów w treści",
      samplePl: "Próbka treści PL",
      subtitle:
        "Algorytm liczy PL i EN niezależnie z pełnej treści wpisu. Zmiany rzutują natychmiast na stronę publiczną, JSON-LD i bloki.",
      title: "Czas czytania",
      wpmEn: "Prędkość EN (słowa/min)",
      wpmEnHint: "Typowo 220-260 dla angielskiej prozy.",
      wpmPl: "Prędkość PL (słowa/min)",
      wpmPlHint: "Typowo 200-240 dla polskiej prozy.",
    },
    remove: "Usuń",
    saveError: "Nie udało się zapisać.",
    seo: {
      field: {
        errorMax: "Osiągnięto twardy limit {{max}} znaków - skróć tekst w tym polu.",
        warnPixel: "Za długi dla Google - zostanie ucięty w wynikach wyszukiwania.",
      },
      gsc: {
        hint: "Sprawdź, czy strona jest w indeksie Google i czy nie ma błędów.",
        indexing: "Indeksowanie",
        inspect: "Sprawdź URL",
        inspectDone: "Sprawdzono w Google Index",
        lastCrawl: "Ostatni crawl",
        loading: "Ładowanie właściwości Google...",
        mobile: "Mobile",
        noSites: "Brak zweryfikowanych właściwości na koncie GSC.",
        notConfigured:
          "Połącz Google Search Console w Ustawieniach, aby sprawdzać status indeksowania.",
        openInGsc: "Otwórz w GSC",
        propertyLabel: "Właściwość Search Console",
        richResults: "Rich results",
        verdict: {
          fail: "Problem",
          neutral: "Nieznany",
          partial: "Ostrzeżenia",
          pass: "OK",
        },
        widgetTitle: "Podgląd w Google Index",
      },
      linkSuggestions: {
        copied: "Skopiowano link do schowka",
        copy: "Kopiuj link",
        copyFail: "Nie udało się skopiować",
        empty: "Brak dopasowań w tym tenantcie.",
        error: "Nie udało się pobrać sugestii - to błąd narzędzia, nie brak dopasowań.",
        hint: "Wybierz kategorię/tagi lub uzupełnij tytuł, aby zobaczyć propozycje.",
        loading: "Szukam kandydatów...",
        open: "Otwórz",
        reasonCategory: "kategoria",
        reasonContent: "treść",
        reasonTag: "tag",
        retry: "Spróbuj ponownie",
        title: "Sugerowane linki wewnętrzne",
      },
      validation: {
        blockToast: "Zapis wstrzymany: pola SEO przekraczają twardy limit znaków.",
        derivedTitleHint:
          "(tytuł automatyczny z tytułu treści - wpisz krótszy tytuł SEO, żeby Google go nie uciął)",
        derivedDescriptionHint:
          "(opis automatyczny z zajawki - wpisz własny opis meta, żeby kontrolować treść)",
        duplicateHeading: "Powtórzony nagłówek{{pos}}{{snip}} - użyj unikalnych tytułów sekcji.",
        // `count` (liczba pustych nagłówków) wybiera formę, `pos` wskazuje
        // PIERWSZY pusty - redakcja dostaje adres uwagi, nie samą diagnozę.
        emptyHeading_one: "Pusty nagłówek w treści{{pos}} - usuń lub uzupełnij.",
        emptyHeading_few:
          "{{count}} puste nagłówki w treści, pierwszy{{pos}} - usuń je lub uzupełnij.",
        emptyHeading_many:
          "{{count}} pustych nagłówków w treści, pierwszy{{pos}} - usuń je lub uzupełnij.",
        emptyHeading_other:
          "{{count}} pustych nagłówków w treści, pierwszy{{pos}} - usuń je lub uzupełnij.",
        errorHeading: "Zapis zablokowany - przekroczono twardy limit.",
        errorLine: "{{chars}} / {{limit}} znaków (twardy limit)",
        extraH1:
          "Tytuł strony jest już renderowany jako H1 - usuń nagłówek H1 z treści{{pos}}{{snip}}.",
        headingLabel: "Struktura nagłówków",
        headingsUnchecked:
          "Struktury nagłówków nie sprawdzono ({{langs}}) - w treści nie ma jeszcze żadnego nagłówka.",
        missingH1: "Brakuje H1 w treści - dodaj główny nagłówek.",
        // `count` (>= 2) wybiera formę („2 nagłówki”, „5 nagłówków”), `pos`
        // i `snip` wskazują DRUGI H1 - ten, który trzeba usunąć lub obniżyć.
        multipleH1_one: "Znaleziono {{count}} nagłówek H1{{pos}}{{snip}}.",
        multipleH1_few:
          "Znaleziono {{count}} nagłówki H1 - powinien być tylko jeden; drugi{{pos}}{{snip}}.",
        multipleH1_many:
          "Znaleziono {{count}} nagłówków H1 - powinien być tylko jeden; drugi{{pos}}{{snip}}.",
        multipleH1_other:
          "Znaleziono {{count}} nagłówków H1 - powinien być tylko jeden; drugi{{pos}}{{snip}}.",
        ok: "Wszystkie pola mieszczą się w limitach Google.",
        shoutyHeading: "Nagłówek pisany WERSALIKAMI{{pos}}{{snip}} - użyj zwykłej wielkości liter.",
        skippedLevel:
          "Przeskoczony poziom nagłówka: H{{from}} → H{{to}}{{pos}}{{snip}}. Zachowaj hierarchię H2 → H3 → H4.",
        // Liczba znaków przychodzi opcją `count`, więc klucz musi mieć formy
        // mnogie - inaczej "72 znaków" zamiast "72 znaki".
        tooLongHeading_one: "Nagłówek za długi{{pos}} ({{count}} znak) - skróć do ~70{{snip}}.",
        tooLongHeading_few: "Nagłówek za długi{{pos}} ({{count}} znaki) - skróć do ~70{{snip}}.",
        tooLongHeading_many: "Nagłówek za długi{{pos}} ({{count}} znaków) - skróć do ~70{{snip}}.",
        tooLongHeading_other: "Nagłówek za długi{{pos}} ({{count}} znaku) - skróć do ~70{{snip}}.",
        warnHeading: "Ostrzeżenia SEO - warto poprawić przed publikacją.",
        warnLine: "{{chars}} znaków, {{px}}px / {{pxLimit}}px budżetu Google",
        warnToast: "Zapisano, ale {{count}} pól SEO zostanie uciętych w Google.",
      },
    },
    settingsNav: {
      analytics: "Analityka",
      googleSource: "Preferowane źródło Google",
      marketing: "Pixels",
      mobileBottomBar: "Pasek mobilny",
      siteIdentity: "Tytuł i opis serwisu",
      socialPreview: "Podgląd linków (OG)",
    },
    socialPreview: {
      alt: "Opis alternatywny (alt)",
      altHint: "Czytany przez czytniki ekranu i część scraperów jako og:image:alt.",
      defaultImage: "Domyślna karta",
      // `{{file}}` zastąpiło wstawkę `${SITE_DEFAULT_OG_IMAGE}` z kodu - ścieżka
      // pliku marki jest stałą aplikacji, nie tekstem do tłumaczenia.
      defaultImageHint:
        "Puste pole = wbudowany plik marki ({{file}}). Po zmianie odśwież podgląd w narzędziu dostawcy - platformy cache'ują karty nawet kilka dni.",
      open: "Otwórz",
      previewAlt: "Podgląd karty",
      previewTitle: "Podgląd karty",
      sourcesTitle: "Skąd bierze się obrazek każdej strony",
      subtitle:
        "Obrazek, który widzą odbiorcy po wklejeniu linku w Messengerze, WhatsAppie, LinkedIn, X czy Slacku. Zalecany format: 1200x630 px, JPG/PNG, poniżej 1 MB.",
      title: "Podgląd linków (og:image)",
    },
    // Ekran `/admin/tags` (słownik panelu `i18n-admin-core` ma tu tylko `placeholder`). Nazwa tagu siedzi
    // w etykiecie ×, bo chipy stoją rzędem: samo „Usuń” nie mówi czytnikowi
    // ekranu, KTÓRY tag zniknie.
    tags: {
      deleteAria: "Usuń tag {{name}}",
      duplicate: "Tag „{{name}}” już istnieje.",
    },
    themeOptions: {
      // Dialog historii zmian ustawień. Dziewięć kluczy niżej stało wcześniej
      // w kodzie jako pozycyjny `defaultValue` po polsku - czyli angielski
      // interfejs renderował polszczyznę, a bramka parytetu tego nie widziała
      // (klucza nie było w ŻADNYM słowniku, więc nie było czego porównać).
      history: {
        button: "Historia",
        currentVersion: "Aktualna wersja",
        description:
          "Podgląd poprzednich wersji przed nadpisaniem. Przywrócenie utworzy nowy wpis w historii.",
        empty: "Brak historii - jeszcze nic nie zapisano.",
        previewSelected: "Podgląd wybranej wersji",
        previousVersion: "Wybrana wersja",
        restore: "Przywróć tę wersję",
        restoring: "Przywracam...",
        selectRevision: "Wybierz wersję z listy",
        title: "Historia zmian",
        unknownAuthor: "Nieznany autor",
      },
    },
    title: "Panel",
    toc: {
      colors: "Kolory",
      columns: "Kolumny spisu treści",
      enabled: "Domyślnie włączony",
      enabledHint: "Wpisy mogą to nadpisać w swoim metaboksie.",
      general: "Ogólne",
      labels: "Etykiety",
      layout: "Układ",
      maxLevel: "Maks. poziom nagłówka",
      minHeadings: "Min. liczba nagłówków",
      minLevel: "Min. poziom nagłówka",
      position: "Pozycja (po ilu akapitach)",
      preview: "Podgląd",
      showInBody: "Pokaż ToC w treści (pod przyciskiem odsłuchu)",
      sticky: "Sticky przy scrollu",
      subtitle:
        "Globalne ustawienia spisu treści dla wpisów. Każdy wpis może nadpisać te wartości w swoim metaboksie.",
      title: "Spis treści (ToC)",
      showInBodyHint: "Domyślnie wyłączone - ToC jest widoczny tylko w prawym sidebarze.",
      saving: "Zapisywanie…",
      titlePl: "Tytuł (PL)",
      titleEn: "Tytuł (EN)",
      ordered: "Numerowana",
      orderedHint: "1. 2. 3. zamiast kropek",
      positionHint: "0 = na górze, -1 = ukryj w treści (tylko sidebar)",
      previewLang: "Język podglądu",
      previewDisabled: "Spis treści wyłączony globalnie.",
      layoutOption: {
        boxed: "Karta z ramką",
        inline: "Inline (bez ramki)",
        "sticky-sidebar": "Sticky w sidebarze",
      },
      columnsOption: {
        "col-1": { label: "1 kolumna", hint: "Pełna szerokość" },
        "col-2": { label: "2 kolumny", hint: "Podział na 2 kolumny" },
        half: { label: "Połowa", hint: "50% szerokości treści" },
      },
      colorField: {
        bg: "Tło (jasny motyw)",
        bgDark: "Tło (ciemny motyw)",
        border: "Ramka (jasny motyw)",
        borderDark: "Ramka (ciemny motyw)",
        text: "Tekst (jasny motyw)",
        textDark: "Tekst (ciemny motyw)",
        accent: "Akcent (link po najechaniu)",
      },
      sample: {
        main: "Główny temat opracowania",
        intro: "Wprowadzenie",
        factors: "Kluczowe czynniki",
        context: "Kontekst geopolityczny",
        outlook: "Perspektywy gospodarcze",
        conclusions: "Wnioski",
      },
    },
    uploading: "Wgrywam…",
    users: {
      delete: "Usuń",
    },
  },
  adminCampaigns: {
    created: "Utworzono kampanię",
    deleted: "Kampania usunięta",
  },
  adminComments: {
    guest: "gość",
  },
  blocks: {
    actions: {
      variant: "Wariant",
    },
  },
  common: {
    creating: "Tworze…",
    deleting: "Usuwam…",
    // `common` ma już add/remove/delete/save/cancel w rdzeniu, brakowało tylko
    // "edit" - stąd uzupełnienie tutaj, nie przeniesienie wołania na admin.edit.
    edit: "Edytuj",
    reset: "Przywróć domyślne",
  },
  // `linkPicker.*` NIE tutaj: jedyny czytelnik (`LinkPicker.tsx`) importuje
  // `i18n-builder` wprost, a druga kopia z overwrite=true podmieniała napis
  // buildera w całym panelu. `nav.account` czyta komponent PUBLICZNY bez
  // własnej nakładki (`AccountMenuWidget`), więc należy do RDZENIA
  // (`locale/*.ts`). Ta nakładka
  // dawała je publicznemu /profile tylko przypadkiem (import z dialogu firmy),
  // a każda inna strona publiczna czytała goły klucz.
  themeOptions: {
    sections: {
      fontSizes: "Rozmiary czcionek",
    },
  },
};

export const adminExtrasEn = {
  admin: {
    analyticsPanel: {
      embed: {
        frameTitle: "Google Analytics report embedded from Looker Studio",
        open: "Open in a new tab",
        title: "Embedded report (Looker Studio)",
      },
      ga4Modes: {
        active: "Active",
        embed: {
          step1:
            "Build the report in Looker Studio on top of the GA4 source, then use File → Embed report → copy the URL.",
          step2: "(full iframe URL of the report, e.g. from lookerstudio.google.com)",
          step3: "No authentication on our side - the report renders as an iframe.",
          title: "4. Embed (Looker Studio / iframe)",
        },
        inactive: "Inactive",
        intro:
          "Pick any mode - add the secrets in the deployment environment secrets. Priority for Data API reports: Service Account → OAuth refresh token.",
        measurement: {
          secretHint: "(API key only - confidential)",
          step1:
            "GA4 → Admin → Data Streams → pick the web stream → Measurement Protocol API secrets → create a new secret.",
          step2After: "(the Measurement ID field, e.g. G-XXXXXXX) - it is shared with this panel.",
          step2Before: "Set the Measurement ID in",
          step2Link: "Settings → Analytics",
          step3: "This mode sends server-side events; it does not read reports.",
          title: "3. Measurement Protocol (server-side events)",
        },
        oauth: {
          step1:
            "Google Cloud Console → OAuth consent screen + Credentials → create an OAuth Client ID of the Desktop app type.",
          step2After: "(e.g. OAuth Playground - Use your own OAuth credentials).",
          step2Before: "Generate a refresh token for the scope",
          title: "2. OAuth 2.0 (refresh token)",
        },
        fromConnector: "From connector",
        ready: "Ready",
        secretProject: "Project secret:",
        secretSingle: "Secret:",
        secrets: "Secrets:",
        serviceAccount: {
          step1: "Google Cloud Console → create a Service Account, generate a JSON key.",
          step2: "GA4 → Admin → Property access management → add the SA e-mail as Viewer.",
          title: "1. Service Account (JSON)",
        },
        testEvent: "Send a test event",
        title: "Ways to connect GA4",
      },
      insights: {
        ga4: {
          detailOff:
            "Without GA4 there is no measurement of on-site behaviour (bounce, engagement, conversions).",
          detailOk:
            "The Data API responds - sessions, sources, devices and conversions are on the GA4 dashboard.",
          element: "Google Analytics 4",
          fixOffSecrets: "Add the GA4_SERVICE_ACCOUNT_JSON + GA4_PROPERTY_ID secrets.",
          fixOffServiceAccount:
            "Collect the service account JSON from Google Cloud Console (Viewer role in GA4).",
          fixOkConversions:
            "Configure conversions (contact, newsletter) - without them the engagement rate has no context.",
          fixOkEvents: "Define micro-events (scroll_75, cta_click) for sharper segments.",
          fixPartialProperty:
            "Add the GA4_PROPERTY_ID secret (the property number, not the measurement tag).",
          titleOff: "GA4 is not connected",
          titleOk: "GA4 active (property {{propertyId}})",
          titlePartial: "Service account is in place, GA4_PROPERTY_ID is missing",
        },
        gsc: {
          detailOff:
            "Without GSC there is no SERP visibility: no queries, positions, CTR or sitemap health.",
          detailOk: "OAuth is active - the GSC dashboard reaches every verified property.",
          element: "Search Console",
          fixOffConnector:
            "Open Settings → Connectors → Google Search Console and connect an account with property access.",
          fixOffRefresh:
            "After connecting, refresh this panel - the GSC dashboard starts collecting data within an hour.",
          fixOkSitemap:
            "Upload a fresh sitemap.xml once a week (you can automate it with pg_cron).",
          fixOkVariants: "Verify that every domain variant (http/https, www/apex) is added in GSC.",
          titleOff: "No connection to GSC",
          titleOk: "GSC is connected and collecting data",
        },
        subtitle: "Readiness analysis: GSC · GA4 · Web Vitals",
        title: "Integration status and recommendations",
        vitals: {
          detailOff:
            "No samples usually means traffic is too low or RUM was switched off in the consent banner.",
          detailOk:
            "The /api/public/vitals beacon receives LCP/INP/CLS/FCP/TTFB. Web Vitals BI attributes them per page.",
          element: "Web Vitals",
          fixOffConsent:
            "Check in the Consent Banner that the Analytics category is optional and accepted by default (where legally fine).",
          fixOffDev: "In dev open a few pages - the console should print [web-vitals].",
          fixOkLcp: "If LCP > 2.5 s: preload the hero image + AVIF/WebP.",
          fixOkTab: "Open the Web Vitals tab - per-metric recommendations are generated there.",
          titleOff: "No RUM samples in the window",
          titleOk: "RUM collected from real traffic",
        },
      },
      keys: {
        ga4: "add the secrets below and add the service account as Viewer in GA4:",
        gsc: "the connector links through OAuth. Open Project settings → Connectors → Google Search Console.",
        title: "How to connect the Google keys?",
        vitals: "RUM data is collected automatically from real traffic.",
      },
      loadingDashboard: "Loading the dashboard…",
      loadingStatus: "Loading the status…",
      overviewHeading: "Measurement status",
      pill: {
        connected: "Connected",
        ga4: "Google Analytics 4",
        ga4NoProperty: "GA4_PROPERTY_ID missing",
        ga4NoServiceAccount: "No service account",
        ga4Property: "Property {{propertyId}}",
        gsc: "Google Search Console",
        gscConnected: "Connected (OAuth)",
        gscNeedsConnector: "Needs a connector",
        notConfigured: "Not configured",
        vitals: "Web Vitals",
        vitalsDetail: "Real user monitoring",
      },
      refresh: "Refresh status",
      subtitle: "Google Analytics 4, Search Console and Web Vitals in one place.",
      tabs: {
        audience: "Audience",
        footer: "Footer",
        ga4: "GA4",
        gsc: "Search Console",
        overview: "Overview",
        vitals: "Web Vitals",
      },
      vitals: {
        details: "Details",
        empty: "No samples.",
        fullView: "Full RUM view with the per-path breakdown:",
        loading: "Loading…",
        readFailed: "Could not read RUM samples - this is a read failure, not a lack of traffic.",
        readFailedReason: "Reason: {{reason}}",
        samples_one: "{{count}} sample",
        samples_other: "{{count}} samples",
        title: "Web Vitals (last {{days}} days)",
      },
    },
    analyticsSettings: {
      status: {
        error: "Diagnostics failed",
        refresh: "Check again",
      },
    },
    autoFootnotes: {
      badge: "auto from [fn]…[/fn]",
      blockLabel: "Block #{{n}} ({{type}})",
      count_one: "{{count}} footnote",
      count_other: "{{count}} footnotes",
      editLabel: "Text of footnote no. {{n}}",
      editableHint: "Click the pencil icon to edit - the change goes straight into the content.",
      hint: "Collected automatically from [fn]…[/fn] markers in the content.",
      hotkey: "⌘/Ctrl+Enter saves",
      jumpAria: "Jump to footnote no. {{n}} in the content",
      jumpHint: "Jump to the [fn] marker on the canvas",
      jumpToBlock: "Jump to the block on the canvas",
      removeLabel: "Delete footnote no. {{n}}",
      warningsTitle_one: "Found {{count}} problem with the [fn]…[/fn] markers",
      warningsTitle_other: "Found {{count}} problems with the [fn]…[/fn] markers",
    },
    autosave: {
      dirty: "Unsaved changes",
      discard: "Discard changes",
      discardConfirm: "Discard unsaved changes?",
      error: "Save error",
      idle: "Ready",
      redo: "Redo",
      saved: "Saved",
      saving: "Saving...",
      undo: "Undo",
    },
    calendar: {
      backlog: "No date (drafts and reviews)",
      backlogEmpty: "No posts without a date.",
      backToList: "Post list",
      dragHint: "Drag a scheduled post or draft onto a day to set its date.",
      nextMonth: "Next month",
      prevMonth: "Previous month",
      rescheduled: "Publication date rescheduled",
      title: "Editorial calendar",
      today: "Today",
    },
    cancelHint: "Discard unsaved changes and restore the version from the server",
    contentArea: {
      loadError:
        "Could not load the content area settings. The form will appear after a successful read.",
      spacingMovedHint:
        "- that is where you set the spacing of paragraphs, headings, lists and quotes (a single source of truth for the public site and for Gutenberg).",
      spacingMovedLink: "Theme options → Font sizes",
    },
    discussion: {
      moderateHint:
        "New comments go into the queue (pending status) and are published after approval in Comments; the author sees their own comment with a moderation badge.",
      requireLoginHint:
        "When disabled, guests can comment with a name (no account) - subject to rate limiting and a spam filter; the requirement is enforced by the database, not just the interface.",
    },
    glossary: {
      add: "Add term",
      added: "Term added",
      defEn: "Definition (EN, optional)",
      defPl: "Definition (PL)",
      deleteConfirm: "Delete",
      deleteTitle: "Delete term?",
      empty: "No terms - add the first one.",
      hint: "The first occurrence of a term in a post's content gets a tooltip with its definition; the whole glossary is published at /glossary.",
      termEn: "Term (EN)",
      termPl: "Term (PL)",
      title: "Glossary",
    },
    gsc: {
      backToSeo: "Back to SEO overview",
      clicks: "Clicks",
      ctr: "CTR",
      impressions: "Impressions",
      noData: "No data for this period",
      noSites: "No verified properties in the connected Google Search Console account.",
      notConfigured:
        "The Google Search Console connector is not connected. Connect it in the integration settings.",
      page: "Page",
      position: "Avg. position",
      positionShort: "Pos.",
      query: "Query",
      range28d: "Last 28 days",
      range7d: "Last 7 days",
      range90d: "Last 90 days",
      subtitle: "Top queries, CTR, average position and best pages from your verified property.",
      title: "Google Search Console",
      topPages: "Top pages",
      topQueries: "Top queries",
    },
    imageUrlTitle: "Image URL",
    insert: "Insert",
    linkedSource: {
      empty: "No value in the source.",
      label: "Source",
      manage: "Manage",
      overrideHint:
        "Empty field = use the value from the source. Enter a URL to override it for this site.",
      themeOptionsBookmark: "Theme options - Bookmark",
      themeOptionsLogo: "Theme options - Main logo",
      themeOptionsOrgLogo: "Theme options - Organisation logo",
    },
    linkMonitor: {
      alertBody:
        "Administrators have been notified. Replace the links with archive snapshots - dead citations undermine the credibility of the analyses and hurt E-E-A-T.",
      alertTitle: "Broken-link threshold exceeded ({{count}} ≥ {{threshold}})",
      archiveCopy: "Copy the snapshot URL",
      archiveCopyFailed: "Could not copy",
      archiveCopied: "Snapshot URL copied",
      archiveSearch: "Find a snapshot",
      archiveSnapshot: "Snapshot",
      colChecked: "Checked",
      colPost: "Post",
      colStatus: "Status",
      colSuggestion: "Suggested replacement",
      colUrl: "Link",
      empty: "No broken links - everything works.",
      hint: "A background process checks the external links of published posts on a rotating basis (re-scan every 7 days). Only broken ones are listed below - with a suggested Internet Archive snapshot to swap into the citation.",
      scanDone:
        "Scanned {{posts}} posts, {{links}} links, broken: {{broken}}, snapshots: {{archived}}",
      scanNow: "Scan now (10 posts)",
      title: "Outgoing link monitor",
    },
    list: {
      alreadyHome: "Already set as homepage",
      author: {
        all: "All authors",
        col: "Author",
      },
      clear: "Clear",
      deletedAt: "Deleted",
      deletedFrom: "Deleted from",
      deletedTo: "Deleted to",
      duplicate: "Duplicate",
      duplicated: "Post copy created",
      enParityGap: "PL/EN parity: {{count}} published posts without an English version",
      enParityShow: "show",
      home: "Homepage",
      homeNeedsPublish: "Publish the page to set it as homepage",
      lang: {
        all: "All languages",
        col: "Translations",
        complete: "PL + EN",
        enOnly: "EN only",
        hasEn: "English (EN)",
        hasPl: "Polish (PL)",
        help: "Translation coverage: PL = Polish name filled in, EN = English name filled in",
        missingAny: "No translation",
        missingEn: "No EN version",
        missingPl: "No PL version",
        plOnly: "PL only",
      },
      noResults: "No results for these filters",
      purge: "Delete permanently",
      restore: "Restore",
      search: "Search…",
      searchCategories: "Search categories…",
      searchPages: "Search pages…",
      searchPosts: "Search posts…",
      searchTags: "Search tags…",
      select: "Select",
      selectAll: "Select all",
      selected: "Selected",
      setHome: "Set as homepage",
      status: {
        all: "All statuses",
      },
      tabs: {
        all: "All",
        trash: "Trash",
      },
      toTrash: "Move to trash",
      trashEmpty: "Trash is empty",
      untitled: "untitled",
    },
    marketing: {
      customBody: "Custom <body> HTML",
      customHead: "Custom <head> HTML",
      hint: "Pixels and ad tags only start once the visitor consents to the Marketing category.",
      google: {
        accountHint:
          "Google Ads account 251-385-9854 (Google Ad Grants). The tag only loads after consent to the Marketing category, and a conversion is sent once the server confirms the action.",
        adsId: "Google Ads tag ID",
        adsIdHint:
          "Google Ads -> Goals -> Conversions -> action -> Tag setup -> Install the tag yourself. Paste AW-… or the whole tag snippet. Leave empty to turn Google Ads off on the site.",
        conversionsHint:
          "For each action paste the conversion label or the whole event snippet with send_to: 'AW-…/label'. Empty field - Google Ads does not count that conversion.",
        conversionsTitle: "Google Ads conversions (website tag)",
        conversionLabelSuffix: "(Conversion label)",
        counting: {
          every: "Every, with value - 30-day window",
          one: "One per click - 90-day window",
        },
        countingLabel: "Counting in Google Ads: {{counting}}",
        goals: {
          account_signup: "Account sign-up",
          club_application: "Club application",
          contact_form: "Contact form",
          event_registration: "Event registration",
          newsletter: "Newsletter sign-up",
          purchase: "Purchase / ticket / donation",
        },
        invalid: "Label not recognised - paste the label alone or the snippet with send_to.",
        invalidId: "ID not recognised - enter AW- followed by 9-12 digits.",
        otherHint: "GA4, Tag Manager and Microsoft Clarity are configured in Analytics.",
      },
      linkedin: {
        partnerId: "LinkedIn Insight Partner ID",
      },
      linkedinConversions: {
        categories: {
          account_signup: "Sign up",
          add_to_cart: "Add to cart",
          club_application: "Submit application",
          contact_form: "Contact",
          download: "Download",
          event_registration: "Register",
          newsletter: "Lead",
          page_view: "Key page view",
          purchase: "Purchase",
          schedule: "Book appointment",
          video_view: "View video",
        },
        categoryLabel: "LinkedIn category: {{category}} - counting: {{counting}}",
        counting: {
          every: "Every",
          one: "One",
        },
        goals: {
          account_signup: "Account sign-up",
          add_to_cart: "Ticket added to cart",
          club_application: "Club application",
          contact_form: "Contact form",
          download: "File download (PDF, MP3)",
          event_registration: "Event registration",
          newsletter: "Newsletter sign-up",
          page_view: "Page view",
          purchase: "Purchase / ticket / donation",
          schedule: "Meeting booked at an event",
          video_view: "Video view",
        },
        hint: "In LinkedIn Campaign Manager: Analyze -> Conversion tracking -> Create conversion -> Insight Tag -> Manual setup -> Specific event. Pick the category shown under the field and paste the conversion_id number or the whole window.lintrk(...) snippet. Leave empty and LinkedIn does not count that conversion.",
        conversionIdSuffix: "(conversion_id)",
        invalid:
          "Conversion number not recognised - paste the number alone or the snippet with conversion_id.",
        qualifiedNote:
          'The "Qualified lead" categories (including marketing and sales qualified) are assigned by the CRM after a contact is assessed, not by the website. LinkedIn only accepts them through the Conversions API, so they have no fields here.',
        stages: {
          bottom: "Bottom of funnel - strong interest",
          closed: "Closed deal",
          middle: "Middle of funnel - getting to know the offer",
          top: "Top of funnel - awareness",
        },
        title: "LinkedIn Ads conversions",
      },
      meta: {
        events:
          "PageView, ViewContent, Search, Lead, CompleteRegistration, Subscribe, SubmitApplication, Contact, Schedule, AddToWishlist, AddToCart, InitiateCheckout, AddPaymentInfo, Purchase, Donate, StartTrial.",
        eventsTitle: "Events sent automatically",
        hint: "The dataset number from Meta Events Manager. Every event is sent from the browser and from the server (Conversions API) with the same ID, so Meta counts it once.",
        pixelId: "Meta Pixel ID",
      },
      other: {
        googleHint:
          "Google Analytics and Microsoft Clarity are configured in Analytics, Google Ads in the Google Ads tab.",
        googleLink: "Go to Analytics",
        tiktok: "TikTok Pixel ID",
      },
      x: {
        baseInstalled:
          "Installed automatically for pixel {{id}} - you do not paste it into the site. It starts after marketing consent and counts every page view, including moves between pages.",
        baseOff: "No pixel ID - the X base code is not loaded.",
        baseTitle: "X base code (Base pixel)",
        eventInvalid:
          "Event not recognised - paste the tw-…-… ID or the whole twq('event', ...) code.",
        eventOtherPixel:
          "This event belongs to a pixel other than {{id}} - X will not attribute it. Create the event in pixel {{id}}.",
        capiHint:
          "Every X event is also sent from the server (X Conversion API) with the same conversion_id, so X counts it once and the conversion survives ad blockers. The API token is kept in server secrets - you do not enter it here.",
        capiTitle: "X Conversion API (server copy)",
        eventSent: "The platform sends after a confirmed action:",
        eventTypeLabel: "Event type in X: {{type}}",
        eventIdSuffix: "(Event ID)",
        eventsHint:
          "In X Ads: Tools -> Events Manager -> pixel -> Add events -> Define event -> pick the type shown under the field, method “Define event with code”. Paste the event ID (tw-…-…) or the whole twq('event', ...) code - only the ID is saved and the platform calls the code itself after a confirmed action and marketing consent. Empty field - X does not count this conversion.",
        pixelHint:
          "The pixel ID from X Ads Manager (Events Manager -> X Pixel), e.g. rjppz. Paste the ID alone or the whole base code - only the ID is saved. Empty field - X pixel off.",
        pixelId: "X Pixel ID",
        pixelInvalid:
          "X pixel ID not recognised - paste the ID alone (e.g. rjppz) or the code with twq('config', ...).",
      },
      tabs: {
        google: "Google Ads",
        linkedin: "LinkedIn",
        meta: "Meta",
        other: "Other",
        x: "X Ads",
      },
      title: "Pixels",
    },
    menu: {
      addColumn: "Add column",
      addItem: "Add menu item",
      addToMenu: "Add to menu",
      autoDerivedHint:
        "No column configuration - the front end automatically builds the mega menu from this item's children (1:1 preview below).",
      autoFromTree: "auto from tree",
      brokenLink: "Broken link",
      brokenLinkHint:
        "The linked page, post, category or tag does not exist or is not published. The item is hidden from the site menu - fix the URL or remove it.",
      cssClass: "CSS class",
      dragHint: "Drag items to change the order and hierarchy (max 3 levels).",
      empty: "No results",
      emptyMenu:
        "No items. Add pages, posts, categories or custom links from the panel on the left.",
      icon: "Icon",
      importFromTree: "Generate columns from the menu tree",
      importFromTreeHint:
        "Copy columns from the current tree structure (children = columns, grandchildren = links).",
      indent: "Indent",
      labelEn: "Label (EN)",
      labelPl: "Label (PL)",
      megaColumns: "Mega panel columns",
      megaOff: "Off",
      megaOn: "On",
      megaToggle: "Mega panel",
      outdent: "Outdent",
      overwriteFromTree: "Overwrite columns from the menu tree",
      preview: "Live preview (front end)",
      previewAria: "Mega menu preview",
      previewEmpty: "Add at least one column to see the preview.",
      saved: "Menu saved",
      saveError: "Failed to save menu",
      searchPlaceholder: "Search...",
      sections: {
        categories: "Categories",
        custom: "Custom links",
        pages: "Pages",
        posts: "Posts",
        tags: "Tags",
      },
      structure: "Menu structure",
      subtitle:
        "Add pages, posts, categories or custom links and arrange them using drag-and-drop. The menu is automatically synchronised with the header (MegaMenu widget).",
      target: "Target",
      targetBlank: "New tab",
      visibility: "Visibility",
      visibilityAll: "Everyone",
      visibilityAuth: "Signed-in only",
      visibilityGuest: "Signed-out only",
      targetSelf: "Same window",
      title: "Site menu",
      typeCategory: "Category",
      typeCustom: "Custom",
      typePage: "Page",
      typePost: "Post",
      typeTag: "Tag",
      untitledItem: "Untitled item",
    },
    metabox: {
      subtitle: "Overrides of global options for this post only.",
      tabs: {
        membership: "Content protection",
        takeaways: "You'll learn…",
        toc: "Table of contents",
      },
      takeaways: {
        hint: "Max {{max}} points. Recommendation: one sentence = one idea, approx. {{min}}-{{rec}} characters including spaces per point (the limit can be exceeded).",
        title: "From this material you'll learn that…",
        variant: {
          legend: "Visual variant",
          globalPrefix: "Global:",
          inheritLabel: "Global",
          inheritDesc: "Use the global setting",
          card: "Card",
          heading: "Heading + dots",
          ghost: "Ghost",
        },
        preview: {
          title: "Live preview (both languages)",
          activeVariant: "Active variant:",
          empty: "Add at least one point (PL or EN) to see the section preview.",
        },
        row: {
          placeholder: "One sentence, one idea...",
          counter: "{{len}}/{{max}} characters including spaces · rec. {{min}}-{{rec}}",
          tooShort: "Too short - add context (min. {{min}} characters)",
          ok: "Good length",
          tooLong: "Above the recommendation - allowed, but a shorter sentence reads better",
          remove: "Remove point",
        },
      },
      title: "Page settings",
      toc: {
        enabled: "Enable ToC for this post",
        hint: "Inherits from global settings. Override only what should be different for this post.",
        layout: "Card layout",
        position: "Position (after how many paragraphs)",
        resetAll: "Restore all global settings",
        showInBody: "Show ToC in content (below the listen button)",
        sticky: "Sticky on scroll",
        title: "Table of contents (ToC)",
      },
    },
    nav: {
      analytics: "Analytics (GA4 / GSC)",
      pixelsGoogleAds: "Google Ads",
      pixelsLinkedIn: "LinkedIn Insight",
      pixelsMeta: "Meta Pixel",
      pixelsOther: "Other tags",
      pixelsX: "X Ads",
      trackingSettings: "Google & Clarity",
      audience: "Audience / retention",
      authors: "Authors",
      billing: "Billing",
      billingAudit: "Billing audit",
      billingReconcile: "Payment reconciliation",
      billingSettlements: "Settlements and refunds",
      clubApplications: "Club applications",
      clubElements: "Club elements",
      clubSpecializations: "Club specialisations",
      clubTopics: "Club policy areas",
      careers: "Recruitment",
      clubs: "Discussion clubs",
      comments: "Comments",
      community: "Community",
      companies: "CRM companies",
      contact: "Contact center",
      cookieBanner: "Cookie banner",
      coupons: "B2B coupons",
      crm: "CRM Contacts",
      crmFunnel: "CRM - Marketing funnel",
      donations: "Donations",
      monetizationLedger: "Monetisation - ledger",
      eventAccountBindings: "Events - account links",
      eventAgenda: "Events - agenda",
      eventMeetings: "Events - meeting exchange",
      eventOnsite: "Events - on-site",
      eventRegistrations: "Events - registration",
      eventSponsors: "Events - sponsors",
      eventTerms: "Events - consents and groups",
      eventTypes: "Events - types",
      events: "Events",
      emailOutbox: "Email outbox",
      members: "Members",
      expertRequests: "Expert requests",
      externalNewTab: "Opens in a new tab",
      gifting: "Gift articles",
      glossary: "Glossary",
      transparency: "Transparency",
      hiring: "Job offers",
      i18nAudit: "Widget translations",
      integrations: "Integrations",
      keyTakeaways: "Key takeaways",
      library: "Library",
      liveBlog: "Live blog",
      loginSettings: "Login page",
      membership: "Membership",
      mobileBottomBar: "Mobile bottom bar",
      mobileDrawer: "Mobile menu",
      monetization: "Monetization",
      organizations: "Organisations",
      pendingItems: "Pending items",
      permissions: "Permissions (roles)",
      pricing: "Pricing & segments",
      readingTime: "Reading time",
      regions: "Regions",
      researchPrograms: "Program landings",
      socialPreview: "Link preview (OG)",
      toc: "Table of contents",
      tracker: "EU tracker",
      versions: "Versions & policies",
      workflows: "Automations",
    },
    pages: {
      codePage: {
        badge: "From code",
        hint: "The content and layout of this page come from application code - the builder does not render it.",
        title: "Page rendered from code",
        body: "The public URL {{path}} is served by a React route in the application code. Only the title, description and SEO metadata are editable here - builder content is not published at this URL.",
        open: "Open public page",
      },
      editor: {
        builderLocked:
          "Pages use a shared structure for PL and EN - the language switcher changes only the text.",
        loadError:
          "Could not load this page - it may have been deleted, moved to another address, or you no longer have access to it.",
      },
      importWp: "Import from WordPress",
      preview: "Preview page in a new tab",
      step: {
        content: "Content",
        details: "Details",
      },
      topic: "Topic",
    },
    pagination: {
      first: "First",
      last: "Last",
      next: "Next",
      page: "Page",
      pageOf: "{{page}} / {{count}}",
      perPage: "Per page",
      prev: "Previous",
      range: "{{start}} - {{end}} of {{total}}",
    },
    paywall: {
      badgeEn: "Badge (EN)",
      badgePl: "Badge (PL)",
      featuresEn: "Features (EN, one per line)",
      featuresPl: "Features (PL, one per line)",
      groupFeatures: "Feature list",
      groupNaming: "Naming",
      groupPricing: "Pricing and billing",
      groupVisibility: "Visibility and accents",
      highlighted: "Highlighted",
      kpiActive: "Active",
      kpiConfigured: "Configured",
      kpiCurrencies: "Currencies",
      kpiMetering: "Metering",
      kpiPlans: "Plans",
      newPlanDesc:
        "Fill in the copy in both languages (PL/EN). The price goes in the smallest unit - grosz or cents.",
      plansListDesc:
        "Order, prices and visibility of the subscription plans. Edit a row to change its details.",
      plansListTitle: "Plan catalogue",
      tabCheckout: "Checkout",
      tabMetering: "Metering",
      tabOverrides: "Exceptions",
      tabPlans: "Plans",
      trialDays: "Trial days",
    },
    popups: {
      builtInName: "Registration popup",
      builtInTag: "built-in",
      colViews: "Views",
      colConversions: "Conversions",
      deleteDialog: {
        desc: "Popup",
        title: "Delete popup?",
      },
      newDialog: {
        desc: "Enter a working name - it will be visible only in the admin panel.",
        name: "Name",
        placeholder: "e.g. Spring promotion",
        submit: "Create and edit",
        title: "New popup",
      },
    },
    posts: {
      coverEmpty: "No featured image",
      coverLibrary: "Library",
      coverLibraryTitle: "Select featured image",
      coverUpload: "Upload file",
      editorBlocks: "Block editor (recommended)",
      editorBuilder: "Visual Builder (Elementor)",
      editorMarkdown: "Markdown (legacy)",
      editorRichtext: "Rich text (legacy)",
      import_wp: "Import from WordPress",
      migrateOk: "Converted to blocks (source: {{src}})",
      migrateToBlocks: "Convert to blocks",
      noPrograms: "No projects - add them in /admin/programs",
      noRegions: "No regions - add them in /admin/regions",
      readMinutesAuto: "auto",
      readMinutesHint: "Auto: PL {{pl}} min · EN {{en}} min. Empty field = automatic.",
    },
    preview: "Preview",
    readingTime: {
      advanced: "Advanced parameters (super admin)",
      basic: "Basic parameters",
      codeFactor: "Speed multiplier for code blocks",
      codeFactorHint: "0.5 = code read 2x slower than prose.",
      disabledNote: "Reading time is disabled on the public site.",
      enabled: "Show reading time on the public site",
      imgCount: "How many images count at the full rate (N)",
      imgHead: "Seconds per image (first N)",
      imgTail: "Seconds for each additional image",
      invalid: "Correct out-of-range values before saving.",
      min: "Minimum (min)",
      preview: "Live preview - PL and EN simultaneously",
      previewValue: "{{min}} min ({{words}} words)",
      reset: "Defaults",
      rounding: "Rounding",
      roundingCeil: "Up (1.1 → 2)",
      roundingFloor: "Down (1.9 → 1)",
      roundingRound: "Mathematical (1.5 → 2)",
      sampleEn: "EN content sample",
      sampleImages: "Number of images in content",
      samplePl: "PL content sample",
      subtitle:
        "The algorithm counts PL and EN independently from the full post content. Changes apply immediately to the public site, JSON-LD and blocks.",
      title: "Reading time",
      wpmEn: "EN speed (words/min)",
      wpmEnHint: "Typically 220-260 for English prose.",
      wpmPl: "PL speed (words/min)",
      wpmPlHint: "Typically 200-240 for Polish prose.",
    },
    remove: "Delete",
    saveError: "Could not save.",
    seo: {
      field: {
        errorMax: "Reached the hard limit of {{max}} characters - shorten the text in this field.",
        warnPixel: "Too long for Google - will be truncated in search results.",
      },
      gsc: {
        hint: "Check whether the page is in the Google index and has no errors.",
        indexing: "Indexing",
        inspect: "Inspect URL",
        inspectDone: "Inspected in Google Index",
        lastCrawl: "Last crawl",
        loading: "Loading Google properties...",
        mobile: "Mobile",
        noSites: "No verified properties on the GSC account.",
        notConfigured: "Connect Google Search Console in Settings to check indexing status.",
        openInGsc: "Open in GSC",
        propertyLabel: "Search Console property",
        richResults: "Rich results",
        verdict: {
          fail: "Problem",
          neutral: "Unknown",
          partial: "Warnings",
          pass: "OK",
        },
        widgetTitle: "Google Index preview",
      },
      linkSuggestions: {
        copied: "Link copied to clipboard",
        copy: "Copy link",
        copyFail: "Could not copy",
        empty: "No matches in this tenant.",
        error: "Could not load suggestions - the tool failed, this is not a lack of matches.",
        hint: "Select a category/tags or fill in the title to see suggestions.",
        loading: "Searching for candidates...",
        open: "Open",
        reasonCategory: "category",
        reasonContent: "content",
        reasonTag: "tag",
        retry: "Try again",
        title: "Suggested internal links",
      },
      validation: {
        blockToast: "Save paused: SEO fields exceed the hard character limit.",
        derivedTitleHint:
          "(automatic title taken from the content title - enter a shorter SEO title so Google does not cut it)",
        derivedDescriptionHint:
          "(automatic description taken from the excerpt - enter your own meta description to control it)",
        duplicateHeading: "Repeated heading{{pos}}{{snip}} - use unique section titles.",
        emptyHeading_one: "Empty heading in content{{pos}} - delete or fill it in.",
        emptyHeading_other:
          "{{count}} empty headings in content, first{{pos}} - delete or fill them in.",
        errorHeading: "Save blocked - hard limit exceeded.",
        errorLine: "{{chars}} / {{limit}} characters (hard limit)",
        extraH1:
          "The page title already renders as the H1 - remove the H1 heading from the content{{pos}}{{snip}}.",
        headingLabel: "Heading structure",
        headingsUnchecked:
          "Heading structure not checked ({{langs}}) - the content has no headings yet.",
        missingH1: "Missing H1 in the content - add a main heading.",
        multipleH1_one: "Found {{count}} H1 heading{{pos}}{{snip}}.",
        multipleH1_other:
          "Found {{count}} H1 headings - there should be only one; second{{pos}}{{snip}}.",
        ok: "All fields are within Google's limits.",
        shoutyHeading: "Heading set in ALL CAPS{{pos}}{{snip}} - use normal capitalisation.",
        skippedLevel:
          "Skipped heading level: H{{from}} → H{{to}}{{pos}}{{snip}}. Keep the hierarchy H2 → H3 → H4.",
        tooLongHeading_one:
          "Heading too long{{pos}} ({{count}} character) - shorten it to about 70{{snip}}.",
        tooLongHeading_other:
          "Heading too long{{pos}} ({{count}} characters) - shorten it to about 70{{snip}}.",
        warnHeading: "SEO warnings - worth fixing before publishing.",
        warnLine: "{{chars}} characters, {{px}}px / {{pxLimit}}px of Google's budget",
        warnToast: "Saved, but {{count}} SEO fields will be truncated in Google.",
      },
    },
    settingsNav: {
      analytics: "Analytics",
      googleSource: "Preferred Google source",
      marketing: "Pixels",
      mobileBottomBar: "Mobile bottom bar",
      siteIdentity: "Site title and description",
      socialPreview: "Link preview (OG)",
    },
    socialPreview: {
      alt: "Alternative text (alt)",
      altHint: "Read by screen readers and by some scrapers as og:image:alt.",
      defaultImage: "Default card",
      defaultImageHint:
        "Empty = the built-in brand file ({{file}}). After a change, re-scrape the link in the platform's own tool - cards stay cached for days.",
      open: "Open",
      previewAlt: "Card preview",
      previewTitle: "Card preview",
      sourcesTitle: "Where each page's image comes from",
      subtitle:
        "The image people see when your link is pasted into Messenger, WhatsApp, LinkedIn, X or Slack. Recommended: 1200x630 px, JPG/PNG, under 1 MB.",
      title: "Link preview (og:image)",
    },
    tags: {
      deleteAria: "Delete tag {{name}}",
      duplicate: "The tag “{{name}}” already exists.",
    },
    themeOptions: {
      history: {
        button: "History",
        currentVersion: "Current version",
        description:
          "Review earlier versions before overwriting. Restoring creates a new entry in the history.",
        empty: "No history yet - nothing has been saved.",
        previewSelected: "Preview of the selected version",
        previousVersion: "Selected version",
        restore: "Restore this version",
        restoring: "Restoring...",
        selectRevision: "Pick a version from the list",
        title: "Change history",
        unknownAuthor: "Unknown author",
      },
    },
    title: "Panel",
    toc: {
      colors: "Colours",
      columns: "Table of contents columns",
      enabled: "Enabled by default",
      enabledHint: "Posts can override this in their metabox.",
      general: "General",
      labels: "Labels",
      layout: "Layout",
      maxLevel: "Max. heading level",
      minHeadings: "Min. number of headings",
      minLevel: "Min. heading level",
      position: "Position (after how many paragraphs)",
      preview: "Preview",
      showInBody: "Show ToC in the content (below the listen button)",
      sticky: "Sticky on scroll",
      subtitle:
        "Global table of contents settings for posts. Each post can override these values in its metabox.",
      title: "Table of contents (ToC)",
      showInBodyHint: "Disabled by default - the ToC is only visible in the right sidebar.",
      saving: "Saving…",
      titlePl: "Title (PL)",
      titleEn: "Title (EN)",
      ordered: "Numbered",
      orderedHint: "1. 2. 3. instead of bullets",
      positionHint: "0 = at the top, -1 = hide in the content (sidebar only)",
      previewLang: "Preview language",
      previewDisabled: "Table of contents disabled globally.",
      layoutOption: {
        boxed: "Boxed card",
        inline: "Inline (no frame)",
        "sticky-sidebar": "Sticky in the sidebar",
      },
      columnsOption: {
        "col-1": { label: "1 column", hint: "Full width" },
        "col-2": { label: "2 columns", hint: "Split into 2 columns" },
        half: { label: "Half", hint: "50% of the content width" },
      },
      colorField: {
        bg: "Background (light theme)",
        bgDark: "Background (dark theme)",
        border: "Border (light theme)",
        borderDark: "Border (dark theme)",
        text: "Text (light theme)",
        textDark: "Text (dark theme)",
        accent: "Accent (link hover)",
      },
      sample: {
        main: "Main topic of the article",
        intro: "Introduction",
        factors: "Key factors",
        context: "Geopolitical context",
        outlook: "Economic outlook",
        conclusions: "Conclusions",
      },
    },
    uploading: "Uploading…",
    users: {
      delete: "Delete",
    },
  },
  adminCampaigns: {
    created: "Campaign created",
    deleted: "Campaign deleted",
  },
  adminComments: {
    guest: "guest",
  },
  blocks: {
    actions: {
      variant: "Variant",
    },
  },
  common: {
    creating: "Creating…",
    deleting: "Deleting…",
    edit: "Edit",
    reset: "Restore defaults",
  },
  themeOptions: {
    sections: {
      fontSizes: "Font sizes",
    },
  },
};

/** No-op so a route can pull this overlay into its own chunk (see lib/i18n-*). */
// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", adminExtrasPl, true, true);
  i18n.addResourceBundle("en", "translation", adminExtrasEn, true, true);
}
ensureI18n();
