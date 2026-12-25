// Słownik pulpitu admina (/admin). Osobny zasób, nie dopisek do
// `i18n-admin-analytics`: tamten należy do warsztatu BI i jedzie w chunku
// /admin/analytics, a ten musi być pod ręką na stronie startowej panelu.
import i18n from "@/lib/i18n";

const pl = {
  adminDashboard: {
    title: "Kokpit",
    subtitle: "Ruch, sprzedaż, marketing i społeczność w jednym miejscu.",

    view: {
      label: "Widok kokpitu",
      management: "Zarządzanie",
      editorial: "Redakcja",
      marketing: "Marketing",
      sales: "Sprzedaż",
      chooseSections: "Sekcje kokpitu",
      empty: "Wybierz sekcje kokpitu, aby dodać raporty do tego widoku.",
      reset: "Przywróć domyślne sekcje",
    },

    attention: {
      title: "Do zrobienia",
      empty: "Nic nie czeka na decyzję redakcji.",
      overdueTasks_one: "{{count}} zadanie CRM po terminie",
      overdueTasks_few: "{{count}} zadania CRM po terminie",
      overdueTasks_many: "{{count}} zadań CRM po terminie",
      overdueTasks_other: "{{count}} zadania CRM po terminie",
      pendingComments_one: "{{count}} komentarz czeka na decyzję",
      pendingComments_few: "{{count}} komentarze czekają na decyzję",
      pendingComments_many: "{{count}} komentarzy czeka na decyzję",
      pendingComments_other: "{{count}} komentarza czeka na decyzję",
      clubQueue_one: "{{count}} zgłoszenie w klubach",
      clubQueue_few: "{{count}} zgłoszenia w klubach",
      clubQueue_many: "{{count}} zgłoszeń w klubach",
      clubQueue_other: "{{count}} zgłoszenia w klubach",
    },

    author: {
      title: "Twoje wpisy",
      subtitle: "Co piszesz, co czeka na redakcję i co jest już opublikowane.",
      newPost: "Nowy wpis",
      recent: "Ostatnio zmieniane",
      empty: "Nie masz jeszcze żadnego wpisu. Zacznij od „Nowy wpis”.",
    },

    period: {
      label: "Okres",
      realtime: "Na żywo",
      today: "Dziś",
      week: "Ten tydzień",
      month: "Ten miesiąc",
      "prev-month": "Poprzedni miesiąc",
      quarter: "Kwartał",
      "half-year": "Półrocze",
      year: "Rok",
    },

    // OPIS OKRESU ODNIESIENIA. Nie "poprzedni okres", tylko co DOKŁADNIE stoi po
    // drugiej stronie porównania - bez tego odznaka "+12%" nie znaczy nic.
    comparison: {
      realtime: "wobec poprzedniego półgodzinnego okna",
      today: "wobec wczoraj o tej samej porze",
      week: "wobec ubiegłego tygodnia do tego samego dnia",
      month: "wobec poprzedniego miesiąca do tego samego dnia",
      "prev-month": "wobec miesiąca wcześniejszego, w całości",
      quarter: "wobec poprzedniego kwartału do tego samego dnia",
      "half-year": "wobec poprzedniego półrocza do tego samego dnia",
      year: "wobec poprzedniego roku do tego samego dnia",
    },

    delta: {
      noBaseline: "brak odniesienia",
      noBaselineHint: "Poprzedni okres był pusty, więc procent nie ma z czego powstać.",
      flat: "bez zmian",
      vsPrevious: "poprzednio: {{value}}",
    },

    state: {
      loading: "Wczytywanie...",
      error: "Nie udało się wczytać danych.",
      retry: "Spróbuj ponownie",
      sourceMissing: "Źródło jeszcze niedostępne",
      sourceMissingHint:
        "Agregaty pulpitu czekają na migrację bazy. To nie jest brak ruchu - to brak pomiaru.",
      empty: "Brak danych w tym okresie.",
    },

    // NAGŁÓWEK KOLUMNY CZASU W EKSPORCIE CSV. Każdy szereg pulpitu eksportuje
    // w pierwszej kolumnie kubełek czasu ("YYYY-MM-DD HH:MM", początek
    // przedziału). Wcześniej kolumna dziedziczyła nagłówek po sąsiedniej
    // tabeli ("Ścieżka", "Etap", "Poziom", "Zakończona"), więc arkusz
    // podpisywał daty jako adresy stron albo etapy lejka.
    export: {
      bucket: "Początek przedziału",
    },

    traffic: {
      title: "Ruch na stronie",
      subtitle: "Pomiar własny - zdarzenia z ingestu, nie próbka zewnętrzna.",
      dateRange: "Zakres danych:",
      sessions: "Sesje",
      pageViews: "Odsłony",
      visitors: "Unikalni odwiedzający",
      members: "Sesje zalogowanych",
      perSession: "Odsłon na sesję",
      chartTitle: "Ruch w czasie",
      chartSubtitle: "Sesje i odsłony w kubełkach okresu.",
      topPaths: "Najczęściej odwiedzane",
      topReferrers: "Skąd przychodzą",
      languages: "Język przeglądarki",
      colPath: "Ścieżka",
      colViews: "Odsłony",
      colSessions: "Sesje",
      colHost: "Źródło",
      colLang: "Język",
      directTraffic: "wejścia bezpośrednie",
      // Jedna podpowiedź zamiast pięciu odznak „brak odniesienia": porównania
      // nie ma, bo baza usuwa zdarzenia starsze niż horyzont retencji, a nie
      // dlatego, że poprzedni okres był pusty (TrafficPanel, `period.ts`).
      noComparisonRetention:
        "Bez porównania: okres odniesienia sięga dalej niż {{months}} miesięcy wstecz, a starsze zdarzenia są usuwane zgodnie z polityką prywatności - procent liczyłby się z niepełnej podstawy.",
    },

    geo: {
      title: "Mapa pochodzenia",
      subtitle: "Kraj z nagłówka warstwy brzegowej; kontakty - z pola kraju w CRM.",
      mapTraffic: "Ruch wg kraju",
      mapLeads: "Kontakty wg kraju",
      source: { traffic: "Ruch", leads: "Kontakty CRM" },
      sourceLabel: "Źródło danych mapy",
      regionLabel: "Zasięg mapy",
      status: {
        pending: "Wczytywanie",
        ready: "Dane dostępne",
        empty: "Brak danych",
        error: "Błąd odczytu",
        unavailable: "Źródło niedostępne",
      },
      previousData: "Poniżej są dane z ostatniego udanego odczytu.",
      region: { europe: "Europa", world: "Świat" },
      unitSessions: " sesji",
      unitLeads: " kontaktów",
      colCountry: "Kraj",
      countriesCounted: "Krajów w pomiarze",
      noGeo: "Brak danych geograficznych w tym okresie.",
      noGeoHint:
        "Kraj zapisujemy od wdrożenia pomiaru - starsze zdarzenia go nie mają, więc długie okresy bywają uboższe niż krótkie.",
      noLeadsHint: "W tym okresie żaden kontakt CRM nie ma zapisanego kraju.",
    },

    crm: {
      title: "CRM",
      subtitle: "Pozyskanie i obsługa kontaktów.",
      newLeads: "Nowe kontakty",
      won: "Wygrane",
      lost: "Przegrane",
      hot: "Gorące",
      consented: "Ze zgodą marketingową",
      leadsTotal: "Kontakty łącznie",
      companies: "Firmy",
      tasksOpen: "Zadania otwarte",
      tasksOverdue: "Zadania po terminie",
      tasksDone: "Zadania zamknięte w okresie",
      ofOpenTasks: "z {{count}} otwartych",
      funnelTitle: "Lejek - stan na teraz",
      funnelSubtitle:
        "Etap zmienia się w miejscu, więc to jest zdjęcie bieżące, a nie suma z okresu.",
      sourcesTitle: "Źródła nowych kontaktów",
      seriesTitle: "Nowe kontakty w czasie",
      colStage: "Etap",
      colLeads: "Kontakty",
      colSource: "Źródło",
      stage: {
        new: "Nowy",
        contacted: "Kontakt nawiązany",
        qualified: "Zakwalifikowany",
        proposal: "Oferta",
        won: "Wygrany",
        lost: "Przegrany",
        archived: "Archiwum",
      },
      source: {
        contact_form: "Formularz kontaktowy",
        newsletter: "Newsletter",
        comment: "Komentarz",
        webinar: "Webinar",
        import: "Import",
        other: "Inne",
      },
    },

    marketing: {
      title: "Marketing",
      subtitle: "Newsletter, pop-upy, reklamy i przychód.",
      subscribed: "Nowe zapisy",
      unsubscribed: "Wypisania",
      netGrowth: "Przyrost netto",
      subscribers: "Subskrybenci",
      pending: "Niepotwierdzone",
      sent: "Wysłane wiadomości",
      openRate: "Wskaźnik otwarć",
      clickRate: "Wskaźnik kliknięć",
      popupRate: "Konwersja pop-upów",
      adCtr: "CTR reklam",
      revenue: "Przychód",
      donations: "Darowizny",
      otherCurrencies: "+ {{count}} inne waluty",
      orders: "Opłacone zamówienia",
      leadForms: "Zgłoszenia z formularzy",
      seriesTitle: "Zapisy do newslettera w czasie",
      campaignsTitle: "Kampanie zakończone w okresie",
      colCampaign: "Kampania",
      colSent: "Wysłane",
      colOpens: "Otwarcia",
      colClicks: "Kliknięcia",
      colFinished: "Zakończona",
      fromSends: "z {{count}} wysłanych",
      fromViews: "z {{count}} wyświetleń",
      fromImpressions: "z {{count}} emisji",
    },

    audience: {
      title: "Użytkownicy platformy",
      subtitle: "Konta, członkostwa i aktywność społeczności.",
      users: "Użytkownicy",
      signups: "Nowe konta",
      members: "Aktywne członkostwa",
      subscriptions: "Aktywne subskrypcje",
      clubMembers: "Członkowie klubów",
      registrations: "Rejestracje na wydarzenia",
      comments: "Komentarze",
      pendingComments: "Komentarze do moderacji",
      seriesTitle: "Nowe konta w czasie",
      tiersTitle: "Członkostwa wg poziomu",
      rolesTitle: "Role w panelu",
      colTier: "Poziom",
      colMembers: "Osoby",
      colRole: "Rola",
      role: {
        admin: "Administrator",
        editor: "Redaktor",
        author: "Autor",
        user: "Użytkownik",
        super_admin: "Super admin",
      },
    },

    realtime: {
      title: "Teraz na stronie",
      subtitle: "Sesje widziane w ostatnich {{minutes}} minutach.",
      activeSessions: "Aktywne sesje",
      activeMembers: "W tym zalogowani",
      windowSessions: "Sesje w ostatnich {{minutes}} min",
      windowViews: "Odsłony w ostatnich {{minutes}} min",
      chartTitle: "Ruch minuta po minucie",
      chartSubtitle: "Każdy słupek to jedna minuta okna.",
      livePaths: "Oglądane teraz",
      liveCountries: "Kraje teraz",
      nobody: "Nikogo nie ma na stronie.",
      nobodyHint: "Pomiar działa - po prostu w tym oknie nie było żadnej sesji.",
      // Kafelek mówi o pomiarze, a nie o telepatii: obietnica sekundowej
      // dokładności byłaby nieuczciwa wobec 5-minutowego okna.
      precision: "Dokładność pomiaru: {{minutes}} min.",
    },

    content: {
      title: "Treść",
      subtitle: "Co wyszło i co ludzie czytali.",
      published: "Opublikowane",
      views: "Odsłony wpisów",
      readers: "Czytelnicy",
      posts: "Wpisy łącznie",
      drafts: "Szkice",
      scheduled: "Zaplanowane",
      topPosts: "Najczęściej czytane",
      colTitle: "Tytuł",
      colViews: "Odsłony",
      colReaders: "Czytelnicy",
    },

    nav: {
      openAnalytics: "Pełny panel BI",
      openCrm: "Otwórz CRM",
      openNewsletter: "Otwórz newsletter",
      openUsers: "Otwórz użytkowników",
      openPosts: "Otwórz wpisy",
    },
  },
};

const en = {
  adminDashboard: {
    title: "Dashboard",
    subtitle: "Traffic, sales, marketing and community in one place.",

    view: {
      label: "Dashboard view",
      management: "Management",
      editorial: "Editorial",
      marketing: "Marketing",
      sales: "Sales",
      chooseSections: "Dashboard sections",
      empty: "Choose dashboard sections to add reports to this view.",
      reset: "Restore default sections",
    },

    attention: {
      title: "To do",
      empty: "Nothing is waiting for the editors.",
      overdueTasks_one: "{{count}} overdue CRM task",
      overdueTasks_other: "{{count}} overdue CRM tasks",
      pendingComments_one: "{{count}} comment awaiting a decision",
      pendingComments_other: "{{count}} comments awaiting a decision",
      clubQueue_one: "{{count}} request in clubs",
      clubQueue_other: "{{count}} requests in clubs",
    },

    author: {
      title: "Your posts",
      subtitle: "What you are writing, what awaits the editors and what is already live.",
      newPost: "New post",
      recent: "Recently edited",
      empty: "You have no posts yet. Start with “New post”.",
    },

    period: {
      label: "Period",
      realtime: "Live",
      today: "Today",
      week: "This week",
      month: "This month",
      "prev-month": "Previous month",
      quarter: "Quarter",
      "half-year": "Half-year",
      year: "Year",
    },

    comparison: {
      realtime: "vs the previous half-hour window",
      today: "vs yesterday at the same time",
      week: "vs last week up to the same day",
      month: "vs last month up to the same day",
      "prev-month": "vs the month before, in full",
      quarter: "vs last quarter up to the same day",
      "half-year": "vs the previous half-year up to the same day",
      year: "vs last year up to the same day",
    },

    delta: {
      noBaseline: "no baseline",
      noBaselineHint: "The previous period was empty, so there is no base for a percentage.",
      flat: "no change",
      vsPrevious: "previously: {{value}}",
    },

    state: {
      loading: "Loading...",
      error: "Could not load the data.",
      retry: "Try again",
      sourceMissing: "Source not available yet",
      sourceMissingHint:
        "Dashboard aggregates are waiting for the database migration. This is missing measurement, not missing traffic.",
      empty: "No data in this period.",
    },

    export: {
      bucket: "Interval start",
    },

    traffic: {
      title: "Site traffic",
      subtitle: "First-party measurement - ingest events, not an external sample.",
      dateRange: "Data range:",
      sessions: "Sessions",
      pageViews: "Page views",
      visitors: "Unique visitors",
      members: "Signed-in sessions",
      perSession: "Views per session",
      chartTitle: "Traffic over time",
      chartSubtitle: "Sessions and page views bucketed by period.",
      topPaths: "Most visited",
      topReferrers: "Where they come from",
      languages: "Browser language",
      colPath: "Path",
      colViews: "Views",
      colSessions: "Sessions",
      colHost: "Source",
      colLang: "Language",
      directTraffic: "direct visits",
      noComparisonRetention:
        "No comparison: the reference period reaches more than {{months}} months back, and older events are deleted under the privacy policy - a percentage would rest on an incomplete base.",
    },

    geo: {
      title: "Origin map",
      subtitle: "Country from the edge header; contacts from the CRM country field.",
      mapTraffic: "Traffic by country",
      mapLeads: "Contacts by country",
      source: { traffic: "Traffic", leads: "CRM contacts" },
      sourceLabel: "Map data source",
      regionLabel: "Map region",
      status: {
        pending: "Loading",
        ready: "Data available",
        empty: "No data",
        error: "Read failed",
        unavailable: "Source unavailable",
      },
      previousData: "The map shows data from the last successful request.",
      region: { europe: "Europe", world: "World" },
      unitSessions: " sessions",
      unitLeads: " contacts",
      colCountry: "Country",
      countriesCounted: "Countries measured",
      noGeo: "No geographic data in this period.",
      noGeoHint:
        "Country is recorded from the day measurement shipped - older events lack it, so long periods can look thinner than short ones.",
      noLeadsHint: "No CRM contacts in this period have a recorded country.",
    },

    crm: {
      title: "CRM",
      subtitle: "Contact acquisition and handling.",
      newLeads: "New contacts",
      won: "Won",
      lost: "Lost",
      hot: "Hot",
      consented: "With marketing consent",
      leadsTotal: "Contacts in total",
      companies: "Companies",
      tasksOpen: "Open tasks",
      tasksOverdue: "Overdue tasks",
      tasksDone: "Tasks closed in period",
      ofOpenTasks: "of {{count}} open",
      funnelTitle: "Funnel - current state",
      funnelSubtitle: "Stage changes in place, so this is a snapshot, not a period total.",
      sourcesTitle: "New contact sources",
      seriesTitle: "New contacts over time",
      colStage: "Stage",
      colLeads: "Contacts",
      colSource: "Source",
      stage: {
        new: "New",
        contacted: "Contacted",
        qualified: "Qualified",
        proposal: "Proposal",
        won: "Won",
        lost: "Lost",
        archived: "Archived",
      },
      source: {
        contact_form: "Contact form",
        newsletter: "Newsletter",
        comment: "Comment",
        webinar: "Webinar",
        import: "Import",
        other: "Other",
      },
    },

    marketing: {
      title: "Marketing",
      subtitle: "Newsletter, popups, ads and revenue.",
      subscribed: "New sign-ups",
      unsubscribed: "Unsubscribes",
      netGrowth: "Net growth",
      subscribers: "Subscribers",
      pending: "Unconfirmed",
      sent: "Messages sent",
      openRate: "Open rate",
      clickRate: "Click rate",
      popupRate: "Popup conversion",
      adCtr: "Ad CTR",
      revenue: "Revenue",
      donations: "Donations",
      otherCurrencies: "+ {{count}} more currencies",
      orders: "Paid orders",
      leadForms: "Form submissions",
      seriesTitle: "Newsletter sign-ups over time",
      campaignsTitle: "Campaigns finished in period",
      colCampaign: "Campaign",
      colSent: "Sent",
      colOpens: "Opens",
      colClicks: "Clicks",
      colFinished: "Finished",
      fromSends: "of {{count}} sent",
      fromViews: "of {{count}} views",
      fromImpressions: "of {{count}} impressions",
    },

    audience: {
      title: "Platform users",
      subtitle: "Accounts, memberships and community activity.",
      users: "Users",
      signups: "New accounts",
      members: "Active memberships",
      subscriptions: "Active subscriptions",
      clubMembers: "Club members",
      registrations: "Event registrations",
      comments: "Comments",
      pendingComments: "Comments to moderate",
      seriesTitle: "New accounts over time",
      tiersTitle: "Memberships by tier",
      rolesTitle: "Panel roles",
      colTier: "Tier",
      colMembers: "People",
      colRole: "Role",
      role: {
        admin: "Administrator",
        editor: "Editor",
        author: "Author",
        user: "User",
        super_admin: "Super admin",
      },
    },

    realtime: {
      title: "On the site now",
      subtitle: "Sessions seen in the last {{minutes}} minutes.",
      activeSessions: "Active sessions",
      activeMembers: "Signed in among them",
      windowSessions: "Sessions in the last {{minutes}} min",
      windowViews: "Views in the last {{minutes}} min",
      chartTitle: "Traffic minute by minute",
      chartSubtitle: "Each bar is one minute of the window.",
      livePaths: "Being read now",
      liveCountries: "Countries now",
      nobody: "Nobody is on the site.",
      nobodyHint: "Measurement works - there simply was no session in this window.",
      precision: "Measurement resolution: {{minutes}} min.",
    },

    content: {
      title: "Content",
      subtitle: "What shipped and what people read.",
      published: "Published",
      views: "Post views",
      readers: "Readers",
      posts: "Posts in total",
      drafts: "Drafts",
      scheduled: "Scheduled",
      topPosts: "Most read",
      colTitle: "Title",
      colViews: "Views",
      colReaders: "Readers",
    },

    nav: {
      openAnalytics: "Full BI panel",
      openCrm: "Open CRM",
      openNewsletter: "Open newsletter",
      openUsers: "Open users",
      openPosts: "Open posts",
    },
  },
};

/** A live binding lets the route splitter keep registration with its view. */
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
