// Full Messages inbox (Messenger-style two-pane). Registered users only:
// content is gated by AuthGate and the route is noindex + robots-disallowed,
// so nothing here is visible to anonymous visitors or crawlers.
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  MessageSquareQuote,
  MessagesSquare,
  ShieldCheck,
  SquarePen,
  UsersRound,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/profile/AuthGate";
import { ChatModuleOff } from "@/components/chat/ChatModuleOff";
import { ChatWindow } from "@/components/chat/ChatWindow";
import { ConversationGate } from "@/components/chat/ConversationGate";
import { ConversationList } from "@/components/chat/ConversationList";
import { ConversationSearchField } from "@/components/chat/ConversationSearchField";
import { DEMO_BOT_ID, DemoBotChat } from "@/components/chat/DemoBotChat";
import { DemoBotListItem } from "@/components/chat/DemoBotListItem";
import { ExpertRequestsInbox } from "@/components/chat/ExpertRequestsInbox";
import { GroupCreateDialog } from "@/components/chat/GroupCreateDialog";
import { InboxFilters } from "@/components/chat/InboxFilters";
import { InboxHero } from "@/components/chat/InboxHero";
import { InboxViews, type InboxViewItem } from "@/components/chat/InboxViews";
import { MessageHits } from "@/components/chat/MessageHits";
import { StartChatPane } from "@/components/chat/StartChatPane";
import { NotificationsCenter } from "@/components/notifications/NotificationsCenter";
import { useAuth } from "@/hooks/useAuth";
import type { InboxFilter } from "@/lib/chat/inbox";
import { chatKeys } from "@/lib/chat/keys";
import {
  parseMessagesSearch,
  type MessagesSearch,
  type MessagesView,
} from "@/lib/chat/messagesSearch";
import { minimizedChatsStore } from "@/lib/chat/minimizedChats";
import type { ChatLang } from "@/lib/chat/time";
import { useChatAccess } from "@/lib/chat/useChatAccess";
import { useChatUnreadTotal } from "@/lib/chat/useConversations";
import { useMyExpertRequests } from "@/lib/chat/useExpertRequests";
import { useInbox } from "@/lib/chat/useInbox";
import type { MessageSearchHit } from "@/lib/chat/useMessageSearch";
import { focusMinimizedChat, useUnminimizeOpened } from "@/lib/chat/useMinimizedRail";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { useUnreadCount } from "@/lib/notifications/useNotifications";
import { useTopOffsetVar } from "@/lib/react/useTopOffsetVar";
import { activeLang } from "@/lib/seo/head";
import { SITE_NAME } from "@/lib/seo/meta";
import { getRequestUrl } from "@/lib/seo/request";
import {
  LANDSCAPE_KEYBOARD,
  LANDSCAPE_PHONE,
  TOUCH_ROW,
  useLowTouchScreen,
} from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";

/** Od tej szerokości lista i wątek stoją obok siebie (`md` Tailwinda). */
const TWO_PANES = "(min-width: 768px)";

/** Znacznik wpisu historii: rozmowę otwarto z listy, która stoi wpis wcześniej. */
const FROM_LIST = "chatFromList";

export const Route = createFileRoute("/messages")({
  // Auth-only inbox + noindex/robots-disallowed: SSR would render the AuthGate
  // spinner on the server and MessagesInner on the client (session lives in
  // localStorage), guaranteeing a hydration mismatch. ssr:false skips SSR for
  // this route entirely - client hydrates from a clean placeholder, no diff.
  ssr: false,
  component: MessagesPage,
  validateSearch: parseMessagesSearch,
  head: () => {
    // `head()` biegnie poza Reactem, więc język bierzemy z adresu, nie z `t()`.
    const lang = activeLang(getRequestUrl() || "/messages");
    return {
      meta: [
        { title: `${lang === "en" ? "Messages" : "Wiadomości"} | ${SITE_NAME}` },
        { name: "robots", content: "noindex, nofollow" },
      ],
    };
  },
});

function MessagesPage() {
  return (
    <AuthGate>
      <MessagesInner />
    </AuthGate>
  );
}

function MessagesInner() {
  const { t, i18n } = useTranslation();
  const lang: ChatLang = i18n.language === "en" ? "en" : "pl";
  const { user } = useAuth();
  const { c, m, view } = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const qc = useQueryClient();
  const uid = user?.id;
  // Wyłączony moduł zostawia tu powiadomienia i zgody; widok rozmów mówi wprost,
  // że czatu nie ma, zamiast po cichu przenosić gdzie indziej.
  const chatEnabled = useCommunityModules().chat_enabled;
  const access = useChatAccess();
  // Zakładka „Zapytania" dotyczy WYŁĄCZNIE ekspertów - RPC zwraca rekordy tylko
  // wtedy, gdy zalogowany użytkownik jest odbiorcą zapytań z formularza.
  const expertRequestsQ = useMyExpertRequests("received");
  const expertRequests = useMemo(() => expertRequestsQ.data ?? [], [expertRequestsQ.data]);
  const isExpertRecipient = expertRequests.length > 0;
  const pendingRequests = expertRequests.filter((r) => r.status === "pending").length;
  const activeView: MessagesView =
    view === "requests" && !isExpertRecipient ? "notifications" : (view ?? "chats");
  const unreadNotif = useUnreadCount().data ?? 0;
  const unreadTotal = useChatUnreadTotal();

  const inbox = useInbox();
  const [selected, setSelected] = useState<string | null>(c ?? null);
  const [mode, setMode] = useState<"list" | "new">("list");
  const [groupCreateOpen, setGroupCreateOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [listFilter, setListFilter] = useState<InboxFilter>("all");
  const shellRef = useTopOffsetVar("--chat-shell-top");
  const chatsVisible = activeView === "chats" && chatEnabled;
  useUnminimizeOpened(chatsVisible ? selected : null);
  // Na telefonie otwarty wątek ma własną strzałkę powrotu, więc zakładki
  // i link do profilu oddają miejsce wiadomościom.
  const phoneThread = chatsVisible && !!selected;
  // Telefon poziomo: nagłówek strony z dokiem zabierały niemal cały ekran, więc
  // czat staje na nagłówku i sięga od góry do paska doku.
  const landscape = useLowTouchScreen(LANDSCAPE_PHONE) && chatsVisible;
  const keyboard = useLowTouchScreen(LANDSCAPE_KEYBOARD) && landscape;
  // Skok do trafienia w otwartej rozmowie; nonce ponawia skok przy ponownym
  // kliknięciu tego samego wyniku.
  const jumpNonceRef = useRef(0);
  const [jumpRequest, setJumpRequest] = useState<{
    convId: string;
    id: string;
    nonce: number;
  } | null>(null);

  // Adres (?c=...) wygrywa. „Czaty" w dolnym pasku zdejmują `c` z adresu, a na
  // telefonie lista i wątek się wykluczają - otwarta rozmowa musi wtedy
  // ustąpić liście.
  const addressed = useRef(c);
  useEffect(() => {
    if (c) setSelected(c);
    else if (addressed.current && !window.matchMedia(TWO_PANES).matches) {
      setSelected(null);
    }
    addressed.current = c;
    // Zużyty skok nie może wrócić, gdy adres odejdzie do innej rozmowy i z powrotem.
    setJumpRequest((request) => (request?.convId === c ? request : null));
  }, [c]);
  // Odnośnik do wiadomości działa raz: `m` znika z adresu, więc odświeżenie
  // i powrót nie przewijają ponownie. Unieważnienie historii, bo wspomniana
  // wiadomość bywa nowsza niż jej kopia w pamięci. Skok czeka na koniec
  // nawigacji: router przenosi wtedy przewinięcie listy wiadomości do nowego
  // wpisu historii i kasowałby skok rozpoczęty wcześniej.
  useEffect(() => {
    if (!c || !m) return;
    void qc.invalidateQueries({ queryKey: chatKeys.messages(uid, c) });
    jumpNonceRef.current += 1;
    const request = { convId: c, id: m, nonce: jumpNonceRef.current };
    void navigate({
      search: (prev: MessagesSearch) => ({ ...prev, m: undefined }),
      replace: true,
      viewTransition: false,
    }).then(() => setJumpRequest(request));
  }, [c, m, uid, qc, navigate]);
  // Szeroki ekran wchodzi od razu w najnowszą rozmowę - raz. Później pusty prawy
  // panel to decyzja użytkownika (np. minimalizacja), której nie cofamy.
  // Zminimalizowana i zarchiwizowana rozmowa też nie otwiera się sama.
  const firstOpen = useRef(true);
  useEffect(() => {
    if (!firstOpen.current || !inbox.loaded) return;
    firstOpen.current = false;
    if (selected || !window.matchMedia(TWO_PANES).matches) return;
    const { minimized } = minimizedChatsStore.getSnapshot();
    const newest = inbox.active.find(
      ({ conversation }) => !minimized.some((chat) => chat.id === conversation.id),
    );
    if (newest) setSelected(newest.conversation.id);
  }, [inbox.loaded, inbox.active, selected]);

  // Na telefonie lista i wątek się wykluczają, więc znika też element z ogniskiem:
  // przechodzi ono na widok, który go zastąpił.
  const listRef = useRef<HTMLElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const focusedFor = useRef(selected);
  useEffect(() => {
    if (focusedFor.current === selected) return;
    focusedFor.current = selected;
    if (window.matchMedia(TWO_PANES).matches) return;
    (selected ? threadRef : listRef).current?.focus({ preventScroll: true });
  }, [selected]);

  const goToConversation = (id: string): Promise<void> => {
    // Stary skok nie może wrócić przy ponownym otwarciu tej samej rozmowy.
    setJumpRequest(null);
    setSelected(id);
    setMode("list");
    // Na telefonie rozmowa zasłania listę jak osobny ekran, więc systemowe „wstecz"
    // ma do niej wracać. Obok listy kolejne rozmowy nie zaśmiecają historii.
    const besideList = window.matchMedia(TWO_PANES).matches;
    return navigate({
      search: { c: id },
      replace: besideList,
      state: (prev) => (besideList ? prev : { ...prev, [FROM_LIST]: true }),
    });
  };
  const openConversation = (id: string): void => void goToConversation(id);

  // Skok po nawigacji, z tego samego powodu co przy odnośniku wyżej.
  const openMessageHit = (hit: MessageSearchHit) => {
    jumpNonceRef.current += 1;
    const request = { convId: hit.conversation_id, id: hit.id, nonce: jumpNonceRef.current };
    void goToConversation(hit.conversation_id).then(() => setJumpRequest(request));
  };

  const backToList = () => {
    setSelected(null);
    if (FROM_LIST in router.state.location.state) router.history.back();
    else void navigate({ search: {}, replace: true });
  };

  // Bez prawa do rozpoczynania rozmów informacja o planie staje w miejscu
  // wyszukiwarki osób, zanim ktokolwiek wypełni formularz kręgu.
  const openCircleForm = () => {
    if (access.canStart) setGroupCreateOpen(true);
    else setMode("new");
  };

  if (!user) return null;

  const viewItems: InboxViewItem[] = [
    ...(chatEnabled
      ? [
          {
            id: "chats" as const,
            label: t("chat.messages"),
            icon: MessagesSquare,
            badge: unreadTotal,
          },
        ]
      : []),
    ...(isExpertRecipient
      ? [
          {
            id: "requests" as const,
            label: t("expertRequest.inbox.tab"),
            icon: MessageSquareQuote,
            badge: pendingRequests,
          },
        ]
      : []),
    { id: "notifications", label: t("notifications.title"), icon: Bell, badge: unreadNotif },
    { id: "consents", label: t("notifications.consents.tab"), icon: ShieldCheck },
  ];

  return (
    <div
      className={
        landscape
          ? "fixed inset-x-0 top-0 z-40 flex flex-col bg-background"
          : "container mx-auto max-w-page-[72rem] px-2 py-4 sm:px-4 sm:py-6"
      }
      style={
        landscape
          ? {
              bottom: keyboard ? 0 : "var(--mbb-reserve, 0px)",
              padding: "0 env(safe-area-inset-right) 0 env(safe-area-inset-left)",
            }
          : undefined
      }
    >
      {/* Nazwa przejścia widoku robi z `<main>` osobną warstwę pod nagłówkiem
          i czat nie wyszedłby ponad niego żadnym `z-index`. */}
      {landscape ? <style>{"#main-content{view-transition-name:none!important}"}</style> : null}
      <div
        className={landscape ? (keyboard ? "hidden" : "flex items-center gap-2 px-1") : undefined}
      >
        {/* Powrót do profilu - spójny z layoutem breadcrumbs, kompaktowy. */}
        <div className={cn("mb-3", phoneThread && "hidden md:block", landscape && "mb-0")}>
          <Link
            to="/profile"
            className={cn(
              TOUCH_ROW,
              "inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-[var(--brand)]/10 hover:text-[var(--brand)]",
            )}
            aria-label={t("chat.backToProfile")}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {t("chat.backToProfile")}
          </Link>
        </div>
        <InboxViews
          items={viewItems}
          active={activeView}
          className={cn("mb-3", phoneThread && "hidden md:inline-flex", landscape && "mb-0")}
        />
      </div>
      <div
        ref={shellRef}
        className="chat-inbox-shell flex overflow-hidden rounded-2xl border border-border/60 bg-card shadow-2xl"
        // Wprost w stylu, bo wysokość powłoki nadaje arkusz spoza warstw Tailwinda.
        style={landscape ? { flex: 1, height: "auto", minHeight: 0, borderRadius: 0 } : undefined}
      >
        {activeView === "notifications" ? (
          <div className="w-full min-w-0">
            <NotificationsCenter mode="inbox" />
          </div>
        ) : activeView === "requests" ? (
          <div className="flex w-full min-w-0 flex-col">
            <div className="border-b border-border/60 px-4 py-3">
              <h1 className="text-lg font-bold tracking-tight">{t("expertRequest.inbox.title")}</h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("expertRequest.inbox.subtitle")}
              </p>
            </div>
            <ExpertRequestsInbox className="min-h-0 flex-1" onOpenConversation={openConversation} />
          </div>
        ) : activeView === "consents" ? (
          <div className="w-full min-w-0">
            <NotificationsCenter mode="consents" />
          </div>
        ) : !chatEnabled ? (
          <ChatModuleOff
            onOpenNotifications={() =>
              void navigate({ search: { view: "notifications" }, replace: true })
            }
          />
        ) : (
          <>
            {/* Left pane: conversation list on its own surface (modern split). */}
            <aside
              ref={listRef}
              tabIndex={-1}
              className={cn(
                "flex w-full min-w-0 flex-col border-border/60 bg-muted/20 outline-none md:w-[340px] md:shrink-0 md:border-r",
                selected && "hidden md:flex",
              )}
            >
              <div className="flex items-center justify-between px-3.5 pb-1 pt-3">
                <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
                  {t("chat.messages")}
                  {unreadTotal > 0 && (
                    <span
                      className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand px-1.5 text-[11px] font-semibold leading-none text-brand-foreground"
                      aria-label={t("chat.unread", { count: unreadTotal })}
                    >
                      {unreadTotal > 99 ? "99+" : unreadTotal}
                    </span>
                  )}
                </h1>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={openCircleForm}
                    disabled={access.isPending}
                    className="inline-flex h-9 w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-transform motion-safe:hover:scale-105"
                    aria-label={t("chat.group.new")}
                    title={t("chat.group.new")}
                  >
                    <UsersRound className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode(mode === "new" ? "list" : "new")}
                    className={cn(
                      "inline-flex h-9 w-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-[6px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-transform motion-safe:hover:scale-105",
                      mode === "new"
                        ? "bg-brand text-brand-foreground hover:opacity-90"
                        : "bg-background text-foreground shadow-sm hover:bg-muted",
                    )}
                    aria-label={t(mode === "new" ? "chat.inbox.backToList" : "chat.newMessage")}
                    title={t(mode === "new" ? "chat.inbox.backToList" : "chat.newMessage")}
                  >
                    {mode === "new" ? (
                      <X className="h-4 w-4" aria-hidden />
                    ) : (
                      <SquarePen className="h-4 w-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              {mode === "new" ? (
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <StartChatPane onOpened={openConversation} />
                </div>
              ) : (
                <>
                  <ConversationSearchField
                    value={phrase}
                    onChange={setPhrase}
                    className="mx-2 mb-1.5 mt-2"
                  />
                  <InboxFilters value={listFilter} onChange={setListFilter} />
                  <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
                    <ConversationList
                      inbox={inbox}
                      lang={lang}
                      phrase={phrase}
                      filter={listFilter}
                      selected={selected}
                      onOpen={openConversation}
                      onStartNew={() => setMode("new")}
                      whenEmpty={
                        <DemoBotListItem
                          active={selected === DEMO_BOT_ID}
                          onOpen={() => openConversation(DEMO_BOT_ID)}
                        />
                      }
                    />
                    <MessageHits
                      inbox={inbox}
                      myUserId={user.id}
                      lang={lang}
                      phrase={phrase}
                      onOpen={openMessageHit}
                    />
                    {/* Dymki zminimalizowanych rozmów stoją na dole ekranu telefonu,
                        więc ostatni wiersz listy zostaje nad nimi. */}
                    <div
                      aria-hidden
                      className="sm:hidden"
                      style={{ height: "var(--wd-panel-space, 0px)" }}
                    />
                  </div>
                </>
              )}
            </aside>

            {/* Right pane: active thread (animated swap) or the hero state. */}
            <div className={cn("min-w-0 flex-1", !selected && "hidden md:block")}>
              {selected ? (
                <div
                  key={selected}
                  ref={threadRef}
                  tabIndex={-1}
                  className="chat-pane-in flex h-full min-h-0 flex-col outline-none"
                >
                  {selected === DEMO_BOT_ID ? (
                    <DemoBotChat lang={lang} onBack={backToList} />
                  ) : (
                    <ConversationGate conversationId={selected} onBack={backToList}>
                      <ChatWindow
                        conversationId={selected}
                        autoFocus={false}
                        liftToasts
                        jumpRequest={
                          jumpRequest && jumpRequest.convId === selected
                            ? { id: jumpRequest.id, nonce: jumpRequest.nonce }
                            : null
                        }
                        onBack={backToList}
                        onMinimize={() => {
                          inbox.minimize(selected);
                          backToList();
                          focusMinimizedChat(selected);
                        }}
                        className="min-h-0 flex-1"
                      />
                    </ConversationGate>
                  )}
                </div>
              ) : (
                <InboxHero onNewMessage={() => setMode("new")} onNewCircle={openCircleForm} />
              )}
            </div>
          </>
        )}
      </div>
      <GroupCreateDialog
        open={groupCreateOpen}
        onClose={() => setGroupCreateOpen(false)}
        onCreated={openConversation}
      />
    </div>
  );
}
