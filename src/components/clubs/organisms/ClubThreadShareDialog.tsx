// Okno „Wyślij wątek w wiadomości” - ładowane leniwie z `ClubThreadChatActions`.
//
// Jedno pole i dwie listy: istniejące rozmowy oraz osoby z sieci kontaktów.
// Podgląd pokazuje DOKŁADNĄ treść wiadomości, bo w klubie zamkniętym wychodzi
// sam odnośnik i nadawca ma to zobaczyć przed wysłaniem. Listy pochodzą
// wyłącznie z czatu nadawcy: nic w nich nie zależy od tego, kto pisał w wątku.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { openChatWindow } from "@/lib/chat/chatDockBus";
import { conversationDisplay, isGroupView } from "@/lib/chat/display";
import { classifyStartConversationError } from "@/lib/chat/startConversationErrors";
import { toastChatTierUpsell } from "@/lib/chat/tierUpsellToast";
import type { ChatContactHit } from "@/lib/chat/types";
import {
  useConversations,
  usePeerProfiles,
  usePeopleSearch,
  useStartConversation,
} from "@/lib/chat/useConversations";
import type { ThreadShare } from "@/lib/clubs/threadChatShare";
import { useThreadShareSend } from "@/lib/clubs/useThreadShareSend";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";
import { isCoarsePointer } from "@/lib/react/isCoarsePointer";
import "@/lib/i18n-chat";

const NOTICE_ID = "club-thread-share-notice";
/** Limit RPC: przy dłuższej liście baza nie oddaje ANI JEDNEJ nazwy. */
const PEER_NAMES_MAX = 200;

export function ClubThreadShareDialog({
  open,
  onOpenChange,
  share,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  share: ThreadShare;
}) {
  ensureExpertRequestI18n();
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[85vh] max-w-md flex-col gap-0 p-0"
        onOpenAutoFocus={(event) => {
          // Na dotyku fokus w polu od razu wysuwa klawiaturę, która zasłania
          // listę rozmów - a to ona jest tu najczęstszym wyborem.
          if (!isCoarsePointer()) return;
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
      >
        <DialogHeader className="border-b border-border/60 px-4 py-3 pr-10 text-left">
          <DialogTitle className="text-base leading-snug">
            {t("chat.threadShare.title")}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {share.closed
              ? t("chat.threadShare.descriptionClosed")
              : t("chat.threadShare.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 px-4 pt-3">
          <p
            data-testid="club-thread-share-preview"
            className="whitespace-pre-line rounded-lg border border-border/60 bg-muted/30 p-2.5 text-xs [overflow-wrap:anywhere]"
          >
            {share.body}
          </p>
          {share.closed ? (
            <p id={NOTICE_ID} className="text-xs font-medium">
              {t("chat.threadShare.closedNotice")}
            </p>
          ) : null}
        </div>
        {/* Osobny komponent, bo znika razem z zawartością okna: każde otwarcie
            zaczyna od pustego pola i świeżej listy. */}
        <ShareTargets share={share} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ShareTargets({ share, onClose }: { share: ThreadShare; onClose: () => void }) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  // Stan dojdzie do przycisku dopiero po renderze; drugi klik z tego samego
  // odruchu musi odbić się wcześniej, inaczej wątek poszedłby dwa razy.
  const lock = useRef(false);

  useEffect(() => {
    const handle = setTimeout(() => setQuery(input), 250);
    return () => clearTimeout(handle);
  }, [input]);

  const start = useStartConversation();
  const { send } = useThreadShareSend();
  const conversationsQ = useConversations();
  const peopleQ = usePeopleSearch(query, 30);
  const views = (conversationsQ.data ?? []).filter((view) => !view.me.archived_at);
  // Bez członków kręgów: krąg ma własny tytuł, a kilka dużych kręgów
  // przekraczało limit i zabierało nazwy wszystkim rozmowom.
  const peersQ = usePeerProfiles(
    views
      .flatMap((view) => (isGroupView(view) ? [] : view.peers.slice(0, 1)))
      .slice(0, PEER_NAMES_MAX)
      .map((peer) => peer.user_id),
  );
  // Jedno dotknięcie wysyła, więc lista staje dopiero w komplecie - wiersz
  // dochodzący nad palcem oddałby wątek komuś innemu.
  const settling = conversationsQ.isPending || peersQ.isLoading;

  const needle = input.trim().toLowerCase();
  const conversations = (settling ? [] : views)
    .map((view) => ({
      id: view.conversation.id,
      ...conversationDisplay(view, peersQ.data, t("chat.group.circle")),
    }))
    // Rozmowa bez znanej nazwy to wysyłka w ciemno - nie ma jej na liście.
    .filter((item) => item.isGroup || Boolean(peersQ.data?.get(item.peerId ?? "")?.display_name))
    .filter((item) => item.name.toLowerCase().includes(needle));
  // Kto ma już rozmowę widoczną na liście wyżej, nie potrzebuje drugiego wiersza.
  const listedPeers = new Set(conversations.map((item) => item.peerId));
  const people = (settling ? [] : (peopleQ.data ?? [])).filter(
    (person) => !listedPeers.has(person.id),
  );

  // Błąd tylko wtedy, gdy nie ma czego pokazać - nieudane odświeżenie w tle
  // zostawia na ekranie poprzednią listę.
  const failed = [conversationsQ, peersQ, peopleQ].filter((q) => q.isLoadingError);
  const loading = settling || peopleQ.isPending || query !== input;
  const nothing = conversations.length === 0 && people.length === 0;

  /** Rozmowa z osobą albo `null`, gdy serwer odmówił (powód już pokazany). */
  const startWith = async (person: ChatContactHit): Promise<string | null> => {
    try {
      return await start.mutateAsync({
        peerId: person.id,
        peerName: person.display_name,
        peerAvatar: person.avatar_url,
      });
    } catch (error) {
      const kind = classifyStartConversationError(error);
      if (kind === "expertGate") {
        // Okno zapytania do eksperta otwiera `useStartConversation` - to ma
        // zejść mu z drogi, bez drugiej informacji o tym samym.
        onClose();
      } else if (kind === "tierDisabled") toastChatTierUpsell(t);
      else if (kind === "notInNetwork") toast.error(t("chat.notInNetwork"));
      else if (kind === "refused") toast.error(t("chat.threadShare.refused"));
      else if (kind === "rateLimited") toast.error(t("chat.rateLimited"));
      else toast.error(t("chat.startError"));
      return null;
    }
  };

  const shareTo = async (
    refusedText: string,
    resolveConversation: () => Promise<string | null>,
  ): Promise<void> => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const conversationId = await resolveConversation();
      if (conversationId === null) return;
      const result = await send(conversationId, share.body);
      const action = {
        label: t("chat.threadShare.openConversation"),
        onClick: () => openChatWindow({ conversationId }),
      };
      if (result.ok) {
        toast.success(t("chat.threadShare.sent"), { action });
        onClose();
      } else if (result.kind === "refused") {
        toast.error(refusedText);
      } else if (result.kind === "generic") {
        toast.error(t("chat.threadShare.sendError"), { action });
        onClose();
      }
      // `rateLimited` ogłasza już `useSendMessage`.
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <div className="px-4 py-3">
        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={t("chat.threadShare.searchPlaceholder")}
            aria-label={t("chat.threadShare.searchPlaceholder")}
            // Fokus ląduje tu od razu, więc bez tego czytnik ekranu pominąłby ostrzeżenie.
            aria-describedby={share.closed ? NOTICE_ID : undefined}
            className="h-9 w-full rounded-[6px] border border-input bg-muted/40 !pl-[42px] pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-busy={loading || busy}>
        {conversations.length > 0 ? (
          <TargetSection title={t("chat.threadShare.conversations")}>
            {conversations.map((item) => (
              <TargetRow
                key={item.id}
                name={item.name}
                avatarUrl={item.avatarUrl}
                disabled={busy}
                onSelect={() =>
                  void shareTo(
                    item.isGroup
                      ? t("chat.threadShare.refusedCircle")
                      : t("chat.threadShare.refused"),
                    () => Promise.resolve(item.id),
                  )
                }
              />
            ))}
          </TargetSection>
        ) : null}
        {people.length > 0 ? (
          <TargetSection title={t("chat.threadShare.people")}>
            {people.map((person) => (
              <TargetRow
                key={person.id}
                name={person.display_name}
                avatarUrl={person.avatar_url}
                detail={[person.job_title, person.current_company].filter(Boolean).join(" - ")}
                disabled={busy}
                onSelect={() =>
                  void shareTo(t("chat.threadShare.refused"), () => startWith(person))
                }
              />
            ))}
          </TargetSection>
        ) : null}
        <div role="status" className="text-center text-xs text-muted-foreground">
          {failed.length > 0 ? (
            <div className="flex flex-col items-center gap-2 p-4">
              <p>{t("chat.threadShare.loadError")}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => failed.forEach((q) => void q.refetch())}
              >
                {t("club.error.retry")}
              </Button>
            </div>
          ) : nothing ? (
            <p className="p-4">
              {loading
                ? t("common.loading")
                : needle === ""
                  ? t("chat.threadShare.empty")
                  : t("chat.threadShare.noMatches")}
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}

function TargetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="px-2 pb-1 pt-2 text-xs font-semibold text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}

function TargetRow({
  name,
  avatarUrl,
  detail = "",
  disabled,
  onSelect,
}: {
  name: string;
  avatarUrl: string | null;
  detail?: string;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        // `aria-disabled`, bo `disabled` gubi fokus: po odmowie klawiatura
        // i czytnik ekranu wypadałyby z listy. Drugi klik odbija `lock`.
        aria-disabled={disabled}
        onClick={onSelect}
        className="flex w-full items-center gap-2.5 rounded-[6px] px-2 py-2 text-left transition-colors hover:bg-muted/60 aria-disabled:opacity-50"
      >
        <ChatAvatar name={name} avatarUrl={avatarUrl} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          {detail !== "" ? (
            <span className="block truncate text-xs text-muted-foreground">{detail}</span>
          ) : null}
        </span>
      </button>
    </li>
  );
}
