// /club/$clubSlug/schedule - harmonogram prac klubu.
//
// Indeksowalność warunkowa (patrz `buildClubHead`). Harmonogram klubu `public`
// mówi, czym ten klub się zajmuje i w jakim rytmie - to jest dokładnie ta
// treść, która ma dowozić ruch.
import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ClubWorkspaceLayout } from "@/components/clubs/organisms/ClubWorkspaceLayout";
import { ClubCycleSection } from "@/components/clubs/organisms/ClubCycleSection";
import { ClubSchedule } from "@/components/clubs/organisms/ClubSchedule";
import { useAuth } from "@/hooks/useAuth";
import { buildClubHead } from "@/lib/clubs/clubHead";
import { clubHeadLoader } from "@/lib/clubs/clubHeadLoader";
import { ensureClubI18n } from "@/lib/i18n-club";

export const Route = createFileRoute("/club/$clubSlug/schedule")({
  // Kartę klubu czyta RAZ loader UKŁADU `/club/$clubSlug`; tutaj zostaje sam
  // odczyt z cache'u na potrzeby nagłówka - zero round-tripów (F09).
  loader: ({ context, params, parentMatchPromise }) =>
    clubHeadLoader(context.queryClient, params.clubSlug, parentMatchPromise),
  head: ({ loaderData, params }) =>
    buildClubHead({
      fallbackPath: `/club/${params.clubSlug}/schedule`,
      club: loaderData?.club ?? null,
    }),
  component: ClubScheduleRoute,
});

function ClubScheduleRoute() {
  ensureClubI18n();
  const { t } = useTranslation();
  const { clubSlug } = Route.useParams();
  const { session } = useAuth();
  const signedIn = useHydrated() && Boolean(session);

  return (
    <ClubWorkspaceLayout
      clubSlug={clubSlug}
      title={t("club.schedule.title")}
      lead={t("club.schedule.lead")}
    >
      {(club) => (
        <div className="space-y-6">
          <ClubCycleSection
            // Otwarty formularz należy do klubu, z którego pochodzi cykl.
            key={club.id}
            clubId={club.id}
            clubSlug={clubSlug}
            canManage={signedIn && club.can_moderate === true}
          />
          <ClubSchedule clubId={club.id} clubSlug={clubSlug} />
        </div>
      )}
    </ClubWorkspaceLayout>
  );
}
