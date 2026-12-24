import { useDegradedUntilHealed } from "@/lib/ssr/useDegradedUntilHealed";
import { createFileRoute, Link } from "@tanstack/react-router";
import { uiLang } from "@/lib/i18n/format";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  podcastBySlugQueryOptions,
  podcastSettingsQueryOptions,
  showEpisodesQueryOptions,
  episodePeopleQueryOptions,
} from "@/lib/queries/podcasts";
import { supabase } from "@/integrations/supabase/client";
import { PODCAST_SHOW_FIELDS } from "@/lib/queries/podcasts";
import type {
  Podcast,
  PodcastPerson,
  PodcastResource,
  PodcastSettings,
  PodcastShow,
} from "@/lib/podcast/types";
import { holdCrawlerWithoutContent } from "@/lib/ssr/crawlerContentGate";
import { anyDegraded, loadResilient, resilientCacheControl } from "@/lib/ssr/resilientLoad";
import { notFoundIfClean } from "@/lib/ssr/notFoundIfClean";
import { DegradedDataNotice } from "@/components/molecules/DegradedDataNotice";
import { PodcastPlayer } from "@/components/atoms/PodcastPlayer";
import { Mic, Quote as QuoteIcon, Copy, Check } from "@/lib/lucide-shim";
import { ExternalLink } from "lucide-react";
import {
  podcastTitle,
  podcastEpisodeLabel,
  formatDuration,
  personRoleLabel,
  parseChapters,
  parseQuotes,
  parseResources,
  showTitle,
} from "@/lib/podcast/types";
import { safeJsonLd } from "@/lib/seo/jsonld";
import { activeLang } from "@/lib/seo/head";
import {
  SITE_CANONICAL_ORIGIN,
  buildContentHead,
  feedAlternateLink,
  imagePreloadLinkHeaderValue,
  siteDescription,
  splitUrl,
  type ImagePreloadInput,
} from "@/lib/seo/meta";
import { appendLinkHeader, setCacheControlHeader } from "@/lib/http/responseHeaders";
import { getRequestUrl } from "@/lib/seo/request";
import { sanitizeHtml } from "@/lib/sanitize";
import { buildAvatarSrc } from "@/lib/cropSizes";
import { pickLocalized, pickPair } from "@/lib/i18n/pickLocalized";
import { ensureI18n as ensurePodcastsI18n } from "@/lib/i18n-podcasts";

/**
 * Fallbacki renderu zdegradowanego dla trzech odczytow WTORNYCH loadera.
 * `loadResilient` zasiewa je z `updatedAt: 0`, wiec przegladarka dociaga je po
 * montazu i strona sama sie leczy, gdy backend wroci.
 */
const NO_SETTINGS: PodcastSettings | null = null;
const NO_PARENT_SHOW: PodcastShow | null = null;
const NO_PEOPLE: PodcastPerson[] = [];
/** Odcinek bez `show_id` - nie ma czego czytac, wiec render jest CZYSTY. */
const SHOW_NOT_APPLICABLE = { data: null, degraded: false } as const;

/**
 * JEDEN termin ZADANIA na caly loader. Odczyt TOZSAMOSCI odcinka jest
 * szeregowy z koniecznosci (klucze obsady i programu nadrzednego niosa `id`
 * i `show_id` znane dopiero z niego), wiec bez terminu ABSOLUTNEGO budzety
 * sumowalyby sie: tozsamosc + najwolniejsze z trzech zapytan wtornych.
 */
const EPISODE_SSR_BUDGET_MS = 1_500;

/**
 * Fallback TOZSAMOSCIOWY. `null` jest tu WYLACZNIE wartoscia zasiewu - o tym,
 * czy odcinek istnieje, decyduje flaga `degraded` (lib/ssr/notFoundIfClean.ts).
 */
const NO_EPISODE: Podcast | null = null;

export const Route = createFileRoute("/podcast/$slug")({
  loader: async ({ context, params }) => {
    const deadlineAt = Date.now() + EPISODE_SSR_BUDGET_MS;
    // Gole `ensureQueryData` zamienialo KAZDY blip bazy odcinkow w HTTP 500 na
    // zaindeksowanej stronie. `loadResilient` oddaje sterowanie sam i nigdy nie
    // rzuca, a `notFoundIfClean` pilnuje, ze 404 leci WYLACZNIE z odczytu
    // CZYSTEGO - niewiedza nie ma prawa wypisac odcinka z indeksu.
    const identity = await loadResilient(
      context.queryClient,
      podcastBySlugQueryOptions(params.slug),
      NO_EPISODE,
      { deadlineAt, label: `podcast-episode:${params.slug}` },
    );
    const data = notFoundIfClean(identity);
    if (data === null) {
      if (import.meta.env.SSR || import.meta.env.DEV)
        setCacheControlHeader(resilientCacheControl(true));
      if (import.meta.env.SSR || import.meta.env.DEV) holdCrawlerWithoutContent(true);
      return { podcast: null, degraded: true };
    }
    // Preload LCP okładki odcinka - WYŁĄCZNIE nagłówek HTTP `Link` (fetch przed
    // parsowaniem HTML, utrwalany przez NES Edge Cache na HIT/STALE; droga do
    // 103 Early Hints). Do `<head>` preload wstawia sam React 19: okładka jest
    // `<img fetchPriority="high">` w powłoce, więc dostaje automatyczny
    // `<link rel="preload" as="image">` z kluczem `src`. Drugi, identyczny link
    // z `head()` był jego duplikatem (`documentPreloadDuplicates`; jak
    // w archiwach, `blog.index.tsx`), więc loader nie zwraca już deskryptora.
    // Render to zwykłe <img src> bez srcSet, więc deskryptor niesie sam `href`
    // (para srcset/sizes wskazywałaby inny wariant niż malowany i podwoiłaby
    // pobranie).
    // PARYTET: ten sam buildAvatarSrc(…, 128) co w malowanym <img> - okładka
    // renderuje się w polu 128x128, więc preload/paint schodzą na ~256 px
    // wariant ze Storage zamiast pełnowymiarowego oryginału na wysokim
    // priorytecie (URL-e spoza Supabase przechodzą bez zmian).
    // Za bramką: wartość czyta wyłącznie nagłówek (roadmapa §9.5, J1).
    const coverPreload: ImagePreloadInput | null =
      (import.meta.env.SSR || import.meta.env.DEV) && data.cover_image_url
        ? { href: buildAvatarSrc(data.cover_image_url, 128) }
        : null;
    if ((import.meta.env.SSR || import.meta.env.DEV) && coverPreload)
      appendLinkHeader(imagePreloadLinkHeaderValue(coverPreload));

    // N5 - TRESC NAD ZGIECIEM JEDZIE Z LOADEREM, NIE PO HYDRATACJI.
    // Nazwa programu w nadtytule, wariant odtwarzacza (`sticky` przykleja pasek
    // do dolu ekranu, wiec decyduje o UKLADZIE strony) i lista prowadzacych sa
    // malowane nad zgieciem. Dopoki czytal je wylacznie `useQuery`, kazde z nich
    // bylo osobnym round-tripem PO hydratacji: crawler ich nie widzial, a
    // czytelnik widzial przeskok ukladu. Zasiew jedzie do przegladarki
    // w dehydrowanym cache zapytan, wiec `useQuery` w komponencie NIE ponawia
    // swiezego wpisu - liczba odczytow sie nie zmienia, zmienia sie ich FALA.
    // ZMIERZONE (podcastEpisodeRoute.test.tsx): 1 loader + 4 klient -> 4 loader
    // + 1 klient.
    //
    // KAZDY z tych trzech odczytow jest WTORNY, wiec idzie przez
    // `loadResilient`, ktory nigdy nie rzuca: gole `ensureQueryData` zamienialo
    // by blip na tabeli ustawien odtwarzacza w HTTP 500 na dzialajacym odcinku.
    // Trzy budzety biegna ROWNOLEGLE, wiec wall-clock to jeden budzet, nie trzy.
    //
    // ODRZUCONE SWIADOMIE: `showEpisodesQueryOptions` (kafelki "wiecej z tego
    // programu") zostaje klienckie. To jedyne zapytanie tej trasy, ktore ciagnie
    // do 500 wierszy pelnego `PODCAST_FIELDS` - razem z transkrypcjami i
    // notatkami - zeby zbudowac cztery kafelki POD cala trescia. Przeniesienie
    // go do loadera wymienia jeden round-trip po hydratacji na setki kilobajtow
    // w ladunku SSR kazdego czytelnika, w tym tych, ktorzy do rekomendacji nigdy
    // nie doscrolluja.
    const [settings, parentShow, people] = await Promise.all([
      loadResilient(context.queryClient, podcastSettingsQueryOptions, NO_SETTINGS, {
        deadlineAt,
        label: "podcast-settings",
      }),
      data.show_id
        ? loadResilient(context.queryClient, showByIdQueryOptions(data.show_id), NO_PARENT_SHOW, {
            deadlineAt,
            label: `podcast-parent-show:${data.show_id}`,
          })
        : SHOW_NOT_APPLICABLE,
      loadResilient(context.queryClient, episodePeopleQueryOptions(data.id), NO_PEOPLE, {
        deadlineAt,
        label: `podcast-episode-people:${data.id}`,
      }),
    ]);
    // Render zdegradowany NIE MOZE utrwalic sie na brzegu CDN: kolejni czytelnicy
    // dostawaliby odcinek bez nazwy programu i bez prowadzacych przez cale okno
    // swiezosci. Czysty render zostaje przy domyslnej polityce trasy.
    if (anyDegraded(settings, parentShow, people)) {
      if (import.meta.env.SSR || import.meta.env.DEV)
        setCacheControlHeader(resilientCacheControl(true));
    }
    return { podcast: data, degraded: false };
  },
  head: ({ loaderData }) => {
    const p = loaderData?.podcast;
    if (!p) return { meta: [{ title: "Podcast" }] };
    const url = getRequestUrl() || `/podcast/${p.slug}`;
    const lang = activeLang(url);
    // TYTUŁ I ZAJAWKA W JĘZYKU ADRESU - tymi samymi pickerami, co nagłówek
    // `<h1>` i lead w komponencie. Do 2026-10-02 stało tu `title_pl ||
    // title_en`, więc `/en/podcast/...` wychodził z polskim `<title>`,
    // `og:title`, opisem i nazwą w JSON-LD nad angielską treścią strony
    // (a `hreflang` obiecywał wersję angielską).
    const title = podcastTitle(p, lang) || "Podcast";
    const origin = splitUrl(url).origin || SITE_CANONICAL_ORIGIN;
    // Odcinek bez zajawki: opis marki zamiast pustego <meta name="description">
    // (stary ręczny head w ogóle pomijał wtedy ten tag - fallback jest lepszy
    // dla SERP niż brak i niż pusty content).
    const excerpt = pickLocalized(p, "excerpt", lang).slice(0, 300);
    const description = excerpt || siteDescription(lang, origin);
    // Pełny kontrakt <head> przez buildContentHead (canonical, hreflang,
    // twitter:card, og:url, og:image z fallbackiem marki) - ręczne meta go nie
    // niosły. Tytuł i opis bez zmian: documentTitle z sufiksem "· Podcast",
    // czysty tytuł w og:title/twitter:title.
    const base = buildContentHead({
      url,
      lang,
      type: "article",
      title,
      documentTitle: `${title} · Podcast`,
      description,
      image: p.cover_image_url,
      publishedAt: p.published_at,
    });
    // JSON-LD PodcastEpisode: pozwala wyszukiwarkom rozpoznać odcinek podcastu.
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "PodcastEpisode",
      name: title,
      // JSON-LD opisuje ODCINEK - opis marki tu nie należy (tylko realna zajawka).
      ...(excerpt ? { description: excerpt } : {}),
      ...(p.episode_number != null ? { episodeNumber: p.episode_number } : {}),
      ...(p.published_at ? { datePublished: p.published_at } : {}),
      // Okładka odcinka - bez niej wynik w Google nie ma miniatury podcastu.
      ...(p.cover_image_url ? { image: p.cover_image_url } : {}),
      associatedMedia: {
        "@type": "MediaObject",
        contentUrl: p.audio_url,
      },
    };
    // Autodiscovery kanału podcastu wprost ze strony odcinka - to najczęstszy
    // punkt wejścia z social mediów, a czytnik/Apple szuka <link rel="alternate">.
    // Strona odcinka zna show_id, nie slug programu, więc wskazujemy kanał
    // sieciowy (zawiera ten odcinek), a nie per-program. Preloadu okładki (LCP)
    // tu NIE ma: niesie go nagłówek `Link` loadera, a `<head>` dostaje go od
    // Reacta 19 z `<img fetchPriority="high">` (patrz loader).
    return {
      ...base,
      links: [
        ...base.links,
        feedAlternateLink({
          origin,
          feedPath: "/podcast/rss.xml",
          title: lang === "en" ? "NES Podcast - RSS" : "Podcast NES - RSS",
          lang,
        }),
      ],
      scripts: [{ type: "application/ld+json", children: safeJsonLd(jsonLd) }],
    };
  },
  // Oba komunikaty ze słownika: renderują się jak każdy inny komponent, więc
  // `t()` jest dostępne - literały były jedynymi miejscami na tej trasie, które
  // mówiły po polsku do wszystkich.
  errorComponent: () => <PodcastNotice messageKey="podcastNetwork.episodeLoadFailed" />,
  notFoundComponent: () => <PodcastNotice messageKey="podcastNetwork.episodeNotFound" />,
  component: PodcastSinglePage,
});

function playerVariant(v: string | undefined): "mini" | "full" | "sticky" {
  return v === "mini" || v === "sticky" ? v : "full";
}

/** Fetch the parent program by id (episode page arrives with show_id, not slug). */
function showByIdQueryOptions(showId: string | null) {
  return {
    queryKey: ["podcast-shows", "id", showId] as const,
    queryFn: async (): Promise<PodcastShow | null> => {
      if (!showId) return null;
      const { data, error } = await supabase
        .from("podcast_shows")
        .select(PODCAST_SHOW_FIELDS)
        .eq("id", showId)
        .eq("status", "published")
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as PodcastShow | null;
    },
    enabled: !!showId,
    staleTime: 5 * 60_000,
  };
}

/**
 * Wspólny komunikat na całą stronę dla `errorComponent`/`notFoundComponent`.
 * Osobny komponent, bo tylko wewnątrz komponentu wolno wołać `useTranslation`,
 * a oba te wejścia renderują się przed komponentem trasy.
 */
function PodcastNotice({ messageKey }: { messageKey: string }) {
  ensurePodcastsI18n();
  const { t } = useTranslation();
  return <div className="container mx-auto p-8 text-sm text-muted-foreground">{t(messageKey)}</div>;
}

/**
 * Lista linków jednej kategorii materiałów odcinka (źródła albo „powiązane").
 * Obie kolumny miały dotąd po kopii tego samego znacznika - różniły się
 * wyłącznie nagłówkiem i zbiorem wierszy. Pusta kategoria nie zostawia
 * osieroconego nagłówka.
 */
function ResourceLinks({
  heading,
  resources,
  lang,
}: {
  heading: string;
  resources: PodcastResource[];
  lang: "pl" | "en";
}) {
  if (resources.length === 0) return null;
  return (
    <div className="space-y-2">
      <h2 className="font-display text-lg">{heading}</h2>
      <ul className="space-y-1.5">
        {resources.map((r, i) => (
          <li key={i}>
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-start gap-1.5 text-sm text-primary hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{pickPair(pickLocalized(r, "label", lang), r.url)}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PodcastSinglePage() {
  const { slug } = Route.useParams();
  const { degraded: initialDegraded } = Route.useLoaderData();
  const { degraded, retry } = useDegradedUntilHealed(
    podcastBySlugQueryOptions(slug).queryKey,
    initialDegraded,
  );
  ensurePodcastsI18n();
  const { t, i18n } = useTranslation();
  const lang: "pl" | "en" = uiLang(i18n.language);

  const { data: p } = useQuery(podcastBySlugQueryOptions(slug));
  const { data: settings } = useQuery(podcastSettingsQueryOptions);
  const { data: show } = useQuery(showByIdQueryOptions(p?.show_id ?? null));
  const { data: people } = useQuery(episodePeopleQueryOptions(p?.id ?? ""));
  const { data: showEpisodes } = useQuery({
    ...showEpisodesQueryOptions(p?.show_id ?? ""),
    enabled: !!p?.show_id,
  });

  // Seek udostępniony przez odtwarzacz - rozdziały przeskakują do znacznika.
  const seekRef = useRef<((seconds: number) => void) | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const chapters = useMemo(() => parseChapters(p?.chapters), [p?.chapters]);
  const quotes = useMemo(() => parseQuotes(p?.quotes), [p?.quotes]);
  const resources = useMemo(() => parseResources(p?.resources), [p?.resources]);
  const hosts = (people ?? []).filter((x) => x.role === "host");
  const guests = (people ?? []).filter((x) => x.role === "guest");
  const recommendations = useMemo(
    () => (showEpisodes ?? []).filter((e) => e.id !== p?.id).slice(0, 4),
    [showEpisodes, p?.id],
  );

  // DEGRADACJA TOZSAMOSCI MOWI PRAWDE, nie renderuje bialej strony. `p` jest
  // wtedy zasianym `null`, a samo `return null` dawalo pusty dokument na HTTP
  // 200 - dla czytelnika nieodroznialny od awarii przegladarki.
  if (degraded) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-12">
        <DegradedDataNotice onRetry={retry} variant="page" />
      </div>
    );
  }
  if (!p) return null;

  const title = podcastTitle(p, lang);
  const ep = podcastEpisodeLabel(p, lang);
  // `pickLocalized` zamiast `a_en || a_pl`: ciąg z samych spacji liczy się jako
  // pusty, więc nie renderuje pustej sekcji notatek ani transkrypcji.
  const notes = pickLocalized(p, "show_notes", lang);
  const transcript = pickLocalized(p, "transcript", lang);
  const excerpt = pickLocalized(p, "excerpt", lang);

  const sources = resources.filter((r) => r.kind === "source");
  const related = resources.filter((r) => r.kind === "related");
  // Platformy subskrypcji jako DANE, nie cztery skopiowane kotwice - ta sama
  // kolejność i ten sam znacznik, co dotąd; pusty adres po prostu wypada.
  const subscribeLinks = [
    { label: "Spotify", url: settings?.spotify_url },
    { label: "Apple Podcasts", url: settings?.apple_url },
    { label: "Google", url: settings?.google_url },
    { label: "RSS", url: settings?.rss_url },
  ].filter((link): link is { label: string; url: string } => !!link.url);

  const copyQuote = async (text: string, attribution: string, idx: number) => {
    const body = attribution ? `„${text}" - ${attribution}` : `„${text}"`;
    try {
      await navigator.clipboard.writeText(`${body}\n\n${title}`);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx((v) => (v === idx ? null : v)), 2000);
    } catch {
      /* schowek niedostępny (np. brak HTTPS) - po cichu pomijamy */
    }
  };

  return (
    <article className="container mx-auto px-4 py-10 max-w-4xl space-y-8">
      <header className="flex flex-col sm:flex-row gap-5 sm:items-start">
        <div className="w-32 h-32 shrink-0 rounded-xl overflow-hidden border border-border bg-muted">
          {p.cover_image_url ? (
            <img
              src={buildAvatarSrc(p.cover_image_url, 128)}
              alt=""
              className="w-full h-full object-cover"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              width={128}
              height={128}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Mic className="w-10 h-10 text-muted-foreground/40" />
            </div>
          )}
        </div>
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            {show && (
              <Link
                to="/podcasts/$show"
                params={{ show: show.slug }}
                className="text-primary font-semibold hover:underline"
              >
                {showTitle(show, lang)}
              </Link>
            )}
            {show && ep && <span aria-hidden>·</span>}
            {ep && <span>{ep}</span>}
          </div>
          <h1 className="font-display text-3xl lg:text-4xl">{title}</h1>
          {excerpt && <p className="text-lg text-muted-foreground">{excerpt}</p>}
          <div className="text-xs text-muted-foreground">{formatDuration(p.duration_seconds)}</div>
        </div>
      </header>

      <PodcastPlayer
        src={p.audio_url}
        title={title}
        coverUrl={p.cover_image_url}
        initialDuration={p.duration_seconds}
        variant={playerVariant(settings?.default_player_variant)}
        showSpeed={settings?.show_speed_control ?? true}
        lang={lang}
        registerSeek={(fn) => {
          seekRef.current = fn;
        }}
      />

      {subscribeLinks.length > 0 && (
        <nav className="flex flex-wrap gap-2 text-xs">
          {subscribeLinks.map((link) => (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-full border border-border hover:bg-muted"
            >
              {link.label}
            </a>
          ))}
        </nav>
      )}

      {(hosts.length > 0 || guests.length > 0) && (
        <section className="space-y-3">
          <h2 className="font-display text-xl">{t("podcastNetwork.peopleHeading")}</h2>
          <div className="flex flex-wrap gap-3">
            {[...hosts, ...guests].map((person) => {
              const inner = (
                <>
                  {person.profile_avatar_url ? (
                    <img
                      src={buildAvatarSrc(person.profile_avatar_url, 36)}
                      alt=""
                      className="w-9 h-9 rounded-full object-cover border border-border"
                      loading="lazy"
                      decoding="async"
                      width={36}
                      height={36}
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-full bg-muted flex items-center justify-center">
                      <Mic className="w-4 h-4 text-muted-foreground" />
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block text-sm font-medium leading-tight truncate">
                      {person.display_name}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      {personRoleLabel(person.role, lang)}
                    </span>
                  </span>
                </>
              );
              const cls =
                "flex items-center gap-2 px-3 py-1.5 rounded-full border border-border max-w-full";
              if (person.profile_slug) {
                return (
                  <Link
                    key={person.id}
                    to="/author/$slug"
                    params={{ slug: person.profile_slug }}
                    className={`${cls} hover:bg-muted`}
                  >
                    {inner}
                  </Link>
                );
              }
              if (person.url) {
                return (
                  <a
                    key={person.id}
                    href={person.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${cls} hover:bg-muted`}
                  >
                    {inner}
                  </a>
                );
              }
              return (
                <span key={person.id} className={cls}>
                  {inner}
                </span>
              );
            })}
          </div>
        </section>
      )}

      {chapters.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl">{t("podcastNetwork.chaptersHeading")}</h2>
          <ol className="divide-y divide-border border border-border rounded-lg overflow-hidden">
            {chapters.map((c, i) => {
              const label = pickLocalized(c, "title", lang);
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => seekRef.current?.(c.start)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40 transition-colors"
                  >
                    <span className="text-xs tabular-nums text-primary font-medium w-14 shrink-0">
                      {formatDuration(c.start)}
                    </span>
                    <span className="text-sm">{label || `#${i + 1}`}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {quotes.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl">{t("podcastNetwork.quotesHeading")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {quotes.map((q, i) => {
              const text = pickLocalized(q, "text", lang);
              if (!text) return null;
              return (
                <figure
                  key={i}
                  className="relative rounded-lg border border-border bg-muted/30 p-4 pr-11 space-y-2"
                >
                  <QuoteIcon className="w-5 h-5 text-primary/60" />
                  <blockquote className="text-sm leading-relaxed">{text}</blockquote>
                  {q.attribution && (
                    <figcaption className="text-xs text-muted-foreground">
                      - {q.attribution}
                    </figcaption>
                  )}
                  <button
                    type="button"
                    onClick={() => copyQuote(text, q.attribution, i)}
                    aria-label={t("podcastNetwork.copyQuote")}
                    className="absolute top-3 right-3 h-8 w-8 rounded-md border border-border bg-background flex items-center justify-center hover:bg-muted"
                  >
                    {copiedIdx === i ? (
                      <Check className="w-4 h-4 text-green-600" />
                    ) : (
                      <Copy className="w-4 h-4 text-muted-foreground" />
                    )}
                  </button>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      {notes && (
        <section className="prose prose-sm max-w-none">
          <h2 className="font-display text-xl">{t("podcastNetwork.showNotesHeading")}</h2>
          <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(notes) }} />
        </section>
      )}

      {(sources.length > 0 || related.length > 0) && (
        <section className="grid gap-6 sm:grid-cols-2">
          <ResourceLinks
            heading={t("podcastNetwork.sourcesHeading")}
            resources={sources}
            lang={lang}
          />
          <ResourceLinks
            heading={t("podcastNetwork.relatedHeading")}
            resources={related}
            lang={lang}
          />
        </section>
      )}

      {transcript && (
        <details className="border border-border rounded-lg p-4">
          <summary className="cursor-pointer font-medium">
            {t("podcastNetwork.transcriptHeading")}
          </summary>
          <div
            className="mt-3 prose prose-sm max-w-none whitespace-pre-wrap"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(transcript) }}
          />
        </details>
      )}

      {recommendations.length > 0 && (
        <section className="space-y-3 border-t border-border pt-8">
          <h2 className="font-display text-xl">{t("podcastNetwork.moreFromShowHeading")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {recommendations.map((e) => {
              const rEp = podcastEpisodeLabel(e, lang);
              return (
                <li key={e.id}>
                  <Link
                    to="/podcast/$slug"
                    params={{ slug: e.slug }}
                    className="flex gap-3 p-3 rounded-lg border border-border hover:bg-muted/40 transition-colors h-full"
                  >
                    {e.cover_image_url ? (
                      <img
                        src={buildAvatarSrc(e.cover_image_url, 56)}
                        alt=""
                        className="w-14 h-14 rounded-md object-cover border border-border shrink-0"
                        loading="lazy"
                        decoding="async"
                        width={56}
                        height={56}
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-md bg-muted flex items-center justify-center shrink-0">
                        <Mic className="w-5 h-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-0.5">
                      {rEp && (
                        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                          {rEp}
                        </div>
                      )}
                      <div className="text-sm font-medium leading-snug line-clamp-2">
                        {podcastTitle(e, lang)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatDuration(e.duration_seconds)}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </article>
  );
}
