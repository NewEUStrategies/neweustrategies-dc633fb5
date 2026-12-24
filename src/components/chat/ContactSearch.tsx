// Wyszukiwarka osób z sieci kontaktów - jedna dla nowej rozmowy i dla kręgu.
// Osobno mówi: wczytuję, nie udało się, nie ma takiej osoby, lista jest dłuższa.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { Search, UserRoundSearch } from "lucide-react";
import { ProfileBadges } from "@/components/profile/ProfileBadges";
import { Button } from "@/components/ui/button";
import { useOnlineUsers } from "@/lib/chat/presence";
import type { ChatContactHit } from "@/lib/chat/types";
import { usePeopleSearch } from "@/lib/chat/useConversations";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { cn } from "@/lib/utils";
import { ChatAvatar } from "./ChatAvatar";

const LIMIT = 30;

export interface ContactSearchProps {
  autoFocus?: boolean;
  /** Osoby, których nie pokazujemy (już są w kręgu). */
  excludeIds?: ReadonlySet<string>;
  className?: string;
  /** Okno kręgu przewija samą listę; szuflada czatu przewija się cała. */
  resultsClassName?: string;
  /** Przejście do katalogu albo sieci - okno ma się wtedy zamknąć. */
  onNavigate?: () => void;
  /** Przycisk wiersza; `content` to gotowa wizytówka osoby. */
  renderPerson: (person: ChatContactHit, content: ReactNode) => ReactNode;
}

export function ContactSearch({
  autoFocus,
  excludeIds,
  className,
  resultsClassName,
  onNavigate,
  renderPerson,
}: ContactSearchProps) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const online = useOnlineUsers();

  useEffect(() => {
    const handle = setTimeout(() => setQuery(input.trim()), 250);
    return () => clearTimeout(handle);
  }, [input]);

  // Baza nie wie, kogo pomijamy, więc prosimy o tyle osób więcej: inaczej pierwsza
  // porcja złożona z samych członków kręgu udawałaby, że nie ma już kogo dodać.
  const peopleQ = usePeopleSearch(query, LIMIT + (excludeIds?.size ?? 0));
  const found = peopleQ.data;
  const people = useMemo(
    () => (found ?? []).filter((person) => !excludeIds?.has(person.id)),
    [found, excludeIds],
  );
  const shown = people.length;
  const skipped = (found?.length ?? 0) - shown;
  const total = (found?.[0]?.total_count ?? 0) - skipped;

  return (
    <div className={cn("flex min-w-0 flex-col", className)}>
      <label className="relative block">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="text"
          value={input}
          autoFocus={autoFocus}
          onChange={(event) => setInput(event.target.value)}
          placeholder={t("chat.searchPeoplePlaceholder")}
          aria-label={t("chat.searchPeoplePlaceholder")}
          className="h-9 pointer-coarse:min-h-11 w-full rounded-[6px] border border-input bg-muted/40 !pl-[42px] pr-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>
      {/* Region ogłaszany stoi od początku - inaczej czytnik nie odczyta zmiany. */}
      <p role="status" className="px-2 text-[11px] text-muted-foreground [&:not(:empty)]:pt-1.5">
        {total > shown ? t("chat.contacts.shown", { shown, total }) : null}
      </p>
      <div className={cn("mt-1.5", resultsClassName)}>
        {peopleQ.isLoading ? (
          <p className="p-4 text-center text-xs text-muted-foreground">{t("common.loading")}</p>
        ) : peopleQ.isError && !found ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-2 p-5 text-center text-xs text-muted-foreground"
          >
            {t("chat.contacts.loadError")}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-[6px] pointer-coarse:min-h-11"
              onClick={() => void peopleQ.refetch()}
            >
              {t("chat.contacts.retry")}
            </Button>
          </div>
        ) : people.length === 0 ? (
          <NobodyFound query={query} allExcluded={skipped > 0} onNavigate={onNavigate} />
        ) : (
          <ul className="flex flex-col gap-0.5 p-1">
            {people.map((person) => (
              <li key={person.id}>
                {renderPerson(
                  person,
                  <>
                    <ChatAvatar
                      name={person.display_name}
                      avatarUrl={person.avatar_url}
                      online={online.has(person.id)}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium">
                          {person.display_name}
                        </span>
                        {person.verified && <ProfileBadges badges={["verified"]} />}
                      </span>
                      {(person.job_title || person.current_company) && (
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {[person.job_title, person.current_company].filter(Boolean).join(" - ")}
                        </span>
                      )}
                    </span>
                  </>,
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const LINK =
  "inline-flex min-h-6 items-center font-medium text-primary underline-offset-2 hover:underline pointer-coarse:min-h-11";

function NobodyFound({
  query,
  allExcluded,
  onNavigate,
}: {
  query: string;
  allExcluded: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const modules = useCommunityModules();
  const key = allExcluded ? "allInCircle" : query ? "noMatch" : "none";
  return (
    <div className="flex flex-col items-center gap-1.5 p-5 text-center text-xs">
      <UserRoundSearch className="h-5 w-5 text-muted-foreground/50" aria-hidden />
      <p className="text-muted-foreground">{t(`chat.contacts.${key}`)}</p>
      {!allExcluded && (
        <p className="flex flex-wrap justify-center gap-x-4">
          <Link
            to="/people"
            search={query ? { q: query } : {}}
            onClick={onNavigate}
            className={LINK}
          >
            {t("chat.contacts.findPeople")}
          </Link>
          {modules.connections_enabled && (
            <Link to="/network" onClick={onNavigate} className={LINK}>
              {t("chat.contacts.myNetwork")}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
