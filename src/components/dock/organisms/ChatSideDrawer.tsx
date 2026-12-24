// Organizm: wysuwana skrzynka czatu z lewej krawędzi ekranu. Lewa kolumna to
// lista rozmów (szukanie, nowa wiadomość, nowy krąg), a po wybraniu rozmowy obok
// otwiera się pełne okno czatu.
//
// OKNO ROZMOWY I DIALOG KRĘGU SĄ LENIWE: otwarcie samej listy ciągnęło bez tego
// 592,7 kB źródła zamiast 141,5 kB. Koszt nie przenosi się na kliknięcie wątku,
// bo paczka okna rozgrzewa się na ZAMIAR - najechanie albo fokus na wierszu.
//
// ESCAPE obsługuje `WorkspaceDock` (`useDockDismiss`), nie ten komponent: jeden
// nasłuch na całą powierzchnię doku, ustępujący warstwom, które już go obsłużyły.
import "@/lib/i18n-chat";
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Inbox,
  MessageCircle,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  SquarePen,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";

import {
  loadChatWindow,
  loadGroupCreateDialog,
  prefetchChatWindow,
  prefetchGroupCreateDialog,
} from "@/components/chat/chatWindowChunk";
import { ConversationGate, ThreadSkeleton } from "@/components/chat/ConversationGate";
import { ConversationList } from "@/components/chat/ConversationList";
import { ConversationSearchField } from "@/components/chat/ConversationSearchField";
import { ExpertRequestsInbox } from "@/components/chat/ExpertRequestsInbox";
import { StartChatPane } from "@/components/chat/StartChatPane";
import { useAuth } from "@/hooks/useAuth";
import { minimizedChatsStore, useMinimizedChats } from "@/lib/chat/minimizedChats";
import type { ChatLang } from "@/lib/chat/time";
import { useChatAccess } from "@/lib/chat/useChatAccess";
import { useMyExpertRequests } from "@/lib/chat/useExpertRequests";
import { useInbox } from "@/lib/chat/useInbox";
import { focusMinimizedChat, useUnminimizeOpened } from "@/lib/chat/useMinimizedRail";
import { isMobileDockViewport, useMobileRouteDismiss } from "@/lib/chat/useMobileRouteDismiss";
import type { DockPresenceState } from "@/lib/dock/dockMotion";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";
import {
  LANDSCAPE_KEYBOARD,
  TOUCH_BOX,
  TOUCH_ROW,
  TOUCH_TAB,
  useLowTouchScreen,
} from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";
import "@/lib/i18n-dock";

const ChatWindow = lazy(loadChatWindow);
const GroupCreateDialog = lazy(loadGroupCreateDialog);

type Tab = "chats" | "new" | "requests";

const FOCUS_CLASS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const TAB_CLASS = cn(
  TOUCH_TAB,
  FOCUS_CLASS,
  "flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2 py-1 text-[11px] font-medium",
);
const BAR_BUTTON_CLASS = cn(
  FOCUS_CLASS,
  "inline-flex items-center justify-center rounded-[6px] p-1 text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11",
);

export interface ChatSideDrawerProps {
  onClose: () => void;
  /** Wysokość paska doku - panel nie może pod nim znikać. */
  bottomOffset: number;
  /**
   * Żądanie otwarcia konkretnej rozmowy (np. przycisk "Napisz" w sieci).
   * Sygnałem jest TOŻSAMOŚĆ obiektu - efekt niżej zależy od `openRequest`,
   * więc świeży literał wystarcza i nie trzeba tu znacznika czasu.
   */
  openRequest?: { conversationId: string } | null;
  /**
   * Faza wejścia/wyjścia z `useDockPresence`. Trzyma ją rodzic, bo to on zdejmuje
   * węzeł - tylko tak zamykanie ma ruch, a nie znika w jednej klatce.
   */
  presenceState: DockPresenceState;
}

export function ChatSideDrawer({
  onClose,
  bottomOffset,
  openRequest,
  presenceState,
}: ChatSideDrawerProps) {
  ensureExpertRequestI18n();
  const { t, i18n } = useTranslation();
  const lang: ChatLang = i18n.language?.startsWith("en") ? "en" : "pl";
  const { user } = useAuth();
  const inbox = useInbox();
  const access = useChatAccess();
  const [tab, setTab] = useState<Tab>("chats");
  const [query, setQuery] = useState("");
  // Filtrowanie w niskim priorytecie - pisanie w wyszukiwarce pozostaje płynne.
  const phrase = useDeferredValue(query);
  const [selected, setSelected] = useState<string | null>(null);
  const [inboxCollapsed, setInboxCollapsed] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  // Dialog grupy zostaje zamontowany po pierwszym otwarciu, żeby Radix dograł
  // animację zamknięcia - ta sama zasada, co w granicy leniwej kasy.
  const [groupEverOpened, setGroupEverOpened] = useState(false);
  const keyboard = useLowTouchScreen(LANDSCAPE_KEYBOARD);
  const inboxRef = useRef<HTMLDivElement>(null);
  const conversationRef = useRef<HTMLDivElement>(null);

  // Skrzynka zapytań eksperckich: RPC zwraca rekordy tylko wtedy, gdy
  // zalogowany użytkownik jest ODBIORCĄ - czyli jest ekspertem. Zakładkę
  // pokazujemy więc wyłącznie takim osobom, bez dodatkowego zapytania o rolę.
  const expertRequestsQ = useMyExpertRequests("received");
  const expertRequests = useMemo(() => expertRequestsQ.data ?? [], [expertRequestsQ.data]);
  const isExpertRecipient = expertRequests.length > 0;
  const pendingExpertRequests = expertRequests.filter((row) => row.status === "pending").length;

  // Gdy zakładka zniknie (np. brak zapytań), nie zostawiamy pustego widoku.
  useEffect(() => {
    if (!isExpertRecipient) setTab((current) => (current === "requests" ? "chats" : current));
  }, [isExpertRecipient]);

  // Klawiatura wchodzi do skrzynki od razu: w drzewie stoi ona PRZED paskiem,
  // więc tabulator z zakładki „Czaty" szedłby w drugą stronę.
  useEffect(() => {
    inboxRef.current?.focus({ preventScroll: true });
  }, []);

  // Żądanie z zewnątrz (chatDockBus) - od razu wybieramy wskazaną rozmowę
  // I rozgrzewamy paczkę okna, bo za chwilę będzie potrzebna.
  useEffect(() => {
    if (!openRequest?.conversationId) return;
    prefetchChatWindow();
    setSelected(openRequest.conversationId);
  }, [openRequest]);

  // Kliknięcie pigułki w doku prosi o otwarcie konkretnej rozmowy.
  const { requested } = useMinimizedChats();
  useEffect(() => {
    if (!requested) return;
    prefetchChatWindow();
    setSelected(requested);
    setTab("chats");
    minimizedChatsStore.clearRequest();
  }, [requested]);

  useEffect(() => {
    if (groupOpen) setGroupEverOpened(true);
  }, [groupOpen]);

  useUnminimizeOpened(selected);

  // Na telefonie rozmowa zasłania listę, więc ognisko przechodzi na nią - ale
  // nie do pola pisania, bo klawiatura zabrałaby połowę ekranu.
  useEffect(() => {
    if (selected && isMobileDockViewport()) {
      conversationRef.current?.focus({ preventScroll: true });
    }
  }, [selected]);

  const leaveConversation = () => {
    setInboxCollapsed(false);
    setSelected(null);
  };

  const closeSelected = () => {
    leaveConversation();
    // Przycisk zamknięcia znika razem z rozmową - klawiatura wraca na listę.
    requestAnimationFrame(() => inboxRef.current?.focus({ preventScroll: true }));
  };

  const minimizeSelected = () => {
    if (!selected) return;
    inbox.minimize(selected);
    leaveConversation();
    // Na telefonie skrzynka zajmuje cały ekran, więc zminimalizowana rozmowa
    // odsłania stronę. Na komputerze lista zostaje obok treści.
    if (isMobileDockViewport()) onClose();
    else focusMinimizedChat(selected);
  };

  // Nawigacja na telefonie składa czat: rozmowa trafia na szynę dymków i wraca
  // jednym dotknięciem, a sama lista po prostu się zamyka. Na komputerze
  // skrzynka zostaje otwarta, bo nie zasłania treści.
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useMobileRouteDismiss(pathname, () => {
    if (selected) inbox.minimize(selected);
    leaveConversation();
    onClose();
  });

  if (!user) return null;

  const openConversation = (conversationId: string) => {
    setSelected(conversationId);
    setTab("chats");
  };

  const selectedName = selected ? (inbox.displayOf(selected)?.name ?? "") : "";

  const tabs: Array<{ id: Tab; label: string; icon: LucideIcon; badge?: number }> = [
    { id: "chats", label: t("dock.chat.title"), icon: MessageCircle },
    { id: "new", label: t("dock.chat.start"), icon: SquarePen },
    ...(isExpertRecipient
      ? [
          {
            id: "requests" as const,
            label: t("expertRequest.inbox.tab"),
            icon: Inbox,
            badge: pendingExpertRequests,
          },
        ]
      : []),
  ];

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-40 flex"
      style={{ bottom: `${Math.max(bottomOffset, 0)}px` }}
    >
      <div
        ref={inboxRef}
        role="dialog"
        aria-modal="false"
        aria-label={t("dock.chat.title")}
        tabIndex={-1}
        data-state={presenceState}
        data-mobile-view={selected ? "conversation" : "inbox"}
        className={cn(
          // `.wd-drawer` niesie CAŁY ruch (wejście i wyjście) z warstwy CSS doku.
          "wd-drawer pointer-events-auto h-full w-full flex-col border-r border-border/70 outline-none sm:w-[320px] sm:max-w-[85vw]",
          "bg-card/95 shadow-xl backdrop-blur-md supports-[backdrop-filter]:bg-card/80",
          selected ? "hidden sm:flex" : "flex",
          inboxCollapsed && "sm:hidden",
        )}
      >
        <header className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <MessageCircle className="h-4 w-4 text-primary" aria-hidden />
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{t("dock.chat.title")}</h2>
          <Link
            to="/messages"
            onClick={onClose}
            className={cn(
              TOUCH_ROW,
              FOCUS_CLASS,
              "rounded-[6px] px-2 py-1 text-[11px] font-medium text-foreground underline underline-offset-2",
            )}
          >
            {t("dock.chat.openAll")}
          </Link>
          <button
            type="button"
            onClick={selected ? () => setInboxCollapsed(true) : onClose}
            aria-label={t(selected ? "dock.chat.hideInbox" : "dock.close")}
            title={t(selected ? "dock.chat.hideInbox" : "dock.close")}
            className={cn(
              TOUCH_BOX,
              FOCUS_CLASS,
              "rounded-[6px] p-1 text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        <div className="border-b border-border p-2">
          {/* Zawija się: ekspert ma jedną zakładkę więcej i rząd nie mieści się
              w szufladzie o szerokości 320 px. */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pointer-coarse:gap-y-3">
            {tabs.map(({ id, label, icon: Icon, badge = 0 }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                aria-pressed={tab === id}
                className={cn(
                  TAB_CLASS,
                  tab === id
                    ? "bg-primary/10 text-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {label}
                {badge > 0 ? (
                  <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-[6px] bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground">
                    {badge}
                  </span>
                ) : null}
              </button>
            ))}
            <button
              type="button"
              // Bez prawa do rozpoczynania rozmów informacja o planie staje
              // przed formularzem, nie po nim.
              onClick={() => (access.canStart ? setGroupOpen(true) : setTab("new"))}
              disabled={access.isPending}
              onPointerEnter={prefetchGroupCreateDialog}
              onPointerDown={prefetchGroupCreateDialog}
              onFocus={prefetchGroupCreateDialog}
              className={cn(TAB_CLASS, "text-muted-foreground hover:bg-muted")}
            >
              <UsersRound className="h-3.5 w-3.5" aria-hidden />
              {t("chat.group.new")}
            </button>
          </div>
          {tab === "chats" ? (
            <ConversationSearchField
              value={query}
              onChange={setQuery}
              className="mt-2 pointer-coarse:mt-3"
            />
          ) : null}
        </div>

        {/* Bezpieczny obszar na dole: ostatni wiersz listy nigdy nie wchodzi
            pod dolny pasek doku ani krawędź ekranu (safe-area). */}
        <div className="min-h-0 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
          {tab === "requests" ? (
            <ExpertRequestsInbox onOpenConversation={openConversation} className="p-2" />
          ) : tab === "new" ? (
            <StartChatPane onOpened={openConversation} />
          ) : (
            <div className="px-1.5 pt-1.5">
              <ConversationList
                inbox={inbox}
                lang={lang}
                phrase={phrase}
                sectioned
                selected={selected}
                onOpen={openConversation}
                onIntent={prefetchChatWindow}
                onStartNew={() => setTab("new")}
              />
            </div>
          )}
        </div>
      </div>

      {selected ? (
        <div
          ref={conversationRef}
          tabIndex={-1}
          data-state={presenceState}
          data-mobile-chat-conversation
          className="wd-panel pointer-events-auto flex h-full w-full min-w-0 flex-col bg-background/95 shadow-lg outline-none backdrop-blur-md supports-[backdrop-filter]:bg-background/85 sm:w-[380px] sm:max-w-[90vw] sm:border-r sm:border-border/70"
        >
          <div
            className={cn(
              "flex items-center gap-1 border-b border-border/70 px-2 py-1 pointer-coarse:py-0",
              // Zostaje ok. 200 px: na pole i wiadomości.
              keyboard && "hidden",
            )}
          >
            <button
              type="button"
              onClick={() => setInboxCollapsed((collapsed) => !collapsed)}
              aria-label={t(inboxCollapsed ? "dock.chat.showInbox" : "dock.chat.hideInbox")}
              aria-expanded={!inboxCollapsed}
              title={t(inboxCollapsed ? "dock.chat.showInbox" : "dock.chat.hideInbox")}
              className={cn(BAR_BUTTON_CLASS, "hidden sm:inline-flex")}
            >
              {inboxCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden />
              )}
            </button>
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-muted-foreground">
              {selectedName}
            </span>
            <button
              type="button"
              onClick={minimizeSelected}
              aria-label={t("dock.chat.minimize")}
              title={t("dock.chat.minimize")}
              className={BAR_BUTTON_CLASS}
            >
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={closeSelected}
              aria-label={t("dock.chat.closeConversation")}
              title={t("dock.chat.closeConversation")}
              className={BAR_BUTTON_CLASS}
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <ConversationGate conversationId={selected} onBack={closeSelected}>
            {/* Własna granica, nie wspólna z listą: dociąganie okna nie może
                wygasić listy rozmów, która JUŻ jest na ekranie. */}
            <Suspense fallback={<ThreadSkeleton />}>
              <ChatWindow
                key={selected}
                conversationId={selected}
                autoFocus={!isMobileDockViewport()}
                onBack={closeSelected}
                className="min-h-0 flex-1"
              />
            </Suspense>
          </ConversationGate>
        </div>
      ) : null}

      {/* Dialog grupy montuje się dopiero po pierwszym otwarciu - dopóki nikt
          go nie zawołał, jego paczka nie jest pobierana wcale. */}
      {groupEverOpened ? (
        <Suspense fallback={null}>
          <GroupCreateDialog
            open={groupOpen}
            onClose={() => setGroupOpen(false)}
            onCreated={(conversationId) => {
              setGroupOpen(false);
              openConversation(conversationId);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
