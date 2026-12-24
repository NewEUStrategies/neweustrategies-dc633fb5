// Trafienia w TREŚCI wiadomości pod listą rozmów: kliknięcie otwiera rozmowę
// i przewija do wiadomości.
import { useTranslation } from "react-i18next";
import { SearchSnippet } from "@/components/search/SearchSnippet";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { snippetMentionText } from "@/lib/chat/messageMentions";
import { relTime, type ChatLang } from "@/lib/chat/time";
import type { Inbox } from "@/lib/chat/useInbox";
import {
  MESSAGE_SEARCH_MIN_CHARS,
  useMessageSearch,
  type MessageSearchHit,
} from "@/lib/chat/useMessageSearch";
import { viewMentionNames } from "@/lib/chat/viewMentions";
import "@/lib/i18n-chat";

export interface MessageHitsProps {
  inbox: Inbox;
  myUserId: string;
  lang: ChatLang;
  phrase: string;
  onOpen: (hit: MessageSearchHit) => void;
}

const NOTE_CLASS = "px-2 py-1.5 text-[12px] text-muted-foreground";

export function MessageHits({ inbox, myUserId, lang, phrase, onOpen }: MessageHitsProps) {
  const { t } = useTranslation();
  const typed = phrase.trim();
  const query = useDebouncedValue(typed, 220);
  const hitsQ = useMessageSearch(query, null);
  if (typed.length < MESSAGE_SEARCH_MIN_CHARS) return null;

  const hits = hitsQ.data ?? [];
  // Zanim fraza dojdzie do zapytania, „brak wyników" dotyczyłby poprzedniej.
  const waiting = query !== typed || hitsQ.isLoading;

  return (
    <section
      aria-label={t("chat.search.sectionTitle")}
      className="mt-2 border-t border-border/60 pt-2"
    >
      <h2 className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t("chat.search.sectionTitle")}
      </h2>
      {hitsQ.isError ? (
        <div role="alert" className={NOTE_CLASS}>
          <p>{t("chat.search.error")}</p>
          <button
            type="button"
            onClick={() => void hitsQ.refetch()}
            className="mt-1 inline-flex min-h-6 items-center font-medium text-brand-ink underline-offset-2 hover:underline pointer-coarse:min-h-11"
          >
            {t("chat.inbox.retry")}
          </button>
        </div>
      ) : hits.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {hits.map((hit) => {
            const view = inbox.byId.get(hit.conversation_id);
            return (
              <li key={hit.id}>
                <button
                  type="button"
                  onClick={() => onOpen(hit)}
                  className="w-full rounded-[6px] px-2 py-2 text-left transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[12px] font-semibold">
                      {inbox.displayOf(hit.conversation_id)?.name ?? "..."}
                    </span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {relTime(hit.created_at, lang)}
                    </span>
                  </span>
                  <SearchSnippet
                    text={snippetMentionText(
                      hit.snippet ?? "",
                      view &&
                        viewMentionNames(
                          view,
                          inbox.names.profiles,
                          inbox.names.nicknames?.get(hit.conversation_id),
                          myUserId,
                        ),
                    )}
                    className="mt-0.5 line-clamp-2 text-[12px] text-muted-foreground"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={NOTE_CLASS} role="status">
          {waiting ? t("chat.search.searching") : t("chat.search.noResults", { q: typed })}
        </p>
      )}
    </section>
  );
}
