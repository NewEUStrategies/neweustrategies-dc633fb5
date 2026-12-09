// /club - hub klubów dyskusyjnych.
//
// PRZEMODELOWANIE KOMPAKTOWE (08.2026). Poprzedni hub był stroną o module:
// duży nagłówek, pasek liczników w trzech kartach, panel członkostw, strumień
// aktywności, dwie siatki katalogu i sekcja „jak to działa". Pierwszy klub
// pojawiał się poniżej pierwszego ekranu, a ta sama nazwa klubu potrafiła
// wystąpić trzy razy (panel członkostw, strumień, katalog).
//
// Hub jest KATALOGIEM KLUBÓW - jedyną treścią jest lista klubów, a wątki
// dyskusyjne mieszkają w klubie, jedno kliknięcie dalej. Stąd układ:
//
//   1. Pas nagłówka: czym to jest, stan dostępu, liczniki w jednej linii,
//      wyszukiwarka (zalogowany) albo wejście do rejestracji (anonim).
//   2. Zaproszenia - jedyny moduł z terminem, więc zostaje i stoi wysoko.
//   3. Pasek sterowania: obszary polityki + przełącznik układu.
//   4. Katalog: „Moje kluby" (gdy są) i „Odkryj" / „Kluby otwarte".
//
// `noindex` zostaje: lista miesza kluby publiczne z members-only, więc jej
// zaindeksowanie wyciekałoby nazwy klubów zamkniętych. Indeksowalna jest
// strona KLUBU (lib/clubs/clubHead) i to ona jest wejściem z wyszukiwarki.
import { useMemo, useState } from "react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LogIn, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { useCurrentTier } from "@/lib/billing/tiers";
import {
  useClubList,
  useClubSearch,
  useMyClubInvitations,
  useMyClubProposals,
  useRespondClubInvitation,
} from "@/lib/clubs/useClubs";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { resolveClubHubAccess } from "@/lib/clubs/hubAccess";
import { toClubSaveError } from "@/lib/clubs/types";
import { ClubHubHero } from "@/components/clubs/organisms/ClubHubHero";
import { ClubProposeDialog } from "@/components/clubs/molecules/ClubProposeDialog";
import { ClubInvitationInbox } from "@/components/clubs/organisms/ClubInvitationInbox";
import { ClubDirectory } from "@/components/clubs/organisms/ClubDirectory";
import { MyClubsTabs } from "@/components/clubs/organisms/MyClubsTabs";
import { ClubSpecializationGrid } from "@/components/clubs/organisms/ClubSpecializationGrid";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import {
  ClubGlobalSearchInput,
  ClubGlobalSearchResults,
} from "@/components/clubs/organisms/ClubGlobalSearch";
import {
  ClubHubLayoutSwitch,
  useClubHubLayout,
} from "@/components/clubs/molecules/ClubHubLayoutSwitch";
import { ClubTopicNav } from "@/components/clubs/molecules/ClubTopicNav";
import { rankClubs } from "@/lib/clubs/clubMatch";
import { clubHubBuckets, clubHubStats, isClubSearchActive } from "@/lib/clubs/hubCatalog";
import { topicLabel } from "@/lib/clubs/topicCatalog";
import { useClubTopics } from "@/lib/clubs/useClubTopics";
import { buildClubHead } from "@/lib/clubs/clubHead";
import { ensureClubI18n } from "@/lib/i18n-club";
import { uiLang } from "@/lib/i18n/format";

export const Route = createFileRoute("/club/")({
  head: () => buildClubHead({ fallbackPath: "/club", club: null, forceNoindex: true }),
  component: ClubHub,
});

function ClubHub() {
  ensureClubI18n();
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { session, isStaff } = useAuth();
  // Auth can settle before this lazy route hydrates; preserve guest SSR markup.
  const hydrated = useHydrated();
  const signedIn = hydrated && Boolean(session);

  const [topic, setTopic] = useState<string | null>(null);
  const { topics: topicCatalog } = useClubTopics();
  const [query, setQuery] = useState("");
  // Układ katalogu jest decyzją CZYTELNIKA, więc mieszka w localStorage, a nie
  // w bazie - w odróżnieniu od `clubs.layout`, którym rządzi administrator.
  const [hubLayout, setHubLayout] = useClubHubLayout();

  // `club_list` jest nadane roli `anon` i samo odsiewa wiersze: dla wołającego
  // bez sesji zwraca WYŁĄCZNIE kluby `public` o statusie `active`.
  //
  // Katalog idzie PORCJAMI po `p_offset` (porcja 100, sufit A13 = 200 na
  // wywołanie), a hook oddaje je już sklejone i bez duplikatów - patrz
  // `useClubList` i sekcja stronicowania w `lib/clubs/hubCatalog`.
  const clubsQ = useClubList(true);
  const invitationsQ = useMyClubInvitations(signedIn);
  // Zgloszenie klubu jest czynnoscia CZLONKA - stad brak tego wejscia dla gosci
  // i brak go w panelu administracyjnym.
  const proposalsQ = useMyClubProposals(signedIn);
  const [proposeOpen, setProposeOpen] = useState(false);
  const tierQ = useCurrentTier();
  const respondM = useRespondClubInvitation();

  const clubs = useMemo(() => clubsQ.data?.rows ?? [], [clubsQ.data]);
  const clubsTotal = clubsQ.data?.total ?? 0;
  const invitations = invitationsQ.data ?? [];

  // Wyszukiwanie ZASTĘPUJE katalog, nie stoi obok niego. Próg frazy jest
  // regułą, nie stałą w miejscu użycia - patrz `isClubSearchActive`.
  const debouncedQuery = useDebouncedValue(query, 250);
  const searching = isClubSearchActive(debouncedQuery);
  const searchQ = useClubSearch({
    query: debouncedQuery,
    clubId: null,
    enabled: searching && signedIn,
  });

  // Wyszukiwanie serwerowe szuka w WĄTKACH. Nazwa klubu wpisana we fragmentach
  // ("bezp srodkowo") nie trafiała więc w nic - katalog mamy w pamięci, więc
  // dokładamy do wyników dopasowanie nazw posortowane po trafności.
  const clubHits = useMemo(
    () =>
      searching
        ? rankClubs(clubs, debouncedQuery, {
            topicLabel: (club) =>
              club.policy_area === null ? null : topicLabel(club.policy_area, lang, topicCatalog),
          })
        : [],
    [searching, clubs, debouncedQuery, lang, topicCatalog],
  );

  // Podział katalogu i liczniki to REGUŁY, nie układ: co znaczy „mój klub",
  // czy filtr obszaru dotyczy także klubów, w których już jestem, i co liczy
  // pasek nad katalogiem. Mieszkają w `lib/clubs/hubCatalog` i mają tabelę
  // przypadków - w JSX-ie były trzema wyrażeniami inline nie do sprawdzenia
  // bez montowania całego huba.
  const { mine, discover } = useMemo(() => clubHubBuckets(clubs, topic), [clubs, topic]);
  const stats = useMemo(() => clubHubStats(clubs), [clubs]);

  const access = resolveClubHubAccess({
    tierRank: tierQ.data?.rank ?? null,
    activeMemberships: stats.mine,
    pendingInvitations: invitations.length,
    isStaff,
  });

  const respond = (invitationId: string, accept: boolean) =>
    respondM.mutate(
      { invitationId, accept },
      {
        onSuccess: () =>
          toast.success(accept ? t("club.invitationAccepted") : t("club.invitationDeclined")),
        onError: (error) => toast.error(t(`adminClubs.create.error.${toClubSaveError(error)}`)),
      },
    );

  // „Pokaż więcej" dociąga NASTĘPNĄ porcję (offset = wiersze już oddane przez
  // serwer). Nieudana porcja nie gasi huba: wczytane karty zostają,
  // przycisk też (`hasNextPage` się nie zmienia), więc ponowienie to
  // kolejne kliknięcie - a toast mówi, że tym razem nic nie doszło.
  //
  // `cancelRefetch: false`, bo domyślne `true` ANULUJE fetch już w locie -
  // także zwykły refetch wszystkich porcji po inwalidacji (dołączenie przez
  // zaproszenie na hubie, zdarzenie realtime na `clubKeys.all`, powrót na hub
  // po zmianie członkostwa). Anulowany refetch zostawiał STARE porcje + nową
  // porcję jako świeże dane i zdejmował znacznik inwalidacji: dołączony klub
  // nie trafiał do „Moich", a offset nowej porcji liczony wobec starego
  // porządku zostawiał dziurę (przycisk znikał przy 249 z 250). Z `false`
  // kliknięcie w trakcie refetchu dostaje obietnicę TEGO refetchu i nie
  // dociąga nic - dlatego przycisk jest wyłączony przez cały `isFetching`
  // (niżej), a nie tylko na czas własnej porcji. Podwójne kliknięcie w locie
  // blokuje ta sama blokada.
  const showMore = () => {
    void clubsQ.fetchNextPage({ cancelRefetch: false }).then((result) => {
      if (result.isFetchNextPageError) toast.error(t("club.loadError"));
    });
  };

  // Awaria listy klubów to jedyny stan, w którym hub nie ma z czego zbudować
  // ŻADNEGO modułu - katalog JEST tą stroną. Awaria DOŁADOWANIA kolejnej
  // porcji to co innego: pierwsza porcja leży na ekranie i nie wolno jej
  // zastąpić komunikatem (react-query ustawia wtedy `isError` także).
  if (clubsQ.isError && !clubsQ.isFetchNextPageError) {
    return (
      <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-12">
        <ClubErrorNotice onRetry={() => void clubsQ.refetch()} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-6">
      <ClubHubHero access={signedIn ? access : null} signedIn={signedIn} stats={stats}>
        {signedIn ? (
          <ClubGlobalSearchInput value={query} onChange={setQuery} />
        ) : (
          <Button
            asChild
            className="w-full border-0 sm:w-auto"
            style={{ background: "var(--cp-gold)", color: "var(--cp-gold-ink)" }}
          >
            <Link to="/membership-registration">
              <LogIn className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {t("club.signIn")}
            </Link>
          </Button>
        )}
      </ClubHubHero>

      {signedIn && invitations.length > 0 ? (
        <ClubInvitationInbox
          invitations={invitations}
          pendingId={respondM.isPending ? (respondM.variables?.invitationId ?? null) : null}
          onRespond={respond}
        />
      ) : null}

      {searching ? (
        <>
          {clubHits.length > 0 ? (
            <ClubDirectory
              title={t("club.hub.clubMatches")}
              empty={t("club.emptyDiscover")}
              clubs={clubHits}
              loading={false}
              layout={hubLayout}
            />
          ) : null}
          <ClubGlobalSearchResults
            hits={searchQ.data ?? []}
            pending={searchQ.isPending}
            failed={searchQ.isError}
            query={debouncedQuery}
            onRetry={() => void searchQ.refetch()}
          />
        </>
      ) : (
        <>
          {signedIn ? (
            <>
              {/* Pasek sterowania katalogiem: obszary polityki po lewej, układ
                  po prawej. Jeden wiersz zamiast dwóch osobnych bloków. */}
              <div className="mb-4 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <ClubTopicNav clubs={clubs} value={topic} onChange={setTopic} />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 shrink-0 rounded-[6px]"
                  onClick={() => setProposeOpen(true)}
                >
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  {t("club.propose.action")}
                </Button>
                <ClubHubLayoutSwitch value={hubLayout} onChange={setHubLayout} />
              </div>
              {proposeOpen ? (
                <ClubProposeDialog open={proposeOpen} onOpenChange={setProposeOpen} />
              ) : null}

              {(proposalsQ.data ?? []).length > 0 ? (
                <section className="mb-4 rounded-[6px] border border-border/60 p-3">
                  <h2 className="mb-2 text-sm font-semibold">{t("club.propose.myTitle")}</h2>
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    {(proposalsQ.data ?? []).map((proposal) => (
                      <li key={proposal.id} className="flex flex-wrap gap-x-2">
                        <span className="text-foreground">{proposal.name_pl}</span>
                        <span>
                          {t(`club.propose.status.${proposal.status}`, {
                            defaultValue: proposal.status,
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {mine.length > 0 ? (
                <MyClubsTabs clubs={mine} loading={clubsQ.isPending} layout={hubLayout} />
              ) : null}

              {/* Katalog nie stoi juz plasko na hubie: zalogowany wybiera
                  najpierw specjalizacje, a kluby wypisuje jej strona. */}
              <ClubSpecializationGrid signedIn />

              {topic === null ? null : (
                <div id="club-discover" className="scroll-mt-28">
                  <ClubDirectory
                    title={t("club.discover")}
                    empty={t("club.hub.emptyTopic")}
                    clubs={discover}
                    loading={clubsQ.isPending}
                    layout={hubLayout}
                  />
                </div>
              )}
            </>
          ) : (
            /* Anonim nie dostaje pustego katalogu "Kluby otwarte", tylko mapę
               ośmiu specjalizacji i drogę do formularza zgłoszenia. */
            <ClubSpecializationGrid />
          )}

          {/* Ucięcie katalogu mówi się WPROST i daje następny krok. Przycisk
              stoi DOKŁADNIE wtedy, gdy kliknięcie może coś dowieźć
              (`hasNextPage` = serwer ma wiersze za ostatnim offsetem) - a nie
              z porównania widocznych kart z sumą, które po deduplikacji
              potrafiło obiecywać porcję, której nie ma. Wyłączony przez CAŁY
              `isFetching` (porcja albo refetch porcji po inwalidacji), bo
              kliknięcie w trakcie refetchu niczego by nie dociągnęło - patrz
              `showMore`; `aria-busy` mówi, czemu nie reaguje. */}
          {signedIn && clubsQ.hasNextPage ? (
            <div className="-mt-2 mb-8 text-center">
              <Button
                variant="outline"
                size="sm"
                disabled={clubsQ.isFetching}
                aria-busy={clubsQ.isFetching}
                onClick={showMore}
              >
                {t("club.hub.showMore", { shown: clubs.length, total: clubsTotal })}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
