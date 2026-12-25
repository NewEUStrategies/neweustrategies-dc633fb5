// Publiczna polityka plików cookies + centrum preferencji (RODO/ePrivacy).
// URL: /cookies. Treść dwujęzyczna (PL/EN) - lang wybierany przez activeLang().
// Centrum preferencji jest już wdrożone w ConsentBanner; ta strona linkuje do
// niego przez event OPEN_PREFS_EVENT i pokazuje aktualny stan zgód.
import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { Cookie, ShieldCheck, Settings, BarChart3, Megaphone, Lock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { activeLang } from "@/lib/seo/head";
import { getRequestUrl } from "@/lib/seo/request";
import { buildContentHead } from "@/lib/seo/meta";
import {
  staticPageSeoQueryOptions,
  pickStaticSeo,
  LEGAL_SSR_BUDGET_MS,
  NO_STATIC_SEO,
} from "@/lib/queries/staticPageSeo";
import { loadResilient } from "@/lib/ssr/resilientLoad";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import { staticFallbackCacheControl } from "@/lib/http/cachePolicy";
import { requestConsentPreferences, useConsent, type ConsentCategory } from "@/lib/ads/consent";
import { DATA_ELEMENT_REGISTRY } from "@/lib/cookieBanner/registry";
import { COOKIES_UPDATED, LEGAL_CONTACT_EMAIL, LEGAL_ENTITY_FULL } from "@/lib/legal/entity";
import {
  LEGAL_ENTITY_ADDRESS,
  LEGAL_ENTITY_KRS,
  LEGAL_ENTITY_NIP,
  SUPERVISORY_AUTHORITY,
} from "@/lib/legal/registration";

interface CategoryCopy {
  key: ConsentCategory;
  Icon: typeof Cookie;
  toneBg: string;
  toneText: string;
  toneBorder: string;
  name: { pl: string; en: string };
  desc: { pl: string; en: string };
  examples: { pl: string[]; en: string[] };
  required?: boolean;
}

const CATEGORIES: ReadonlyArray<CategoryCopy> = [
  {
    key: "necessary",
    Icon: Lock,
    toneBg: "bg-brand-ink/10",
    toneText: "text-brand-ink",
    toneBorder: "border-brand-ink/30",
    required: true,
    name: { pl: "Niezbędne", en: "Necessary" },
    desc: {
      pl: "Zapewniają podstawowe działanie platformy: sesję zalogowania, zapis Twoich decyzji o zgodach i sygnału Global Privacy Control, język interfejsu, limit darmowych artykułów dla gości oraz bezpieczeństwo płatności. Do tej kategorii należą też ustawienia, które zapisujesz własnym kliknięciem - motyw, układ list i paneli, prędkość odtwarzania, zapisane artykuły, oceny, koszyk i szkice: powstają dopiero w odpowiedzi na Twoje działanie i nie przesyłamy ich podmiotom trzecim (Grupa Robocza art. 29, opinia 04/2012, pkt 3.6). Są ściśle niezbędne do świadczenia usługi, o którą prosisz, dlatego nie wymagają zgody (art. 399 ustawy Prawo komunikacji elektronicznej, art. 5 ust. 3 dyrektywy ePrivacy) i nie ma ich w przełącznikach banera. Możesz je usunąć w ustawieniach przeglądarki, ale wtedy logowanie i zapis Twoich wyborów przestaną działać.",
      en: "Provide the basic functionality of the platform: your sign-in session, the record of your consent decisions and of the Global Privacy Control signal, the interface language, the free-article limit for guests and payment security. This category also covers settings you save with your own click - theme, list and panel layout, playback speed, saved articles, ratings, cart and drafts: they are created only in response to your action and are never sent to third parties (Article 29 Working Party, Opinion 04/2012, point 3.6). They are strictly necessary for the service you request, so they need no consent (Article 399 of the Polish Electronic Communications Law, Article 5(3) of the ePrivacy Directive) and have no switch in the banner. You can delete them in your browser settings, but sign-in and the record of your choices will then stop working.",
    },
    examples: {
      pl: [
        "consent:v2 + nes_cookie_consent (zapis zgód)",
        "nes_gpc (sygnał GPC)",
        "sb-*-auth-token (sesja)",
        "nes_lang (język)",
        "nes_mvid (limit darmowych artykułów dla gości, 365 dni)",
        "__stripe_mid, __stripe_sid (Stripe, zapobieganie oszustwom - dopiero gdy rozpoczynasz zakup)",
        "theme, layout:* (motyw i układ - po Twoim wyborze)",
        "nes:saved-articles, nes:cart:* (zapisane artykuły, koszyk)",
        "nes:metering:visitor (tylko po otwarciu linku podarunkowego)",
      ],
      en: [
        "consent:v2 + nes_cookie_consent (consent record)",
        "nes_gpc (GPC signal)",
        "sb-*-auth-token (session)",
        "nes_lang (language)",
        "nes_mvid (free-article limit for guests, 365 days)",
        "__stripe_mid, __stripe_sid (Stripe, fraud prevention - only once you start a purchase)",
        "theme, layout:* (theme and layout - after your choice)",
        "nes:saved-articles, nes:cart:* (saved articles, cart)",
        "nes:metering:visitor (only after opening a gift link)",
      ],
    },
  },
  {
    key: "functional",
    Icon: Settings,
    toneBg: "bg-cat-transport/10",
    toneText: "text-cat-transport",
    toneBorder: "border-cat-transport/30",
    name: { pl: "Funkcjonalne", en: "Functional" },
    desc: {
      pl: "Zapamiętują dane, które zapisują się bez osobnego kliknięcia: historię wyszukiwania oraz miejsce, w którym przerwałeś słuchanie podcastu lub nagrania. Zapisujemy je wyłącznie w Twojej przeglądarce i tylko po zgodzie na tę kategorię; wycofanie zgody od razu je kasuje. Bez zgody wyszukiwarka nie pamięta poprzednich zapytań, a odtwarzanie zaczyna się od początku.",
      en: "Remember data that is saved without a separate click: your search history and the point where you stopped listening to a podcast or recording. We store it only in your browser and only with consent to this category; withdrawing consent erases it immediately. Without consent the search does not remember previous queries and playback starts from the beginning.",
    },
    examples: {
      pl: [
        "recent-searches:v1 (historia wyszukiwania)",
        "audio-pos:* (pozycja odtwarzania podcastu lub nagrania)",
      ],
      en: [
        "recent-searches:v1 (search history)",
        "audio-pos:* (podcast or recording playback position)",
      ],
    },
  },
  {
    key: "analytics",
    Icon: BarChart3,
    toneBg: "bg-cat-finance/10",
    toneText: "text-cat-finance",
    toneBorder: "border-cat-finance/30",
    name: { pl: "Analityczne", en: "Analytics" },
    desc: {
      pl: "Pokazują, jak korzystasz z serwisu: odwiedzane strony, źródła wejść, czas wizyty, kliknięcia, mapy przewijania i nagrania sesji (wpisywane treści są maskowane). Pliki cookie i identyfikatory tej kategorii zapisujemy, a jej skrypty (w tym Google Analytics) uruchamiamy dopiero po Twojej zgodzie. Bez niej działa wyłącznie pomiar dostawcy hostingu bez plików cookie, opisany niżej.",
      en: "Show how you use the site: pages visited, traffic sources, visit duration, clicks, scroll maps and session recordings (typed input is masked). Cookies and identifiers in this category are stored, and its scripts (including Google Analytics) run, only after your consent. Without it only the hosting provider's cookieless measurement, described below, runs.",
    },
    examples: {
      pl: [
        "Google Analytics 4 (_ga, _ga_*)",
        "Microsoft Clarity (_clck, _clsk)",
        "Google Tag Manager (kontener znaczników, bez własnych plików cookie)",
        "Plausible Analytics (bez plików cookie, tylko gdy włączone)",
        "nes.analytics.session, nes.analytics.anon (własna statystyka: sesja 30 min i identyfikator przeglądarki)",
        "post_views (własna baza, w tym czas aktywnego czytania wpisu)",
        "nes.event-funnel.sent (sessionStorage, lejek wydarzenia)",
        "cms_visitor_id, cms_ab_* (testy A/B - bez zgody widzisz wersję podstawową i nic nie zapisujemy)",
      ],
      en: [
        "Google Analytics 4 (_ga, _ga_*)",
        "Microsoft Clarity (_clck, _clsk)",
        "Google Tag Manager (tag container, no cookies of its own)",
        "Plausible Analytics (no cookies, only when enabled)",
        "nes.analytics.session, nes.analytics.anon (own statistics: 30-minute session and browser identifier)",
        "post_views (own database, including active reading time on the article)",
        "nes.event-funnel.sent (sessionStorage, event funnel)",
        "cms_visitor_id, cms_ab_* (A/B tests - without consent you see the default version and nothing is stored)",
      ],
    },
  },
  {
    key: "marketing",
    Icon: Megaphone,
    toneBg: "bg-cat-cyber/10",
    toneText: "text-cat-cyber",
    toneBorder: "border-cat-cyber/30",
    name: { pl: "Marketingowe", en: "Marketing" },
    desc: {
      pl: "Mierzą skuteczność naszych reklam w Google, na Facebooku, Instagramie, LinkedIn i X, a gdy prowadzimy w nim kampanie - także w TikTok, oraz pozwalają pokazywać reklamy osobom, które odwiedziły serwis. Dostawcy otrzymują identyfikatory z plików cookie, odwiedzane adresy i wykonane działania (np. zapis, zakup z kwotą). Uruchamiamy je wyłącznie po zgodzie marketingowej.",
      en: "Measure how our ads on Google, Facebook, Instagram, LinkedIn and X - and on TikTok when we run campaigns there - perform and let us show ads to people who have visited the site. Providers receive cookie identifiers, the addresses you visit and the actions you take (e.g. a sign-up, a purchase with its value). Loaded only after marketing consent.",
    },
    examples: {
      pl: [
        "Meta Pixel (_fbp, _fbc)",
        "Google Ads (_gcl_au, _gcl_aw)",
        "LinkedIn Insight (li_fat_id, li_sugr, bcookie, lidc)",
        "Piksel X Ads (_twpid, _twclid, muc_ads, personalization_id)",
        "Piksel TikTok (_ttp, ttclid, ttcsid*) - tylko gdy prowadzimy kampanie w TikTok",
        "nes.attribution.v1 (localStorage, atrybucja kampanii, 90 dni)",
      ],
      en: [
        "Meta Pixel (_fbp, _fbc)",
        "Google Ads (_gcl_au, _gcl_aw)",
        "LinkedIn Insight (li_fat_id, li_sugr, bcookie, lidc)",
        "X Ads pixel (_twpid, _twclid, muc_ads, personalization_id)",
        "TikTok pixel (_ttp, ttclid, ttcsid*) - only when we run campaigns on TikTok",
        "nes.attribution.v1 (localStorage, campaign attribution, 90 days)",
      ],
    },
  },
];

// Jedyna treść wspólna z head(): trafia do paczki startowej KAŻDEJ strony, więc
// reszta tekstów (COPY, 10 KB) zostaje przy komponencie.
const DESCRIPTION = {
  pl: "Wyjaśniamy, jakich plików cookie i podobnych technologii używamy, jakie masz prawa i jak w każdej chwili zmienić swoje decyzje.",
  en: "We explain which cookies and similar technologies we use, what your rights are and how to change your decisions at any time.",
} as const;

const COPY = {
  pl: {
    title: "Polityka plików cookies",
    intro:
      "Pliki cookie i podobne technologie (pamięć przeglądarki, piksele, skrypty pomiarowe) inne niż ściśle niezbędne do świadczenia usługi, o którą prosisz, uruchamiamy dopiero po Twojej zgodzie. Wymaga tego art. 399 ustawy Prawo komunikacji elektronicznej, wdrażający art. 5 ust. 3 dyrektywy ePrivacy, a dane z tych narzędzi przetwarzamy na podstawie zgody (art. 6 ust. 1 lit. a RODO). Pomiar odwiedzin prowadzony przez dostawcę hostingu bez plików cookie opisujemy w części „Pomiar bez plików cookie”. Niżej pokazujemy wszystkie kategorie, konkretne przykłady i pełną listę.",
    statusHeading: "Twoje aktualne wybory",
    statusUndecided: "Nie zapisano jeszcze wyboru - decyzja pojawi się po interakcji z bannerem.",
    manage: "Zarządzaj preferencjami",
    acceptAll: "Akceptuj wszystkie",
    rejectAll: "Tylko niezbędne",
    examplesLabel: "Przykłady",
    requiredLabel: "Wymagane",
    granted: "Włączone",
    denied: "Wyłączone",
    rightsHeading: "Twoje prawa",
    rights: [
      "Prawo do wycofania zgody w dowolnym momencie (bez wpływu na zgodność z prawem wcześniejszego przetwarzania).",
      "Prawo dostępu do danych, ich sprostowania, usunięcia i ograniczenia przetwarzania.",
      "Prawo do przenoszenia danych i wniesienia sprzeciwu.",
      "Prawo do wniesienia skargi do Prezesa UODO.",
    ],
    contactHeading: "Administrator i kontakt",
    updated: `Ostatnia aktualizacja: ${COOKIES_UPDATED}`,
    cookielessHeading: "Pomiar bez plików cookie",
    cookieless: [
      "Każdą wizytę liczy też wbudowana analityka naszego dostawcy hostingu (Lovable). Nie używa plików cookie, niczego nie zapisuje na Twoim urządzeniu, nie przechowuje adresów IP i nie ustala, kim jesteś.",
      "Rejestruje odwiedzane strony, źródło wejścia, kraj, przeglądarkę, system i typ urządzenia, czas na stronie, szybkość ładowania, błędy, a także kliknięcia i zdarzenia serwisu.",
      "Kliknięcia i zdarzenia serwisu wysyła dopiero po zgodzie na pliki analityczne. Odsłony, czas na stronie, szybkość i błędy liczy u każdego odwiedzającego, bez plików cookie i bez identyfikacji. Gdy Twoja przeglądarka wysyła sygnał Global Privacy Control, kliknięcia i zdarzenia nie są wysyłane nawet po akceptacji.",
      "Dane szczegółowe są przechowywane 90 dni, a dzienne podsumowania - rok. Lovable zbiera te dane w naszym imieniu. Jak je przetwarza, opisuje polityka prywatności Lovable: https://lovable.dev/privacy.",
      "Google Analytics 4 nie działa bez Twojej zgody: bez zgody analitycznej skrypt Google nie jest wczytywany i nie wysyła żadnych danych, także przy sygnale Global Privacy Control.",
    ],
    choiceHeading: "Jak działa Twój wybór",
    choice: [
      "Przed decyzją wszystkie kategorie poza niezbędnymi są wyłączone, a zamknięcie lub zignorowanie banera niczego nie włącza. Google Analytics uruchamiamy wyłącznie po zgodzie analitycznej, a Google Ads - wyłącznie po zgodzie marketingowej.",
      "Zgody analityczna i marketingowa są niezależne - jedna nie zastępuje drugiej. Wybór zapisujemy w przeglądarce do 12 miesięcy; zmienisz go w każdej chwili.",
      "Zgoda obejmuje dostawców wymienionych w kategorii w chwili, gdy ją wyrażasz. Jeżeli dodamy w niej nowego dostawcę, poprosimy o decyzję ponownie wyłącznie osoby, które wcześniej się zgodziły - do tego czasu nowy dostawca nie jest uruchamiany, a pozostali działają jak dotąd. Jeżeli wcześniej odmówiłeś, nie pytamy ponownie.",
      "Wycofanie zgody od razu zatrzymuje zapis plików cookie i wysyłkę danych, także w innych otwartych kartach; wczytane już skrypty Google pozostają w pamięci przeglądarki do opuszczenia strony, z włączonym wyłącznikiem pomiaru. Pliki cookie zapisane wcześniej przez dostawców możesz usunąć w ustawieniach przeglądarki.",
      "Sygnał Global Privacy Control traktujemy jak odmowę zgody na pliki analityczne i marketingowe - także wtedy, gdy wcześniej je zaakceptowałeś. Mimo sygnału możesz wyrazić zgodę wyłącznie świadomie, w panelu preferencji z widoczną informacją o GPC.",
      "Jeśli jesteś zalogowany, każdą decyzję zapisujemy też na koncie - z datą, wersją treści, źródłem decyzji (baner, ustawienia konta, sygnał GPC), adresem IP i identyfikatorem przeglądarki - aby móc wykazać, że zgodę wyraziłeś albo wycofałeś (art. 7 ust. 1 w zw. z art. 6 ust. 1 lit. c RODO). Zapis wraz z historią decyzji przechowujemy przez czas istnienia konta, także po wycofaniu zgody; usunięcie konta usuwa go. Decyzje zmienisz też w ustawieniach prywatności konta (/profile/privacy).",
    ],
    tableHeading: "Szczegółowa lista plików cookie i podmiotów",
    tableName: "Nazwa",
    tableParty: "Podmiot",
    tablePurpose: "Cel",
    tableTtl: "Okres",
    vendorsHeading: "Polityki prywatności dostawców",
    vendorsLead:
      "Meta i LinkedIn są naszymi współadministratorami w zakresie zbierania danych przez ich piksele (art. 26 RODO); dalsze przetwarzanie prowadzą jako samodzielni administratorzy. X (X Internet Unlimited Company) przetwarza dane z piksela X Ads jako samodzielny administrator; reklamy dopasowane do zainteresowań w X wyłączysz też w ustawieniach konta X (Preferencje reklam) albo na www.youronlinechoices.eu. Przekazanie danych do USA opiera się na unijno-amerykańskich ramach ochrony danych (EU-US Data Privacy Framework) albo standardowych klauzulach umownych.",
  },
  en: {
    title: "Cookie policy",
    intro:
      "We activate cookies and similar technologies (browser storage, pixels, measurement scripts) other than those strictly necessary for the service you request only after your consent. This is required by Article 399 of the Polish Electronic Communications Law, which implements Article 5(3) of the ePrivacy Directive, and we process data from these tools on the basis of consent (Article 6(1)(a) GDPR). Visit measurement run by the hosting provider without cookies is described under “Cookieless measurement”. Below you will find every category, concrete examples and the full list.",
    statusHeading: "Your current choices",
    statusUndecided: "No choice saved yet - it will appear after you interact with the banner.",
    manage: "Manage preferences",
    acceptAll: "Accept all",
    rejectAll: "Necessary only",
    examplesLabel: "Examples",
    requiredLabel: "Required",
    granted: "Enabled",
    denied: "Disabled",
    rightsHeading: "Your rights",
    rights: [
      "Right to withdraw consent at any time (without affecting the lawfulness of prior processing).",
      "Right to access, rectify, erase and restrict processing.",
      "Right to data portability and to object.",
      "Right to lodge a complaint with the supervisory authority.",
    ],
    contactHeading: "Controller and contact",
    updated: `Last updated: ${COOKIES_UPDATED}`,
    cookielessHeading: "Cookieless measurement",
    cookieless: [
      "Every visit is also counted by the built-in analytics of our hosting provider (Lovable). It uses no cookies, stores nothing on your device, does not keep IP addresses and does not identify you.",
      "It records the pages visited, where visitors came from, their country, browser, operating system and device type, time on page, page load speed, errors, as well as clicks and site events.",
      "Clicks and site events are sent only after you accept analytics cookies. Page views, time on page, page speed and errors are counted for every visitor, without cookies and without identifying anyone. When your browser sends the Global Privacy Control signal, clicks and events are never sent, even after you accept.",
      "Detailed data is kept for 90 days and daily summaries for a year. Lovable collects this data for us. Lovable's privacy policy explains how it handles it: https://lovable.dev/privacy.",
      "Google Analytics 4 does not run without your consent: without analytics consent the Google script is not loaded and sends no data, including when the Global Privacy Control signal is on.",
    ],
    choiceHeading: "How your choice works",
    choice: [
      "Before you decide, every category except necessary is off, and closing or ignoring the banner grants nothing. Google Analytics starts only after analytics consent, and Google Ads only after marketing consent.",
      "Analytics and marketing consents are independent - one never stands in for the other. Your choice is saved in your browser for up to 12 months; you can change it at any time.",
      "Consent covers the providers listed in the category at the time you give it. If we add a new provider to it, we ask again only people who previously agreed - until then the new provider does not run and the others work as before. If you previously refused, we do not ask again.",
      "Withdrawing consent immediately stops cookies from being set and data from being sent, also in your other open tabs; Google scripts already loaded stay in the browser's memory until you leave the page, with the measurement kill switch on. Cookies already set by providers can be deleted in your browser settings.",
      "We treat the Global Privacy Control signal as a refusal of analytics and marketing cookies - also when you accepted them earlier. While the signal is on, you can still consent, but only deliberately, in the preference panel that shows the GPC notice.",
      "If you are signed in, we also record each decision on your account - with the date, the version of the notice, the source of the decision (banner, account settings, GPC signal), your IP address and browser identifier - so that we can show that you gave or withdrew consent (Article 7(1) in conjunction with Article 6(1)(c) GDPR). We keep this record, with the history of decisions, for as long as the account exists, including after a consent is withdrawn; deleting the account deletes it. You can also change your decisions in your account privacy settings (/profile/privacy).",
    ],
    tableHeading: "Detailed list of cookies and entities",
    tableName: "Name",
    tableParty: "Entity",
    tablePurpose: "Purpose",
    tableTtl: "Duration",
    vendorsHeading: "Provider privacy policies",
    vendorsLead:
      "Meta and LinkedIn are our joint controllers for the collection of data through their pixels (Article 26 GDPR); they carry out any further processing as independent controllers. X (X Internet Unlimited Company) processes data from the X Ads pixel as an independent controller; you can also turn off interest-based ads on X in your X account settings (Ad preferences) or at www.youronlinechoices.eu. Transfers to the US rely on the EU-US Data Privacy Framework or on standard contractual clauses.",
  },
} as const;

// Identyfikacja administratora (art. 13 ust. 1 lit. a i d RODO). Czyta ją
// WYŁĄCZNIE komponent - stała wspólna z head() trafiłaby do modułu współdzielonego,
// a dane rejestrowe mają żyć tylko w treści dokumentów (komentarz przy
// LEGAL_ENTITY_FULL w lib/legal/entity.ts).
const CONTROLLER: Record<"pl" | "en", readonly string[]> = {
  pl: [
    `Administratorem danych zbieranych za pomocą plików cookie i podobnych technologii jest ${LEGAL_ENTITY_FULL} z siedzibą w Warszawie, ${LEGAL_ENTITY_ADDRESS}, KRS ${LEGAL_ENTITY_KRS}, NIP ${LEGAL_ENTITY_NIP}. Meta i LinkedIn są współadministratorami w zakresie opisanym wyżej.`,
    `Kontakt w sprawach prywatności i plików cookie: ${LEGAL_CONTACT_EMAIL}.`,
    `Skargę możesz wnieść do organu nadzorczego: ${SUPERVISORY_AUTHORITY.pl}.`,
  ],
  en: [
    `The controller of data collected through cookies and similar technologies is ${LEGAL_ENTITY_FULL}, registered office in Warsaw, ${LEGAL_ENTITY_ADDRESS}, National Court Register (KRS) ${LEGAL_ENTITY_KRS}, tax ID (NIP) ${LEGAL_ENTITY_NIP}. Meta and LinkedIn are joint controllers to the extent described above.`,
    `Contact on privacy and cookie matters: ${LEGAL_CONTACT_EMAIL}.`,
    `You may lodge a complaint with the supervisory authority: ${SUPERVISORY_AUTHORITY.en}.`,
  ],
};

const VENDOR_LINKS: ReadonlyArray<{ name: string; href: string }> = [
  { name: "Google (Analytics, Ads)", href: "https://policies.google.com/privacy" },
  { name: "Microsoft (Clarity)", href: "https://privacy.microsoft.com/privacystatement" },
  { name: "Meta (Facebook, Instagram)", href: "https://www.facebook.com/privacy/policy/" },
  { name: "LinkedIn", href: "https://www.linkedin.com/legal/privacy-policy" },
  { name: "X (X Ads)", href: "https://x.com/privacy" },
  { name: "Lovable", href: "https://lovable.dev/privacy" },
  { name: "Stripe", href: "https://stripe.com/privacy" },
];

export const Route = createFileRoute("/cookies")({
  component: CookiesPage,
  loader: async ({ context }) => {
    // Krótki termin (F10): to wyłącznie nadpisania SEO z /admin/pages - treść
    // strony żyje w kodzie, więc brak wiersza nie jest warunkiem renderu.
    const seo = await loadResilient(
      context.queryClient,
      staticPageSeoQueryOptions("cookies"),
      NO_STATIC_SEO,
      { deadlineAt: Date.now() + LEGAL_SSR_BUDGET_MS, label: "legal-seo:cookies" },
    );
    // Brak nadpisań SEO daje dokument KOMPLETNY dla czytelnika, tylko
    // niekanoniczny dla brzegu - stąd krótka świeżość z rewalidacją zamiast
    // `no-store` (różnica wobec `resilientCacheControl`: docblock helpera).
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(staticFallbackCacheControl(seo.degraded));
    return { seo: seo.data };
  },
  head: ({ loaderData }) => {
    const url = getRequestUrl() || "/cookies";
    const lang = activeLang(url);
    const seo = pickStaticSeo(loaderData?.seo ?? null, lang, {
      title:
        lang === "en"
          ? "Cookie policy - New European Strategies"
          : "Polityka plików cookies - New European Strategies",
      description: DESCRIPTION[lang],
    });
    return buildContentHead({
      url,
      lang,
      type: "website",
      title: seo.title,
      description: seo.description,
      image: seo.image ?? undefined,
      robots: seo.noindex ? "noindex,nofollow" : undefined,
      canonicalOverride: seo.canonical ?? undefined,
    });
  },
});

function CookiesPage() {
  const url = typeof window !== "undefined" ? window.location.pathname : "/cookies";
  const lang = activeLang(url);
  const c = COPY[lang];
  const consent = useConsent();
  const { acceptAll, rejectAll } = consent;
  // Serwer nie zna decyzji zapisanej w przeglądarce: pierwsza klatka musi być taka jak jego HTML.
  const state = useHydrated() ? consent.state : null;

  const openPrefs = () => {
    // Helper odkłada żądanie w stanie modułu, więc klik działa także zanim
    // leniwy chunk ConsentBanner zdąży się pobrać i zasubskrybować.
    requestConsentPreferences();
  };

  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 py-10 sm:py-14 space-y-10">
      <header className="space-y-4">
        <div className="inline-flex items-center gap-2 rounded-[6px] bg-brand-ink/10 text-brand-ink px-3 py-1 text-xs font-medium ring-1 ring-brand-ink/30">
          <Cookie className="h-3.5 w-3.5" />
          {lang === "en" ? "Transparency" : "Transparentność"}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl leading-tight">{c.title}</h1>
        <p className="text-muted-foreground max-w-2xl">{DESCRIPTION[lang]}</p>
        <p className="text-sm text-muted-foreground max-w-2xl">{c.intro}</p>
        <p className="text-xs text-muted-foreground">{c.updated}</p>
      </header>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand-ink" />
            <h2 className="font-display text-lg">{c.statusHeading}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => rejectAll()}>
              {c.rejectAll}
            </Button>
            <Button size="sm" variant="outline" onClick={() => acceptAll()}>
              {c.acceptAll}
            </Button>
            <Button size="sm" onClick={openPrefs}>
              {c.manage}
            </Button>
          </div>
        </div>
        {!state ? (
          <p className="text-sm text-muted-foreground">{c.statusUndecided}</p>
        ) : (
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {CATEGORIES.map((cat) => {
              const granted = state.categories[cat.key];
              return (
                <li
                  key={cat.key}
                  className={`rounded-md border ${cat.toneBorder} ${cat.toneBg} px-3 py-2`}
                >
                  <div className={`flex items-center gap-1.5 text-xs font-medium ${cat.toneText}`}>
                    <cat.Icon className="h-3.5 w-3.5" />
                    {cat.name[lang]}
                  </div>
                  <div className="mt-1 text-sm">{granted ? c.granted : c.denied}</div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <section className="space-y-4">
        {CATEGORIES.map((cat) => (
          <Card key={cat.key} className={`p-5 border ${cat.toneBorder}`}>
            <div className="flex items-start gap-4">
              <span
                className={`shrink-0 inline-flex h-10 w-10 items-center justify-center rounded-md ${cat.toneBg} ${cat.toneText} ring-1 ${cat.toneBorder}`}
                aria-hidden
              >
                <cat.Icon className="h-5 w-5" />
              </span>
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display text-lg">{cat.name[lang]}</h3>
                  {cat.required && <Badge variant="outline">{c.requiredLabel}</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">{cat.desc[lang]}</p>
                <div className="text-xs text-muted-foreground">
                  <span className="font-medium">{c.examplesLabel}:</span>{" "}
                  <span className="font-mono">{cat.examples[lang].join(" · ")}</span>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card className="p-5">
          <h2 className="font-display text-lg mb-2">{c.choiceHeading}</h2>
          <ul className="space-y-1.5 text-sm text-muted-foreground list-disc pl-5">
            {c.choice.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="font-display text-lg mb-2">{c.cookielessHeading}</h2>
          <ul className="space-y-1.5 text-sm text-muted-foreground list-disc pl-5">
            {c.cookieless.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Card>
      </section>

      <section className="space-y-3" aria-labelledby="cookies-table-heading">
        <h2 id="cookies-table-heading" className="font-display text-xl">
          {c.tableHeading}
        </h2>
        {CATEGORIES.map((cat) => {
          const rows = DATA_ELEMENT_REGISTRY.filter((entry) => entry.category === cat.key);
          if (rows.length === 0) return null;
          return (
            <Card key={cat.key} className="p-0 overflow-hidden">
              <h3
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium ${cat.toneText} ${cat.toneBg}`}
              >
                <cat.Icon className="h-4 w-4" aria-hidden />
                {cat.name[lang]}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="text-muted-foreground">
                    <tr className="border-b border-border">
                      <th scope="col" className="px-4 py-2 font-medium">
                        {c.tableName}
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        {c.tableParty}
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium">
                        {c.tablePurpose}
                      </th>
                      <th scope="col" className="px-4 py-2 font-medium whitespace-nowrap">
                        {c.tableTtl}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.name}
                        className="border-b border-border last:border-b-0 align-top"
                      >
                        <td className="px-4 py-2 font-mono break-words">{row.name}</td>
                        <td className="px-4 py-2">{lang === "en" ? row.party_en : row.party_pl}</td>
                        <td className="px-4 py-2 text-muted-foreground">
                          {lang === "en" ? row.purpose_en : row.purpose_pl}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap">
                          {lang === "en" ? row.ttl_en : row.ttl_pl}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}
      </section>

      <Card className="p-5 space-y-3">
        <h2 className="font-display text-lg">{c.vendorsHeading}</h2>
        <p className="text-sm text-muted-foreground">{c.vendorsLead}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
          {VENDOR_LINKS.map((v) => (
            <li key={v.href}>
              <a
                href={v.href}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-brand-ink"
              >
                {v.name}
              </a>
            </li>
          ))}
        </ul>
      </Card>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="font-display text-lg mb-2">{c.rightsHeading}</h3>
          <ul className="space-y-1.5 text-sm text-muted-foreground list-disc pl-5">
            {c.rights.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h3 className="font-display text-lg mb-2">{c.contactHeading}</h3>
          <div className="space-y-1.5 text-sm text-muted-foreground">
            {CONTROLLER[lang].map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </Card>
      </section>
    </main>
  );
}
