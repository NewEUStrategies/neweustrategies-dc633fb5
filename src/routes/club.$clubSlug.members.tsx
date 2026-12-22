// /club/$clubSlug/members - kto należy do klubu.
//
// Szósta trasa modułu z §5.1 specyfikacji, jedyna, której nie było. Skutek jej
// braku nie był kosmetyczny: `club_capabilities.can_see_members` liczyło się
// w bazie od A1 i nie miało po stronie produktu ANI JEDNEGO konsumenta, więc
// cała ta gałąź uprawnienia była martwa. Członek klubu nie miał też odpowiedzi
// na pytanie, z kim właściwie deliberuje - a to jest jedna z dwóch rzeczy
// (obok zasad), które odróżniają klub od kanału.
//
// WIDOCZNOŚĆ. Lista wychodzi WYŁĄCZNIE przez `club_members_list`, które samo
// odsiewa `banned` i `left` - kto został z klubu usunięty, jest sprawą
// moderacji, nie zebrania. Odnośnik do profilu pojawia się tylko wtedy, gdy
// osoba ma publiczny profil (`slug`); reszta jest wypisana bez linku, bo
// katalog klubu nie może obchodzić ustawienia widoczności profilu.
//
// `noindex` bezwarunkowo, także w klubie `public`: nazwiska członków to nie
// jest treść, która ma trafiać do wyszukiwarki - ta sama doktryna, co /people.
import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Activity,
  BadgeCheck,
  CalendarClock,
  CalendarPlus,
  GraduationCap,
  Users2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ClubPresenceAvatar,
  ClubSignalMetric,
} from "@/components/clubs/atoms/ClubNetworkPrimitives";
import { ClubCompactHeader } from "@/components/clubs/molecules/ClubCompactHeader";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import { ClubEnumSelect } from "@/components/clubs/molecules/ClubEnumSelect";
import { MessageOrConnectButton } from "@/components/network/MessageOrConnectButton";
import { useAuth } from "@/hooks/useAuth";
import {
  activeMemberIds,
  assignableClubRoles,
  canManageClubRoster,
  canSeeClubRoster,
  clubRosterListQuery,
  clubRosterSignalQuery,
  rosterTruncation,
  toClubRosterRows,
} from "@/lib/clubs/memberRoster";
import type { ClubMemberRole } from "@/lib/clubs/types";
import { useClubBySlug, useClubMembers, useSetClubMemberRole } from "@/lib/clubs/useClubs";
import { useClubRosterSignal } from "@/lib/clubs/useClubNetwork";
import { buildClubHead } from "@/lib/clubs/clubHead";
import { clubHeadLoader } from "@/lib/clubs/clubHeadLoader";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { formatDateShort, formatNumber, uiLang, uiLocale } from "@/lib/i18n/format";
import { ensureClubI18n } from "@/lib/i18n-club";
import { useConnectionStatuses } from "@/lib/network/useConnections";

// REGUŁY SKŁADU MIESZKAJĄ W `src/lib/clubs/memberRoster.ts`. Ta trasa ich nie
// liczy: bramka widoczności, strona listy, zawężenie roli do słownika, zbiór
// ról do wyboru, plakietka, linia stanowiska, odnośnik do profilu, prawo zmiany
// roli w wierszu i komunikat o ucięciu strony są tam czystymi funkcjami z tabelą
// przypadków. Tutaj zostaje SKLEJENIE: co jedzie do zapytań i jak wynik wygląda.

export const Route = createFileRoute("/club/$clubSlug/members")({
  // Kartę klubu czyta RAZ loader UKŁADU `/club/$clubSlug`; tutaj zostaje sam
  // odczyt z cache'u na potrzeby nagłówka - zero round-tripów (F09).
  loader: ({ context, params, parentMatchPromise }) =>
    clubHeadLoader(context.queryClient, params.clubSlug, parentMatchPromise),
  head: ({ loaderData, params }) =>
    buildClubHead({
      fallbackPath: `/club/${params.clubSlug}/members`,
      club: loaderData?.club ?? null,
      forceNoindex: true,
    }),
  component: ClubMembersRoute,
});

/** Na telefonie jedna kolumna: w dwóch na nazwisko zostawało ok. 100 px. */
const GRID = "grid gap-2 sm:grid-cols-2 lg:grid-cols-4";

function ClubMembersRoute() {
  ensureClubI18n();
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const locale = uiLocale(i18n.language);
  const { clubSlug } = Route.useParams();

  const { user, isAdmin } = useAuth();
  const clubQ = useClubBySlug(clubSlug);
  const club = clubQ.data ?? null;
  const canSee = canSeeClubRoster(club);
  const membersQ = useClubMembers(clubRosterListQuery(club));
  // SYGNAŁ OBECNOŚCI (A32). Lista nazwisk odpowiada na pytanie "kto należy",
  // a nie na pytanie "czy ktokolwiek tu jest" - a to drugie jest pierwszym,
  // które zadaje człowiek wchodzący na skład klubu, którego nie zna.
  // Limit twarzy równy stronie listy, żeby kropka obecności nie znikała
  // w połowie ekranu.
  const signalQ = useClubRosterSignal(clubRosterSignalQuery(club));
  const setRoleM = useSetClubMemberRole(club?.id ?? "");
  // Relacje z całą stroną składu jednym zapytaniem - przycisk bez podanego
  // stanu pytałby o każdą osobę osobno.
  const networkEnabled = useCommunityModules().connections_enabled;
  const memberRows = membersQ.data?.rows;
  const contactIds = useMemo(
    () =>
      user && networkEnabled
        ? (memberRows ?? []).map((row) => row.user_id).filter((id) => id !== user.id)
        : [],
    [memberRows, networkEnabled, user],
  );
  const contactsQ = useConnectionStatuses(contactIds);

  // Prowadzący klubu zarządza rolami W KLUBIE - panel administracyjny jest dla
  // niego zamknięty (bramka `isAdmin` na trasie), więc bez tego `club_set_role`
  // nie miał ŻADNEJ drogi wywołania, a prowadzący nie mógł wyznaczyć moderatora
  // we własnym klubie.
  const canManage = canManageClubRoster(club);
  // `is_club_admin` w bazie to dokładnie admin|super_admin, czyli `isAdmin`
  // tutaj. Role podwyższone (`lead`, `moderator`) RPC przepuszcza wyłącznie im,
  // więc droplista prowadzącego ich nie oferuje - wybór, którego baza odrzuci,
  // jest błędem interfejsu, a nie ostrzeżeniem serwera.
  const assignableRoles: readonly ClubMemberRole[] = assignableClubRoles(isAdmin);

  if (clubQ.isPending) {
    return (
      // Na pełną wysokość ekranu: przy samej zaślepce stopka wjeżdżała w środek
      // i odskakiwała, gdy przyszła lista.
      <div className="mx-auto min-h-screen w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-6">
        <div className="h-64 animate-pulse rounded-lg bg-muted/50" aria-busy="true" />
      </div>
    );
  }

  if (clubQ.isError) {
    return (
      <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-12">
        <ClubErrorNotice onRetry={() => void clubQ.refetch()} />
      </div>
    );
  }

  if (!club) {
    return (
      <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-12">
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            {t("club.reason.not_found")}
          </CardContent>
        </Card>
      </div>
    );
  }

  const rows = memberRows ?? [];
  const total = membersQ.data?.total ?? 0;
  const signal = signalQ.data ?? null;
  // Twarze przychodzą tą samą regułą widoczności profilu, co lista członków
  // (`discoverable OR can_manage OR ja`), więc mapa pokrywa dokładnie te
  // wiersze, które są na ekranie - i nie ma osób z kropką bez wiersza.
  const views = toClubRosterRows(rows, {
    activeIds: activeMemberIds(signal),
    canManage,
    viewerId: user?.id ?? null,
  });
  const truncation = rosterTruncation(rows.length, total);

  return (
    <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-6">
      <ClubCompactHeader
        club={club}
        title={t("club.roster.title")}
        lead={t("club.membersCount", { count: club.member_count })}
        className="mb-5"
      />

      {/* SYGNAŁ SKŁADU: cztery liczby o LUDZIACH. Iskra aktywności stała tu do
          A34 i wypadła razem z tą samą iskrą w szynie - wykres odpowiadał na
          pytanie o wolumen ruchu, a ta strona jest o tym, kto należy i kto tu
          bywa. Twarze niosą wiersze listy niżej, więc rząd awatarów byłby
          tu powtórzeniem, a nie informacją. */}
      {canSee && signal !== null ? (
        <section className="mb-5 rounded-lg border border-border/60 bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4">
              <ClubSignalMetric
                icon={Users2}
                value={formatNumber(signal.membersTotal, locale)}
                label={t("club.network.roster.total")}
              />
              <ClubSignalMetric
                icon={Activity}
                value={formatNumber(signal.active24h, locale)}
                label={t("club.network.roster.active24h")}
                emphasis={signal.active24h > 0}
              />
              <ClubSignalMetric
                icon={CalendarClock}
                value={formatNumber(signal.active7d, locale)}
                label={t("club.network.roster.active7d")}
              />
              <ClubSignalMetric
                icon={CalendarPlus}
                value={formatNumber(signal.new7d, locale)}
                label={t("club.network.roster.new7d")}
                emphasis={signal.new7d > 0}
              />
            </div>
            {/* Szereg aktywności wycofany w A34 - skład mówi twarzami. */}
          </div>

          {/* Kompetencje mają własny ekran - tam są filtrem i wyszukiwarką,
              a nie ozdobą przy nazwisku. Skład odpowiada na "kto należy",
              katalog na "kto się na czym zna". */}
          <Button asChild variant="outline" size="sm" className="mt-4 rounded-lg">
            <Link to="/club/$clubSlug/experts" params={{ clubSlug }}>
              <GraduationCap className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("club.network.roster.toExperts")}
            </Link>
          </Button>
        </section>
      ) : signalQ.isLoading ? (
        <div
          className="mb-5 h-48 animate-pulse rounded-lg bg-muted/50 sm:h-32"
          aria-hidden="true"
        />
      ) : null}

      {/* Brak uprawnienia nie jest błędem ani pustką: klub ma prawo nie
          pokazywać składu, a czytelnik ma prawo wiedzieć, że to decyzja
          klubu, a nie awaria. */}
      {!canSee ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {t("club.roster.hidden")}
          </CardContent>
        </Card>
      ) : membersQ.isError ? (
        <ClubErrorNotice onRetry={() => void membersQ.refetch()} />
      ) : membersQ.isPending ? (
        // Tyle kart i takiej wysokości, ile za chwilę stanie: stopka nie jedzie w dół.
        <div className={GRID} aria-busy="true">
          {Array.from({ length: Math.min(club.member_count, 12) }, (_, i) => (
            <div key={i} className="animate-pulse space-y-1.5">
              <div className="h-24 rounded-lg bg-muted/50" />
              <div className="h-8 rounded-lg bg-muted/50 pointer-coarse:min-h-11" />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {t("club.roster.empty")}
          </CardContent>
        </Card>
      ) : (
        <>
          {canManage ? (
            <p className="mb-3 rounded-lg border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
              {t("club.roster.manageHint")}
            </p>
          ) : null}

          <ul className={GRID}>
            {views.map((view) => {
              const body = (
                <>
                  <ClubPresenceAvatar
                    name={view.name}
                    avatarUrl={view.avatarUrl}
                    active={view.active}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="min-w-0 break-words font-medium">{view.name}</span>
                      {view.verified ? (
                        <BadgeCheck
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-label={t("club.roster.verified")}
                        />
                      ) : null}
                      {/* Rola `member` to stan domyślny - plakietka przy każdym
                          wierszu byłaby szumem, a nie informacją. */}
                      {view.badgeRole !== null ? (
                        <Badge variant="outline" className="shrink-0 text-[11px]">
                          {t(`club.role.${view.badgeRole}`)}
                        </Badge>
                      ) : null}
                    </div>
                    {view.identity !== null ? (
                      <p className="truncate text-xs text-muted-foreground">{view.identity}</p>
                    ) : null}
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t("club.roster.joined", { date: formatDateShort(view.joinedAt, lang) })}
                    </p>
                  </div>
                </>
              );

              const contact = contactsQ.data?.get(view.userId);

              return (
                // Karty w rzędzie mają wspólną wysokość, więc przyciski pod nimi
                // stoją w jednej linii także przy nazwisku w dwóch wierszach.
                <li key={view.userId} className="flex flex-col gap-1.5">
                  {view.profileSlug !== null ? (
                    <Link
                      to="/author/$slug"
                      params={{ slug: view.profileSlug }}
                      className="flex flex-1 items-center gap-3 rounded-lg border border-border/60 bg-card p-3 transition-colors hover:border-primary/40"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="flex flex-1 items-center gap-3 rounded-lg border border-border/60 bg-card p-3">
                      {body}
                    </div>
                  )}
                  {/* Obok odnośnika, nigdy w nim. Bez znanej relacji (własny wiersz
                      albo nieudane zapytanie) przycisku po prostu nie ma, a dopóki
                      zapytanie trwa, stoi puste miejsce tej samej wysokości - inaczej
                      dochodzące przyciski przesuwały karty pod palcem. */}
                  {contact !== undefined ? (
                    <MessageOrConnectButton
                      userId={view.userId}
                      displayName={view.name}
                      displayAvatar={view.avatarUrl}
                      connectionState={contact}
                      compact
                      showLabel
                      className="w-full"
                    />
                  ) : contactsQ.isLoading && view.userId !== user?.id ? (
                    <div
                      className="h-8 animate-pulse rounded-lg bg-muted/50 pointer-coarse:min-h-11"
                      aria-hidden="true"
                    />
                  ) : null}
                  {/* Zmiana WŁASNEJ roli nie ma sensu i jest jedyną, która mogłaby
                      odebrać prowadzącemu dostęp do tej kontrolki - stąd wyjątek
                      w `isRosterRowEditable`. */}
                  {view.editable ? (
                    <ClubEnumSelect
                      label={t("club.roster.roleLabel")}
                      value={view.role}
                      options={assignableRoles}
                      i18nPrefix="club.role"
                      disabled={setRoleM.isPending}
                      onChange={(role) =>
                        setRoleM.mutate(
                          { userId: view.userId, role },
                          {
                            onSuccess: () => toast.success(t("club.roster.roleChanged")),
                            onError: () => toast.error(t("club.roster.roleFailed")),
                          },
                        )
                      }
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>

          {/* Ucięcie strony mówi się wprost - nagłówek pokazuje pełny licznik
              z denormalizacji, więc milcząca różnica wygląda jak brak osób. */}
          {truncation !== null ? (
            <p className="mt-3 rounded-lg border border-dashed border-border/60 p-3 text-center text-xs text-muted-foreground">
              {t("club.roster.truncated", { shown: truncation.shown, total: truncation.total })}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
