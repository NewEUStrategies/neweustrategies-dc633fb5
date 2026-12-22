// /club/$clubSlug/about - wizytówka klubu (z edycją okładki), zasady,
// dołączenie, poziom powiadomień.
//
// Zasady pokazujemy PRZED wejściem, nie po. To nie jest uprzejmość: przy
// usunięciu konta treść zostaje w klubie (anonimizacja autorstwa, V1 §7),
// a to wymaga zgody wyrażonej wcześniej, nie domniemanej później.
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ArrowLeft, ScrollText } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useAcceptClubRules,
  useClubBySlug,
  useJoinClub,
  useLeaveClub,
  useMyClubMemberships,
  useSetClubNotifyLevel,
} from "@/lib/clubs/useClubs";
import { ClubEnumSelect } from "@/components/clubs/molecules/ClubEnumSelect";
import { CLUB_NOTIFY_LEVELS } from "@/lib/clubs/types";
import {
  CLUB_RULES_ANCHOR,
  clubAboutAction,
  clubAboutErrorKey,
  clubAboutTermKeys,
  clubJoinRequested,
  clubJoinToastKey,
  clubRulesAcceptVisible,
  myClubNotifyLevel,
} from "@/lib/clubs/aboutView";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import { ClubHubIdentity } from "@/components/clubs/molecules/ClubHubIdentity";
import { buildClubHead } from "@/lib/clubs/clubHead";
import { clubHeadLoader } from "@/lib/clubs/clubHeadLoader";
import { ensureClubI18n } from "@/lib/i18n-club";
import { uiLang, uiLocale } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";

export const Route = createFileRoute("/club/$clubSlug/about")({
  // Kartę klubu czyta RAZ loader UKŁADU `/club/$clubSlug`; tutaj zostaje sam
  // odczyt z cache'u na potrzeby nagłówka - zero round-tripów (F09).
  loader: ({ context, params, parentMatchPromise }) =>
    clubHeadLoader(context.queryClient, params.clubSlug, parentMatchPromise),
  head: ({ loaderData, params }) =>
    buildClubHead({
      fallbackPath: `/club/${params.clubSlug}/about`,
      club: loaderData?.club ?? null,
    }),
  component: ClubAbout,
});

function ClubAbout() {
  ensureClubI18n();
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { clubSlug } = Route.useParams();
  // Serwer zna tylko gościa - sesja z pamięci przed hydratacją zmieniałaby
  // pierwszy render (karta akcji) i zrywała hydratację.
  const { session } = useAuth();
  const hydrated = useHydrated();
  const signedIn = hydrated && Boolean(session);

  const clubQ = useClubBySlug(clubSlug);
  const club = clubQ.data ?? null;
  const joinM = useJoinClub();
  const leaveM = useLeaveClub();
  const rulesM = useAcceptClubRules(club?.id ?? "");
  const notifyM = useSetClubNotifyLevel(club?.id ?? "");
  // Poziom powiadomień, panel akcji i lista warunków członkostwa mieszkają
  // w `lib/clubs/aboutView` - tam jest też zapisane, dlaczego każda z tych
  // reguł jest regułą (m.in. defekt literału "digest" w tej kontrolce).
  const membershipsQ = useMyClubMemberships(signedIn);
  const myNotifyLevel = myClubNotifyLevel(membershipsQ.data, club?.id);

  if (clubQ.isPending) {
    return (
      // Na pełną wysokość ekranu, jak na liście członków: przy samej zaślepce
      // stopka wjeżdżała w środek i odskakiwała, gdy przyszedł klub.
      <div className="mx-auto min-h-screen w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-8">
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

  const rules = pickLocalized(club, "rules", lang);
  const description = pickLocalized(club, "description", lang);
  const action = clubAboutAction({
    signedIn,
    myStatus: club.my_status,
    joinPolicy: club.join_policy,
  });
  const requested = clubJoinRequested({ myStatus: club.my_status, joinPolicy: club.join_policy });

  return (
    <div className="mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8 py-8">
      <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3 h-8 px-2">
        <Link to="/club/$clubSlug" params={{ clubSlug }}>
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
          {pickLocalized(club, "name", lang)}
        </Link>
      </Button>

      <ClubHubIdentity club={club} locale={uiLocale(i18n.language)} showAboutLink={false} />

      <div className="mt-3 flex flex-wrap gap-2">
        {clubAboutTermKeys(club).map((key) => (
          <Badge key={key} variant="outline">
            {t(key)}
          </Badge>
        ))}
      </div>

      {description ? (
        <p className="mt-5 whitespace-pre-wrap leading-relaxed">{description}</p>
      ) : null}

      {rules ? (
        <Card id={CLUB_RULES_ANCHOR} className="mt-6">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ScrollText className="h-4 w-4" />
              {t("club.rules")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{rules}</p>
            {clubRulesAcceptVisible({
              myStatus: club.my_status,
              rulesAcceptedAt: club.rules_accepted_at,
            }) ? (
              <Button
                className="mt-4"
                size="sm"
                disabled={rulesM.isPending}
                onClick={() =>
                  rulesM.mutate(undefined, {
                    onSuccess: () => toast.success(t("club.rulesAccepted")),
                    onError: () => toast.error(t("adminClubs.saveFailed")),
                  })
                }
              >
                {t("club.acceptRules")}
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {action === null ? null : (
        <Card className="mt-6">
          <CardContent className="space-y-4 p-5">
            {action.kind === "membership" ? (
              <>
                <ClubEnumSelect
                  id="club-notify"
                  label={t("club.notifyLevel")}
                  value={myNotifyLevel}
                  options={CLUB_NOTIFY_LEVELS}
                  i18nPrefix="club.notify"
                  onChange={(level) =>
                    notifyM.mutate(level, {
                      onSuccess: () => toast.success(t("adminClubs.saved")),
                      onError: () => toast.error(t("adminClubs.saveFailed")),
                    })
                  }
                  disabled={notifyM.isPending}
                />
                <Button
                  variant="outline"
                  disabled={leaveM.isPending}
                  onClick={() =>
                    leaveM.mutate(club.id, {
                      onSuccess: () => toast.success(t("club.leftClub")),
                      onError: () => toast.error(t("adminClubs.saveFailed")),
                    })
                  }
                >
                  {t("club.leave")}
                </Button>
              </>
            ) : action.kind === "inviteOnly" ? (
              <p className="text-sm text-muted-foreground">{t(action.noticeKey)}</p>
            ) : (
              <Button
                variant={requested ? "outline" : "default"}
                disabled={joinM.isPending}
                aria-disabled={requested || undefined}
                onClick={() => {
                  if (requested) return;
                  joinM.mutate(club.id, {
                    onSuccess: (status) => toast.success(t(clubJoinToastKey(status))),
                    onError: (error) => toast.error(t(clubAboutErrorKey(error))),
                  });
                }}
              >
                {t(requested ? "club.hub.identity.requestSent" : action.labelKey)}
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
