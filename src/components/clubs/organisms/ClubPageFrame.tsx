import "@/lib/i18n-club";
// Powłoka strony klubu dla widoków SZCZEGÓŁOWYCH (np. wątku).
//
// Hub klubu (`ClubHub`) rysuje trzy kolumny: nawigację, strumień i kontekst.
// Wejście w wątek gubiło dwie z nich - użytkownik lądował na osobnej,
// pełnoekranowej stronie i tracił orientację w klubie. Ta powłoka oddaje te
// same dwie szyny, a w środku - zamiast kompozytora i strumienia - stawia
// treść przekazaną w `children`. Dzięki temu wątek otwiera się DOKŁADNIE
// w miejscu, w którym stała lista, a kontekst klubu zostaje na ekranie.
//
// Nad treścią stoi JEDEN wiersz (`ClubContextLine`), nie okruszki z pełnym
// nagłówkiem klubu: hero z okładką spychał tytuł wątku pod dolną krawędź
// ekranu. Z tego samego powodu pasek sekcji na telefonie stoi POD treścią.
import { useMemo, useState, type ReactNode } from "react";
import { useHydrated, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { HUB_RAIL_STICKY } from "@/components/clubs/atoms/ClubHubPrimitives";
import { ClubContextLine } from "@/components/clubs/molecules/ClubContextLine";
import { ClubHubRail, ClubHubSectionBar } from "@/components/clubs/molecules/ClubHubRail";
import { ClubMeetingPanel } from "@/components/clubs/molecules/ClubMeetingPanel";
import { ClubBoardPanel } from "@/components/clubs/molecules/ClubBoardPanel";
import { ClubRosterPanel } from "@/components/clubs/molecules/ClubRosterPanel";
import { ClubSpotlightPanel } from "@/components/clubs/molecules/ClubSpotlightPanel";
import { ClubFreshDocsPanel, ClubStagePanel } from "@/components/clubs/molecules/ClubHubContext";
import { useAuth } from "@/hooks/useAuth";
import { useClubGroups } from "@/lib/clubs/useClubs";
import { useClubDocuments, useClubEvents, useClubMilestones } from "@/lib/clubs/useClubWorkspace";
import type { ClubViewRow } from "@/lib/clubs/types";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { uiLang, uiLocale } from "@/lib/i18n/format";

/** Dzisiaj jako `YYYY-MM-DD` w czasie LOKALNYM - `due_on` jest datą bez strefy. */
function localToday(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function ClubPageFrame({
  club,
  attributionMode,
  groupId = null,
  children,
}: {
  club: ClubViewRow;
  /** Tryb autorstwa EFEKTYWNY w otwartym wątku; bez niego obowiązuje klubowy. */
  attributionMode?: string;
  /** Dział wątku - bywa widoczny dla węższego grona niż klub. */
  groupId?: string | null;
  children: ReactNode;
}) {
  const { i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const locale = uiLocale(i18n.language);
  const navigate = useNavigate();
  const { session } = useAuth();
  // Sesja z magazynu bywa znana przed hydratacją - pierwszy render musi być
  // taki sam jak HTML gościa z serwera.
  const hydrated = useHydrated();
  const signedIn = hydrated && session !== null;
  const clubSlug = club.slug;

  const groupsQ = useClubGroups(club.id);
  const documentsQ = useClubDocuments({ clubId: club.id, groupId: null, limit: 6 });
  const [eventsFrom] = useState(() => new Date().toISOString());
  const eventsQ = useClubEvents({ clubId: club.id, from: eventsFrom, limit: 12 });
  const milestonesQ = useClubMilestones(club.id);

  const groups = useMemo(() => groupsQ.data ?? [], [groupsQ.data]);
  const documents = useMemo(() => documentsQ.data?.rows ?? [], [documentsQ.data]);
  const events = useMemo(() => eventsQ.data ?? [], [eventsQ.data]);
  const milestones = useMemo(() => milestonesQ.data ?? [], [milestonesQ.data]);
  // Dopóki działy nie doszły, stoi widoczność klubu: równa albo SZERSZA niż
  // działu, więc znacznik nigdy nie obiecuje węższego grona, niż jest naprawdę.
  const visibility = groups.find((group) => group.id === groupId)?.visibility ?? club.visibility;

  const context = (
    <>
      <ClubMeetingPanel
        clubSlug={clubSlug}
        clubId={club.id}
        events={events}
        canSeeMembers={signedIn && club.can_see_members}
        canRsvp={signedIn && club.can_reply}
        canManage={signedIn && club.can_manage}
      />
      <ClubBoardPanel clubSlug={clubSlug} clubId={club.id} canPost={signedIn && club.can_reply} />
      <ClubRosterPanel
        clubSlug={clubSlug}
        clubId={club.id}
        canSeeMembers={club.can_see_members}
        canDeclare={signedIn && club.can_reply}
        locale={locale}
      />
      <ClubSpotlightPanel clubSlug={clubSlug} clubId={club.id} />
      <ClubStagePanel clubSlug={clubSlug} milestones={milestones} today={localToday()} />
      <ClubFreshDocsPanel clubSlug={clubSlug} documents={documents} />
    </>
  );

  return (
    <div className="mx-auto w-full max-w-page-[1600px] px-3 pb-5 pt-2 sm:px-5 lg:px-8">
      <ClubContextLine
        club={club}
        visibility={visibility}
        attributionMode={attributionMode}
        className="mb-3"
      />

      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_20rem]">
        <aside
          style={HUB_RAIL_STICKY}
          className="hidden lg:sticky lg:block lg:overflow-y-auto lg:overscroll-contain lg:pr-1 [scrollbar-width:thin]"
        >
          <ClubHubRail
            clubSlug={clubSlug}
            canSeeMembers={club.can_see_members}
            groups={groups}
            policyArea={club.policy_area}
            activeGroupId={null}
            // Dział wybrany z poziomu wątku wraca do strumienia klubu - to
            // tam ten filtr ma co odsiać.
            onGroupChange={(group) => {
              void navigate({
                to: "/club/$clubSlug",
                params: { clubSlug },
                search: group === null ? {} : { group },
              });
            }}
            counts={{
              threads: club.thread_count,
              documents: documentsQ.data?.total,
              calendar: events.length,
              schedule: milestones.length,
              members: club.member_count,
            }}
            hasRules={pickLocalized(club, "rules", lang) !== ""}
          />
        </aside>

        <div className="min-w-0">
          {children}
          <ClubHubSectionBar
            clubSlug={clubSlug}
            canSeeMembers={club.can_see_members}
            className="mt-6 lg:hidden"
          />
          {/* Kontekst na telefonie i tablecie: POD treścią. */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:hidden">{context}</div>
        </div>

        <aside
          style={HUB_RAIL_STICKY}
          className="hidden xl:sticky xl:block xl:overflow-y-auto xl:overscroll-contain xl:pl-1 [scrollbar-width:thin]"
        >
          <div className="flex flex-col gap-3">{context}</div>
        </aside>
      </div>
    </div>
  );
}
