// Rejestr elementów danych zbieranych przez platformę + automatyczny skaner
// środowiska przeglądarki.
//
// Jedno źródło prawdy dla:
//  - tabel podmiotów w cookie banerze (ConsentBanner),
//  - panelu „Wykryte elementy" w adminie (/admin/settings/cookie-banner).
//
// System nie polega wyłącznie na ręcznej liście: `detectCollectedElements()`
// czyta realne cookies, localStorage i sessionStorage, dopasowuje je do wzorców
// z rejestru, a wszystko, czego w rejestrze nie ma, opisuje heurystycznie
// (kategoria + opis PL/EN) i oznacza jako `auto`. Dzięki temu nowy tracker albo
// nowy klucz storage nigdy nie zniknie z deklaracji prywatności.

import type { ConsentCategory } from "@/lib/ads/consent";
import type { ConsentVendorId } from "@/lib/consent/vendorVersions";

export type StorageKind = "cookie" | "localStorage" | "sessionStorage" | "server";

export interface DataElement {
  /** Nazwa pokazywana użytkownikowi (wzorzec albo realny klucz). */
  name: string;
  category: ConsentCategory;
  kind: StorageKind;
  party_pl: string;
  party_en: string;
  purpose_pl: string;
  purpose_en: string;
  ttl_pl: string;
  ttl_en: string;
  /** true = wpis wygenerowany automatycznie przez skaner, nie z rejestru. */
  auto?: boolean;
  /** Realne klucze wykryte w przeglądarce dla tego wzorca. */
  detected?: string[];
}

interface RegistryEntry extends DataElement {
  /** Wzorce kluczy (glob z `*`) przypisane do tego wpisu. */
  match: string[];
  /**
   * Dostawca z listy wersjonowanych zgód (`vendorVersions.ts`), którego skrypt
   * zapisuje te pliki. Kategoria wpisu musi być kategorią dostawcy - pilnuje
   * tego test `vendorVersions.test.ts`.
   */
  vendor?: ConsentVendorId;
}

const PLATFORM_PL = "Platforma (1st party)";
const PLATFORM_EN = "Platform (1st party)";

export const DATA_ELEMENT_REGISTRY: readonly RegistryEntry[] = [
  {
    name: "sb-access-token / sb-refresh-token",
    category: "necessary",
    kind: "cookie",
    match: ["sb-*-auth-token*", "sb-access-token", "sb-refresh-token"],
    party_pl: "Backend platformy",
    party_en: "Platform backend",
    purpose_pl: "Token sesji uwierzytelniającej użytkownika",
    purpose_en: "User authentication session token",
    ttl_pl: "1 h / 7 dni",
    ttl_en: "1 h / 7 days",
  },
  {
    name: "PKCE code verifier",
    category: "necessary",
    kind: "localStorage",
    match: ["*code-verifier*", "*pkce*"],
    party_pl: "Backend Auth",
    party_en: "Backend Auth",
    purpose_pl: "Zabezpieczenie przepływu autoryzacji OAuth (PKCE)",
    purpose_en: "Securing the OAuth authorization flow (PKCE)",
    ttl_pl: "Sesja",
    ttl_en: "Session",
  },
  {
    name: "consent:v2",
    category: "necessary",
    kind: "localStorage",
    // `nes_cookie_consent` - lustro decyzji w cookie (`consent.ts`), nośnik
    // długoterminowy, gdy localStorage zostanie wyczyszczony.
    match: ["consent*", "cookie_consent*", "nes_cookie_consent", "gpc*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl: "Zapis decyzji o zgodzie na pliki cookie (dowód zgody RODO)",
    purpose_en: "Storage of the cookie consent decision (GDPR proof of consent)",
    ttl_pl: "365 dni",
    ttl_en: "365 days",
  },
  {
    name: "nes_lang",
    category: "necessary",
    kind: "cookie",
    // `*lang*` obejmuje też poprzednią nazwę (`lovable_lang`), którą czytamy
    // jeszcze jako zapas - patrz LEGACY_LANG_COOKIES w lib/i18n/langCookie.ts.
    match: ["*lang*", "i18n*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl: "Preferencja języka interfejsu (PL/EN)",
    purpose_en: "UI language preference (PL/EN)",
    ttl_pl: "365 dni",
    ttl_en: "365 days",
  },
  {
    // Sygnał Global Privacy Control przekazany serwerowi (`gpcMiddleware`,
    // `src/lib/consent/gpc.server.ts`), żeby już pierwszy render respektował
    // odmowę - bez niego strona przez chwilę traktowałaby sygnał jak brak.
    name: "nes_gpc",
    category: "necessary",
    kind: "cookie",
    match: ["nes_gpc"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Przekazanie serwerowi sygnału Global Privacy Control, aby od pierwszego wyświetlenia strony respektować odmowę zgody",
    purpose_en:
      "Passing the Global Privacy Control signal to the server so the refusal is honoured from the first page view",
    ttl_pl: "365 dni (usuwane, gdy sygnał znika)",
    ttl_en: "365 days (removed when the signal disappears)",
  },
  {
    // Licznik bezpłatnych artykułów gościa: podpisany HMAC identyfikator w cookie
    // HttpOnly (`src/lib/access/visitorToken.ts`). Ograniczenie bezpłatnego
    // dostępu do próbki treści jest zwolnione ze zgody (CNIL, wytyczne z
    // 17.09.2020, pkt 50; art. 399 ust. 3 PKE) - bez niego nie da się
    // świadczyć dostępu na zasadach, które czytelnik akceptuje, otwierając tekst.
    name: "nes_mvid",
    category: "necessary",
    kind: "cookie",
    match: ["nes_mvid"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Limit bezpłatnych artykułów dla gościa (losowy, podpisany identyfikator bez danych osobowych; niedostępny dla skryptów)",
    purpose_en:
      "Free-article limit for guests (a random signed identifier without personal data; not readable by scripts)",
    ttl_pl: "365 dni",
    ttl_en: "365 days",
  },
  {
    // Pseudonim odbiorcy linku „Udostępnij pełny artykuł" (`src/lib/access/
    // visitor.ts`): powstaje dopiero przy otwarciu linku podarunkowego
    // (`useGiftRedemption`) i pilnuje, żeby odświeżenie nie zużyło kolejnego
    // miejsca z limitu linku.
    name: "nes:metering:visitor",
    category: "necessary",
    kind: "localStorage",
    match: ["nes:metering:visitor"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Rozpoznanie odbiorcy linku podarunkowego do artykułu, aby ponowne otwarcie nie zużywało limitu linku",
    purpose_en:
      "Recognising the recipient of a gifted article link so reopening it does not use up the link's limit",
    ttl_pl: "Do wyczyszczenia danych przeglądarki",
    ttl_en: "Until browser data is cleared",
  },
  {
    // Ustawienia wybrane KLIKNIĘCIEM są zwolnione ze zgody: art. 399 ust. 3
    // PKE (art. 5 ust. 3 dyrektywy ePrivacy), Grupa Robocza Art. 29, opinia
    // 04/2012, pkt 3.6 (pliki dostosowania interfejsu). Zapis bez działania
    // użytkownika z tego wyjątku nie korzysta - takie klucze są niżej, w
    // kategorii funkcjonalnej, i są bramkowane zgodą.
    name: "theme",
    category: "necessary",
    kind: "localStorage",
    match: ["theme*", "*color-mode*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Motyw (jasny/ciemny/systemowy) - zapisywany dopiero, gdy wybierzesz go przełącznikiem",
    purpose_en: "Theme (light/dark/system) - stored only once you pick it with the switch",
    ttl_pl: "Do zmiany ustawienia lub wyczyszczenia danych przeglądarki",
    ttl_en: "Until you change it or clear browser data",
  },
  {
    name: "layout:*",
    category: "necessary",
    kind: "localStorage",
    match: ["layout*", "sidebar*", "profile:sidebar", "nes.club.hub.layout*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl: "Układ widoku wybrany przez Ciebie (zwinięty panel profilu, układ listy klubów)",
    purpose_en: "View layout you chose (collapsed profile panel, club list layout)",
    ttl_pl: "Do zmiany ustawienia lub wyczyszczenia danych przeglądarki",
    ttl_en: "Until you change it or clear browser data",
  },
  {
    name: "Wybory czytelnika",
    category: "necessary",
    kind: "localStorage",
    match: [
      "nes:saved-articles",
      "lovable:saved-articles",
      "audio-rate",
      "post-rating:*",
      "nes.interests.anon.*",
      "cms_onboarding:*",
      "alert-bar-dismissed*",
    ],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Zapisane przez Ciebie artykuły (przed zalogowaniem), tempo odtwarzania, ocena artykułu, wybrane tematy, zamknięte przewodniki i komunikaty - zapisywane wyłącznie po Twoim kliknięciu",
    purpose_en:
      "Articles you saved (before signing in), playback speed, article rating, chosen topics, dismissed guides and notices - stored only after you click",
    ttl_pl: "Do zmiany ustawienia lub wyczyszczenia danych przeglądarki",
    ttl_en: "Until you change it or clear browser data",
  },
  {
    // Zamknięcie popupu PRZEZ ODWIEDZAJĄCEGO (X, tło, Escape, a w popupie
    // rejestracji także udany zapis): `markNewsletterPopupDismissed`
    // (`src/lib/newsletter/popupFrequency.ts`) i `markPopupDismissed`
    // (`src/lib/builder/popups.ts`). Zapis wyboru użytkownika - art. 399
    // ust. 3 PKE. Zakończenie automatyczne ma własne klucze i wpis
    // marketingowy niżej.
    name: "Zamknięte popupy",
    category: "necessary",
    kind: "localStorage",
    match: ["nl_popup_last", "cms_popup_last:*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Zapamiętanie, że zamknąłeś popup rejestracji albo popup promocyjny (lub zapisałeś się w nim), żeby nie wracał przed upływem ustawionego okresu",
    purpose_en:
      "Remembering that you closed the sign-up popup or a promotional popup (or signed up in it) so it does not return before the set period",
    ttl_pl: "Bez daty wygaśnięcia, liczony okres ustawiony dla popupu",
    ttl_en: "No expiry date, the period set for the popup applies",
  },
  {
    // Zamknięcie paska reklamy (`FooterSlideup.tsx`, `dismiss` pod przyciskiem
    // X) i planszy reklamowej wydarzenia (`EventHomeAd.tsx`, `onClose`) -
    // powstaje WYŁĄCZNIE po kliknięciu, więc to zapis wyboru użytkownika
    // (art. 399 ust. 3 PKE), a nie pomiar reklam. Wpis stoi PRZED `ad_event`,
    // którego wzorzec `ad_*` łapał dotąd ten klucz jako marketingowy.
    name: "Zamknięte reklamy",
    category: "necessary",
    kind: "sessionStorage",
    match: ["ad_slideup_dismissed:*", "nes-ad-closed-*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Zapamiętanie, że zamknąłeś pasek albo planszę reklamy, żeby nie wracały w tej wizycie",
    purpose_en:
      "Remembering that you closed an ad bar or ad panel so it does not return during this visit",
    ttl_pl: "Sesja przeglądarki",
    ttl_en: "Browser session",
  },
  {
    name: "Szkice i koszyk",
    category: "necessary",
    kind: "localStorage",
    match: [
      "nes:cart:*",
      "nes.chat.drafts.*",
      "nes.chat.unsent.*",
      "nes.club.threadDraft.*",
      "nes.personality.draft.*",
    ],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Zawartość koszyka oraz szkice wiadomości, wątków i odpowiedzi, które wpisujesz - żeby nie przepadły przy odświeżeniu strony",
    purpose_en:
      "Cart contents and drafts of messages, threads and answers you type - so they survive a page reload",
    ttl_pl: "Do złożenia zamówienia, wysłania treści lub wyczyszczenia danych przeglądarki",
    ttl_en: "Until you order, send the content or clear browser data",
  },
  {
    // Panel redakcji i administracji (wyłącznie konta personelu): ustawienia
    // wybrane w panelu i podgląd konta użytkownika uruchamiany przyciskiem.
    name: "Panel redakcji",
    category: "necessary",
    kind: "localStorage",
    match: [
      "admin:*",
      "nes.admin.*",
      "nes:impersonation",
      "lovable:impersonation",
      "nes.globalColors.*",
      "lovable.globalColors.*",
    ],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Ustawienia i narzędzia panelu redakcji wybrane przez osoby z zespołu (tylko konta personelu)",
    purpose_en: "Editorial panel settings and tools chosen by team members (staff accounts only)",
    ttl_pl: "Do zmiany ustawienia lub wyczyszczenia danych przeglądarki",
    ttl_en: "Until you change it or clear browser data",
  },
  {
    // Zapis bez działania użytkownika = poza wyjątkiem z art. 399 ust. 3 PKE.
    // Bramkowane zgodą funkcjonalną w modułach właścicieli
    // (`recentSearches.ts`, `positionMemory.ts`, `PodcastPlayer.tsx`), a po
    // wycofaniu zgody sprzątane w `consentScopedStorage.ts`.
    name: "Historia wyszukiwania i pozycja odtwarzania",
    category: "functional",
    kind: "localStorage",
    match: ["recent-searches*", "audio-pos:*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Ostatnie wyszukiwania (do 6 zapytań) i miejsce, w którym przerwałeś słuchanie nagrania - zapisywane automatycznie, wyłącznie za zgodą funkcjonalną",
    purpose_en:
      "Recent searches (up to 6 queries) and where you stopped listening to a recording - stored automatically, only with functional consent",
    ttl_pl: "Do wycofania zgody lub wyczyszczenia danych przeglądarki",
    ttl_en: "Until you withdraw consent or clear browser data",
  },
  {
    name: "web-vitals",
    category: "analytics",
    kind: "sessionStorage",
    match: ["web-vitals*", "vitals*", "perf:*", "nes:vitals:*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl: "Pomiar wydajności strony (LCP, CLS, INP)",
    purpose_en: "Page performance metrics (LCP, CLS, INP)",
    ttl_pl: "Sesja",
    ttl_en: "Session",
  },
  {
    // Silnik pomiaru własnego (`src/lib/analytics/track.ts`): oba klucze
    // powstają dopiero przy zgodzie analitycznej (`hasAnalyticsConsent`).
    // Dawny wzorzec `analytics*` niżej nie łapał prefiksu `nes.`.
    name: "nes.analytics.session / nes.analytics.anon",
    category: "analytics",
    kind: "localStorage",
    match: ["nes.analytics.*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Pomiar własny: identyfikator sesji (sessionStorage) i losowy identyfikator przeglądarki (localStorage) do liczenia odwiedzin i zdarzeń",
    purpose_en:
      "First-party measurement: a session identifier (sessionStorage) and a random browser identifier (localStorage) for counting visits and events",
    ttl_pl:
      "Sesja: 30 min bezczynności; identyfikator przeglądarki: do wycofania zgody analitycznej (wtedy oba klucze są kasowane) lub wyczyszczenia danych",
    ttl_en:
      "Session: 30 min of inactivity; browser identifier: until analytics consent is withdrawn (both keys are then deleted) or data cleared",
  },
  {
    // Testy A/B sekcji (`src/lib/builder/experiments.ts`): identyfikator
    // wyłącznie za zgodą analityczną; wycofanie zgody kasuje go od razu.
    name: "cms_visitor_id",
    category: "analytics",
    kind: "localStorage",
    match: ["cms_visitor_id", "cms_ab_*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Testy A/B sekcji stron: losowy identyfikator przypisujący wariant oraz znaczniki jednokrotnego liczenia wyświetlenia i kliknięcia (sessionStorage)",
    purpose_en:
      "A/B tests of page sections: a random identifier assigning the variant and markers counting a view and a click once (sessionStorage)",
    ttl_pl: "Do wycofania zgody lub wyczyszczenia danych (znaczniki: sesja)",
    ttl_en: "Until consent is withdrawn or data cleared (markers: session)",
  },
  {
    // Licznik odsłon artykułów (`src/lib/views/viewerHash.ts`): token wydawany
    // wyłącznie za zgodą analityczną i rotowany co 30 dni.
    name: "viewer_hash:v2",
    category: "analytics",
    kind: "localStorage",
    match: ["viewer_hash*", "__viewer_hash"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Liczenie unikalnych odsłon artykułów bez powtórzeń (losowy token bez danych osobowych)",
    purpose_en:
      "Counting unique article views without duplicates (a random token without personal data)",
    ttl_pl: "30 dni (potem nowy token)",
    ttl_en: "30 days (then a new token)",
  },
  {
    // Telemetria lejka popupu rejestracji (`src/lib/newsletter/popupTelemetry.ts`):
    // identyfikator i wysyłka zdarzeń wyłącznie za zgodą analityczną.
    name: "nes:nl-popup-session",
    category: "analytics",
    kind: "sessionStorage",
    match: ["nes:nl-popup-session"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Łączenie wyświetlenia, wysłania i wyniku formularza w popupie rejestracji w obrębie jednej wizyty (statystyka lejka, bez danych osobowych)",
    purpose_en:
      "Linking the view, submission and result of the sign-up popup form within one visit (funnel statistics, no personal data)",
    ttl_pl: "Sesja przeglądarki",
    ttl_en: "Browser session",
  },
  {
    name: "session_id",
    category: "analytics",
    kind: "sessionStorage",
    match: ["session_id", "session:*", "analytics*", "telemetry*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl: "Zliczanie unikalnych sesji (dane zagregowane)",
    purpose_en: "Aggregated unique-session counting",
    ttl_pl: "30 min",
    ttl_en: "30 min",
  },
  {
    // Limit wyświetleń popupu newslettera (`nl_popup_last` w localStorage,
    // `NewsletterPopup.tsx`). Pomiar otwarć i kliknięć WIADOMOŚCI E-MAIL nie
    // jest elementem przeglądarki serwisu ani zgodą z banera: od I9d-Y2b
    // (decyzja właściciela 2026-10-23, wariant (b)) to osobna zgoda e-mail
    // z własnym polem w formularzach zapisu, potwierdzana przez właściciela
    // skrzynki i opisana w polityce komunikacji (`/komunikacja-i-marketing#pomiar`).
    // Dawny wpis „nl_click / nl_open" (pomiar newslettera jako ciasteczko
    // marketingowe) sugerował, że baner tę zgodę daje albo odbiera.
    // Zakończenie popupu BEZ działania odwiedzającego (zmiana trasy przy
    // otwartym popupie): `src/lib/newsletter/popupFrequency.ts` i
    // `src/lib/builder/popups.ts` zapisują je na urządzeniu wyłącznie przy
    // zgodzie marketingowej, bez niej trzymają w pamięci karty; wycofanie
    // zgody kasuje klucze. Zamknięcie kliknięciem to osobny wpis niezbędny
    // („Zamknięte popupy"), stojący wyżej - `nl_popup_last` nie trafia tutaj.
    name: "nl_popup_shown / cms_popup_shown:*",
    category: "marketing",
    kind: "localStorage",
    match: ["nl_popup_shown", "cms_popup_shown:*", "nl_*", "newsletter*", "popup:*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Limit ponownego pokazania popupu rejestracji i popupów promocyjnych po ich automatycznym zakończeniu (przejście na inną stronę przy otwartym popupie) - chwila zakończenia, bez identyfikatora; tylko przy zgodzie marketingowej",
    purpose_en:
      "Cap on showing the sign-up popup and promotional popups again after they ended automatically (moving to another page while open) - the time it ended, no identifier; only with marketing consent",
    ttl_pl:
      "Bez daty wygaśnięcia, liczony okres ustawiony dla popupu; usuwany po wycofaniu zgody marketingowej",
    ttl_en:
      "No expiry date, the period set for the popup applies; removed when marketing consent is withdrawn",
  },
  {
    // Budżet przerw nakładek marketingowych (`src/lib/overlayCoordinator.ts`):
    // zapisywany sam przy przydziale nakładki, więc na urządzeniu wyłącznie za
    // zgodą marketingową; bez niej limit działa tylko w pamięci karty.
    name: "overlay:budget:v1",
    category: "marketing",
    kind: "localStorage",
    match: ["overlay:budget*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Limit naszych nakładek promocyjnych: najwyżej 3 dziennie i co najmniej 20 minut odstępu (licznik dnia, bez identyfikatora)",
    purpose_en:
      "Cap on our promotional overlays: at most 3 a day and at least 20 minutes apart (a daily counter, no identifier)",
    ttl_pl: "Licznik bieżącego dnia; usuwany po wycofaniu zgody marketingowej",
    ttl_en: "Counter for the current day; removed when marketing consent is withdrawn",
  },
  {
    name: "nes.attribution.v1",
    category: "marketing",
    kind: "localStorage",
    match: ["nes.attribution.*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Atrybucja kampanii wydarzeń (UTM, identyfikator kliknięcia Google Ads - wyłącznie przy zgodzie marketingowej; przy samej zgodzie analitycznej bez identyfikatora kliknięcia)",
    purpose_en:
      "Event campaign attribution (UTM, Google Ads click ID - only with marketing consent; with analytics consent alone, without the click ID)",
    ttl_pl: "90 dni",
    ttl_en: "90 days",
  },
  {
    name: "nes.event-funnel.sent",
    category: "analytics",
    kind: "sessionStorage",
    match: ["nes.event-funnel.*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl: "Liczenie kroku lejka wydarzenia raz na sesję (wizyta, zapis, płatność)",
    purpose_en: "Counting each event funnel step once per session (visit, registration, checkout)",
    ttl_pl: "Sesja",
    ttl_en: "Session",
  },
  {
    name: "ad_event",
    category: "marketing",
    kind: "server",
    match: ["ad_*", "ads:*", "utm*", "campaign*"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl: "Pomiar odsłon i kliknięć reklam własnych, atrybucja kampanii",
    purpose_en: "Own-ad impression/click measurement, campaign attribution",
    ttl_pl: "180 dni",
    ttl_en: "180 days",
  },
  {
    // Pomiar ekspozycji sponsorów na stronach wydarzeń (raport dla sponsora):
    // identyfikator sesji powstaje dopiero po zgodzie marketingowej, a do bazy
    // trafia wyłącznie jego skrót z dniem (bez IP, UA i konta).
    name: "sponsor_event",
    category: "marketing",
    kind: "sessionStorage",
    match: ["nes-sponsor-session"],
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      "Pomiar wyświetleń i kliknięć logotypów, materiałów i reklam sponsorów wydarzeń (raport dla sponsora)",
    purpose_en:
      "Measurement of event sponsor logo, material and ad impressions and clicks (sponsor report)",
    ttl_pl: "Sesja przeglądarki",
    ttl_en: "Browser session",
  },
  // ── DOSTAWCY ZEWNĘTRZNI (deklaracja STAŁA) ─────────────────────────────
  // Ich skrypty startują dopiero po zgodzie, więc skaner przed decyzją ich
  // cookies nie widzi - a informacja z art. 13 RODO należy się W CHWILI
  // decyzji. Wpisy poniżej pokazują podmiot, cel i okres zawsze, a skaner
  // dopina do nich realnie wykryte klucze. Okresy - wg dokumentacji dostawców.
  {
    name: "Google Analytics 4 (_ga, _ga_*)",
    vendor: "ga4",
    category: "analytics",
    kind: "cookie",
    match: ["_ga", "_ga_*", "_gid"],
    party_pl: "Google Ireland Ltd.",
    party_en: "Google Ireland Ltd.",
    purpose_pl: "Statystyki odwiedzin: odsłony, źródła ruchu, czas wizyty i zdarzenia w serwisie",
    purpose_en: "Visit statistics: page views, traffic sources, visit duration and on-site events",
    ttl_pl: "Do 2 lat (_gid: 24 h)",
    ttl_en: "Up to 2 years (_gid: 24 h)",
  },
  {
    name: "Microsoft Clarity (_clck, _clsk)",
    vendor: "clarity",
    category: "analytics",
    kind: "cookie",
    match: ["_clck", "_clsk", "CLID", "ANONCHK"],
    party_pl: "Microsoft Ireland Operations Ltd.",
    party_en: "Microsoft Ireland Operations Ltd.",
    purpose_pl:
      "Mapy kliknięć i przewijania oraz nagrania sesji z maskowaniem wpisywanych treści - do poprawy czytelności i nawigacji",
    purpose_en:
      "Click and scroll heatmaps and session recordings with typed input masked - to improve readability and navigation",
    ttl_pl: "Do 1 roku (_clsk: 1 dzień)",
    ttl_en: "Up to 1 year (_clsk: 1 day)",
  },
  {
    name: "Meta Pixel (_fbp, _fbc)",
    vendor: "meta",
    category: "marketing",
    kind: "cookie",
    match: ["_fbp", "_fbc"],
    party_pl: "Meta Platforms Ireland Ltd. (współadministrator)",
    party_en: "Meta Platforms Ireland Ltd. (joint controller)",
    purpose_pl:
      "Pomiar skuteczności reklam na Facebooku i Instagramie (odsłony, wyświetlenia treści, zapisy, zakupy) i docieranie z reklamą do odwiedzających",
    purpose_en:
      "Measuring Facebook and Instagram ad performance (page views, content views, sign-ups, purchases) and reaching visitors with ads",
    ttl_pl: "90 dni",
    ttl_en: "90 days",
  },
  {
    name: "Google Ads (_gcl_au, _gcl_aw)",
    vendor: "google_ads",
    category: "marketing",
    kind: "cookie",
    match: ["_gcl_*"],
    party_pl: "Google Ireland Ltd.",
    party_en: "Google Ireland Ltd.",
    purpose_pl:
      "Pomiar konwersji z reklam Google (formularze, zapisy, zakupy z kwotą) i listy odbiorców do remarketingu",
    purpose_en:
      "Google ad conversion measurement (forms, sign-ups, purchases with value) and remarketing audience lists",
    ttl_pl: "90 dni",
    ttl_en: "90 days",
  },
  {
    name: "LinkedIn Insight (li_fat_id, li_sugr, bcookie, lidc)",
    vendor: "linkedin",
    category: "marketing",
    kind: "cookie",
    match: ["li_fat_id", "li_sugr", "bcookie", "lidc", "UserMatchHistory", "ln_or"],
    party_pl: "LinkedIn Ireland Unlimited Company (współadministrator)",
    party_en: "LinkedIn Ireland Unlimited Company (joint controller)",
    purpose_pl:
      "Pomiar konwersji z kampanii LinkedIn (odsłony, zapisy, zakupy) i zbiorcze statystyki odbiorców B2B",
    purpose_en:
      "LinkedIn campaign conversion measurement (page views, sign-ups, purchases) and aggregate B2B audience statistics",
    ttl_pl: "Do 1 roku (lidc: 24 h)",
    ttl_en: "Up to 1 year (lidc: 24 h)",
  },
  {
    name: "Piksel X Ads (_twpid, _twclid, muc_ads, personalization_id)",
    vendor: "x",
    category: "marketing",
    kind: "cookie",
    match: [
      "_twpid",
      "_twclid",
      "_twsid",
      "muc_ads",
      "personalization_id",
      "guest_id",
      "guest_id_ads",
      "guest_id_marketing",
    ],
    party_pl: "X Internet Unlimited Company (samodzielny administrator)",
    party_en: "X Internet Unlimited Company (independent controller)",
    purpose_pl:
      "Pomiar skuteczności reklam w serwisie X (odsłony, kliknięcia reklam) i docieranie z reklamą do odwiedzających",
    purpose_en:
      "Measuring how ads on X perform (page views, ad clicks) and reaching visitors with ads",
    ttl_pl: "Do 2 lat (_twclid: 30 dni)",
    ttl_en: "Up to 2 years (_twclid: 30 days)",
  },
  {
    // Piksel ładuje `ConsentScriptInjector` wyłącznie po zgodzie marketingowej
    // i tylko wtedy, gdy w ustawieniach jest `tiktok_pixel_id`. Nazwy i okres
    // wg TikTok for Business („About using cookies with TikTok Pixel");
    // podmiot EOG wg decyzji irlandzkiego DPC (TikTok Technology Limited).
    name: "Piksel TikTok (_ttp, ttclid, ttcsid_*)",
    vendor: "tiktok",
    category: "marketing",
    kind: "cookie",
    match: ["_ttp", "ttclid", "ttcsid*"],
    party_pl: "TikTok Technology Limited (Irlandia)",
    party_en: "TikTok Technology Limited (Ireland)",
    purpose_pl:
      "Pomiar skuteczności reklam w serwisie TikTok i docieranie z reklamą do odwiedzających (działa tylko, gdy piksel jest skonfigurowany, i tylko przy zgodzie marketingowej wyrażonej od 24.11.2026 - wcześniejsza zgoda go nie obejmuje)",
    purpose_en:
      "Measuring how ads on TikTok perform and reaching visitors with ads (active only when the pixel is configured, and only with marketing consent given on or after 24 Nov 2026 - earlier consent does not cover it)",
    ttl_pl: "13 miesięcy od ostatniego użycia",
    ttl_en: "13 months from last use",
  },
  {
    // Stripe.js na stronach kasy i przy osadzonym formularzu płatności.
    // Stripe deklaruje te pliki jako niezbędne (zapobieganie oszustwom);
    // dokładnych okresów nie publikuje w dokumentacji Stripe.js - podajemy
    // charakter (krótko- i długoterminowy) wg jego polityki cookies.
    name: "Stripe (__stripe_mid, __stripe_sid)",
    category: "necessary",
    kind: "cookie",
    match: ["__stripe_mid", "__stripe_sid"],
    party_pl: "Stripe Payments Europe, Ltd. (Irlandia)",
    party_en: "Stripe Payments Europe, Ltd. (Ireland)",
    purpose_pl: "Bezpieczeństwo płatności i zapobieganie oszustwom przy zakupie",
    purpose_en: "Payment security and fraud prevention at checkout",
    ttl_pl:
      "__stripe_sid: krótkotrwały (sesja zakupu); __stripe_mid: długoterminowy - wg polityki cookies Stripe",
    ttl_en:
      "__stripe_sid: short-lived (checkout session); __stripe_mid: long-lived - per Stripe's cookie policy",
  },
];

/** Znane trackery zewnętrzne - rozpoznawane po kluczu i po skrypcie na stronie. */
const THIRD_PARTY_SIGNATURES: ReadonlyArray<{
  test: RegExp;
  name: string;
  category: ConsentCategory;
  party: string;
  purpose_pl: string;
  purpose_en: string;
}> = [
  {
    // PRZED Google Analytics: `_gcl_*` to pliki Google Ads (marketing), nie
    // statystyki - dawny wzorzec `^_gcl` wrzucał je do kategorii analitycznej.
    test: /^_gcl|googleadservices|doubleclick/i,
    name: "Google Ads",
    category: "marketing",
    party: "Google Ireland Ltd.",
    purpose_pl: "Pomiar konwersji reklam i remarketing",
    purpose_en: "Ad conversion measurement and remarketing",
  },
  {
    test: /^_clck|^_clsk|clarity/i,
    name: "Microsoft Clarity",
    category: "analytics",
    party: "Microsoft Ireland Operations Ltd.",
    purpose_pl: "Mapy kliknięć i nagrania sesji",
    purpose_en: "Heatmaps and session recordings",
  },
  {
    test: /^_ga|^_gid|googletagmanager|google-analytics/i,
    name: "Google Analytics",
    category: "analytics",
    party: "Google Ireland Ltd.",
    purpose_pl: "Statystyki ruchu i zachowań użytkowników",
    purpose_en: "Traffic and user-behaviour statistics",
  },
  {
    test: /^_fbp|^_fbc|facebook|connect\.facebook/i,
    name: "Meta Pixel",
    category: "marketing",
    party: "Meta Platforms Ireland Ltd.",
    purpose_pl: "Remarketing i pomiar konwersji reklamowych",
    purpose_en: "Remarketing and ad conversion measurement",
  },
  {
    test: /hotjar|^_hj/i,
    name: "Hotjar",
    category: "analytics",
    party: "Hotjar Ltd.",
    purpose_pl: "Mapy ciepła i nagrania sesji",
    purpose_en: "Heatmaps and session recordings",
  },
  {
    test: /linkedin|^li_|^bcookie/i,
    name: "LinkedIn Insight",
    category: "marketing",
    party: "LinkedIn Ireland Unlimited Company",
    purpose_pl: "Atrybucja kampanii i remarketing B2B",
    purpose_en: "Campaign attribution and B2B remarketing",
  },
  {
    test: /ads-twitter|analytics\.twitter|^_tw(pid|clid|sid)$|^muc_ads$/i,
    name: "X Pixel",
    category: "marketing",
    party: "X Internet Unlimited Company",
    purpose_pl: "Pomiar konwersji z reklam w serwisie X i remarketing",
    purpose_en: "X ad conversion measurement and remarketing",
  },
  {
    test: /^_ttp$|^ttclid$|^ttcsid|analytics\.tiktok/i,
    name: "TikTok Pixel",
    category: "marketing",
    party: "TikTok Technology Limited",
    purpose_pl: "Pomiar konwersji z reklam w serwisie TikTok i remarketing",
    purpose_en: "TikTok ad conversion measurement and remarketing",
  },
  {
    test: /stripe|__stripe_mid|__stripe_sid|js\.stripe\.com/i,
    name: "Stripe",
    category: "necessary",
    party: "Stripe, Inc. / Stripe Payments Europe, Ltd.",
    purpose_pl: "Obsługa procesu płatności i zapobieganie oszustwom",
    purpose_en: "Checkout processing and fraud prevention",
  },
];

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, (c) => (c === "*" ? "\u0000" : `\\${c}`));
  return new RegExp(`^${escaped.split("\u0000").join(".*")}$`, "i");
}

const COMPILED = DATA_ELEMENT_REGISTRY.map((entry) => ({
  entry,
  patterns: entry.match.map(globToRegExp),
}));

/** Dopasowanie klucza do rejestru; null gdy nieznany. */
export function classifyKey(key: string): RegistryEntry | null {
  for (const { entry, patterns } of COMPILED) {
    if (patterns.some((p) => p.test(key))) return entry;
  }
  return null;
}

/**
 * Rozpoznanie kategorii NIEZNANEGO klucza.
 *
 * Wcześniej było `/(utm|ref|affil|promo|coupon|ad)/` i
 * `/(stat|metric|event|track|visit|view|count)/` na CAŁYM kluczu, więc krótkie
 * rdzenie trafiały w środek zwykłych słów: `nes.preferences` („p-REF-erences"),
 * `theme_header` („he-AD-er") i `loaded` lądowały w deklaracji jako
 * identyfikatory KAMPANII, a `account`, `country`, `preview`, `preventScroll`
 * i `sidebar-state` - jako liczniki ANALITYCZNE. Deklaracja w banerze to
 * informacja z art. 13 RODO: preferencja interfejsu opisana jako śledzenie
 * kampanii jest informacją nieprawdziwą.
 *
 * Reguła: długie, jednoznaczne rdzenie wolno dopasować jako PODCIĄG (`__utmz`,
 * `visitorId`, `pagetracker` mają zostać rozpoznane - zaniżenie deklaracji jest
 * gorsze niż zawyżenie), a krótkie, dwuznaczne - wyłącznie jako CAŁY człon
 * nazwy (po separatorach i granicach camelCase).
 */
const MARKETING_STEMS: readonly string[] = [
  "utm",
  "affil",
  "promo",
  "coupon",
  "campaign",
  "referr",
  "gclid",
  "fbclid",
  "msclkid",
];
const MARKETING_WORDS: ReadonlySet<string> = new Set(["ad", "ads", "adid", "ref", "refs"]);
const ANALYTICS_STEMS: readonly string[] = [
  "metric",
  "track",
  "visit",
  "pageview",
  "analytic",
  "statist",
];
const ANALYTICS_WORDS: ReadonlySet<string> = new Set([
  "stat",
  "stats",
  "view",
  "views",
  "viewed",
  "count",
  "counts",
  "counter",
  "counters",
]);
/** Rdzenie dopasowywane do POCZĄTKU członu (`eventLog` tak, `preventScroll` nie). */
const ANALYTICS_TOKEN_PREFIXES: readonly string[] = ["event"];

/** Człony klucza: separatory (`_`, `-`, `.`, `:`, ...) i granice camelCase. */
function keyTokens(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Kategoria nieznanego klucza z jego nazwy - eksport wyłącznie dla testów reguły. */
export function guessUnknownCategory(key: string): ConsentCategory {
  const lower = key.toLowerCase();
  const tokens = keyTokens(key);
  const marketing =
    MARKETING_STEMS.some((stem) => lower.includes(stem)) ||
    tokens.some((token) => MARKETING_WORDS.has(token));
  if (marketing) return "marketing";
  const analytics =
    ANALYTICS_STEMS.some((stem) => lower.includes(stem)) ||
    tokens.some(
      (token) =>
        ANALYTICS_WORDS.has(token) ||
        ANALYTICS_TOKEN_PREFIXES.some((prefix) => token.startsWith(prefix)),
    );
  return analytics ? "analytics" : "functional";
}

/**
 * Heurystyczny opis nieznanego klucza - nazwa nadal trafia do deklaracji,
 * tylko z etykietą „wykryte automatycznie".
 */
function describeUnknown(key: string, kind: StorageKind): DataElement {
  const third = THIRD_PARTY_SIGNATURES.find((s) => s.test.test(key));
  if (third) {
    return {
      name: `${third.name} (${key})`,
      category: third.category,
      kind,
      party_pl: third.party,
      party_en: third.party,
      purpose_pl: third.purpose_pl,
      purpose_en: third.purpose_en,
      ttl_pl: kind === "sessionStorage" ? "Sesja" : "Wg dostawcy",
      ttl_en: kind === "sessionStorage" ? "Session" : "Per vendor",
      auto: true,
      detected: [key],
    };
  }
  const category = guessUnknownCategory(key);
  return {
    name: key,
    category,
    kind,
    party_pl: PLATFORM_PL,
    party_en: PLATFORM_EN,
    purpose_pl:
      category === "marketing"
        ? "Wykryty automatycznie identyfikator kampanii lub źródła wejścia."
        : category === "analytics"
          ? "Wykryty automatycznie licznik/zdarzenie użycia interfejsu."
          : "Wykryta automatycznie preferencja interfejsu zapisana lokalnie.",
    purpose_en:
      category === "marketing"
        ? "Automatically detected campaign or referral identifier."
        : category === "analytics"
          ? "Automatically detected usage counter or interface event."
          : "Automatically detected interface preference stored locally.",
    ttl_pl: kind === "sessionStorage" ? "Sesja" : "Bez limitu",
    ttl_en: kind === "sessionStorage" ? "Session" : "Persistent",
    auto: true,
    detected: [key],
  };
}

function readKeys(store: Storage | null): string[] {
  if (!store) return [];
  const out: string[] = [];
  try {
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k) out.push(k);
    }
  } catch {
    /* storage zablokowany przez przeglądarkę - pomijamy */
  }
  return out;
}

function readCookieNames(): string[] {
  if (typeof document === "undefined" || !document.cookie) return [];
  return document.cookie
    .split(";")
    .map((c) => c.split("=")[0]?.trim() ?? "")
    .filter(Boolean);
}

export interface InventoryResult {
  /** Wpisy rejestru (zawsze pełne) wzbogacone o realnie wykryte klucze. */
  known: DataElement[];
  /** Klucze bez wpisu w rejestrze - opisane heurystycznie. */
  auto: DataElement[];
  /** Wszystko razem, pogrupowane po kategorii. */
  byCategory: Record<ConsentCategory, DataElement[]>;
  scannedAt: string;
  scannedKeys: number;
}

const EMPTY_BY_CATEGORY = (): Record<ConsentCategory, DataElement[]> => ({
  necessary: [],
  functional: [],
  analytics: [],
  marketing: [],
});

/**
 * Skan środowiska przeglądarki. Bezpieczny na serwerze - bez `window` zwraca
 * sam rejestr, bez wykrytych kluczy.
 */
export function detectCollectedElements(): InventoryResult {
  const sources: Array<[StorageKind, string[]]> = [
    ["cookie", readCookieNames()],
    [
      "localStorage",
      readKeys(typeof window === "undefined" ? null : (window.localStorage ?? null)),
    ],
    [
      "sessionStorage",
      readKeys(typeof window === "undefined" ? null : (window.sessionStorage ?? null)),
    ],
  ];

  const detectedByEntry = new Map<string, Set<string>>();
  const auto: DataElement[] = [];
  const seenAuto = new Set<string>();
  let scannedKeys = 0;

  for (const [kind, keys] of sources) {
    for (const key of keys) {
      scannedKeys += 1;
      const entry = classifyKey(key);
      if (entry) {
        const set = detectedByEntry.get(entry.name) ?? new Set<string>();
        set.add(key);
        detectedByEntry.set(entry.name, set);
        continue;
      }
      if (seenAuto.has(key)) continue;
      seenAuto.add(key);
      auto.push(describeUnknown(key, kind));
    }
  }

  const known: DataElement[] = DATA_ELEMENT_REGISTRY.map(({ match: _match, ...rest }) => ({
    ...rest,
    detected: Array.from(detectedByEntry.get(rest.name) ?? []),
  }));

  const byCategory = EMPTY_BY_CATEGORY();
  for (const item of [...known, ...auto]) byCategory[item.category].push(item);

  return {
    known,
    auto,
    byCategory,
    scannedAt: new Date().toISOString(),
    scannedKeys,
  };
}

/** Statyczny widok rejestru pogrupowany po kategorii (SSR-safe). */
export const REGISTRY_BY_CATEGORY: Record<ConsentCategory, DataElement[]> = (() => {
  const map = EMPTY_BY_CATEGORY();
  for (const { match: _match, ...rest } of DATA_ELEMENT_REGISTRY) map[rest.category].push(rest);
  return map;
})();
