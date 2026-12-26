// POWŁOKA publicznej strony wydarzenia: `/events/$slug/*`.
//
// CZYM TA TRASA BYŁA, A CZYM JEST. Do tej zmiany był to LIŚĆ: 747 linii, cały
// przegląd wydarzenia razem z RSVP, biletami, bramkami warstw i JSON-LD.
// Wydarzenie ma jednak PIĘĆ zawsze obecnych podstron (uczestnicy, prelegenci,
// partnerzy, agenda, dyskusje - `event_pages.module`, migracja 20260826181500)
// i każda z nich potrzebuje tego samego chrome'u: brandingu, powrotu do
// katalogu, nazwy wydarzenia i paska zakładek. Trzymanie tego w liściu znaczyło
// pięć kopii chrome'u albo pięć stron bez niego.
//
// PODZIAŁ IDZIE PO PYTANIU „CZY TO JEST WSPÓLNE DLA WSZYSTKICH ZAKŁADEK”:
//   * TUTAJ zostaje bramka modułu, branding, powrót, nazwa wydarzenia, pasek
//     zakładek i bazowe metadane - bo to widać na każdej zakładce (zrzuty
//     wzorca 38, 39 i 40 mają dokładnie ten sam pasek nad różną treścią).
//     Ta trasa ten chrome SKŁADA (zna wydarzenie i router), a RYSUJE go
//     `EventPortalShell` - ten sam komponent, którym rysuje go podgląd studia;
//   * `events.$slug.index.tsx` dostaje CAŁY przegląd - okładkę, tytuł, kartę
//     meta, opis, zapisy, bilety, nagranie i JSON-LD. Ani jeden z tych bloków
//     nie zmienił zachowania; zmienił plik.
//
// `<Outlet />` JEST OBOWIĄZKOWY I BRAMKA GO PILNUJE. W TanStack Router `Match`
// renderuje ALBO `component`, ALBO `<Outlet />` - nigdy oba. Rodzic z własnym
// komponentem, który nie woła `<Outlet />`, montuje się sam, a dzieci zostają
// w drzewie tras nieosiągalne z przeglądarki. Dokładnie to stało się kiedyś
// `/events` (patrz `src/routes/__tests__/parentRoutesRenderOutlet.gate.test.ts`).
//
// `events.$slug_.register` I `events.$slug_.manage` TEJ POWŁOKI NIE DOSTAJĄ
// I TAK MA BYĆ. Podkreślnik w nazwie pliku wypina trasę z układu rodzica, więc
// obie są dziećmi `/events`, a nie `/events/$slug` (widać to w
// `routeTree.gen.ts`: `getParentRoute: () => EventsRoute`). To jest właściwe:
// formularz zapisu i samoobsługa zgłoszenia nie są zakładkami wydarzenia, tylko
// osobnymi sesjami - a pasek zakładek nad formularzem zapraszałby do wyjścia
// z niego w połowie wypełniania.
//
// BRAMKA MODUŁU STOI TUTAJ, NIE W SZEŚCIU DZIECIACH. Niezrenderowany `<Outlet />`
// to dzieci NIEZAMONTOWANE, czyli zero zapytań o menu, uczestników i program
// przy wyłączonym module. Warunek powtórzony w każdym dziecku zatrzymywałby
// rysowanie, ale nie zapytania.
import { createFileRoute, Link, notFound, Outlet, useParams } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";

import {
  eventPageHeaderQueryOptions,
  publicEventBySlugQueryOptions,
  type EventPageHeader,
  type PublicEvent,
} from "@/lib/community/publicQueries";
import { COMMUNITY_MODULES_DEFAULTS, COMMUNITY_MODULES_KEY } from "@/lib/community/modulesSettings";
import { resolveSetting, siteSettingsQueryOptions, type SettingsMap } from "@/lib/useSiteSetting";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { CommunityDisabled } from "@/components/community/CommunityDisabled";
import { DegradedDataNotice } from "@/components/molecules/DegradedDataNotice";
import { EventPortalShell } from "@/components/events/public/organisms/EventPortalShell";
import { EventTabsNav } from "@/components/events/public/organisms/EventTabsNav";
import { SponsorTrackingProvider } from "@/lib/events/sponsorTrackingReact";
import { AdAttributionCapture } from "@/components/events/public/atoms/AdAttributionCapture";
import { activeLang } from "@/lib/seo/head";
import { entitySeoHead, loadEntitySeo, type EntitySeo } from "@/lib/seo/entitySeo";
import { getRequestUrl } from "@/lib/seo/request";
import {
  buildContentHead,
  imagePreloadLinkHeaderValue,
  SITE_NAME,
  type ImagePreloadInput,
} from "@/lib/seo/meta";
import { asEventVideoPlatform, videoEmbedUrl } from "@/lib/events/eventVideoHeader";
import { staticFallbackCacheControl } from "@/lib/http/cachePolicy";
import { anyDegraded, loadResilient, resilientCacheControl } from "@/lib/ssr/resilientLoad";
import { useDegradedUntilHealed } from "@/lib/ssr/useDegradedUntilHealed";
import { appendLinkHeader, setCacheControlHeader } from "@/lib/http/responseHeaders";
import { withSsrBudget } from "@/lib/asyncBudget";
import { isTestContentSlug } from "@/lib/seo/testContent";
import { ensureI18n as ensureCommunityI18n } from "@/lib/i18n-community";
import { ensureI18n as ensureEventFrontI18n } from "@/lib/i18n-event-front";

/**
 * Lekka projekcja nagłówka pod `head()`. Pełny wiersz jedzie raz - w
 * dehydratowanym cache React Query - a tutaj zostaje tylko to, czego potrzebuje
 * synchroniczna funkcja `head()`. Ten sam podział, co w `events.index.tsx`.
 */
interface EventHeadData {
  readonly slug: string;
  readonly titlePl: string;
  readonly titleEn: string;
  readonly descriptionPl: string | null;
  readonly descriptionEn: string | null;
  readonly cover: string | null;
  readonly publishedAt: string | null;
  readonly seo: EntitySeo | null;
}

interface EventShellLoaderData {
  readonly headEvent: EventHeadData | null;
  /** Wydarzenie nie dojechało w budżecie SSR - body pokazuje uczciwy komunikat. */
  readonly degraded: boolean;
}

/** Fallbacki zdegradowanego renderu (patrz lib/ssr/resilientLoad). */
const NO_EVENT: PublicEvent | null = null;
const NO_HEADER: EventPageHeader | null = null;

/**
 * Wspólny termin ŻĄDANIA powłoki. Powłoka stoi pod SIEDMIOMA podstronami, więc
 * każdy jej niezabudżetowany odczyt mnoży się przez siedem wejść.
 */
const EVENT_SHELL_SSR_BUDGET_MS = 1_400;

/**
 * Krótki termin BRAMKI MODUŁU. `site_settings` grzeje równolegle loader
 * korzenia, więc 300 ms wystarcza na dołączenie się do jego fetcha; po tym
 * czasie wchodzą `COMMUNITY_MODULES_DEFAULTS` z kodu. Konfiguracja NIE MOŻE
 * blokować treści - wcześniej stało tu gołe `await ensureQueryData`, więc zwis
 * tabeli ustawień wstrzymywał cały moduł wydarzeń aż do watchdoga SSR.
 */
const EVENT_SETTINGS_BUDGET_MS = 300;

export const Route = createFileRoute("/events/$slug")({
  // LOADER, KTÓREGO TA TRASA NIE MIAŁA - i to nie było przyspieszenie, tylko
  // brak treści. `useQuery` w komponencie nie startuje na serwerze fetcha, więc
  // SSR-owy HTML CAŁEGO modułu `/events/$slug` (powłoka + 7 podstron) nie
  // zawierał ani wydarzenia, ani `<Outlet />`, ani węzła schema.org/Event -
  // wyłącznie stan przejściowy, a po hydratacji akapit „nie udało się
  // załadować". Ten HTML wchodził potem do NES Edge Cache na 24 h, a `head()`
  // był zahardkodowany, więc KAŻDE wydarzenie serwisu dzieliło jeden tytuł,
  // jeden opis i jeden obraz społecznościowy.
  //
  // DWA ŹRÓDŁA, DWIE RÓŻNE ROLE - i to NIE jest zdublowane zapytanie:
  //   * `event_page_header` jest SECURITY DEFINER i oddaje wiersz każdemu, kto
  //     zna slug opublikowanego wydarzenia tego najemcy; bramkę warstwy tylko
  //     ETYKIETUJE. Pusty wynik znaczy więc dokładnie jedno - wydarzenia nie ma.
  //     To jest JEDYNE poprawne wejście dla `notFound()`;
  //   * `fetchPublicEventBySlug` stoi pod RLS i niesie pola, których nagłówek
  //     nie oddaje (`host_user_id`, `status`, `early_rsvp_rank`) plus adres
  //     strukturalny do węzła JSON-LD. Jego `null` przy ISTNIEJĄCYM nagłówku
  //     znaczy „nie masz dostępu" - czyli strona 200 z zaproszeniem, nie błąd.
  // Odwrotne przypisanie ról byłoby regresją GORSZĄ od naprawianego defektu:
  // odczyt serwerowy jest zawsze anonimowy, więc 404 oparte na zapytaniu pod RLS
  // zamieniłoby każde wydarzenie `members` w twarde 404 dla uprawnionego
  // czytelnika przy przeładowaniu strony.
  //
  // Transport fail-soft: rzut z loadera dawał HTTP 500, więc blip backendu
  // wypadał z cache'a i wyglądał dla crawlera na awarię serwera.
  loader: async ({ context, params, location }): Promise<EventShellLoaderData> => {
    const deadlineAt = Date.now() + EVENT_SHELL_SSR_BUDGET_MS;
    // Termin bramki modułu liczy się TYLKO w renderze serwerowym (patrz
    // docblock `withSsrBudget`): przy nawigacji SPA powolne `site_settings`
    // zamrażałoby `COMMUNITY_MODULES_DEFAULTS` na całe życie dopasowania, a
    // domyślka `events_enabled` potrafi schować powłokę razem z siedmioma
    // podstronami. W przeglądarce `settings === undefined` znaczy więc
    // wyłącznie ODRZUCONY odczyt.
    await withSsrBudget(
      context.queryClient.ensureQueryData(siteSettingsQueryOptions).catch(() => undefined),
      EVENT_SETTINGS_BUDGET_MS,
      deadlineAt,
    );
    const settings = context.queryClient.getQueryData<SettingsMap>(
      siteSettingsQueryOptions.queryKey,
    );
    const modules = resolveSetting(settings, COMMUNITY_MODULES_KEY, COMMUNITY_MODULES_DEFAULTS);
    // Moduł wyłączony: `<Outlet />` się nie renderuje, więc nie ma po co grzać
    // ani wydarzenia, ani nagłówka.
    if (!modules.events_enabled) return { headEvent: null, degraded: false };

    // RÓWNOLEGLE, nie sekwencyjnie: budżety biegną współbieżnie, więc dwa wolne
    // zapytania kosztują tyle co jedno (patrz komentarz przy `anyDegraded`).
    const [header, event, seo] = await Promise.all([
      loadResilient(
        context.queryClient,
        // "anon": dokument SSR jest anonimową skorupą, a to jest ten sam klucz,
        // który czyta przegląd (`user?.id ?? "anon"`) - zero dodatkowych
        // round-tripów po hydratacji dla czytelnika NIEZALOGOWANEGO. Dla
        // zalogowanego klucz jest inny (`user.id`), więc jeden refetch po
        // hydratacji jest tu z założenia - nagłówek jest personalizowany.
        eventPageHeaderQueryOptions(params.slug, "anon"),
        NO_HEADER,
        { deadlineAt, label: `event-header:${params.slug}` },
      ),
      loadResilient(context.queryClient, publicEventBySlugQueryOptions(params.slug), NO_EVENT, {
        deadlineAt,
        label: `event:${params.slug}`,
      }),
      loadEntitySeo(context.queryClient, "event", params.slug, deadlineAt),
    ]);
    const degraded = anyDegraded(header, event);
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(
        resilientCacheControl(degraded, staticFallbackCacheControl(seo.degraded)),
      );
    // `notFound()` WYŁĄCZNIE z CZYSTEGO odczytu. `degraded` znaczy „nie wiemy",
    // a 404 z niewiedzy wyrzuciłoby żywe wydarzenie z indeksu na dobę.
    if (!degraded && header.data === null) throw notFound();

    // WPIS ANONIMOWY NIE MOŻE ZOSTAĆ WYDANY ZALOGOWANEMU JAKO ŚWIEŻY.
    //
    // Znalezione w recenzji Codeksa na PR #314 (P1), potwierdzone sondą na
    // query-core 5.102.8. Mechanizm, ogniwo po ogniwie:
    //   * `publicEventBySlugQueryOptions` ma klucz BEZ widza
    //     (`["public-event", slug]`) i `staleTime: 60_000`;
    //   * odczyt serwerowy jest ZAWSZE anonimowy (`previewAuthStorage` zwraca
    //     `undefined` bez `window`, więc gotrue nie ma sesji, a PostgREST leci
    //     na kluczu publikowalnym), a RLS `events public read` oddaje wiersz
    //     wyłącznie dla `visibility='public' AND COALESCE(min_tier_rank,0)=0`;
    //   * dla wydarzenia za bramką warstwy odczyt anonimowy daje więc `null`,
    //     a `loadResilient` widzi `success` z `data !== undefined`, czyli
    //     dehydratuje ten `null` ze STEMPLEM CZASU SERWERA;
    //   * `notFound()` nie leci, bo nagłówek definerowy wiersz ma - i tak ma
    //     być, wydarzenie ISTNIEJE;
    //   * po hydratacji `EventShellBody` czyta ten `null` i zwraca upsell
    //     PRZED `<Outlet />`, więc padają wszystkie zakładki naraz;
    //   * nic tego nie unieważnia: `useAuth.reauthorizeContent` obejmuje
    //     `["public","resolved"]` i `["unlocked-body"]`, a przy przeładowaniu
    //     leci `INITIAL_SESSION`, dla którego `reauthorizeContent` jest
    //     świadomie POMIJANE.
    // ZMIERZONE sondą: dokument w wieku 5 s i 59 s -> `queryFn` wołany ZERO
    // razy, dane zostają `null` na zawsze; dokument w wieku 300 s -> jeden
    // refetch i widoczny przeskok upsell -> treść. Czyli dla wydarzenia za
    // bramką (a to są strony o najmniejszym ruchu, więc dominuje MISS cache'a)
    // uprawniony członek dostawał zaproszenie do planów bez wyjścia.
    //
    // NAPRAWA NIE JEST TĄ, KTÓRĄ ZAPROPONOWAŁ RECENZENT, i to jest świadome.
    // Dołożenie widza do klucza cofnęłoby cały zysk punktu 4: serwer umie
    // rozgrzać wyłącznie wariant anonimowy, więc KAŻDY zalogowany czytelnik
    // hydratowałby się w PUDŁO cache'a, `useSuspenseQuery` niżej zawieszałby
    // się bez danych i strumieniowana powłoka znowu zniknęłaby za fallbackiem -
    // dokładnie defekt, który ta gałąź naprawia, tylko zawężony do
    // zalogowanych. Do tego `edgeTtlCache` kluczuje wpisy PO HOŚCIE NAJEMCY,
    // więc zapytanie z widzem w kluczu i tak zostałoby wypełnione wpisem
    // pobranym pod inną tożsamością.
    //
    // Zamiast tego jedna gałąź: „odczyt anonimowy nie oddał nic dla wydarzenia,
    // które PROWADNIE ISTNIEJE" znaczy „nie wiem, czy ten czytelnik ma dostęp"
    // - więc wpis rodzi się PRZETERMINOWANY, tym samym `{ updatedAt: 0 }`,
    // którym `resilientLoad` zasiewa swoje fallbacki. Wpis zostaje `success`,
    // więc `useSuspenseQuery` nadal rozstrzyga się w SSR bez zawieszenia
    // (sprawdzone: `wouldSuspend: false` w każdym scenariuszu sondy), HTML dla
    // gościa nie zmienia się ani o bajt, a po hydratacji leci DOKŁADNIE JEDEN
    // refetch - już z odtworzoną sesją, więc członek dostaje wiersz.
    // Ścieżka szczęśliwa (wydarzenie publiczne, wiersz jest) nie płaci nic.
    if (!degraded && header.data !== null && event.data === null) {
      context.queryClient.setQueryData(publicEventBySlugQueryOptions(params.slug).queryKey, null, {
        updatedAt: 0,
      });
    }
    const h = header.data;
    // PRELOAD LCP OKŁADKI WYDARZENIA - tylko wtedy, gdy okładka NAPRAWDĘ
    // zostanie namalowana. Trzy warunki, każdy odcina zmarnowane pobranie:
    //   * tylko PRZEGLĄD (`/events/<slug>`), bo baner rysuje wyłącznie
    //     `events.$slug.index.tsx`; sześć pozostałych zakładek dzieli tę
    //     powłokę i tam ten obraz nie istnieje;
    //   * tylko przy BRAKU nagłówka wideo - `EventVideoHeader` zastępuje wtedy
    //     okładkę iframe'em (ta sama funkcja `videoEmbedUrl`, więc decyzja jest
    //     jedna, nie dwie rozjeżdżające się);
    //   * tylko gdy anonimowy odczyt oddał wiersz - dla wydarzenia za bramką
    //     warstwy body renderuje zaproszenie, a nie baner.
    // PARYTET: komponent maluje zwykłe `<img src>` BEZ `srcSet`, więc deskryptor
    // niesie sam `href`; para srcset/sizes wskazywałaby inny kandydat niż
    // malowany i podwoiłaby pobranie.
    // DROGA: WYŁĄCZNIE nagłówek HTTP `Link` (utrwalany przez NES Edge Cache na
    // HIT/STALE; droga do 103 Early Hints). Do `<head>` preload wstawia sam
    // React 19: `<img fetchPriority="high">` okładki w powłoce dostaje
    // automatyczny `<link rel="preload" as="image">` z kluczem `src` - tym samym
    // surowym `cover_url`, więc działa też na dokumencie z cache'u bez nagłówków.
    // Link z `head()` był jego duplikatem (`documentPreloadDuplicates`, jak
    // w archiwach - `blog.index.tsx`), dlatego deskryptor NIE wraca w danych.
    // Za bramką: wartość czyta wyłącznie nagłówek (roadmapa §9.5, J1).
    const coverPreload =
      import.meta.env.SSR || import.meta.env.DEV
        ? overviewCoverPreload(location.pathname, params.slug, event.data)
        : null;
    if ((import.meta.env.SSR || import.meta.env.DEV) && coverPreload)
      appendLinkHeader(imagePreloadLinkHeaderValue(coverPreload));
    return {
      degraded,
      headEvent:
        h === null
          ? null
          : {
              slug: h.slug,
              titlePl: h.title_pl,
              titleEn: h.title_en,
              descriptionPl: h.description_pl,
              descriptionEn: h.description_en,
              cover: h.cover_url,
              publishedAt: h.published_at,
              seo: seo.data,
            },
    };
  },
  component: EventShell,
  // `head()` JEST TERAZ STEROWANY DANYMI. Węzeł schema.org/Event ŚWIADOMIE tu
  // NIE WCHODZI: stoi w `events.$slug.index.tsx`, bo powłoka jest wspólna dla
  // siedmiu zakładek i emisja węzła tutaj rozsiałaby ten sam `Event` pod
  // siedmioma URL-ami.
  head: ({ params, loaderData }) => {
    const url = getRequestUrl() || `/events/${params.slug}`;
    const lang = activeLang(url);
    const ev = loaderData?.headEvent ?? null;
    const title = ev
      ? lang === "en"
        ? ev.titleEn || ev.titlePl
        : ev.titlePl || ev.titleEn
      : lang === "en"
        ? "Event"
        : "Wydarzenie";
    const description = ev
      ? (lang === "en"
          ? ev.descriptionEn || ev.descriptionPl
          : ev.descriptionPl || ev.descriptionEn) ||
        (lang === "en"
          ? "Community event details, RSVP and live link."
          : "Szczegóły wydarzenia, zapis i link do transmisji.")
      : lang === "en"
        ? "Community event details, RSVP and live link."
        : "Szczegóły wydarzenia, zapis i link do transmisji.";
    const head = buildContentHead({
      url,
      lang,
      type: "article",
      title,
      // Marka w tytule karty przeglądarki i w SERP; `og:title` zostaje krótki.
      documentTitle: `${title} - ${SITE_NAME}`,
      description,
      ...(ev?.cover ? { image: ev.cover } : {}),
      ...(ev?.publishedAt ? { publishedAt: ev.publishedAt } : {}),
      // Wydarzenie TESTOWE (`test-*`/`e2e-*`, zakładane przez testy e2e jako
      // opublikowane) nigdy nie jest indeksowalne - ta sama reguła co strony
      // CMS i sekcja `events` mapy XML (`lib/seo/testContent.ts`).
      ...(isTestContentSlug(params.slug) ? { robots: "noindex, nofollow" } : {}),
      // Zakaz indeksowania z panelu obejmuje wszystkie zakładki: żadna nie
      // wysyła własnego `robots`. Tytuł i opis nadpisuje dopiero przegląd.
      ...entitySeoHead(ev?.seo, lang),
    });
    // Preload okładki NIE idzie przez `head()`: `<link>` w dokumencie wstawia
    // React 19 z `<img fetchPriority="high">` w `EventVideoHeader` (ten sam
    // klucz `src`), a nagłówek HTTP `Link` dokłada loader. Link stąd trafiał do
    // `<head>` bez deduplikacji, czyli jako drugi, identyczny preload.
    return head;
  },
});

/**
 * Deskryptor preloadu okładki przeglądu wydarzenia albo `null`. Wydzielone
 * z loadera, bo to CZYSTA decyzja (trzy warunki, zero I/O) - i dzięki temu
 * testowalna bez montowania trasy.
 */
function overviewCoverPreload(
  pathname: string,
  slug: string,
  event: PublicEvent | null,
): ImagePreloadInput | null {
  if (event === null) return null;
  const cover = event.cover_url;
  if (!cover || cover.trim() === "") return null;
  // Ostatni segment zamiast prefiksu: adres bywa poprzedzony językiem
  // (`/en/events/<slug>`), a zakładki dokładają własny segment.
  const segments = pathname.replace(/\/+$/, "").split("/");
  const last = segments[segments.length - 1] ?? "";
  let decoded = last;
  try {
    decoded = decodeURIComponent(last);
  } catch {
    /* nie-URI w adresie - porownujemy surowy segment */
  }
  if (decoded !== slug) return null;
  if (videoEmbedUrl(asEventVideoPlatform(event.video_header_platform), event.video_header_id ?? ""))
    return null;
  return { href: cover };
}

function EventShell() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureCommunityI18n();
  ensureEventFrontI18n();
  const modules = useCommunityModules();
  const { slug } = Route.useParams();

  if (!modules.events_enabled) return <CommunityDisabled />;
  // Atrybucja kampanii i krok lejka „wizyta” - atom bez wyglądu, praca w
  // efektach po hydratacji (HTML nie zależy od `?gclid`/`utm_*`, które są poza
  // kluczem cache dokumentów). Obok ciała, nie w nim: ma działać także na
  // gałęzi zdegradowanej i przy bramce warstwy.
  return (
    <>
      <AdAttributionCapture eventSlug={slug} />
      <EventShellBody />
    </>
  );
}

/**
 * Ciało powłoki wydzielone, bo `useSuspenseQuery` nie zna opcji `enabled`:
 * bramkę modułu rozstrzyga rodzic (przy wyłączonym module loader nie grzeje
 * zapytania, a to ciało się nie montuje). Ten sam podział stoi w
 * `events.index.tsx`.
 *
 * GAŁĄŹ DEGRADACJI ZJECHAŁA TUTAJ Z RODZICA i to nie jest kosmetyka.
 * Zdegradowany loader ZASIAŁ wydarzenie (`null` ze stemplem `updatedAt: 0`),
 * więc `useSuspenseQuery` niżej rozstrzyga się bez zawieszenia - a dopóki
 * komunikat stał NAD tym odczytem, nikt nie był obserwatorem tego klucza:
 * `refetchOnMount` nie miał czego odpalić i degradacja zamarzała do kolejnej
 * nawigacji. Komunikat POD odczytem leczy się sam (patrz
 * `lib/ssr/useDegradedUntilHealed.ts`).
 */
function EventShellBody() {
  const { slug } = useParams({ from: "/events/$slug" });
  const { t, i18n } = useTranslation();
  const lang = (i18n.language.startsWith("en") ? "en" : "pl") as "pl" | "en";
  const { degraded: ssrDegraded } = Route.useLoaderData();
  // TEN SAM KLUCZ, CO W PRZEGLĄDZIE I W POZOSTAŁYCH ZAKŁADKACH - loader
  // rozgrzał go przez `ensureQueryData`, więc `useSuspenseQuery` rozstrzyga się
  // synchronicznie i w SSR, i po hydratacji. Przekazywanie wydarzenia przez
  // kontekst trasy dałoby drugie źródło tej samej migawki.
  const { data } = useSuspenseQuery(publicEventBySlugQueryOptions(slug));
  const { degraded, retry } = useDegradedUntilHealed(
    publicEventBySlugQueryOptions(slug).queryKey,
    ssrDegraded,
  );

  // Render ZDEGRADOWANY mówi prawdę zamiast udawać brak wydarzenia, i ma
  // przycisk ponowienia. Nagłówek `no-store` ustawił już loader, więc ten HTML
  // nie zamarza na brzegu (patrz lib/http/responseHeaders - dyrektywa trasy).
  if (degraded) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-12">
        <DegradedDataNotice variant="page" onRetry={retry} />
      </div>
    );
  }

  // NIE MA JUŻ EKRANU „nie udało się załadować". Brak wydarzenia rozstrzygnął
  // loader (`notFound()` na pustym nagłówku definerowym), a awarię transportu -
  // gałąź `degraded` wyżej. `null` tutaj znaczy więc DOKŁADNIE JEDNO: RLS
  // ucięło wiersz adresatowi bramki warstwy. Adresat bramki ma dostać
  // zaproszenie, nie komunikat błędu.
  if (data === null) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-12">
        <p className="text-muted-foreground">{t("community.events.tierRequiredGeneric")}</p>
        <Link to="/pricing" className="mt-4 inline-block text-sm text-primary">
          {t("community.events.tierUpgradeCta")}
        </Link>
      </div>
    );
  }

  const ev = data;
  const title = lang === "en" ? ev.title_en || ev.title_pl : ev.title_pl || ev.title_en;

  return (
    // CHROME RYSUJE `EventPortalShell`, nie ten plik. Zakres brandingu, powrót,
    // nazwa wydarzenia i miejsce na pasek zakładek żyją tam, bo DOKŁADNIE TEN
    // rysunek musi pokazać także podgląd w studiu - a dopóki mieszkał tutaj,
    // podgląd przepisywał go po swojemu i rozjeżdżał się cicho. Pilnuje tego
    // bramka `eventPreviewPublicParity.gate.test.tsx`.
    //
    // POWRÓT I NAZWA WCHODZĄ SLOTAMI, bo to jedyna różnica między stroną
    // a podglądem, która jest ZAMIERZONA: tutaj są odnośnikami routera,
    // w podglądzie napisami (klik wyprowadzałby redaktora ze studia).
    //
    // Pasek zakładek bierze pozycje z `event_menu` (już przefiltrowane po
    // grupach zapisu wołającego) plus „Strona główna”, której w menu nie ma.
    <EventPortalShell
      branding={ev.branding}
      backSlot={
        <Link
          to="/events"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("community.events.backToList")}
        </Link>
      }
      titleSlot={
        <Link
          to="/events/$slug"
          params={{ slug }}
          className="text-sm font-semibold text-foreground hover:underline"
        >
          {title}
        </Link>
      }
      tabsSlot={<EventTabsNav slug={slug} />}
      stickyTabs
    >
      {/* POMIAR EKSPOZYCJI SPONSORÓW (raport dla sponsora) obejmuje WYŁĄCZNIE
          publiczne zakładki wydarzenia. Podgląd w studiu rysuje te same
          komponenty bez tego dostawcy, więc nie nabija wyświetleń. Dostawca
          nie zmienia znaczników - obserwatory rejestrują się w efektach, po
          zgodzie marketingowej. */}
      <SponsorTrackingProvider eventSlug={slug}>
        <Outlet />
      </SponsorTrackingProvider>
    </EventPortalShell>
  );
}
