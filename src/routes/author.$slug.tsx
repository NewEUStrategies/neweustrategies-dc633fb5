import { useDegradedUntilHealed } from "@/lib/ssr/useDegradedUntilHealed";
// Hub eksperta: /author/$slug. Nie jest to prosta wizytówka - to hub treściowy
// agregujący WSZYSTKIE relacje eksperta (stanowisko, funkcje, programy, obszary,
// kontakt bezpośredni i dla mediów, „W mediach" oraz filtrowalny zbiór
// materiałów: publikacje, raporty, wideo, podcasty, wydarzenia).
// Slug może być też UUID użytkownika (kompatybilność wsteczna).
//
// Layout hero i kolejność sekcji dziedziczone są z `expert_layout_settings`
// (per tenant) i renderowane tym samym komponentem, którego używa podgląd
// w /admin/expert-layouts - dzięki temu preview == produkcja. Ekspert (oraz
// admin tenanta) nadpisuje pojedyncze pola bezpośrednio na tej stronie
// inline-edytorem (ExpertLayoutInlineEditor, lazy) - merge nadpisań robi
// `mergeExpertLayout`, a draft edytora renderuje się na żywo tym samym torem.
import { createFileRoute, notFound, redirect, useNavigate } from "@tanstack/react-router";
import type { NotFoundRouteProps } from "@tanstack/react-router";
import { isNonAuthorMemberSlug } from "@/lib/profile/memberSlug.functions";
import { RouteErrorFallback } from "@/components/molecules/RouteErrorFallback";
import { useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";
import { useRecordProfileView } from "@/lib/network/useProfileViews";

import { PublicNotFound } from "@/components/molecules/PublicNotFound";
import { ArchiveSkeleton } from "@/components/archive/ArchiveSkeleton";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { AuthorCvSections } from "@/components/author/AuthorCvSections";
import { RecommendationsSection } from "@/components/network/RecommendationsSection";
import { FollowButton } from "@/components/FollowButton";
import { ConnectButton } from "@/components/network/ConnectButton";
import { DirectMessageButton } from "@/components/network/DirectMessageButton";
import { MutualConnectionsHint } from "@/components/network/MutualConnectionsHint";
import { NetworkDistance } from "@/components/network/organisms/NetworkDistance";
import { RequestIntroductionButton } from "@/components/network/RequestIntroductionButton";
import { AuthorMoreMenu } from "@/components/network/AuthorMoreMenu";
import { ProfileBadges } from "@/components/profile/ProfileBadges";
import { ExpertMaterialsExplorer } from "@/components/experts/ExpertMaterialsExplorer";
import { ExpertHubDetails } from "@/components/experts/ExpertHubDetails";
import { ExpertInTheNews } from "@/components/experts/ExpertInTheNews";
import { ExpertRequestButton } from "@/components/experts/ExpertRequestButton";
import { usePersonalizedSettings } from "@/hooks/usePersonalizedSettings";
import { useUserBadges } from "@/lib/profile/badges";
import { expertHubQueryOptions } from "@/lib/experts/queries";
import { expertMaterialsQueryOptions } from "@/lib/experts/materials";
import {
  filtersFromAuthorHubSearch,
  isPaginatedAuthorHubView,
  parseAuthorHubSearch,
} from "@/lib/experts/materialsSearch";
import { podcastsByProfileQueryOptions } from "@/lib/queries/podcastsByProfile";
import { PodcastEpisodeStrip } from "@/components/podcast/PodcastEpisodeStrip";
import { getRequestUrl } from "@/lib/seo/request";
import { activeLang } from "@/lib/seo/head";
import { buildContentHead, SITE_CANONICAL_ORIGIN, splitUrl } from "@/lib/seo/meta";
import { breadcrumbListJsonLd, safeJsonLd } from "@/lib/seo/jsonld";
import { withOgVersion, ogVersionFromIso } from "@/lib/seo/ogImage";
import {
  expertLayoutSettingsQueryOptions,
  ownAuthorProfileExistsQueryOptions,
} from "@/hooks/useExpertLayoutSettings";
import {
  ExpertLayoutHero,
  ExpertSectionsList,
  ExpertLayoutStyleScope,
  expertLayoutCssVars,
} from "@/components/experts/ExpertLayoutRenderer";
import {
  defaultExpertLayoutSettings,
  isSectionVisible,
  mergeExpertLayout,
  type ExpertLayoutDraft,
  type ExpertLayoutSettings,
} from "@/lib/expertLayouts";
import { isIndexableProfile, profileRobots } from "@/lib/experts/publicVisibility";
import { ensureI18n as ensureExpertsI18n } from "@/lib/i18n-experts";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import { contentCacheControl } from "@/lib/http/cachePolicy";
import { holdCrawlerWithoutContent } from "@/lib/ssr/crawlerContentGate";
import { loadResilient, resilientCacheControl } from "@/lib/ssr/resilientLoad";
import { withBudget, withSsrBudget } from "@/lib/asyncBudget";
import { isSsrRequest } from "@/lib/ssr/isSsrRequest";
import { DegradedDataNotice } from "@/components/molecules/DegradedDataNotice";
import type { ExpertHubData } from "@/lib/experts/types";

const NO_STORE = /* @__PURE__ */ contentCacheControl({ preview: true });

/**
 * Fallback zapytania tożsamościowego. `null` jest tu WYŁĄCZNIE wartością
 * zasiewu - o tym, czy profil nie istnieje, decyduje wynik zapytania, nigdy
 * ten fallback (rozróżnia je flaga `degraded`). Patrz komentarz w loaderze.
 */
const HUB_UNKNOWN: ExpertHubData | null = null;

/**
 * Wspólny termin ŻĄDANIA na wszystkie trzy fazy loadera. Fazy są szeregowe
 * z konieczności (klucz `expert_layout_settings` niesie `tenant_id` EKSPERTA,
 * znany dopiero z huba - nie tenanta hosta, więc równoległy start pod kluczem
 * hosta rozjechałby się z kluczem, który liczy komponent), a bez terminu
 * ABSOLUTNEGO ich budżety by się SUMOWAŁY.
 */
const AUTHOR_HUB_SSR_BUDGET_MS = 1_500;

/**
 * Krótki termin KONFIGURACJI layoutu. To dekoracja profilu, a nie jego treść -
 * po tym czasie wchodzą domyślki z kodu. Wcześniej stało tu gołe
 * `ensureQueryData(...).catch(() => undefined)`: `catch` bronił przed BŁĘDEM,
 * ale nie przed POWOLNOŚCIĄ (zwis czekał do watchdoga SSR), a na błędzie
 * zostawiał zapytanie w stanie `error` - `useSuspenseQuery` w komponencie
 * rzucał wtedy w fazie renderu, czyli awaria dekoracji wywracała cały profil.
 */
const AUTHOR_LAYOUT_BUDGET_MS = 300;

/**
 * Layout przyjechał w tym samym round-tripie co hub (RPC `get_expert_hub`) -
 * nie ma czego czytać, więc ta faza jest CZYSTA z definicji.
 */
const LAYOUT_SEEDED = { degraded: false } as const;

/** Domknięcie obietnicy rozgrzewki - wynik czytamy z cache'u, nie z `then`. */
function noop(): void {}

// Inline-edytor ładowany leniwie - chunk pobierają wyłącznie właściciel
// profilu i admini tenanta (publiczny gość nigdy nie widzi przycisku).
const ExpertLayoutInlineEditor = lazy(
  () => import("@/components/experts/ExpertLayoutInlineEditor"),
);

export const Route = createFileRoute("/author/$slug")({
  // Stan eksploratora materiałów (strona + filtry) żyje w URL: deep-linki,
  // SSR dokładnie żądanej strony N i działający przycisk wstecz - paginacja
  // serwerowa jak w archiwach taksonomii (?page=N), nie kliencka na komplecie.
  validateSearch: parseAuthorHubSearch,
  loaderDeps: ({ search }) => ({
    page: search.page ?? 1,
    ...filtersFromAuthorHubSearch(search),
    paginated: isPaginatedAuthorHubView(search),
  }),
  loader: async ({ params, context, deps }) => {
    const deadlineAt = Date.now() + AUTHOR_HUB_SSR_BUDGET_MS;
    const materialsOptions = expertMaterialsQueryOptions(params.slug, {
      page: deps.page,
      filters: {
        kind: deps.kind,
        topic: deps.topic,
        region: deps.region,
        program: deps.program,
        year: deps.year,
      },
    });
    // Strona materiałów nie zależy od huba (RPC sam rezolwuje slug), więc
    // jedzie równolegle zamiast doklejać kolejną falę na ścieżce TTFB.
    // `.then(noop, noop)` JUŻ TUTAJ: obietnica bywa porzucana w gałęziach
    // wcześniejszego wyjścia (degradacja, 404), a nieobsłużone odrzucenie
    // wywróciłoby proces renderu.
    const materialsPromise = context.queryClient.ensureQueryData(materialsOptions).then(noop, noop);
    // Pytanie „czy slug należy do osoby BEZ roli autora" (301 na /people)
    // zależy od sluga i od CZYTELNIKA (gość: `profiles_public` - to samo
    // źródło co hub; zalogowany: czy /people rozwiąże mu profil - migracja
    // 0053; server fn przekazuje bearer sesji, gdy jest -
    // `memberSlug.functions.ts`), ale NIE od huba, więc jedzie
    // równolegle z tożsamością - doklejone po hubie dokładało pełny
    // round-trip na ścieżkę TTFB KAŻDEGO profilu. Wynik idzie przez uchwyt-OBIEKT (wzorzec z `src/routes/$.tsx`),
    // bo termin niżej to `withSsrBudget` ze STAŁĄ widoczną dla
    // `check:ssr-budgets`. `verdict === null` = nie wiemy (błąd albo brak
    // czasu). `.then(..., noop)` JUŻ TUTAJ z tego samego powodu co przy
    // materiałach: w gałęzi degradacji obietnica jest porzucana.
    const authorRole: { verdict: boolean | null } = { verdict: null };
    const authorRolePromise = isNonAuthorMemberSlug({ data: { slug: params.slug } }).then(
      (nonAuthor) => {
        authorRole.verdict = nonAuthor;
      },
      noop,
    );
    // Hub - potrzebujemy `expert.tenant_id`, żeby dobrać właściwe
    // `expert_layout_settings` (per tenant, nie tylko dla tenanta hosta).
    //
    // To zapytanie TOŻSAMOŚCIOWE, więc degradacja NIE MOŻE dać `notFound()`:
    // profil eksperta jest treścią indeksowaną, a sfabrykowany 404 przy blipie
    // backendu wyrzuciłby go z wyników wyszukiwania. Trzy rozłączne stany:
    //   * wiersz  -> render,
    //   * `null`  -> 404 (prawda: takiego profilu nie ma),
    //   * awaria / brak czasu -> HTTP 200 `no-store` + uczciwy komunikat.
    const identity = await loadResilient(
      context.queryClient,
      expertHubQueryOptions(params.slug),
      HUB_UNKNOWN,
      { deadlineAt, label: `expert-hub:${params.slug}` },
    );
    if (identity.degraded) {
      if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
      if (import.meta.env.SSR || import.meta.env.DEV) holdCrawlerWithoutContent(true);
      return {
        hub: null,
        degraded: true,
        archiveView: { page: deps.page, paginated: deps.paginated },
      };
    }
    const data = identity.data;
    // Pytanie o rolę jest POMOCNICZE, nie tożsamościowe: jego awaria (błąd
    // RPC - handler rzuca zamiast udawać werdykt „autor", brak sieci przy
    // nawigacji SPA, walidator wejścia server fn odrzucający slug dłuższy niż
    // 200 znaków) ani jego powolność NIE MOGĄ zamienić istniejącego profilu
    // w ekran błędu. Gołe `await` robiło dokładnie to (wyjątek ->
    // `errorComponent` zamiast huba albo 404), a zawieszone RPC trzymało TTFB
    // aż do watchdoga SSR. Bez werdyktu zostaje stan sprzed przekierowania -
    // hub albo 404 - tylko bez wspólnego `Cache-Control` (niżej). Termin TYLKO
    // w SSR: w przeglądarce wynik loadera jest niezmienny, więc termin
    // zamroziłby brak przekierowania na stałe.
    await withSsrBudget(authorRolePromise, AUTHOR_HUB_SSR_BUDGET_MS, deadlineAt);
    // Osoba bez roli autora ma profil członka - trwałe przekierowanie także
    // wtedy, gdy hub zwraca dane z samego profilu (People = każdy użytkownik,
    // Author = rola nadana przez admina lub zaproszenie).
    //
    // `true` pada WYŁĄCZNIE wtedy, gdy ten czytelnik profil zobaczy (migracja
    // 0053). Gość dostaje więc 301 tylko dla członka z realną publiczną
    // obecnością (`profiles_public`, źródło huba); dla członka widocznego
    // jedynie w katalogu wewnętrznym (`discoverable`) - 404 zamiast dawnego
    // 301 na /people z bramką logowania. To ŚWIADOMY koszt: różnica 301/404
    // była wyrocznią istnienia ukrytych profili. Zalogowany przy nawigacji SPA
    // dostaje werdykt z bearerem i `true` tylko wtedy, gdy /people rozwiąże mu
    // profil (`get_member_profile`) - personel tenanta albo czytelnik profilu
    // z samą publiczną obecnością zostaje przy hubie, który widzi, zamiast
    // lądować na pustej karcie. Przy twardym wejściu (SSR bez sesji) 404
    // `AuthorHubNotFound` sprawdza ponownie po rozstrzygnięciu sesji.
    if (authorRole.verdict === true) {
      throw redirect({ to: "/people/$slug", params: { slug: params.slug }, statusCode: 301 });
    }
    if (!data) {
      if (import.meta.env.SSR || import.meta.env.DEV) setCacheControlHeader(NO_STORE);
      // W PRZEGLĄDARCE werdykt policzono już z sesją czytelnika (bearer
      // dokleja `attachSupabaseAuth`), więc `AuthorHubNotFound` nie pyta tego
      // samego czytelnika drugi raz. Werdykt SSR jest anonimowy, a brak
      // werdyktu niczego nie rozstrzyga - wtedy flagi nie ma.
      throw notFound({
        data: { verdictFromBrowser: authorRole.verdict !== null && !isSsrRequest() },
      });
    }
    const layoutOptions = expertLayoutSettingsQueryOptions(data.expert.tenant_id);
    let layout: { readonly degraded: boolean };
    if (data.layoutSettings !== undefined) {
      // RPC get_expert_hub przyniosło layout w TYM SAMYM round-tripie - zasiej
      // cache zamiast doklejać sekwencyjne zapytanie na krytycznej ścieżce
      // TTFB. `null` = potwierdzony brak wiersza -> defaulty tenanta.
      context.queryClient.setQueryData(
        layoutOptions.queryKey,
        data.layoutSettings !== null
          ? (data.layoutSettings as unknown as ExpertLayoutSettings)
          : defaultExpertLayoutSettings(data.expert.tenant_id ?? ""),
      );
      layout = LAYOUT_SEEDED;
    } else {
      // Layout to dekoracja - jego awaria nie może wywrócić całego profilu,
      // a jego powolność nie może zjeść budżetu TREŚCI. `loadResilient`
      // zasiewa domyślki tenanta pod TYM SAMYM kluczem, który liczy komponent,
      // więc `useSuspenseQuery` widzi stan `success` i nic nie rzuca.
      layout = await loadResilient(
        context.queryClient,
        layoutOptions,
        defaultExpertLayoutSettings(data.expert.tenant_id ?? ""),
        {
          budgetMs: AUTHOR_LAYOUT_BUDGET_MS,
          deadlineAt,
          label: `expert-layout:${data.expert.tenant_id ?? "current"}`,
        },
      );
    }
    // Materiały są wtórne wobec tożsamości profilu: gdy nie dojadą, hub i tak
    // ma się wyrenderować (lista dociągnie się po hydratacji). Czekamy na nie
    // POD TERMINEM - gołe `await` na tej obietnicy trzymało TTFB aż do
    // watchdoga SSR, bo `try/catch` broni przed błędem, nie przed zwisem.
    await withBudget(materialsPromise, AUTHOR_HUB_SSR_BUDGET_MS, deadlineAt);
    // Za bramką: wartość czyta wyłącznie nagłówek (roadmapa §9.5, J1).
    const materials =
      (import.meta.env.SSR || import.meta.env.DEV) &&
      context.queryClient.getQueryState(materialsOptions.queryKey)?.status !== "success";
    // Non-indexable profile robots still share the same cacheable shell.
    // `resilientCacheControl` zamiast ręcznego warunku (2026-09-13): wartość
    // jest bajt w bajt ta sama, ale bramka `check:ssr-budgets` weryfikuje
    // STRUKTURALNIE, że to sygnał degradacji wybiera `no-store` - ręczny
    // ternar przepuszczał też wersję ODWRÓCONĄ (patrz recenzja PR #357, P2).
    // Brak werdyktu o roli autora też degraduje: hub bez pewności, że nie
    // należy się 301, nie może zostać rozdany z brzegu kolejnym czytelnikom.
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(
        resilientCacheControl(materials || layout.degraded || authorRole.verdict === null),
      );
    return {
      hub: data,
      degraded: false,
      archiveView: { page: deps.page, paginated: deps.paginated },
    };
  },
  head: ({ loaderData, params }) => {
    // Render zdegradowany nie ma huba - meta schodzi do wariantu ogólnego,
    // żeby żadne pole SEO nie opisywało profilu, którego nie pobraliśmy.
    const hub = loaderData?.hub ?? null;
    const expert = hub?.expert;
    // Canonical bez parametrów eksploratora - każda strona/kombinacja filtrów
    // konsoliduje ranking na bazowym URL-u profilu (wzorzec taksonomii).
    const requestedUrl = getRequestUrl() || `/author/${params.slug}`;
    const request = new URL(requestedUrl, SITE_CANONICAL_ORIGIN);
    for (const key of ["page", "kind", "topic", "region", "program", "year"]) {
      request.searchParams.delete(key);
    }
    const url =
      request.origin === SITE_CANONICAL_ORIGIN && !requestedUrl.startsWith("http")
        ? request.pathname
        : request.toString();
    const lang = activeLang(url);
    const isEn = lang === "en";
    // `.trim() ||`, nie `??`: pusty albo biały `display_name` dawał pusty
    // `name` w Person i w ostatnim okruszku (Search Console: brakujące `name`).
    const name = expert?.display_name?.trim() || (isEn ? "Expert" : "Ekspert");
    const nameParts = (expert?.display_name ?? "").trim().split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] ?? "";
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";

    // Bio: full_bio (rozbudowany) > bio (krótki punktor). Sanityzujemy HTML,
    // znormalizowane whitespace i przycinamy do 160 znaków dla meta description.
    const bioRaw = expert
      ? ((isEn
          ? expert.full_bio_en || expert.bio_en || expert.full_bio_pl || expert.bio_pl
          : expert.full_bio_pl || expert.bio_pl || expert.full_bio_en || expert.bio_en) ?? "")
      : "";
    const bioClean = bioRaw
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    // Fallback description bazujący na obszarach ekspertyzy - dla ekspertów bez
    // uzupełnionego bio dostajemy sensowne meta zamiast pustego stringa.
    const areasLoc = (hub?.areas ?? []).map((a) => (isEn ? a.name_en : a.name_pl));
    const areasSentence = areasLoc.slice(0, 4).join(", ");
    const seoAreasTpl = isEn
      ? "{{name}} — expert in {{areas}}. Publications, commentary and appearances."
      : "Ekspert {{name}} — {{areas}}. Publikacje, komentarze i wystąpienia.";
    const seoFallbackTpl = isEn
      ? "{{name}} — expert profile at New European Strategies."
      : "Profil eksperta {{name}} w New European Strategies.";
    const fallbackDesc = areasSentence
      ? seoAreasTpl.replace("{{name}}", name).replace("{{areas}}", areasSentence)
      : seoFallbackTpl.replace("{{name}}", name);
    const description = (bioClean.slice(0, 160) || fallbackDesc).trim();

    const baseTitle = expert?.job_title
      ? `${name} - ${expert.job_title}${expert.company ? ` · ${expert.company}` : ""}`
      : name;
    // Strony >1 dostają sufiks w tytule (rozróżnialna historia/karty) - i tak
    // są noindex, więc nie rozmywają tytułu kanonicznego.
    const archivePage = loaderData?.archiveView.page ?? 1;
    const title =
      archivePage > 1
        ? `${baseTitle} ${isEn ? `(page ${archivePage})` : `(strona ${archivePage})`}`
        : baseTitle;

    // Wszystkie kanały social + WWW jako sameAs (schema.org Person).
    const sameAs = [
      expert?.website_url,
      expert?.linkedin_url,
      expert?.twitter_url,
      (expert as { facebook_url?: string | null } | undefined)?.facebook_url,
      (expert as { instagram_url?: string | null } | undefined)?.instagram_url,
      (expert as { spotify_url?: string | null } | undefined)?.spotify_url,
    ].filter((s): s is string => Boolean(s && s.trim()));

    // Cache-buster og:image - epoch z `profiles.updated_at`. Po zmianie
    // profilu wersja rośnie i social scrapery (FB/LinkedIn/X/Slack) pobiorą
    // świeży plik zamiast trzymać stary preview.
    const ogVersion = ogVersionFromIso(expert?.updated_at);
    const versionedAvatar = withOgVersion(expert?.avatar_url ?? null, ogVersion);

    const personLd: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "Person",
      name,
      ...(firstName ? { givenName: firstName } : {}),
      ...(lastName ? { familyName: lastName } : {}),
      ...(expert?.job_title ? { jobTitle: expert.job_title } : {}),
      ...(expert?.company ? { worksFor: { "@type": "Organization", name: expert.company } } : {}),
      ...(versionedAvatar ? { image: { "@type": "ImageObject", url: versionedAvatar } } : {}),
      ...(sameAs.length ? { sameAs } : {}),
      ...(areasLoc.length ? { knowsAbout: areasLoc } : {}),
      description,
      url,
    };

    // Breadcrumb - Home › Experts › <Name> (poprawia rich results w SERP).
    // Wspólny builder, nie ręczny graf: ręczna wersja wysyłała ostatnią pozycję
    // bez `item` (Search Console: „Brakujące pole item") i adresy PL na
    // stronie EN. Względny `url` (render klienta) zostaje przy ścieżkach.
    const { origin } = splitUrl(url);
    const breadcrumbLd = breadcrumbListJsonLd(
      [{ label: isEn ? "Experts" : "Eksperci", href: "/experts" }, { label: name }],
      origin,
      lang,
      url,
    );

    // Indeksujemy tylko profile z publiczną obecnością (ekspert lub kurowany
    // dorobek). Zwykły członek bez zgody na katalog dostaje noindex - jego strona
    // nie trafia do wyszukiwarek, mimo że profiles_public jej nie bramkuje.
    const indexable = isIndexableProfile({
      isExpert: expert?.is_expert ?? false,
      materialCount: hub?.materials?.length ?? 0,
      programCount: hub?.programs?.length ?? 0,
      areaCount: hub?.areas?.length ?? 0,
      mediaMentionCount: hub?.mediaMentions?.length ?? 0,
    });

    // Widoki spaginowane/przefiltrowane indeksowalnego profilu → noindex,follow
    // (konsolidacja rankingu na stronie 1, jak w taksonomii). Role-gating
    // zostaje nadrzędny: profil nieindeksowalny ma noindex,nofollow ZAWSZE.
    const paginatedView = Boolean(loaderData?.archiveView.paginated);
    const robots = indexable && paginatedView ? "noindex, follow" : profileRobots(indexable);

    const base = buildContentHead({
      url,
      lang,
      // Profile - dedykowany OG type dla stron osób (Facebook, LinkedIn).
      type: "website",
      title,
      description,
      image: versionedAvatar,
      // Indeksacja warunkowa: eksperci/autorzy z dorobkiem → index (+ hinty AI
      // overview); goły profil członka → noindex, nofollow (patrz publicVisibility).
      robots,
      imageAlt: expert?.display_name ? (isEn ? `Portrait of ${name}` : `Portret: ${name}`) : null,
    });

    // OG type "profile" oraz profile:first_name / profile:last_name są w
    // Open Graph spec, ale poza `buildContentHead` - nadpisujemy je ręcznie.
    const meta = base.meta.map((m) =>
      m.property === "og:type" ? { property: "og:type", content: "profile" } : m,
    );
    if (firstName) meta.push({ property: "profile:first_name", content: firstName });
    if (lastName) meta.push({ property: "profile:last_name", content: lastName });
    if (expert?.slug) meta.push({ property: "profile:username", content: expert.slug });

    return {
      meta,
      links: base.links,
      scripts: [
        { type: "application/ld+json", children: safeJsonLd(personLd) },
        { type: "application/ld+json", children: safeJsonLd(breadcrumbLd) },
      ],
    };
  },
  component: ExpertHubPage,
  pendingComponent: () => <ArchiveSkeleton />,
  notFoundComponent: AuthorHubNotFound,
  errorComponent: (props) => (
    <RouteErrorFallback
      {...props}
      title={
        activeLang() === "en" ? "Failed to load the profile" : "Nie udało się załadować profilu"
      }
    />
  ),
});

/** Czy 404 rzucił loader W PRZEGLĄDARCE z gotowym werdyktem (patrz loader). */
function verdictFromBrowser(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    "verdictFromBrowser" in data &&
    data.verdictFromBrowser === true
  );
}

/**
 * 404 huba z DRUGIM PODEJŚCIEM do werdyktu, gdy znamy już sesję.
 *
 * Twarde wejście (nowa karta, zakładka, wklejony link) renderuje SSR BEZ sesji
 * - ta żyje w localStorage - więc hub i werdykt `member_slug_is_non_author` są
 * tam oba anonimowe. Dla członka bez roli autora, którego profil zalogowany
 * czytelnik otworzy na /people (`discoverable`, połączenie, własny profil -
 * dokładnie to, co rozwiązuje `get_member_profile`), daje to 404. Po
 * hydratacji pytamy więc jeszcze raz - już z bearerem sesji (globalny
 * `attachSupabaseAuth`) - i przy `true` przechodzimy na /people/<slug>.
 * Personel tenanta, który widzi hub członka tylko z racji roli, dostaje
 * `false` (karta /people nie ma gałęzi personelu) i zostaje przy 404.
 * Gość nie pyta drugi raz: jego odpowiedź dał już SSR, a werdykt i tak
 * zależy od tego, co wołający widzi, więc nie zdradza niczego ponad hub.
 * Nie pyta też czytelnik, dla którego werdykt policzył już loader
 * w przeglądarce (nawigacja SPA) - dopóki sesja się nie zmieni.
 * Odpowiedź HTTP zostaje 404 - dla robotów i gości to jest prawda.
 */
function AuthorHubNotFound({ data }: NotFoundRouteProps) {
  const { slug } = Route.useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const viewerId = user?.id ?? null;
  // Czytelnik, któremu loader już odpowiedział; `undefined` = werdykt
  // anonimowy z SSR albo żaden. Zamrożony przy montażu: logowanie albo
  // przelogowanie pod otwartym 404 to nowy czytelnik i nowe pytanie.
  const [answeredViewer] = useState(() => (verdictFromBrowser(data) ? viewerId : undefined));
  const { data: nonAuthor } = useQuery({
    queryKey: ["member-slug-non-author", slug, viewerId] as const,
    queryFn: () => isNonAuthorMemberSlug({ data: { slug } }),
    enabled: viewerId !== null && viewerId !== answeredViewer,
    retry: false,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (nonAuthor !== true) return;
    void navigate({ to: "/people/$slug", params: { slug }, replace: true });
  }, [nonAuthor, navigate, slug]);
  return <PublicNotFound />;
}

function ExpertHubPage() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureExpertsI18n();
  const { slug } = Route.useParams();
  const { degraded: initialDegraded } = Route.useLoaderData();
  const { degraded, retry } = useDegradedUntilHealed(
    expertHubQueryOptions(slug).queryKey,
    initialDegraded,
  );
  const { data } = useSuspenseQuery(expertHubQueryOptions(slug));
  const { data: tenantSettings } = useSuspenseQuery(
    expertLayoutSettingsQueryOptions(data?.expert.tenant_id ?? null),
  );
  const { t, i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language === "en" ? "en" : "pl";
  const personalized = usePersonalizedSettings();
  const badgesQ = useUserBadges(data?.expert.id);
  const podcastsQ = useQuery(podcastsByProfileQueryOptions(data?.expert.id ?? ""));
  const { user, isAdmin, isStaff, tenantId: viewerTenantId } = useAuth();
  const recordView = useRecordProfileView();
  // Bramka inline-edytora layoutu (`canEditLayout` niżej) - liczona przed
  // early-returnem, bo właściciel BEZ roli redakcyjnej potrzebuje odczytu.
  // Od 20261130230300 polityka INSERT na author_profiles wymaga roli
  // author/editor/admin/super_admin; bez niej zapis przejdzie wyłącznie jako
  // UPDATE istniejącego wiersza (np. ekspert zaproszony z rolą 'user'). Hub
  // tego nie powie (author_profiles_public zna tylko wiersze publiczne), więc
  // pytamy o wiersz - tylko w tym jednym przypadku.
  const layoutExpertId = data?.expert.id ?? "";
  const layoutTenantId = data?.expert.tenant_id ?? "";
  const isLayoutOwner = Boolean(user && layoutExpertId && user.id === layoutExpertId);
  const isLayoutTenantAdmin = Boolean(
    user && layoutTenantId && isAdmin && viewerTenantId === layoutTenantId,
  );
  const needsOwnRowCheck =
    isLayoutOwner && !isStaff && !isLayoutTenantAdmin && Boolean(layoutTenantId);
  const { data: ownAuthorRowExists } = useQuery({
    ...ownAuthorProfileExistsQueryOptions(layoutExpertId, layoutTenantId),
    enabled: needsOwnRowCheck,
  });
  // Draft z inline-edytora layoutu: obecność obiektu = podgląd na żywo
  // (strona renderuje draft zamiast zapisanych nadpisań eksperta).
  const [layoutDraft, setLayoutDraft] = useState<ExpertLayoutDraft | null>(null);
  // Rejestrujemy obejrzenie tylko gdy oglądający != właściciel profilu.
  // Debouncing (raz na godzinę / para) wykonywany jest po stronie RPC,
  // więc bezpiecznie wywołujemy w useEffect na każdym mount / zmianie id.
  useEffect(() => {
    const viewedId = data?.expert.id;
    if (!viewedId || !user?.id || user.id === viewedId) return;
    recordView.mutate(viewedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.expert.id, user?.id]);
  // Ustawienia widoku = tenant + nadpisania per-ekspert (lub draft edytora).
  // Ten sam mergeExpertLayout renderuje zapisany stan i podgląd na żywo,
  // więc draft == produkcja po zapisie. Hook przed early-returnem (rules of
  // hooks) - dla brakującego huba merge liczy się na pustych nadpisaniach.
  const persistedOverrides = data?.expert.layout_overrides ?? null;
  const activeOverrides = layoutDraft ? layoutDraft.overrides : persistedOverrides;
  const settings = useMemo(
    () => mergeExpertLayout(tenantSettings, activeOverrides).settings,
    [tenantSettings, activeOverrides],
  );
  // Kolejność jest istotna: przy degradacji NIE WIEMY, czy profil istnieje,
  // więc nigdy nie pokazujemy „nie znaleziono" - to byłby fałszywy 404
  // na indeksowanej stronie eksperta.
  if (degraded) {
    return (
      <div className="container mx-auto max-w-4xl px-4 py-10">
        <DegradedDataNotice
          onRetry={retry}
          title={lang === "en" ? "Couldn't load this profile" : "Nie udało się załadować profilu"}
        />
      </div>
    );
  }
  if (!data) return <PublicNotFound />;
  const { expert } = data;
  // Inline-edytor widzą tylko ci, których zapis wpuszcza RLS na author_profiles:
  // admin tego samego tenanta albo właściciel strony z rolą redakcyjną (może
  // też założyć wiersz) lub z już istniejącym wierszem (zapis = UPDATE).
  // Właściciel bez roli i bez wiersza dostałby edytor, którego zapis może
  // tylko paść - nie widzi go. Błąd/trwający odczyt wiersza = brak edytora.
  const canEditLayout = Boolean(
    user &&
    expert.tenant_id &&
    (isLayoutTenantAdmin || (isLayoutOwner && (isStaff || ownAuthorRowExists === true))),
  );
  const extraBadges = (badgesQ.data ?? []).filter(
    (badge) => !(badge === "verified" && expert.verified_at),
  );

  const name = expert.display_name ?? (lang === "en" ? "Expert" : "Ekspert");

  const cssVars = expertLayoutCssVars(settings, "light");
  // Scope-id per ekspert (nie per tenant) - z nadpisaniami per-ekspert dwie
  // strony tego samego tenanta mogą mieć różne tokeny; dark-mode override
  // wchodzi przez `<ExpertLayoutStyleScope />` (scoped `<style>` z `.dark`).
  const scopeId = `expert-${expert.id || "default"}`;
  // Sekcja "hero_cover" jest widoczna, gdy admin ją włączył - inaczej hero
  // renderujemy zawsze (to jest wizytówka strony), ale poszczególne sekcje
  // pod hero respektują widoczność zapisaną w settings.
  const showExpertiseBar = isSectionVisible(settings, "expertise_bar");
  const showDetails = isSectionVisible(settings, "details");
  const showMediaMentions = isSectionVisible(settings, "media_mentions");
  const showPodcastStrip = isSectionVisible(settings, "podcast_strip");
  const showMaterials = isSectionVisible(settings, "materials");
  const showCv = isSectionVisible(settings, "cv");
  const hasDetailsContent =
    data.areas.length > 0 ||
    data.programs.length > 0 ||
    Boolean(expert.contact_email?.trim()) ||
    Boolean(expert.website_url?.trim());

  return (
    <div
      className="flex min-h-screen flex-col bg-background text-foreground"
      style={cssVars}
      data-pv-scope={scopeId}
    >
      <ExpertLayoutStyleScope scopeId={scopeId} settings={settings} />
      <header className="relative">
        <div className="mx-auto max-w-page-[1200px] px-4 pt-6 lg:px-8 lg:pt-8">
          <Breadcrumbs items={[{ label: name }]} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {expert.is_expert && (
              <span
                className="rounded-[6px] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
                style={{
                  backgroundColor: "color-mix(in oklab, var(--pv-accent) 18%, transparent)",
                  color: "var(--pv-accent)",
                }}
              >
                {t("expert.expertBadge")}
              </span>
            )}
            <ProfileBadges badges={extraBadges} size="md" />
          </div>
        </div>

        <ExpertLayoutHero
          hub={data}
          settings={settings}
          lang={lang}
          showPlaceholders={false}
          action={
            <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-1.5 sm:w-auto sm:justify-end">
              {personalized.followInAuthorHeader && (
                <FollowButton targetType="author" targetId={expert.id} lang={lang} />
              )}
              {/* Sieć kontaktów: widoczne tylko dla zalogowanych na cudzym
                  profilu (komponenty same zwracają null w pozostałych stanach). */}
              <ConnectButton userId={expert.id} displayName={name} iconOnly />
              <DirectMessageButton
                userId={expert.id}
                displayName={name}
                displayAvatar={expert.avatar_url}
                iconOnly
              />
              <ExpertRequestButton
                expertId={expert.id}
                expertName={name}
                expertAvatar={expert.avatar_url}
                recipientEnabled={expert.expert_requests_enabled}
                iconOnly
              />
              <RequestIntroductionButton userId={expert.id} displayName={name} />
              {/* „Jak daleko" (1°/2°/3°) + „którędy" (Ty -> Anna -> Marek),
                  a zaraz obok „ilu" - trzy warstwy tego samego dowodu
                  społecznego, wszystkie z jednego batchowanego RPC. */}
              <NetworkDistance
                userId={expert.id}
                displayName={name}
                avatarUrl={expert.avatar_url}
              />
              <MutualConnectionsHint userId={expert.id} />
              <AuthorMoreMenu userId={expert.id} displayName={name} />
            </div>
          }
        />

        {showExpertiseBar && data.areas.length > 0 && (
          <div className="border-b border-border/60 bg-card">
            <div className="mx-auto flex max-w-page-[1200px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4 lg:px-8">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {t("expert.expertiseHeading")}
              </span>
              <div className="flex flex-wrap gap-2">
                {data.areas.map((a) => (
                  <span
                    key={a.id}
                    className="text-sm font-medium text-foreground/80 after:mx-2 after:text-muted-foreground/40 after:content-['/'] last:after:hidden"
                  >
                    {lang === "en" ? a.name_en : a.name_pl}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      <div className="w-full flex-1">
        {/* Automatyczny renderer sekcji z admin/expert-layouts (details,
            social_row, contact_card, programs). Kolejność i widoczność
            dokładnie takie same jak w podglądzie admina. */}
        <ExpertSectionsList hub={data} settings={settings} lang={lang} showPlaceholders={false} />

        {showDetails && hasDetailsContent && (
          <section className="mx-auto max-w-page-[1200px] px-4 py-10 lg:px-8 lg:py-12">
            <ExpertHubDetails data={data} lang={lang} />
          </section>
        )}
        {showMediaMentions && data.mediaMentions.length > 0 && (
          <section className="mx-auto max-w-page-[1200px] px-4 pb-10 lg:px-8">
            <ExpertInTheNews mentions={data.mediaMentions} lang={lang} />
          </section>
        )}
        {showPodcastStrip && podcastsQ.data && podcastsQ.data.length > 0 && (
          <section className="mx-auto max-w-page-[1200px] px-4 pb-6 lg:px-8">
            <PodcastEpisodeStrip
              episodes={podcastsQ.data}
              lang={lang}
              title={t("expert.podcastsHeading")}
            />
          </section>
        )}
        {showMaterials && (
          <section className="mx-auto max-w-page-[1200px] px-4 pb-14 lg:px-8">
            <ExpertMaterialsExplorer data={data} lang={lang} />
          </section>
        )}
        {showCv && (
          <div className="mx-auto w-full max-w-page-[1200px]">
            <AuthorCvSections
              userId={expert.id}
              printIdentity={{
                name,
                jobTitle: expert.job_title,
                company: expert.company,
                contactEmail: expert.contact_email,
                websiteUrl: expert.website_url,
                profileUrl: typeof window !== "undefined" ? window.location.href : null,
              }}
            />
          </div>
        )}
        <RecommendationsSection recipientId={expert.id} recipientName={name} />
      </div>

      {/* Nadpisania per-ekspert edytowane bezpośrednio na stronie - draft
          podmienia `settings` przez setLayoutDraft (podgląd na żywo). */}
      {canEditLayout && expert.tenant_id && (
        <Suspense fallback={null}>
          <ExpertLayoutInlineEditor
            expertId={expert.id}
            tenantId={expert.tenant_id}
            tenantSettings={tenantSettings}
            savedOverrides={persistedOverrides}
            onDraftChange={setLayoutDraft}
          />
        </Suspense>
      )}
    </div>
  );
}
