// Sondaż wątku `kind='poll'`: ta sama tabela, to samo głosowanie i ten sam
// `PollCard`, co na stronie /polls - w tym zasada, że rozkład głosów widać
// dopiero po oddaniu własnego. Sama ankieta należy do wątku, więc czytamy ją
// po identyfikatorze, a nie z listy publicznej.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { PollCard } from "@/components/community/PollCard";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import { clubPollQueryOptions, pollResultsQueryOptions } from "@/lib/community/publicQueries";
import { ensureClubI18n } from "@/lib/i18n-club";

export function ClubThreadPoll({
  pollId,
  lang,
  userId,
  canVote,
}: {
  pollId: string;
  lang: "pl" | "en";
  userId: string | null;
  /** Prawo do zabierania głosu w wątku - o tę samą regułę pyta `vote_poll`. */
  canVote: boolean;
}) {
  ensureClubI18n();
  const { t } = useTranslation();

  const pollQ = useQuery(clubPollQueryOptions(pollId, userId));
  const resultsQ = useQuery(pollResultsQueryOptions([pollId], userId));

  if (pollQ.isError || resultsQ.isError) return <ClubErrorNotice compact />;
  if (pollQ.isPending) {
    return <div className="h-40 animate-pulse rounded-lg bg-muted/50" aria-busy="true" />;
  }

  // Ankieta wycofana przez redakcję nie jest błędem - wątek zostaje.
  if (!pollQ.data) {
    return (
      <p className="rounded-lg border border-dashed border-border/60 p-4 text-center text-sm text-muted-foreground">
        {t("club.poll.unavailable")}
      </p>
    );
  }

  return (
    <PollCard
      poll={pollQ.data}
      results={resultsQ.data?.get(pollId)}
      lang={lang}
      userId={userId}
      deniedNote={canVote ? undefined : t("club.poll.votersOnly")}
    />
  );
}
