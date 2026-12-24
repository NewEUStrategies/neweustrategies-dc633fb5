// Moja sieć - zarządzanie relacjami (wzór LinkedIn) dla zarejestrowanych.
// Anonimowi widzą bramkę logowania; trasa jest noindex, a wszystkie RPC
// odrzucają wywołania anonimowe i egzekwują izolację tenanta w bazie.
// Zakładki: połączenia (z wyszukiwaniem w obrębie sieci), otrzymane/wysłane
// zaproszenia (odmowa jest cicha - patrz migracja 20260717123000) i sugestie
// "osoby, które możesz znać" (wspólne kontakty + afiniczność profilu).
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  MapPin,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AuthGate } from "@/components/profile/AuthGate";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { CommunityDisabled } from "@/components/community/CommunityDisabled";
import { ConnectButton } from "@/components/network/ConnectButton";
import { MessageOrConnectButton } from "@/components/network/MessageOrConnectButton";
import { DegreeBadge } from "@/components/network/atoms/DegreeBadge";
import { ConnectionPathTrail } from "@/components/network/molecules/ConnectionPathTrail";
import { useAuth } from "@/hooks/useAuth";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { useOnlineUsers } from "@/lib/chat/presence";
import { currentLang } from "@/lib/i18n/localeRuntime";
import {
  NO_CONNECTION,
  useConnectionStatuses,
  useConnectionRequests,
  useConnectionSuggestions,
  useMyConnections,
  useNetworkCounts,
  useNetworkRealtime,
  type ConnectionRequestRow,
  type ConnectionSuggestionRow,
  type MyConnectionRow,
} from "@/lib/network/useConnections";
import { readDegree, type ConnectionBridge, type ConnectionDegree } from "@/lib/network/degree";
import {
  useDismissSuggestion,
  useDismissedSuggestionsCount,
  useRestoreSuggestions,
} from "@/lib/network/useSuggestionFeedback";
import { IntentChip } from "@/components/atoms/IntentChip";
import {
  normalizeProfileIntents,
  profileIntentLabelKey,
  type ProfileIntentCode,
} from "@/lib/profile/intents";
import { cn } from "@/lib/utils";
import { ensureI18n as ensureNetworkI18n } from "@/lib/i18n-network";
import { ensureI18n as ensureProfileIntentI18n } from "@/lib/i18n-profile-intent";
type NetworkTab = "connections" | "received" | "sent" | "suggestions";

interface NetworkSearch {
  tab?: NetworkTab;
  /** id połączenia z href powiadomienia - dziś tylko przenosi na zakładkę. */
  c?: string;
}

export const Route = createFileRoute("/network")({
  component: NetworkPage,
  validateSearch: (search: Record<string, unknown>): NetworkSearch => {
    const rawTab = typeof search.tab === "string" ? search.tab : undefined;
    const tab: NetworkTab | undefined =
      rawTab === "connections" ||
      rawTab === "received" ||
      rawTab === "sent" ||
      rawTab === "suggestions"
        ? rawTab
        : undefined;
    const c = typeof search.c === "string" && search.c.length > 0 ? search.c : undefined;
    return { tab, c };
  },
  head: () => ({
    meta: [
      { title: "Moja sieć | New European Strategies" },
      {
        name: "description",
        content: "Kontakty zawodowe i zaproszenia w społeczności New European Strategies.",
      },
      { property: "og:title", content: "Moja sieć | New European Strategies" },
      {
        property: "og:description",
        content: "Kontakty zawodowe i zaproszenia w społeczności New European Strategies.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function NetworkPage() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureNetworkI18n();
  ensureProfileIntentI18n();
  const { t } = useTranslation();
  const modules = useCommunityModules();
  if (!modules.connections_enabled) return <CommunityDisabled />;
  return (
    <AuthGate
      fallbackTitle={t("network.membersOnlyTitle")}
      fallbackBody={t("network.membersOnlyBody")}
    >
      <NetworkInner />
    </AuthGate>
  );
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(currentLang() === "en" ? "en-GB" : "pl-PL", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Przewiń do wiersza wskazanego deep-linkiem ?c= z powiadomienia. */
function highlightRef(active: boolean) {
  return (el: HTMLLIElement | null) => {
    if (el && active) el.scrollIntoView({ block: "center" });
  };
}

/** Wspólny wiersz osoby: awatar, nazwisko, rola/instytucja, akcje po prawej. */
function PersonRow({
  userId,
  displayName,
  avatarUrl,
  jobTitle,
  company,
  location,
  slug,
  verified,
  online,
  meta,
  degree = 0,
  bridge = null,
  highlighted,
  intents,
  children,
}: {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  jobTitle: string | null;
  company: string | null;
  location: string | null;
  slug: string | null;
  verified: boolean;
  online: boolean;
  meta?: string;
  /** Stopień oddalenia (0 = nie twierdzimy nic - np. wiersz zaproszenia). */
  degree?: ConnectionDegree;
  /** Mój kontakt 1. stopnia otwierający drogę do tej osoby. */
  bridge?: ConnectionBridge | null;
  highlighted?: boolean;
  /** Kody intencji profilu - "po co się z tą osobą kontaktować". */
  intents?: readonly ProfileIntentCode[];
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const details = (
    <>
      <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold">
        <span className="truncate">{displayName}</span>
        <DegreeBadge degree={degree} />
        {verified && (
          <BadgeCheck
            className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400"
            aria-label={t("people.verifiedBadge")}
          />
        )}
      </p>
      {(jobTitle || company) && (
        <p className="truncate text-xs text-muted-foreground">
          {[jobTitle, company].filter(Boolean).join(" - ")}
        </p>
      )}
      {(location || meta) && (
        <p className="flex items-center gap-2 truncate text-[11px] text-muted-foreground/80">
          {location && (
            <span className="inline-flex shrink-0 items-center gap-0.5">
              <MapPin className="h-3 w-3" aria-hidden />
              {location}
            </span>
          )}
          {meta && <span className="truncate">{meta}</span>}
        </p>
      )}
      {/* „Którędy": ścieżka mostu. Bez linku - cały blok jest już linkiem. */}
      <ConnectionPathTrail
        degree={degree}
        bridge={bridge}
        targetName={displayName}
        targetAvatarUrl={avatarUrl}
        interactive={false}
        className="mt-0.5"
      />
    </>
  );
  return (
    <li
      ref={highlightRef(!!highlighted)}
      className={cn(
        "flex min-w-0 flex-col gap-2 overflow-hidden rounded-[6px] border border-border/60 bg-card p-2.5 transition-colors hover:border-border sm:p-3",
        highlighted && "border-[var(--brand)]/60 ring-1 ring-[var(--brand)]/40",
      )}
      data-user-id={userId}
    >
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
        <ChatAvatar
          name={displayName}
          avatarUrl={avatarUrl}
          online={online}
          size="md"
          to={slug ? `/author/${slug}` : undefined}
        />
        {slug ? (
          <Link
            to="/author/$slug"
            params={{ slug }}
            className="min-w-0 flex-1 rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`${t("network.viewProfile")}: ${displayName}`}
          >
            {details}
          </Link>
        ) : (
          <div className="min-w-0 flex-1">{details}</div>
        )}
        <div className="flex shrink-0 items-center gap-1 [&_[data-slot=button]]:!h-8 [&_[data-slot=button]]:!min-h-8 [&_[data-slot=button]]:!w-8 [&_[data-slot=button]]:!min-w-8 [&_[data-slot=button]]:!p-0 sm:gap-1.5">
          {children}
        </div>
      </div>
      {intents && intents.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label={t("profileIntent.openToLabel")}>
          {intents.map((code) => (
            <li key={code}>
              <IntentChip
                readOnly
                label={t(`profileIntent.openToShort.${code}`)}
                ariaLabel={t(profileIntentLabelKey(code))}
              />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function EmptyState({ text, cta }: { text: string; cta?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-3 rounded-[6px] border border-dashed border-border/70 p-10 text-center">
      <Users className="h-6 w-6 text-muted-foreground/50" aria-hidden />
      <p className="text-sm text-muted-foreground">{text}</p>
      {cta && (
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <Link to="/people">
            <Search className="h-3.5 w-3.5" aria-hidden />
            {t("network.findPeople")}
          </Link>
        </Button>
      )}
    </div>
  );
}

function LoadingList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-[72px] animate-pulse rounded-[6px] bg-muted/60" />
      ))}
    </div>
  );
}

function ConnectionsTab({ highlightId }: { highlightId?: string }) {
  const { t } = useTranslation();
  const online = useOnlineUsers();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 24;
  useEffect(() => {
    const handle = setTimeout(() => {
      setQuery(input);
      setPage(1);
    }, 250);
    return () => clearTimeout(handle);
  }, [input]);

  const connectionsQ = useMyConnections(query);
  const connections = useMemo(
    () =>
      Array.from(
        new Map(
          (connectionsQ.data?.pages ?? []).flat().map((c: MyConnectionRow) => [c.user_id, c]),
        ).values(),
      ),
    [connectionsQ.data],
  );

  const totalPages = Math.max(1, Math.ceil(connections.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const paged = connections.slice(pageStart, pageStart + PAGE_SIZE);

  // Prefetch dalszych stron gdy zbliżamy się do końca aktualnie załadowanych.
  useEffect(() => {
    if (
      connectionsQ.hasNextPage &&
      !connectionsQ.isFetchingNextPage &&
      pageStart + PAGE_SIZE >= connections.length
    ) {
      void connectionsQ.fetchNextPage();
    }
  }, [pageStart, connections.length, connectionsQ]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          name="contact_network_query"
          autoComplete="one-time-code"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="search"
          enterKeyHint="search"
          data-form-type="other"
          data-mobile-search-input=""
          data-1p-ignore="true"
          data-lpignore="true"
          data-bwignore="true"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("network.searchPlaceholder")}
          aria-label={t("network.searchPlaceholder")}
          className="h-10 w-full min-w-0 rounded-[6px] border border-input bg-muted/30 !pl-[42px] pr-3 text-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pr-4 sm:text-sm"
        />
      </div>
      {connectionsQ.isError ? (
        <ErrorBox retry={() => void connectionsQ.refetch()} />
      ) : connectionsQ.isLoading ? (
        <LoadingList />
      ) : connections.length === 0 ? (
        <div className="space-y-6">
          <EmptyState
            text={query ? t("network.emptyConnectionsFiltered") : t("network.emptyConnections")}
            cta={!query}
          />
          {/* Zimny start: zamiast pustego pokoju od razu podpowiadamy pierwsze
              zaproszenia (sugestie wspolnych kontaktow/dossier/wydarzen). */}
          {!query && (
            <section aria-label={t("network.coldStartTitle")}>
              <h2 className="mb-3 text-sm font-semibold">{t("network.coldStartTitle")}</h2>
              <SuggestionsTab />
            </section>
          )}
        </div>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {paged.map((c) => (
              <PersonRow
                key={c.user_id}
                userId={c.user_id}
                displayName={c.display_name}
                avatarUrl={c.avatar_url}
                jobTitle={c.job_title}
                company={c.current_company}
                location={c.location}
                slug={c.slug}
                verified={c.verified}
                online={online.has(c.user_id)}
                meta={
                  c.connected_at
                    ? t("network.connectedAt", { date: formatDate(c.connected_at) })
                    : undefined
                }
                // Moja sieć to z definicji 1. stopień - i tak ma być
                // podpisana, żeby skala „1°/2°/3°" była czytelna wszędzie.
                degree={1}
                highlighted={highlightId === c.connection_id}
              >
                <MessageOrConnectButton
                  userId={c.user_id}
                  displayName={c.display_name}
                  displayAvatar={c.avatar_url}
                  compact
                  iconOnly
                  className="!h-8 !min-h-8 !w-8 !min-w-8 !p-0"
                  connectionState={{
                    ...NO_CONNECTION,
                    status: "connected",
                    connectionId: c.connection_id,
                    canInvite: false,
                    degree: 1,
                  }}
                />
                <ConnectButton
                  userId={c.user_id}
                  displayName={c.display_name}
                  state={{
                    ...NO_CONNECTION,
                    status: "connected",
                    connectionId: c.connection_id,
                    canInvite: false,
                    degree: 1,
                  }}
                  iconOnly
                  className="!h-8 !min-h-8 !w-8 !min-w-8 !p-0"
                />
              </PersonRow>
            ))}
          </ul>
          {(totalPages > 1 || connectionsQ.hasNextPage) && (
            <nav
              aria-label={t("network.pagination")}
              className="flex items-center justify-center gap-2 pt-2"
            >
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label={t("network.prevPage")}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </Button>
              <span className="text-xs tabular-nums text-muted-foreground">
                {currentPage} / {totalPages}
                {connectionsQ.hasNextPage ? "+" : ""}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={
                  currentPage >= totalPages &&
                  !connectionsQ.hasNextPage &&
                  !connectionsQ.isFetchingNextPage
                }
                onClick={() => {
                  if (currentPage < totalPages) {
                    setPage((p) => p + 1);
                  } else if (connectionsQ.hasNextPage) {
                    void connectionsQ.fetchNextPage().then(() => setPage((p) => p + 1));
                  }
                }}
                aria-label={t("network.nextPage")}
              >
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function RequestsTab({
  direction,
  highlightId,
}: {
  direction: "in" | "out";
  highlightId?: string;
}) {
  const { t } = useTranslation();
  const online = useOnlineUsers();
  const requestsQ = useConnectionRequests(direction);

  if (requestsQ.isError) return <ErrorBox retry={() => void requestsQ.refetch()} />;
  if (requestsQ.isLoading) return <LoadingList rows={2} />;
  const rows = (requestsQ.data?.pages ?? []).flat();
  if (rows.length === 0) {
    return (
      <EmptyState
        text={direction === "in" ? t("network.emptyReceived") : t("network.emptySent")}
        cta={direction === "out"}
      />
    );
  }

  // Licznik z `my_network_counts` nad tą listą liczy COUNT(*) po całej tabeli,
  // więc dopóki nie dociągniemy wszystkich stron, odznaka mówi o wierszach,
  // których tu nie ma. Kontrolka niżej jest jedyną drogą do nich - jej brak był
  // całym defektem (odznaka "60" nad listą pokazującą 50, bez śladu obcięcia).
  const total = requestsQ.data?.pages?.[0]?.[0]?.total_count ?? rows.length;

  return (
    <>
      <ul className="grid gap-3">
        {rows.map((r: ConnectionRequestRow) => (
          <li
            key={r.connection_id}
            ref={highlightRef(highlightId === r.connection_id)}
            className={cn(
              "rounded-[6px] border border-border/60 bg-card p-3 transition-colors hover:border-border",
              highlightId === r.connection_id &&
                "border-[var(--brand)]/60 ring-1 ring-[var(--brand)]/40",
            )}
          >
            <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
              <ChatAvatar
                name={r.display_name}
                avatarUrl={r.avatar_url}
                online={online.has(r.user_id)}
                size="md"
                to={r.slug ? `/author/${r.slug}` : undefined}
              />
              <div className="min-w-0 flex-1">
                {r.slug ? (
                  <Link
                    to="/author/$slug"
                    params={{ slug: r.slug }}
                    className="rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold">
                      <span className="truncate">{r.display_name}</span>
                      {r.verified && (
                        <BadgeCheck
                          className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400"
                          aria-label={t("people.verifiedBadge")}
                        />
                      )}
                    </p>
                  </Link>
                ) : (
                  <p className="truncate text-sm font-semibold">{r.display_name}</p>
                )}
                {(r.job_title || r.current_company) && (
                  <p className="truncate text-xs text-muted-foreground">
                    {[r.job_title, r.current_company].filter(Boolean).join(" - ")}
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground/80">
                  {t("network.requestedAt", { date: formatDate(r.requested_at) })}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1 [&_[data-slot=button]]:!h-8 [&_[data-slot=button]]:!min-h-8 [&_[data-slot=button]]:!w-8 [&_[data-slot=button]]:!min-w-8 [&_[data-slot=button]]:!p-0 sm:gap-1.5">
                {direction === "in" ? (
                  <ConnectButton
                    userId={r.user_id}
                    displayName={r.display_name}
                    state={{
                      // Zaproszenie w toku nie jest stopniem - graf relacji
                      // opisuje fakty, nie intencje (stąd `degree` z NO_CONNECTION).
                      ...NO_CONNECTION,
                      status: "pending_in",
                      connectionId: r.connection_id,
                      canInvite: false,
                    }}
                    compact
                    iconOnly
                  />
                ) : (
                  <ConnectButton
                    userId={r.user_id}
                    displayName={r.display_name}
                    state={{
                      ...NO_CONNECTION,
                      status: "pending_out",
                      connectionId: r.connection_id,
                      canInvite: false,
                    }}
                    compact
                    iconOnly
                  />
                )}
              </div>
            </div>
            {direction === "in" && r.message && (
              <blockquote className="mt-2 rounded-[4px] border-l-2 border-[var(--brand)]/50 bg-muted/40 px-3 py-2 text-xs italic text-muted-foreground">
                {r.message}
              </blockquote>
            )}
          </li>
        ))}
      </ul>
      {requestsQ.hasNextPage && (
        <div className="mt-3 flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={requestsQ.isFetchingNextPage}
            onClick={() => void requestsQ.fetchNextPage()}
          >
            {requestsQ.isFetchingNextPage
              ? t("network.loadingMore")
              : t("network.loadMoreOf", { loaded: rows.length, total })}
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * "Osoby, które możesz znać" z PĘTLĄ ZWROTNĄ.
 *
 * Do 20260807143000 lista nie miała pamięci: pominięta osoba wracała przy
 * każdym wejściu, bo funkcja odsiewała tylko istniejące relacje. Teraz każda
 * karta ma "nie, dziękuję" (trwałe ukrycie), a nagłówek - jeden przycisk
 * przywracający wszystkie ukryte. Żadnego "przypomnę Ci za miesiąc".
 */
function SuggestionsTab() {
  const { t } = useTranslation();
  const online = useOnlineUsers();
  const suggestionsQ = useConnectionSuggestions(12);
  const dismissedQ = useDismissedSuggestionsCount();
  const dismiss = useDismissSuggestion();
  const restore = useRestoreSuggestions();
  const dismissedCount = dismissedQ.data ?? 0;

  const restoreButton =
    dismissedCount > 0 ? (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 gap-1 text-[11px]"
        disabled={restore.isPending}
        onClick={() =>
          restore.mutate(undefined, {
            onSuccess: (count) => toast.success(t("network.suggestions.restoredToast", { count })),
            onError: () => toast.error(t("network.suggestions.dismissError")),
          })
        }
      >
        <RotateCcw className="h-3 w-3" aria-hidden />
        {t("network.suggestions.restore", { count: dismissedCount })}
      </Button>
    ) : null;

  const rows = suggestionsQ.data ?? [];
  const statusesQ = useConnectionStatuses(rows.map((row) => row.user_id));

  if (suggestionsQ.isError) return <ErrorBox retry={() => void suggestionsQ.refetch()} />;
  if (suggestionsQ.isLoading) return <LoadingList />;

  // Pusta lista przy niezerowym liczniku ukrytych to INNY stan niż "brak
  // kandydatów": użytkownik sam ją opróżnił i musi mieć drogę powrotu.
  if (rows.length === 0) {
    return (
      <div className="space-y-3">
        {dismissedCount > 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[6px] border border-dashed border-border/70 p-10 text-center">
            <Users className="h-6 w-6 text-muted-foreground/50" aria-hidden />
            <p className="text-sm text-muted-foreground">
              {t("network.suggestions.emptyAllDismissed", { count: dismissedCount })}
            </p>
            {restoreButton}
          </div>
        ) : (
          <EmptyState text={t("network.emptySuggestions")} cta />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{t("network.suggestionsHint")}</p>
      {/* Skala 1°/2°/3° wymaga jednego zdania wyjaśnienia - inaczej odznaka
          jest ozdobą, a nie informacją (i nie widać reguły prywatności mostu). */}
      <p className="text-[11px] text-muted-foreground/80">{t("network.degree.legend")}</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((s: ConnectionSuggestionRow) => (
          <PersonRow
            key={s.user_id}
            userId={s.user_id}
            displayName={s.display_name}
            avatarUrl={s.avatar_url}
            jobTitle={s.job_title}
            company={s.current_company}
            location={s.location}
            slug={s.slug}
            verified={s.verified}
            online={online.has(s.user_id)}
            // Ten sam odczyt stopnia co w connection_statuses - sugestia
            // wreszcie MÓWI, dlaczego kogoś proponuje (patrz migracja
            // 20260807100000), zamiast liczyć drugi stopień po cichu.
            {...readDegree(s)}
            intents={normalizeProfileIntents(s.open_to)}
            meta={
              [
                // Ta sama reguła, co w MutualConnectionsHint: pokazujemy liczbę
                // mostów MOŻLIWYCH DO WSKAZANIA, nie fakt grafu (ten steruje
                // rankingiem wyżej w bazie). Patrz migracja 20260913172000.
                s.mutual_visible_count > 0
                  ? t("network.mutual", { count: s.mutual_visible_count })
                  : null,
                s.shared_follows > 0
                  ? t("network.sharedDossiers", { count: s.shared_follows })
                  : null,
                s.shared_events > 0 ? t("network.sharedEvents", { count: s.shared_events }) : null,
              ]
                .filter(Boolean)
                .join(" \u00b7 ") || undefined
            }
          >
            {statusesQ.data?.get(s.user_id) && (
              <ConnectButton
                userId={s.user_id}
                displayName={s.display_name}
                state={statusesQ.data.get(s.user_id)}
                compact
                iconOnly
              />
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              disabled={dismiss.isPending}
              aria-label={t("network.suggestions.dismiss", { name: s.display_name })}
              title={t("network.suggestions.dismiss", { name: s.display_name })}
              onClick={() =>
                dismiss.mutate(s.user_id, {
                  onSuccess: () =>
                    toast.success(
                      t("network.suggestions.dismissedToast", { name: s.display_name }),
                    ),
                  onError: () => toast.error(t("network.suggestions.dismissError")),
                })
              }
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </PersonRow>
        ))}
      </ul>
    </div>
  );
}

function ErrorBox({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-3 rounded-[6px] border border-dashed border-border/70 p-10 text-center">
      <p className="text-sm text-muted-foreground">{t("network.loadError")}</p>
      <Button type="button" variant="outline" size="sm" onClick={retry}>
        {t("network.retry")}
      </Button>
    </div>
  );
}

function NetworkInner() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate({ from: "/network" });
  const { tab, c } = Route.useSearch();
  const active: NetworkTab = tab ?? "connections";
  const countsQ = useNetworkCounts();
  useNetworkRealtime();

  if (!user) return null;
  const counts = countsQ.data;

  const tabLabel = (key: NetworkTab, count: number | undefined) => (
    <span className="inline-flex items-center gap-1.5">
      {t(`network.tabs.${key}`)}
      {typeof count === "number" && count > 0 && (
        <span
          className={cn(
            "inline-flex h-4 min-w-4 items-center justify-center rounded-[6px] px-1 text-[10px] font-semibold",
            key === "received"
              ? "bg-[var(--brand)] text-[var(--brand-foreground,white)]"
              : "bg-muted text-muted-foreground",
          )}
        >
          {count}
        </span>
      )}
    </span>
  );

  return (
    <div className="container mx-auto max-w-page-[80rem] px-3 py-5 sm:px-4 sm:py-6">
      <div className="mb-3">
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <Link to="/profile">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {/* Własny profil, nie cudzy - patrz `backToProfile*` w słowniku. */}
            {t("network.backToMyProfile")}
          </Link>
        </Button>
      </div>
      <header className="mb-4 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold leading-tight">
            <UsersRound className="h-5 w-5 text-[var(--brand)]" aria-hidden />
            {t("network.title")}
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("network.subtitle")}</p>
        </div>
        <Button asChild variant="outline" size="sm" className="w-fit gap-1.5">
          <Link to="/people">
            <UserPlus className="h-3.5 w-3.5" aria-hidden />
            {t("network.findPeople")}
          </Link>
        </Button>
      </header>

      <Tabs
        value={active}
        onValueChange={(next) =>
          void navigate({
            search: (prev: Record<string, unknown>) => ({ ...prev, tab: next as NetworkTab }),
            replace: true,
          })
        }
      >
        {/* `w-auto shrink-0` na wyzwalaczach: bazowy TabsTrigger ma `w-full`,
            co w poziomym scrollerze rozpychało zakładki i ucinało etykiety
            ("Otrzymane"/"Wysłane"). Tu każda zakładka ma szerokość treści. */}
        <TabsList className="grid h-auto w-full max-w-full grid-cols-2 gap-1 overflow-visible rounded-[6px] bg-muted/40 sm:inline-flex sm:h-9 sm:w-auto sm:grid-cols-none">
          <TabsTrigger
            value="connections"
            className="h-8 w-full min-w-0 rounded-[4px] px-2 text-[11px] sm:h-full sm:w-auto sm:shrink-0 sm:px-3 sm:text-xs"
          >
            {tabLabel("connections", Number(counts?.connections ?? 0) || undefined)}
          </TabsTrigger>
          <TabsTrigger
            value="received"
            className="h-8 w-full min-w-0 rounded-[4px] px-2 text-[11px] sm:h-full sm:w-auto sm:shrink-0 sm:px-3 sm:text-xs"
          >
            {tabLabel("received", Number(counts?.pending_in ?? 0) || undefined)}
          </TabsTrigger>
          <TabsTrigger
            value="sent"
            className="h-8 w-full min-w-0 rounded-[4px] px-2 text-[11px] sm:h-full sm:w-auto sm:shrink-0 sm:px-3 sm:text-xs"
          >
            {tabLabel("sent", Number(counts?.pending_out ?? 0) || undefined)}
          </TabsTrigger>
          <TabsTrigger
            value="suggestions"
            className="h-8 w-full min-w-0 rounded-[4px] px-2 text-[11px] sm:h-full sm:w-auto sm:shrink-0 sm:px-3 sm:text-xs"
          >
            {tabLabel("suggestions", undefined)}
          </TabsTrigger>
        </TabsList>

        {/* Panele wewnątrz Tabs, aby Radix powiązał role="tabpanel" z aria-controls
            wyzwalaczy (dostępność klawiatury/czytników). Nieaktywne panele są
            odmontowywane - zachowane leniwe ładowanie danych zakładek. */}
        <TabsContent value="connections" className="mt-4">
          <ConnectionsTab highlightId={c} />
        </TabsContent>
        <TabsContent value="received" className="mt-4">
          <RequestsTab direction="in" highlightId={c} />
        </TabsContent>
        <TabsContent value="sent" className="mt-4">
          <RequestsTab direction="out" highlightId={c} />
        </TabsContent>
        <TabsContent value="suggestions" className="mt-4">
          <SuggestionsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
