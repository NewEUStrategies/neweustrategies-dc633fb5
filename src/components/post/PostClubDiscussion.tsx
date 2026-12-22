// Blok „Dyskusja w klubie" pod artykułem: wątki klubowe przypięte do tego
// tekstu i - dla członka klubu - wejście do formularza nowego wątku.
//
// MILCZY, GDY NIE MA NIC DO POWIEDZENIA. Pusty wynik, brak dostępu, błąd i baza
// bez tej funkcji wyglądają identycznie: bloku nie ma. Zdanie „są tu wątki,
// których nie widzisz" zdradzałoby istnienie klubu zamkniętego. Z tego samego
// powodu nie ma szkieletu - mrugałby na większości artykułów.
//
// POJAWIA SIĘ RAZ I JUŻ NIE ZNIKA. Dopóki którekolwiek zapytanie trwa, nie
// renderuje się nic, więc komentarze pod spodem przesuwają się jednorazowo.
//
// WIDOCZNOŚCI NIE LICZYMY TUTAJ: listę filtruje `club_threads_for_anchor`,
// a prawo do założenia wątku mówi `club_view.can_post_thread`.
import { useId, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ChevronDown, MessagesSquare } from "lucide-react";
import { ClubMark } from "@/components/clubs/atoms/ClubMark";
import type { PostClubDiscussionProps } from "@/components/post/PostClubDiscussionSlot";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { fetchClubThreadsForAnchor, fetchMyClubMemberships } from "@/lib/clubs/anchorApi";
import { threadPrefillTitle } from "@/lib/clubs/anchorTypes";
import { CLUB_STALE_MS } from "@/lib/clubs/clubInvalidations";
import { fetchClubBySlug } from "@/lib/clubs/publicClub";
import { clubKeys } from "@/lib/clubs/queryKeys";
import type { ClubMembershipRow, ClubViewRow } from "@/lib/clubs/types";
import { formatDate, formatDateAttr } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { cn } from "@/lib/utils";
import "@/lib/i18n-post-club";

const THREAD_LIMIT = 3;
const THREADS_STALE_MS = 60_000;
/** Ile klubów sprawdzamy o prawo pisania - każdy to osobne `club_view`. */
const CLUB_CHECK_LIMIT = 5;
/** Role, które mogą zakładać wątki; obserwator i gość tylko czytają. */
const POSTING_ROLES: ReadonlySet<string> = new Set(["lead", "moderator", "member"]);

const ACTIVITY_DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
};

/**
 * Wariant `outline` najeżdża tłem `accent`, a domyślne kolory witryny mają tam
 * prawie czerń także w jasnym motywie - ciemny napis by zniknął.
 */
const READABLE_HOVER = "hover:bg-muted hover:text-foreground";

/** Brak funkcji w bazie nie minie po sekundzie, więc pytamy o nią raz. */
function retryOnce(failureCount: number, error: Error): boolean {
  return !isMigrationPending(error) && failureCount < 1;
}

function canBeAsked(membership: ClubMembershipRow): boolean {
  return membership.status === "active" && POSTING_ROLES.has(membership.role);
}

/** Wątki pod artykułem i kluby, w których ta osoba może rozpocząć nowy. */
function usePostClubDiscussion(postId: string, canStart: boolean) {
  const { user, loading } = useAuth();
  const viewerId = user?.id ?? null;
  const asksForClubs = !loading && viewerId !== null && canStart;

  const threadsQ = useQuery({
    queryKey: clubKeys.anchorViewer("post", postId, viewerId, THREAD_LIMIT),
    queryFn: () =>
      fetchClubThreadsForAnchor({ anchorType: "post", anchorId: postId, limit: THREAD_LIMIT }),
    staleTime: THREADS_STALE_MS,
    retry: retryOnce,
    enabled: !loading,
  });
  const membershipsQ = useQuery({
    queryKey: clubKeys.memberships(),
    queryFn: fetchMyClubMemberships,
    staleTime: CLUB_STALE_MS,
    retry: retryOnce,
    enabled: asksForClubs,
  });
  // Wynik wyłączonego zapytania pomijamy: w cache może leżeć lista sprzed
  // wylogowania.
  const candidates = asksForClubs
    ? (membershipsQ.data ?? []).filter(canBeAsked).slice(0, CLUB_CHECK_LIMIT)
    : [];
  const clubQs = useQueries({
    queries: candidates.map((membership) => ({
      queryKey: clubKeys.bySlugViewer(membership.slug, viewerId),
      queryFn: () => fetchClubBySlug(membership.slug),
      staleTime: CLUB_STALE_MS,
      retry: retryOnce,
    })),
  });

  const settled =
    !threadsQ.isPending &&
    !(asksForClubs && membershipsQ.isPending) &&
    clubQs.every((query) => !query.isPending);
  // Nowe pytania zdarzają się też PO pokazaniu bloku: odblokowanie płatnego
  // tekstu pyta o kluby, świeże członkostwo o kolejny klub. Znikający na ten
  // czas blok gubiłby fokus i dwa razy przesuwał komentarze. Inny widz zaczyna
  // od nowa, bo widzi inne wątki.
  const [shownTo, setShownTo] = useState<string | null | undefined>(undefined);
  if (settled && shownTo !== viewerId) setShownTo(viewerId);
  const clubs: ClubViewRow[] = [];
  for (const { data } of clubQs) if (data?.can_post_thread === true) clubs.push(data);

  return {
    ready: settled || shownTo === viewerId,
    threads: threadsQ.data ?? [],
    clubs,
  };
}

export function PostClubDiscussion({ postId, title, lang, canStart }: PostClubDiscussionProps) {
  const { t: translate } = useTranslation();
  const t = (key: string, options?: Record<string, unknown>) =>
    translate(`postClub.${key}`, { ...options, lng: lang });
  const headingId = useId();
  const { ready, threads, clubs } = usePostClubDiscussion(postId, canStart);

  if (!ready || (threads.length === 0 && clubs.length === 0)) return null;

  return (
    <section aria-labelledby={headingId} className="mt-8 border-t border-border pt-6">
      <div className="mb-3 flex items-center gap-2">
        <MessagesSquare className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <h2 id={headingId} className="text-xs uppercase tracking-wide text-muted-foreground">
          {t("heading")}
        </h2>
      </div>

      {threads.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      ) : (
        <ul className="divide-y divide-border/60" aria-label={t("listLabel")}>
          {threads.map((thread) => (
            <li key={thread.thread_id} className="group relative py-3">
              <Link
                to="/club/$clubSlug/t/$threadSlug"
                params={{ clubSlug: thread.club_slug, threadSlug: thread.thread_slug }}
                className="rounded-[4px] text-base font-medium leading-snug text-foreground transition-colors [overflow-wrap:anywhere] after:absolute after:inset-0 group-hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {thread.title}
              </Link>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="[overflow-wrap:anywhere]">
                  {pickLocalized(thread, "club_name", lang)}
                </span>
                <span className="tabular-nums">{t("replies", { count: thread.reply_count })}</span>
                {/* Wątek bez odpowiedzi nie ma daty - typ z generatora tego nie mówi. */}
                {thread.last_reply_at ? (
                  <time dateTime={formatDateAttr(thread.last_reply_at)} className="tabular-nums">
                    {t("lastActivity", {
                      date: formatDate(thread.last_reply_at, lang, ACTIVITY_DATE),
                    })}
                  </time>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}

      {clubs.length > 0 ? (
        <StartDiscussion postId={postId} title={title} lang={lang} clubs={clubs} t={t} />
      ) : null}
    </section>
  );
}

/** Jeden klub: od razu link. Kilka: przycisk rozwijający listę klubów. */
function StartDiscussion({
  postId,
  title,
  lang,
  clubs,
  t,
}: Pick<PostClubDiscussionProps, "postId" | "title" | "lang"> & {
  clubs: readonly ClubViewRow[];
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const listLabelId = useId();
  const prefill = threadPrefillTitle(title);
  const search = {
    anchorType: "post",
    anchorId: postId,
    ...(prefill === undefined ? {} : { title: prefill }),
  } as const;

  if (clubs.length === 1) {
    return (
      <Button asChild variant="outline" size="sm" className={cn("mt-3", READABLE_HOVER)}>
        <Link to="/club/$clubSlug/new" params={{ clubSlug: clubs[0].slug }} search={search}>
          {t("start")}
        </Link>
      </Button>
    );
  }

  return (
    <div className="mt-3">
      <Button
        variant="outline"
        size="sm"
        className={READABLE_HOVER}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((current) => !current)}
      >
        {t("start")}
        <ChevronDown
          className={cn("transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </Button>
      <div id={listId} hidden={!open}>
        <p id={listLabelId} className="mt-3 text-sm text-muted-foreground">
          {t("chooseClub")}
        </p>
        <ul aria-labelledby={listLabelId} className="mt-2 flex flex-wrap gap-2">
          {clubs.map((club) => {
            const name = pickLocalized(club, "name", lang);
            return (
              <li key={club.id} className="min-w-0 max-w-full">
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className={cn(
                    "h-auto max-w-full justify-start whitespace-normal py-1.5 text-left",
                    READABLE_HOVER,
                  )}
                >
                  <Link
                    to="/club/$clubSlug/new"
                    params={{ clubSlug: club.slug }}
                    search={search}
                    aria-label={t("startIn", { club: name })}
                  >
                    <ClubMark name={name} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
