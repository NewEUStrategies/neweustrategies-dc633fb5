// Lista rozmów wspólna dla strony /messages i szuflady doku: wiersze, archiwum
// i wszystkie stany bez wierszy (wczytywanie, błąd, pusto, brak trafień).
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Archive, ChevronDown, ChevronRight, MessagesSquare } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { isGroupView } from "@/lib/chat/display";
import {
  inboxState,
  matchesInboxFilter,
  searchConversations,
  type InboxFilter,
} from "@/lib/chat/inbox";
import { useOnlineUsers } from "@/lib/chat/presence";
import type { ChatLang } from "@/lib/chat/time";
import type { ConversationView } from "@/lib/chat/types";
import type { Inbox } from "@/lib/chat/useInbox";
import { cn } from "@/lib/utils";
import { ConversationListItem } from "./ConversationListItem";
import "@/lib/i18n-chat";
import "@/lib/i18n-dock";

export interface ConversationListProps {
  inbox: Inbox;
  lang: ChatLang;
  phrase: string;
  filter?: InboxFilter;
  /** Rozdziela rozmowy prywatne i kręgi nagłówkami. */
  sectioned?: boolean;
  selected: string | null;
  onOpen: (conversationId: string) => void;
  /** Zamiar otwarcia - wywołujący rozgrzewa leniwą paczkę okna rozmowy. */
  onIntent?: () => void;
  onStartNew: () => void;
  /** Treść pod zdaniem o pustej skrzynce. */
  whenEmpty?: ReactNode;
}

const ACTION_CLASS =
  "mt-1 rounded-[6px] bg-brand px-3 py-1.5 pointer-coarse:min-h-11 text-[11px] font-medium text-brand-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

export function ConversationListSkeleton() {
  return (
    <ul className="flex flex-col gap-0.5" aria-hidden data-conversation-skeleton>
      {[0, 1, 2, 3, 4].map((i) => (
        <li key={i} className="flex items-center gap-2.5 px-2 py-2">
          <span className="skeleton-shimmer h-10 w-10 shrink-0 rounded-[6px]" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="skeleton-shimmer h-3 w-2/5 rounded-[6px]" />
            <span className="skeleton-shimmer h-2.5 w-4/5 rounded-[6px]" />
          </span>
        </li>
      ))}
    </ul>
  );
}

function ListNote({ children, role }: { children: ReactNode; role?: "alert" }) {
  return (
    <div role={role} className="flex flex-col items-center gap-2 p-6 text-center">
      <MessagesSquare className="h-6 w-6 text-muted-foreground/50" aria-hidden />
      {children}
    </div>
  );
}

export function ConversationList({
  inbox,
  lang,
  phrase,
  filter = "all",
  sectioned = false,
  selected,
  onOpen,
  onIntent,
  onStartNew,
  whenEmpty,
}: ConversationListProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const online = useOnlineUsers();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const searching = phrase.trim() !== "";
  // Archiwum opróżnione z innego miejsca nie może zostawić pustej listy bez
  // przycisku powrotu.
  const showArchived = archiveOpen && inbox.archived.length > 0;

  // Fraza obejmuje też archiwum: rozmowa, której ktoś szuka, bywa właśnie tam.
  const matching = useMemo(() => {
    if (!searching) return showArchived ? inbox.archived : inbox.active;
    return searchConversations([...inbox.active, ...inbox.archived], phrase, inbox.names);
  }, [searching, showArchived, inbox.active, inbox.archived, inbox.names, phrase]);
  const shown = useMemo(
    () => matching.filter((view) => matchesInboxFilter(view, filter)),
    [matching, filter],
  );
  const state = inboxState({
    loaded: inbox.loaded,
    failed: inbox.failed,
    phrase,
    matching: matching.length,
    shown: shown.length,
  });

  if (!user) return null;

  const rows = (views: readonly ConversationView[]) => (
    // Klucz po widoku listy: przełączenie filtra odtwarza wejście wierszy.
    <ul key={`${filter}:${showArchived ? "arch" : "act"}`} className="flex flex-col gap-0.5">
      {views.map((view, index) => (
        <li
          key={view.conversation.id}
          className="chat-row-enter"
          style={{ "--row-i": index } as CSSProperties}
        >
          <ConversationListItem
            view={view}
            profiles={inbox.names.profiles}
            nicknames={inbox.names.nicknames?.get(view.conversation.id)}
            onlineUsers={online}
            myUserId={user.id}
            lang={lang}
            active={view.conversation.id === selected}
            onOpen={() => onOpen(view.conversation.id)}
            onIntent={onIntent}
          />
        </li>
      ))}
    </ul>
  );

  const sections = [
    { key: "direct", views: shown.filter((view) => !isGroupView(view)) },
    { key: "groups", views: shown.filter(isGroupView) },
  ].filter((section) => section.views.length > 0);

  return (
    <>
      {inbox.archived.length > 0 && !searching && (
        <button
          type="button"
          onClick={() => setArchiveOpen(!showArchived)}
          aria-expanded={showArchived}
          className={cn(
            "mb-1 flex w-full items-center gap-2 rounded-[6px] px-2 py-2 pointer-coarse:min-h-11 text-left text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            showArchived ? "bg-muted text-foreground" : "hover:bg-muted/60",
          )}
        >
          {showArchived ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          )}
          <Archive className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          {t("chat.menu.archivedSection")}
          <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">
            {inbox.archived.length}
          </span>
        </button>
      )}

      {state === "loading" ? (
        <div role="status" aria-busy="true">
          <ConversationListSkeleton />
          <span className="sr-only">{t("dock.loading")}</span>
        </div>
      ) : state === "error" ? (
        <ListNote role="alert">
          <p className="text-sm text-muted-foreground">{t("chat.inbox.loadError")}</p>
          <button type="button" onClick={inbox.retry} className={ACTION_CLASS}>
            {t("chat.inbox.retry")}
          </button>
        </ListNote>
      ) : state === "noMatch" ? (
        <ListNote>
          <p className="max-w-full break-words text-sm text-muted-foreground">
            {t("chat.inbox.noMatch", { q: phrase.trim() })}
          </p>
        </ListNote>
      ) : state === "filterEmpty" ? (
        <ListNote>
          <p className="text-sm text-muted-foreground">{t("chat.filters.empty")}</p>
        </ListNote>
      ) : state === "empty" ? (
        <>
          <ListNote>
            <p className="text-sm text-muted-foreground">{t("chat.noConversations")}</p>
            <button type="button" onClick={onStartNew} className={ACTION_CLASS}>
              {t("chat.newMessage")}
            </button>
          </ListNote>
          {whenEmpty}
        </>
      ) : sectioned ? (
        sections.map(({ key, views }) => (
          <section key={key} className="pb-1">
            <h3 className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t(`dock.chat.sections.${key}`)}
            </h3>
            {rows(views)}
          </section>
        ))
      ) : (
        rows(shown)
      )}
    </>
  );
}
