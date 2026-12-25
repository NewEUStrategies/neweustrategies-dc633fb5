// Organizm: przewijana historia rozmowy - dni, grupy dymków, separator
// nieprzeczytanych, starsze strony, „pisze..." i stan ostatniej wiadomości.
// Sama prezentacja: dane przychodzą z propsów, a przewijanie i ruch wierszy
// prowadzi `useThreadScroll`.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
} from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import type { ReactorProfile } from "@/lib/chat/thread";
import { threadRows } from "@/lib/chat/threadRows";
import { wallpaperClass, type ChatWallpaperId } from "@/lib/chat/themes";
import { dayLabel, type ChatLang } from "@/lib/chat/time";
import type { ChatMessage, PeerProfile, ReactionRow } from "@/lib/chat/types";
import type { ThreadFlight } from "@/lib/chat/useSendFlight";
import { useThreadScroll } from "@/lib/chat/useThreadScroll";
import { useTypingRow } from "@/lib/chat/useTypingRow";
import { isCoarsePointer } from "@/lib/react/isCoarsePointer";
import { LANDSCAPE_KEYBOARD, useLowTouchScreen } from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";
import { ChatAvatar } from "./ChatAvatar";
import { ThreadSkeleton } from "./ConversationGate";
import { MessageBubble, type MessageBubbleProps } from "./MessageBubble";
import type { MessageActionHandlers } from "./messageActions";
import { MessageTouchActions, type TouchActionsMode } from "./MessageTouchActions";
import { ThreadStatus } from "./ThreadStatus";
import { ThreadTop } from "./ThreadTop";
import { TypingIndicator } from "./TypingIndicator";

// Stałe referencje, żeby zmemoizowane dymki bez reakcji nie dostawały nowych propsów.
const NO_REACTIONS: ReactionRow[] = [];
const NO_STARS: ReadonlySet<string> = new Set<string>();
const NO_NAMES: string[] = [];

// Stuknięcie w kontrolkę wewnątrz dymka (link, zdjęcie, głosówka) należy do niej.
const OWN_TAP = "a,button,audio,video,input,textarea,[role=button],[id^=chat-actions-]";

const isActionable = (message: ChatMessage): boolean =>
  !message.deleted_at && !message.pending && !message.failed;

export interface MessageListProps extends MessageActionHandlers {
  /** Rozmowa z historią; podgląd i bot jej nie mają. */
  conversationId?: string;
  lang: ChatLang;
  myUserId: string;
  /** Od najstarszej do najnowszej. */
  messages: ChatMessage[];
  reactions: ReadonlyMap<string, ReactionRow[]>;
  /** Nazwy i zdjęcia reagujących (własne i rozmówców). */
  reactorProfiles?: ReadonlyMap<string, ReactorProfile>;
  peerName: string;
  peerAvatarUrl: string | null;
  /** Krąg: nad cudzymi dymkami stoi nazwa nadawcy. */
  isGroup?: boolean;
  senderProfiles?: ReadonlyMap<string, PeerProfile>;
  /** Pseudonimy z tej rozmowy (id -> pseudonim) wygrywają z nazwą z profilu. */
  senderNicknames?: ReadonlyMap<string, string>;
  /** Krąg: slug -> nazwa członka. Referencja musi być stabilna (memo dymków). */
  mentionNames?: ReadonlyMap<string, string>;
  /** Wszyscy, którzy teraz piszą (w kręgu bywa kilka osób naraz). */
  typingNames?: string[];
  typingAvatarUrl?: string | null;
  peerTyping: boolean;
  peerLastReadAt: string | null;
  peerLastDeliveredAt?: string | null;
  /** Okno znikania wiadomości tej rozmowy (null = wyłączone). */
  ttlSeconds?: number | null;
  wallpaper?: ChatWallpaperId;
  starredIds?: ReadonlySet<string>;
  /** Najstarsza nieprzeczytana w chwili otwarcia: przed nią stoi separator. */
  firstUnreadId?: string | null;
  unreadCount?: number;
  /**
   * Cel skoku z wyszukiwarki: gdy pojawi się w wczytanym oknie, lista przewija do
   * niego i melduje to przez `onJumpHandled`. Starsze strony dociąga właściciel.
   */
  jumpToId?: string | null;
  onJumpHandled?: () => void;
  /** Pierwsze wczytanie historii. */
  loading?: boolean;
  /** Historia się nie wczytała - to nie to samo, co pusta rozmowa. */
  loadError?: boolean;
  onReload?: () => void;
  hasOlder: boolean;
  loadingOlder: boolean;
  olderError?: boolean;
  onLoadOlder: () => void;
  sinceJoining?: boolean;
  /** Karty wplecione w historię: przed wiadomością o tym id albo na końcu (`null`). */
  inserts?: ReadonlyMap<string | null, readonly ReactElement[]>;
  flight?: ThreadFlight;
  onReact: (message: ChatMessage, emoji: string, current: string | null) => void;
  onDiscardFailed: (message: ChatMessage) => void;
  onRetryFailed?: (message: ChatMessage) => void;
  onOpenPhoto?: MessageBubbleProps["onOpenPhoto"];
  canEdit: (message: ChatMessage) => boolean;
  className?: string;
}

export function MessageList(props: MessageListProps) {
  const { conversationId, lang, myUserId, messages, reactions, reactorProfiles } = props;
  const { peerName, peerAvatarUrl } = props;
  const { isGroup = false, senderProfiles, senderNicknames, mentionNames } = props;
  const { typingNames = NO_NAMES, typingAvatarUrl, peerTyping } = props;
  const { peerLastReadAt, peerLastDeliveredAt, ttlSeconds, wallpaper = "dots" } = props;
  const { starredIds = NO_STARS, firstUnreadId, unreadCount = 0, jumpToId, onJumpHandled } = props;
  const { loading = false, loadError = false, onReload } = props;
  const { hasOlder, loadingOlder, olderError = false, onLoadOlder } = props;
  const { sinceJoining = false, inserts, flight, canEdit, className } = props;
  const { onReact, onReply, onEdit, onDelete, onDiscardFailed, onRetryFailed } = props;
  const { onToggleStar, onForward, onReport, onOpenPhoto } = props;
  const { t } = useTranslation();
  const keyboard = useLowTouchScreen(LANDSCAPE_KEYBOARD);
  const reducedMotion = usePrefersReducedMotion();
  const touchRowRef = useRef<HTMLDivElement | null>(null);

  const dayWords = { today: t("chat.today"), yesterday: t("chat.yesterday") };
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const rows = useMemo(() => threadRows(messages), [messages]);
  const senderName = (senderId: string): string =>
    senderNicknames?.get(senderId) ?? senderProfiles?.get(senderId)?.display_name ?? "...";

  const typingPeople = useTypingRow(
    peerTyping,
    {
      names: typingNames.length > 0 ? typingNames : [peerName],
      avatarUrl: typingAvatarUrl !== undefined ? typingAvatarUrl : peerAvatarUrl,
    },
    messages.filter((message) => message.sender_id !== myUserId).at(-1)?.id,
  );
  const {
    scrollRef,
    contentRef,
    threadRef,
    onScroll,
    pillShown,
    syncPill,
    newCount,
    scrollToBottom,
    jumpToMessage,
    releasePin,
  } = useThreadScroll({
    messages,
    myUserId,
    ready: !loading && !loadError,
    typing: typingPeople !== null,
    startAtUnread: !!firstUnreadId && unreadCount > 0,
    reducedMotion,
    flight,
    touchRowRef,
  });

  // Skok rusza, gdy wiersz jest już w oknie - po efektach układu, więc utrzymanie
  // pozycji przy dołożeniu starszej strony nie walczy z przewijaniem do celu.
  useEffect(() => {
    if (!jumpToId || !byId.has(jumpToId)) return;
    jumpToMessage(jumpToId);
    onJumpHandled?.();
  }, [jumpToId, byId, jumpToMessage, onJumpHandled]);

  // Dotyk: rząd działań pod jednym dymkiem naraz. Stan żyje tutaj, a stuknięcia
  // zbiera jeden handler na kontenerze, więc otwarcie nie renderuje dymków.
  const [touchActions, setTouchActions] = useState<{ id: string; mode: TouchActionsMode } | null>(
    null,
  );
  const touchRowOpen = touchActions !== null;

  const closeTouchActions = useCallback(() => {
    const row = touchRowRef.current;
    // Fokus z chowanego rzędu wraca na przełącznik; inaczej czytnik ekranu
    // zaczyna od góry strony.
    if (row?.contains(document.activeElement)) {
      scrollRef.current
        ?.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(row.id)}"]`)
        ?.focus({ preventScroll: true });
    }
    setTouchActions(null);
  }, [scrollRef]);
  const toggleTouchActions = useCallback(
    (id: string) => setTouchActions((open) => (open?.id === id ? null : { id, mode: "actions" })),
    [],
  );
  const requestReactions = useCallback(
    (message: ChatMessage) => setTouchActions({ id: message.id, mode: "react" }),
    [],
  );

  const handleTap = (event: MouseEvent<HTMLDivElement>) => {
    if (!isCoarsePointer()) return;
    const { target } = event;
    // Kliknięcia z portali (podgląd zdjęcia, menu) bąbelkują przez drzewo Reacta.
    if (!(target instanceof Element) || !event.currentTarget.contains(target)) return;
    if (target.closest(OWN_TAP)) return;
    if (window.getSelection()?.isCollapsed === false) return;
    const row = target.closest("[data-chat-bubble]")?.closest<HTMLElement>("[data-message-id]");
    const message = byId.get(row?.dataset.messageId ?? "");
    if (message && isActionable(message)) toggleTouchActions(message.id);
    else setTouchActions(null);
  };

  useEffect(() => {
    if (touchActions && !byId.has(touchActions.id)) setTouchActions(null);
  }, [touchActions, byId]);

  // Pole wpisywania leży poza listą. Fokus w nim kończy wybór działania;
  // `pointerdown` na zewnątrz nie nadaje się do tego, bo zwinięcie rzędu
  // przesunęłoby listę przed kliknięciem i trafiło w inny dymek.
  useEffect(() => {
    if (!touchRowOpen) return;
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches("[data-chat-composer-input]")) {
        setTouchActions(null);
      }
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [touchRowOpen]);

  // Rząd pod ostatnim widocznym dymkiem wychodziłby poza kadr. Trzymanie dna na
  // chwilę odpuszcza, żeby stuknięty dymek został pod palcem.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const row = touchRowRef.current;
    if (touchActions && el && row) {
      releasePin(120);
      const hidden = row.getBoundingClientRect().bottom + 8 - el.getBoundingClientRect().bottom;
      if (hidden > 0) el.scrollTop += hidden;
    }
    syncPill();
  }, [touchActions, scrollRef, releasePin, syncPill]);

  // Starsza strona dociąga się sama, gdy góra listy wchodzi w kadr. Po błędzie
  // przestaje: widoczna góra ponawiałaby zapytanie bez końca.
  const topRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = scrollRef.current;
    const top = topRef.current;
    if (!root || !top || !hasOlder || loadingOlder || olderError) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadOlder();
      },
      { root, rootMargin: "120px 0px 0px 0px", threshold: 0 },
    );
    observer.observe(top);
    return () => observer.disconnect();
  }, [scrollRef, hasOlder, loadingOlder, olderError, onLoadOlder]);

  const empty = messages.length === 0;
  return (
    // Plakietki reakcji mają dymki Radix, a te wymagają providera nad sobą. Lista
    // stawia własny, więc działa także poza oknem rozmowy (podgląd, bot).
    <TooltipProvider delayDuration={200}>
      <div className={cn("relative flex min-h-0 flex-[1_1_3.5rem] flex-col", className)}>
        <div
          ref={scrollRef}
          // Router przywraca przewinięcie po miejscu w dokumencie, więc bez własnego
          // znacznika kolejna rozmowa dostawała pozycję poprzedniej.
          data-scroll-restoration-id={conversationId && `chat-${conversationId}`}
          onScroll={onScroll}
          onClick={handleTap}
          className={cn(
            "h-full flex-1 overflow-y-auto overscroll-contain",
            wallpaperClass(wallpaper),
          )}
          style={{ WebkitTapHighlightColor: "transparent" }}
          role="log"
          aria-live="polite"
          aria-label={t("chat.messages")}
        >
          {/* `clip`: przesuwane wiersze nie wydłużają na chwilę obszaru przewijania. */}
          <div ref={contentRef} className="flex min-h-full flex-col overflow-clip px-3 pb-1 pt-2">
            <div ref={topRef} aria-hidden />
            <ThreadTop
              ttlSeconds={ttlSeconds}
              hasOlder={hasOlder}
              loadingOlder={loadingOlder}
              olderError={olderError}
              onLoadOlder={onLoadOlder}
              sinceJoining={sinceJoining && !loading && !loadError}
            />

            {empty && loading && <ThreadSkeleton />}
            {empty && loadError && (
              <div
                role="alert"
                className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center text-sm text-muted-foreground"
              >
                {t("chat.thread.loadError")}
                {onReload && (
                  <Button type="button" size="sm" variant="outline" onClick={onReload}>
                    {t("chat.thread.retry")}
                  </Button>
                )}
              </div>
            )}
            {empty && !loading && !loadError && !inserts?.size && (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
                <ChatAvatar name={peerName} avatarUrl={peerAvatarUrl} size="lg" />
                <p className="max-w-[220px] text-[13px] text-muted-foreground">
                  {t(isGroup ? "chat.group.emptyConversation" : "chat.conversationEmpty")}
                </p>
              </div>
            )}

            <div ref={threadRef} className="relative mt-auto flex flex-col gap-0.5">
              {rows
                .flatMap(({ message, newDay, groupStart, groupEnd }, index) => {
                  const replied = message.reply_to_id ? byId.get(message.reply_to_id) : undefined;
                  const mine = message.sender_id === myUserId;
                  const rowReactions = reactions.get(message.id) ?? NO_REACTIONS;
                  const editable = canEdit(message);
                  const starred = starredIds.has(message.id);
                  const actionable = isActionable(message);
                  const touchMode = touchActions?.id === message.id ? touchActions.mode : null;
                  const touchRowId = `chat-actions-${message.id}`;
                  const handlers = { onReply, onEdit, onDelete, onToggleStar, onForward, onReport };
                  const bubble = (
                    <MessageBubble
                      message={message}
                      mine={mine}
                      lang={lang}
                      groupStart={groupStart}
                      groupEnd={groupEnd}
                      reactions={rowReactions}
                      reactorProfiles={reactorProfiles}
                      myUserId={myUserId}
                      repliedMessage={replied}
                      repliedAuthorName={
                        replied
                          ? replied.sender_id === myUserId
                            ? t("chat.you")
                            : isGroup
                              ? senderName(replied.sender_id)
                              : peerName
                          : undefined
                      }
                      editable={editable}
                      peerLastReadAt={peerLastReadAt}
                      peerLastDeliveredAt={peerLastDeliveredAt}
                      starred={starred}
                      onReact={onReact}
                      onDiscardFailed={onDiscardFailed}
                      onRetryFailed={onRetryFailed}
                      mentionNames={mentionNames}
                      onRequestReactions={requestReactions}
                      onJumpToReply={jumpToMessage}
                      onOpenPhoto={onOpenPhoto}
                      {...handlers}
                    />
                  );
                  return [
                    ...(inserts?.get(message.id) ?? []),
                    <div
                      key={message.id}
                      data-message-id={message.id}
                      className={cn("rounded-[6px]", groupStart && index > 0 && "mt-2")}
                    >
                      {newDay && (
                        <div className="flex justify-center py-2.5">
                          <span className="rounded-[6px] bg-[var(--chat-peer-surface)]/80 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {dayLabel(message.created_at, lang, dayWords)}
                          </span>
                        </div>
                      )}
                      {firstUnreadId === message.id && unreadCount > 0 && (
                        <div
                          data-unread-divider
                          className="flex items-center gap-2 py-2 text-[11px] font-semibold text-brand-ink dark:text-brand"
                        >
                          <span aria-hidden className="h-px flex-1 bg-brand/40" />
                          {t("chat.unreadDivider", { count: unreadCount })}
                          <span aria-hidden className="h-px flex-1 bg-brand/40" />
                        </div>
                      )}
                      {isGroup && !mine && groupStart && (
                        <div className="mb-0.5 truncate pl-9 text-[11px] font-semibold text-muted-foreground">
                          {senderName(message.sender_id)}
                        </div>
                      )}
                      {mine ? (
                        bubble
                      ) : (
                        // Awatar stoi przy ostatnim dymku grupy; przy pozostałych zostaje
                        // rozpórka, żeby cała grupa miała jedną krawędź.
                        <div className="flex items-end gap-1.5">
                          {groupEnd ? (
                            <ChatAvatar
                              name={isGroup ? senderName(message.sender_id) : peerName}
                              avatarUrl={
                                isGroup
                                  ? senderProfiles?.get(message.sender_id)?.avatar_url
                                  : peerAvatarUrl
                              }
                              size="xs"
                              className="mb-0.5"
                            />
                          ) : (
                            <span className="w-5 shrink-0" aria-hidden />
                          )}
                          <div className="min-w-0 flex-1">{bubble}</div>
                        </div>
                      )}
                      {actionable && (
                        // Klawiatura i czytnik ekranu na urządzeniu dotykowym:
                        // jeden przełącznik zamiast bocznego rzędu przycisków.
                        <div
                          className={cn(
                            "relative hidden pointer-coarse:block",
                            mine && "text-right",
                          )}
                          aria-live="off"
                        >
                          <button
                            type="button"
                            onClick={() => toggleTouchActions(message.id)}
                            aria-expanded={touchMode !== null}
                            aria-controls={touchMode ? touchRowId : undefined}
                            className="sr-only rounded-[6px] text-[11px] text-muted-foreground focus-visible:not-sr-only"
                          >
                            {t("chat.messageActions")}
                          </button>
                        </div>
                      )}
                      {actionable && touchMode && (
                        <MessageTouchActions
                          ref={touchRowRef}
                          id={touchRowId}
                          message={message}
                          mine={mine}
                          editable={editable}
                          starred={starred}
                          mentionNames={mentionNames}
                          myReaction={
                            rowReactions.find((r) => r.user_id === myUserId)?.emoji ?? null
                          }
                          mode={touchMode}
                          onModeChange={(mode) => setTouchActions({ id: message.id, mode })}
                          onClose={closeTouchActions}
                          onReact={onReact}
                          {...handlers}
                        />
                      )}
                    </div>,
                  ];
                })
                .concat(inserts?.get(null) ?? [])}
              {typingPeople && <TypingIndicator people={typingPeople} isGroup={isGroup} />}
              {/* Przy klawiaturze w poziomie stan wysyłki mówi już sam dymek. */}
              <ThreadStatus
                last={messages.at(-1)}
                myUserId={myUserId}
                peerLastReadAt={peerLastReadAt}
                className={keyboard ? "hidden" : undefined}
              />
            </div>
          </div>
        </div>

        {pillShown && (
          <button
            type="button"
            onClick={scrollToBottom}
            className={cn(
              "absolute bottom-3 right-3 z-[1] flex h-9 w-9 items-center justify-center rounded-[6px]",
              "pointer-coarse:min-h-11 pointer-coarse:min-w-11",
              "bg-[var(--chat-peer-surface)] text-muted-foreground shadow-md ring-1 ring-border/60",
              "transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
              "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-90 motion-safe:duration-150",
            )}
            aria-label={t("chat.scrollToBottom")}
            title={t("chat.scrollToBottom")}
          >
            <ChevronDown className="h-4 w-4" aria-hidden />
            {newCount > 0 && (
              <span
                role="img"
                className="absolute -right-1.5 -top-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[6px] bg-brand px-1 text-[10px] font-semibold leading-none text-brand-foreground"
                aria-label={t("chat.unread", { count: newCount })}
              >
                {newCount > 99 ? "99+" : newCount}
              </span>
            )}
          </button>
        )}
      </div>
    </TooltipProvider>
  );
}
