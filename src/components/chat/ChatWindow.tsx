// Organizm: okno jednej rozmowy - w panelu trasy /messages i w szufladzie doku.
// Składa historię, tożsamość, ustawienia i działania (hooki w `lib/chat`)
// z częściami, które je pokazują.
//
// Rejestruje pakiet i18n czatu dla wszystkich tych części. Trasa /messages nie
// może importować go sama - wciągnęłaby teksty do gorącego grafu wejściowego.
import "@/lib/i18n-chat";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Images, Minus, Search } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import type { PhotoTarget } from "@/lib/chat/conversationMedia";
import { aggregatePeerReadState } from "@/lib/chat/display";
import { useStarredIds } from "@/lib/chat/stars";
import {
  normalizeQuickEmoji,
  normalizeTheme,
  normalizeWallpaper,
  themeClass,
} from "@/lib/chat/themes";
import { canShowTyping, typingDisplay } from "@/lib/chat/thread";
import { joinedLater, requestPlaces, threadRequests } from "@/lib/chat/threadContext";
import type { ChatLang } from "@/lib/chat/time";
import type { ChatMessage } from "@/lib/chat/types";
import { useComposeTarget } from "@/lib/chat/useComposeTarget";
import { useConversationSettings } from "@/lib/chat/useConversationSettings";
import { useConversations } from "@/lib/chat/useConversations";
import { useMyExpertRequests } from "@/lib/chat/useExpertRequests";
import { useMessageActions } from "@/lib/chat/useMessageActions";
import { canEditMessage, useReactions, type SendMessageInput } from "@/lib/chat/useMessages";
import { useSendFlight } from "@/lib/chat/useSendFlight";
import { stagedFilesFor } from "@/lib/chat/stagedFiles";
import { useStagedFiles } from "@/lib/chat/useStagedFiles";
import { useThreadHistory } from "@/lib/chat/useThreadHistory";
import { useThreadIdentity } from "@/lib/chat/useThreadIdentity";
import type { JumpRequest } from "@/lib/chat/useThreadJump";
import { useTypingRegistry } from "@/lib/chat/useTypingRegistry";
import { useMessageReportsAvailable } from "@/lib/network/useConnections";
import { useNotificationPreferences } from "@/lib/notifications/useNotifications";
import { LANDSCAPE_KEYBOARD, useLowTouchScreen, useNarrowPhone } from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";
import { BlockedComposerNotice } from "./BlockedComposerNotice";
import { ChatComposer } from "./ChatComposer";
import { ChatDropZone } from "./ChatDropZone";
import { ChatGallery } from "./ChatGallery";
import { ChatIconButton } from "./ChatIconButton";
import { ChatMediaPanel } from "./ChatMediaPanel";
import { ChatSurfaceBoundary } from "./ChatSurfaceBoundary";
import { ChatWindowDialogs, type ChatWindowDialog } from "./ChatWindowDialogs";
import { ChatWindowHeader } from "./ChatWindowHeader";
import { ConversationMenu } from "./ConversationMenu";
import { MessageList } from "./MessageList";
import { MessageSearchBar } from "./MessageSearchBar";
import { ThreadRequestCard } from "./ThreadRequestCard";

const NO_REACTIONS: ReadonlyMap<string, never[]> = new Map();

export interface ChatWindowProps {
  conversationId: string;
  /** Powrót do listy rozmów; także po wyjściu z kręgu. */
  onBack?: () => void;
  onMinimize?: () => void;
  autoFocus?: boolean;
  /** Okno na stronie skrzynki: powiadomienia mają stawać nad polem wiadomości. */
  liftToasts?: boolean;
  /** Przewiń do tej wiadomości (wyszukiwarka skrzynki, powiadomienie). */
  jumpRequest?: JumpRequest | null;
  className?: string;
}

/** Szkic odpowiedzi i otwarte okna należą do jednej rozmowy. */
export function ChatWindow(props: ChatWindowProps) {
  const { user } = useAuth();
  if (!user) return null;
  return <Conversation key={props.conversationId} {...props} myUserId={user.id} />;
}

function Conversation({
  conversationId,
  myUserId,
  onBack,
  onMinimize,
  autoFocus = true,
  liftToasts = false,
  jumpRequest = null,
  className,
}: ChatWindowProps & { myUserId: string }) {
  const { t, i18n } = useTranslation();
  const lang: ChatLang = i18n.language === "en" ? "en" : "pl";
  const keyboard = useLowTouchScreen(LANDSCAPE_KEYBOARD);
  const narrow = useNarrowPhone();

  const view = useConversations().data?.find((item) => item.conversation.id === conversationId);
  const history = useThreadHistory(conversationId, view, jumpRequest);
  const { messages, jump } = history;
  const person = useThreadIdentity(conversationId, view, messages);
  const { peerId, isGroup, authorName, mentionNames } = person;
  const settings = useConversationSettings(conversationId, view, peerId);
  const { peerBlocked } = settings;
  const compose = useComposeTarget(conversationId);
  const staged = useStagedFiles({ lang, store: stagedFilesFor(myUserId, conversationId) });
  const { layerRef, plan, flight } = useSendFlight();

  // Prywatność: przy wyłączonych wskaźnikach nie nadajemy własnych, cudze widać.
  const typingEnabled = useNotificationPreferences().data?.typing_indicators_enabled ?? true;
  const { typingUserIds, sendTyping } = useTypingRegistry(conversationId, true, typingEnabled);
  const typing = typingDisplay({
    typingUserIds,
    isGroup,
    peerName: person.name,
    peerAvatarUrl: person.avatarUrl,
    resolveName: authorName,
    resolveAvatarUrl: (id) => person.profiles?.get(id)?.avatar_url ?? null,
  });

  const beforeSend = useCallback(
    (messageId: string, input: SendMessageInput) => {
      plan(messageId, input);
      // Wskaźnik u rozmówcy gaśnie od razu, a nie po upływie jego czasu.
      sendTyping(false);
    },
    [plan, sendTyping],
  );
  const actions = useMessageActions(conversationId, beforeSend);
  const canEdit = useCallback(
    (message: ChatMessage) => !peerBlocked && canEditMessage(message, myUserId),
    [peerBlocked, myUserId],
  );

  const [dialog, setDialog] = useState<ChatWindowDialog | null>(null);
  const askDelete = useCallback(
    (message: ChatMessage) => setDialog({ kind: "delete", message }),
    [],
  );
  const askForward = useCallback(
    (message: ChatMessage) => setDialog({ kind: "forward", message }),
    [],
  );
  const askReport = useCallback(
    (message: ChatMessage) => setDialog({ kind: "reportMessage", message }),
    [],
  );
  const reportsAvailable = useMessageReportsAvailable();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [photo, setPhoto] = useState<PhotoTarget | null>(null);

  const sent = useMyExpertRequests("sent").data;
  const received = useMyExpertRequests("received").data;
  const requests = useMemo(
    () => threadRequests(conversationId, { sent, received }),
    [conversationId, sent, received],
  );
  const inserts = useMemo(() => {
    if (!history.loaded || requests.length === 0) return undefined;
    const places = requestPlaces(requests, messages, history.hasOlder);
    return new Map(
      [...places].map(([place, cards]) => [
        place,
        cards.map(({ row, box }) => <ThreadRequestCard key={row.id} row={row} box={box} />),
      ]),
    );
  }, [requests, messages, history.loaded, history.hasOlder]);

  // W kręgu „przeczytane" znaczy: przez wszystkich.
  const readState = view && aggregatePeerReadState(view);
  const reactions = useReactions(conversationId, true).data ?? NO_REACTIONS;
  const starredIds = useStarredIds(conversationId, true).data;

  const headerActions = (
    // Na telefonie cele są wysokie na 44 px, ale węższe: inaczej z nazwiska zostaje parę liter.
    <div className="flex shrink-0 items-center gap-1 pointer-coarse:gap-0 max-sm:pointer-coarse:[&_button]:min-w-9">
      {!narrow && (
        <>
          <ChatIconButton
            icon={Search}
            label={t("chat.search.inConversation")}
            onClick={() => setSearchOpen((open) => !open)}
            pressed={searchOpen}
          />
          <ChatIconButton
            icon={Images}
            label={t("chat.mediaPanel.title")}
            onClick={() => setMediaOpen((open) => !open)}
            pressed={mediaOpen}
          />
        </>
      )}
      <ConversationMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        isGroup={isGroup}
        pinned={settings.pinned}
        archived={settings.archived}
        muted={settings.muted}
        unread={settings.unread}
        ttlSeconds={settings.ttlSeconds}
        peerId={peerId}
        peerBlocked={peerBlocked}
        onOpenSearch={narrow ? () => setSearchOpen(true) : undefined}
        onOpenMedia={narrow ? () => setMediaOpen(true) : undefined}
        onOpenGroupInfo={() => setDialog({ kind: "group" })}
        onOpenAppearance={() => setDialog({ kind: "appearance" })}
        onOpenBlockDialog={() => setDialog({ kind: "block" })}
        onOpenReportDialog={() => setDialog({ kind: "reportPerson" })}
        onOpenClearDialog={() => setDialog({ kind: "clear" })}
        onTogglePin={settings.togglePin}
        onToggleArchive={settings.toggleArchive}
        onMarkRead={settings.markRead}
        onMute={settings.mute}
        onSetTtl={settings.setTtl}
      />
      {onMinimize && (
        <ChatIconButton icon={Minus} label={t("chat.minimize")} onClick={onMinimize} />
      )}
    </div>
  );

  return (
    <TooltipProvider delayDuration={200}>
      <div
        className={cn(
          "relative flex h-full min-h-0 flex-col",
          themeClass(normalizeTheme(view?.conversation.theme)),
          className,
        )}
        data-active-conversation={conversationId}
      >
        <ChatDropZone
          onFiles={staged.add}
          disabled={peerBlocked || compose.editing !== null}
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Klawiatura w poziomie zostawia ok. 200 px: na pole i wiadomości, bez nagłówka. */}
          {!keyboard && (
            <ChatWindowHeader
              name={person.name}
              avatarUrl={person.avatarUrl}
              slug={person.slug}
              isGroup={isGroup}
              peerOnline={person.peerOnline}
              subtitle={person.subtitle}
              profileMeta={person.profileMeta}
              muted={settings.muted}
              pinned={settings.pinned}
              onBack={onBack}
              onOpenGroupInfo={() => setDialog({ kind: "group" })}
              actions={headerActions}
            />
          )}
          {/* O tym, czy panel plików staje obok wątku, decyduje szerokość okna, nie ekranu. */}
          <div className="@container relative flex min-h-0 flex-1">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {searchOpen && (
                <MessageSearchBar
                  conversationId={conversationId}
                  lang={lang}
                  resolveAuthorName={authorName}
                  mentionNames={mentionNames}
                  onJump={(hit) => jump.startJump(hit.id)}
                  onClose={() => setSearchOpen(false)}
                />
              )}
              <div className="relative flex min-h-0 flex-1 flex-col">
                {/* Awaria jednego dymka zostaje w wątku - lista rozmów i pole żyją dalej. */}
                <ChatSurfaceBoundary>
                  <MessageList
                    conversationId={conversationId}
                    lang={lang}
                    myUserId={myUserId}
                    messages={messages}
                    reactions={reactions}
                    reactorProfiles={person.reactorProfiles}
                    peerName={person.name}
                    peerAvatarUrl={person.avatarUrl}
                    isGroup={isGroup}
                    senderProfiles={isGroup ? person.profiles : undefined}
                    senderNicknames={person.names}
                    mentionNames={mentionNames}
                    typingNames={typing.names}
                    typingAvatarUrl={typing.avatarUrl}
                    peerTyping={canShowTyping({ typingCount: typingUserIds.size, isGroup, peerId })}
                    peerLastReadAt={readState?.lastReadAt ?? null}
                    peerLastDeliveredAt={readState?.lastDeliveredAt ?? null}
                    ttlSeconds={settings.ttlSeconds}
                    wallpaper={normalizeWallpaper(view?.conversation.wallpaper)}
                    starredIds={starredIds}
                    firstUnreadId={history.firstUnreadId}
                    unreadCount={history.unreadCount}
                    jumpToId={jump.jumpTarget}
                    onJumpHandled={jump.onJumpHandled}
                    loading={history.loading}
                    loadError={history.loadError}
                    onReload={history.reload}
                    hasOlder={history.hasOlder}
                    loadingOlder={history.loadingOlder}
                    olderError={history.olderError}
                    onLoadOlder={history.loadOlder}
                    sinceJoining={!!view && joinedLater(view)}
                    inserts={inserts}
                    flight={flight}
                    onReact={actions.react}
                    onReply={peerBlocked ? undefined : compose.reply}
                    onEdit={compose.edit}
                    onDelete={askDelete}
                    onDiscardFailed={actions.discard}
                    onRetryFailed={actions.retry}
                    onToggleStar={actions.star}
                    onForward={askForward}
                    onReport={reportsAvailable ? askReport : undefined}
                    onOpenPhoto={setPhoto}
                    canEdit={canEdit}
                  />
                </ChatSurfaceBoundary>
                {peerBlocked ? (
                  <BlockedComposerNotice
                    onUnblock={settings.toggleBlock}
                    pending={settings.unblocking}
                  />
                ) : (
                  <ChatComposer
                    conversationId={conversationId}
                    lang={lang}
                    replyTo={compose.replyTo}
                    replyToAuthor={compose.replyTo && authorName(compose.replyTo.sender_id)}
                    editing={compose.editing}
                    quickEmoji={normalizeQuickEmoji(view?.conversation.quick_emoji)}
                    mentionables={person.mentionables}
                    mentionNames={mentionNames}
                    staged={staged}
                    onClearReply={compose.clearReply}
                    onSend={actions.send}
                    onSaveEdit={compose.saveEdit}
                    onCancelEdit={compose.cancelEdit}
                    onTyping={sendTyping}
                    busyRef={compose.busyRef}
                    autoFocus={autoFocus}
                    liftToasts={liftToasts}
                  />
                )}
                {/* Tu lecą wysłane wiadomości: nad polem i historią, ale przycięte jak ona,
                  więc wysoki dymek nie zakrywa nagłówka. */}
                <div
                  ref={layerRef}
                  aria-hidden
                  inert
                  className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
                />
              </div>
            </div>
            {mediaOpen && (
              <ChatMediaPanel
                conversationId={conversationId}
                enabled
                onClose={() => setMediaOpen(false)}
                mentionNames={mentionNames}
              />
            )}
          </div>
        </ChatDropZone>
        <ChatGallery messages={messages} target={photo} onTargetChange={setPhoto} />
        <ChatWindowDialogs
          open={dialog}
          onClose={() => setDialog(null)}
          conversationId={conversationId}
          myUserId={myUserId}
          profiles={person.profiles}
          view={view}
          isGroup={isGroup}
          peerName={person.name}
          peerId={peerId}
          peerBlocked={peerBlocked}
          onDelete={actions.remove}
          onClearHistory={settings.clearHistory}
          onToggleBlock={settings.toggleBlock}
          onLeftGroup={onBack}
        />
      </div>
    </TooltipProvider>
  );
}
