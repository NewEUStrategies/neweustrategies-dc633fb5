// Pole wiadomości: rosnący tekst ze szkicem, emotki, pliki (tacka nad polem),
// głosówki i odpowiedzi. Enter wysyła, Shift+Enter łamie linię. W kręgu "@"
// podpowiada członków; przy otwartej liście Enter wybiera osobę, nie wysyła.
import {
  lazy,
  memo,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import { Check, Loader2, Mic, Paperclip, Send, Smile } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/hooks/useAuth";
import { useBottomSpace } from "@/lib/dock/useDockPanelSpace";
import { isCoarsePointer } from "@/lib/react/isCoarsePointer";
import { useFieldAboveKeyboard } from "@/lib/react/useFieldAboveKeyboard";
import { LANDSCAPE_KEYBOARD, LANDSCAPE_PHONE, useLowTouchScreen } from "@/lib/ui/touchScreen";
import "@/lib/i18n-chat";
import { MAX_BATCH_BYTES, MAX_BATCH_FILES, formatBytes } from "@/lib/chat/attachments";
import {
  composerKeyIntent,
  composerPrimaryAction,
  composerSubmitPlan,
  keyIntentPreventsDefault,
  keyIntentStopsPropagation,
  limitIsNear,
  pastedFiles,
  quickEmojiVisible,
  replyBarState,
  shouldEmitTyping,
  textLimit,
} from "@/lib/chat/composerRules";
import { clearDraft, getDraft, onOutsideDraft, setDraft } from "@/lib/chat/drafts";
import { DEFAULT_QUICK_EMOJI } from "@/lib/chat/themes";
import { formatVoiceDuration } from "@/lib/chat/voice";
import type { SendMessageInput } from "@/lib/chat/useMessages";
import type { StagedFiles } from "@/lib/chat/useStagedFiles";
import type { ChatMessage } from "@/lib/chat/types";
import type { ChatLang } from "@/lib/chat/time";
import { useVoiceMessage } from "@/lib/chat/useVoiceMessage";
import type { MentionCandidate } from "@/lib/mentions/memberCandidates";
import { useMentionAutocomplete } from "@/lib/mentions/useMentionAutocomplete";
import { cn } from "@/lib/utils";
import { AttachmentPicker } from "./AttachmentPicker";
import { ChatAttachmentTray } from "./ChatAttachmentTray";
import { ComposerContextBar } from "./ComposerContextBar";
import { VoiceRecordingBar, VoiceReview } from "./molecules/VoiceRecorderUi";
// Lazy: the emoji dataset (~20 KB) loads only when the picker first opens.
const EmojiPicker = lazy(() => import("./EmojiPicker").then((m) => ({ default: m.EmojiPicker })));
// Lista podpowiedzi dochodzi dopiero po wpisaniu "@" w kręgu.
const MentionSuggestionList = lazy(() =>
  import("@/components/mentions/MentionSuggestionList").then((m) => ({
    default: m.MentionSuggestionList,
  })),
);

const NO_MENTIONABLES: readonly MentionCandidate[] = [];
const DOUBLE_TAP_MS = 500;

const TOOL =
  "flex h-8 w-8 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 pointer-coarse:min-h-11 pointer-coarse:min-w-11";

export interface ChatComposerProps {
  conversationId: string;
  lang: ChatLang;
  replyTo: ChatMessage | null;
  replyToAuthor: string | null;
  /** Non-null while editing an own message (5-minute window). */
  editing: ChatMessage | null;
  /** Conversation's one-tap emoji (personalized; sent when the box is empty). */
  quickEmoji?: string;
  /** Osoby z kręgu do wspomnienia przez "@"; w rozmowie dwóch osób brak. */
  mentionables?: readonly MentionCandidate[];
  /** Slug -> nazwa, żeby cytat w pasku odpowiedzi brzmiał jak dymek. */
  mentionNames?: ReadonlyMap<string, string>;
  /** Pliki do wysłania. Stan należy do okna, bo upuszcza się je na całe okno. */
  staged: StagedFiles;
  /** Z argumentem: tylko gdy nadal wybrana jest ta wiadomość. */
  onClearReply: (sent?: ChatMessage) => void;
  onSend: (input: SendMessageInput) => void;
  onSaveEdit: (messageId: string, body: string) => void;
  onCancelEdit: () => void;
  onTyping: () => void;
  /** Czy pole zajmuje nowa wiadomość: tekst, plik albo nagranie. */
  busyRef?: RefObject<boolean>;
  autoFocus?: boolean;
  /** Powiadomienia mają stawać nad tym polem, a nie na nim. */
  liftToasts?: boolean;
}

// Memoized: with stable callbacks from ChatWindow, keystrokes and typing
// broadcasts in the thread above never re-render the composer subtree.
export const ChatComposer = memo(function ChatComposer(props: ChatComposerProps) {
  const {
    conversationId,
    lang,
    replyTo,
    replyToAuthor,
    editing,
    quickEmoji = DEFAULT_QUICK_EMOJI,
    mentionables = NO_MENTIONABLES,
    mentionNames,
    staged,
    onClearReply,
    onSend,
    onSaveEdit,
    onCancelEdit,
    onTyping,
    busyRef,
    autoFocus,
    liftToasts = false,
  } = props;
  const { t } = useTranslation();
  const uid = useAuth().user?.id;
  // Drafts survive thread switches and reloads (localStorage, user-scoped).
  const [text, setTextState] = useState(() => (uid ? getDraft(uid, conversationId) : ""));
  const setText = (value: string | ((prev: string) => string)) => {
    const next = typeof value === "function" ? value(text) : value;
    setTextState(next);
    setWaiting(false);
    // The edit buffer is not a draft - only persist normal composition.
    if (uid && !editing) setDraft(uid, conversationId, next);
  };
  const [emojiOpen, setEmojiOpen] = useState(false);
  // „Wyślij" trafiło na zdjęcia, które jeszcze się przygotowują.
  const [waiting, setWaiting] = useState(false);
  const limitId = useId();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useBottomSpace(rootRef, liftToasts, "--chat-composer-space");
  useFieldAboveKeyboard(textareaRef);
  // Telefon poziomo: pole i narzędzia w jednym rzędzie, bo wysokość należy się
  // wiadomościom.
  const landscape = useLowTouchScreen(LANDSCAPE_PHONE);
  const keyboard = useLowTouchScreen(LANDSCAPE_KEYBOARD);
  const lastTypingRef = useRef(0);
  const pressedAt = useRef(-DOUBLE_TAP_MS);
  /**
   * Przyciski po prawej zajmują jedno miejsce: po „Wyślij" staje tam mikrofon, po
   * zapisie poprawki „Wyślij" ze szkicem, a po stopie wysłanie nagrania. Drugie
   * stuknięcie z tego samego odruchu trafiałoby w następny, więc nic nie robi.
   * `event.detail` nie wystarcza: na telefonie zostaje 1. Czas bierzemy ze zdarzenia,
   * bo wolny telefon obsługuje drugie stuknięcie z opóźnieniem.
   */
  const press = (action: () => void) => (event: MouseEvent) => {
    if (event.timeStamp - pressedAt.current < DOUBLE_TAP_MS) return;
    pressedAt.current = event.timeStamp;
    action();
  };

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  };

  const canMention = mentionables.length > 0;
  const mention = useMentionAutocomplete({
    value: text,
    onChange: (next) => {
      setText(next);
      requestAnimationFrame(resize);
    },
    lang,
    enabled: canMention,
    textareaRef,
    candidates: mentionables,
  });
  const { dismiss: closeMentions } = mention;

  const emitTyping = () => {
    const now = Date.now();
    if (shouldEmitTyping(now, lastTypingRef.current)) {
      lastTypingRef.current = now;
      onTyping();
    }
  };

  // Entering edit mode swaps the buffer for the message body; leaving it
  // restores whatever draft was in progress (never persists the edit buffer).
  useEffect(() => {
    closeMentions();
    if (editing) {
      setTextState(editing.body ?? "");
      requestAnimationFrame(() => {
        resize();
        const el = textareaRef.current;
        if (el) {
          el.focus({ preventScroll: true });
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    } else {
      setTextState(uid ? getDraft(uid, conversationId) : "");
      requestAnimationFrame(resize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  // Dock surfaces can swap the conversation without remounting - reload the
  // target thread's draft (the previous thread's draft is already persisted).
  useEffect(() => {
    closeMentions();
    if (editing) return;
    setTextState(uid ? getDraft(uid, conversationId) : "");
    requestAnimationFrame(resize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, uid]);

  // Initial focus without scrolling the outer page (native autoFocus does).
  useEffect(() => {
    if (!autoFocus) return;
    textareaRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Szkic zmieniony spoza pola (wątek z klubu, podpis pod nieudanym plikiem) ma być
  // widać od razu - inaczej pierwszy wpisany znak zapisałby się na nim i go skasował.
  useEffect(() => {
    if (!uid || editing) return;
    return onOutsideDraft((id) => {
      if (id !== conversationId) return;
      closeMentions();
      setTextState(getDraft(uid, conversationId));
      requestAnimationFrame(resize);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, uid, editing?.id]);

  const focusField = () =>
    requestAnimationFrame(() => {
      resize();
      textareaRef.current?.focus({ preventScroll: true });
    });
  // Na telefonie fokus wysuwa klawiaturę, która zasłoniłaby wybrane zdjęcia.
  const focusFieldWithMouse = () => {
    if (!isCoarsePointer()) focusField();
  };

  useEffect(() => {
    if (replyTo) focusFieldWithMouse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyTo]);

  const addFiles = (files: File[]) => {
    staged.add(files);
    focusFieldWithMouse();
  };

  const attached = !editing && staged.items.length > 0;
  const trayShown = attached || (!editing && staged.notice !== null);
  const plan = composerSubmitPlan({
    text,
    editing,
    files: attached
      ? { preparing: staged.preparing > 0, tooHeavy: staged.totalBytes > MAX_BATCH_BYTES }
      : null,
  });

  const submit = () => {
    if (plan.kind === "none" || plan.kind === "blocked") return;
    if (plan.kind === "wait") {
      staged.dismissNotice();
      setWaiting(true);
      return;
    }
    if (plan.kind === "save-edit" || plan.kind === "cancel-edit") {
      if (plan.kind === "save-edit") onSaveEdit(plan.messageId, plan.body);
      onCancelEdit();
      return;
    }
    const target = { conversationId, replyToId: replyTo?.id ?? null };
    if (plan.kind === "send-files") {
      const onlyPhotos = staged.items.every((item) => item.kind === "image");
      const files = staged.take();
      onSend({ ...target, kind: onlyPhotos ? "image" : "file", body: plan.caption, files });
    } else {
      onSend({ ...target, kind: "text", body: plan.body });
    }
    setText("");
    if (uid) clearDraft(uid, conversationId);
    onClearReply();
    if (plan.kind === "send-files") {
      requestAnimationFrame(resize);
      focusFieldWithMouse();
    } else {
      focusField();
    }
  };

  // Wysłanie dokańcza się samo, gdy zdjęcia są gotowe. Zmiana tekstu (`setText`)
  // albo zdjęcie odrzucone po drodze cofa zgodę: wiadomość byłaby już inna.
  const waited = waiting && plan.kind !== "wait";
  useEffect(() => {
    if (!waited) return;
    setWaiting(false);
    if (plan.kind === "send-files" && !staged.notice) submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waited]);

  // One-tap quick emoji (personalized per conversation, Messenger-style):
  // available whenever the box is empty; sent as a normal text message so it
  // renders enlarged via the emoji-only path.
  const sendQuickEmoji = (emoji: string = quickEmoji) => {
    onSend({
      conversationId,
      kind: "text",
      body: emoji,
      replyToId: replyTo?.id ?? null,
    });
    onClearReply();
    focusField();
  };

  const voice = useVoiceMessage(conversationId, (attachment) => {
    onSend({ conversationId, kind: "audio", attachment, replyToId: replyTo?.id ?? null });
    if (replyTo) onClearReply(replyTo);
  });
  const { recorded } = voice;
  const uploadingVoice = voice.uploading !== null;

  useEffect(() => {
    if (!busyRef) return;
    busyRef.current =
      !editing &&
      (text.trim() !== "" ||
        staged.items.length > 0 ||
        uploadingVoice ||
        voice.recording ||
        !!recorded);
  });

  const surface = { editing: !!editing, text, staged: attached };
  const primaryAction = composerPrimaryAction({
    ...surface,
    recorderSupported: voice.supported,
  });
  const limit = textLimit({ text, editing, attached });
  const nearLimit = limitIsNear(limit);
  const placeholder = attached ? t("chat.caption.placeholder") : t("chat.inputPlaceholder");
  const sendLabel = editing
    ? t("chat.saveEdit")
    : waiting
      ? t("chat.staging.sendWhenReady")
      : t("chat.send");

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    if (!el) {
      setText((v) => v + emoji);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
      const caret = start + emoji.length;
      el.setSelectionRange(caret, caret);
      resize();
    });
  };

  // Dwa rzędy kolumny okna: tacka oddaje miejsce, pole z „Wyślij" nigdy.
  return (
    <>
      {trayShown && (
        <ChatAttachmentTray staged={staged} lang={lang} onEmptied={focusFieldWithMouse} />
      )}
      <div
        ref={rootRef}
        className={cn(
          "shrink-0 bg-card px-2 pb-2 pt-1.5",
          !trayShown && "border-t border-border/60",
          keyboard && "py-1",
        )}
      >
        <ComposerContextBar
          state={replyBarState({ editing: !!editing, replyTo, replyToAuthor })}
          mentionNames={mentionNames}
          onCancelEdit={onCancelEdit}
          onClearReply={() => onClearReply()}
        />

        {voice.uploading !== null && (
          <div className="mb-1.5 rounded-[6px] bg-muted/60 px-2.5 py-1.5">
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t("chat.voice.message")}</span>
              <span className="shrink-0 tabular-nums">{voice.uploading}%</span>
            </div>
            <Progress value={voice.uploading} className="mt-1 h-1" />
          </div>
        )}

        {recorded ? (
          <VoiceReview
            voice={recorded}
            onDelete={voice.discard}
            onSend={press(voice.send)}
            labels={{
              review: t("chat.voice.review"),
              delete: t("chat.voice.delete"),
              send: t("chat.voice.send"),
            }}
          />
        ) : voice.recording ? (
          <VoiceRecordingBar
            elapsed={formatVoiceDuration(voice.elapsed)}
            onCancel={voice.cancel}
            onStop={press(voice.stop)}
            labels={{
              recording: t("chat.voice.recording"),
              cancel: t("chat.voice.cancel"),
              stop: t("chat.voice.stop"),
            }}
          />
        ) : (
          // Card-style composer: pełnej szerokości pole tekstowe, a pod nim pasek
          // narzędzi (emoji + załącznik po lewej, mikrofon/wyślij po prawej).
          <div
            className={cn(
              "flex w-full gap-1.5 rounded-[6px] border border-input bg-card px-2 py-1.5 transition-colors has-[textarea:focus-visible]:border-muted-foreground",
              landscape ? "items-end" : "flex-col",
              keyboard && "py-0",
            )}
          >
            {/* `flex`, bo pole w zwykłym bloku dostaje pod spodem lukę linii. */}
            <div className={cn("relative flex flex-col", landscape && "min-w-0 flex-1")}>
              <textarea
                data-chat-composer-input
                ref={mention.setTextarea}
                value={text}
                rows={1}
                // Safari na iOS ignoruje `off` i pokazuje pasek kart, haseł oraz
                // adresów. `one-time-code` wyłącza ten AutoFill bez zmiany klawiatury.
                autoComplete="one-time-code"
                autoCapitalize="sentences"
                spellCheck
                inputMode="text"
                enterKeyHint="send"
                data-form-type="other"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                {...(canMention ? mention.textareaProps : null)}
                onChange={(e) => {
                  setText(e.target.value);
                  mention.handleValueChange(e.target);
                  resize();
                  emitTyping();
                }}
                onPaste={(e) => {
                  const files = editing ? [] : pastedFiles(e.clipboardData);
                  if (files.length === 0) return;
                  e.preventDefault();
                  addFiles(files);
                }}
                onKeyDown={(e) => {
                  // Enter zatwierdzający konwersję IME (np. japoński) nie wysyła.
                  if (e.keyCode === 229) return;
                  if (canMention) {
                    mention.textareaProps.onKeyDown(e);
                    if (e.defaultPrevented) return;
                    // Klawiatura telefonu potrafi zgłosić Enter w trakcie składania
                    // słowa. Podpowiedzi go wtedy nie biorą, a otwarta lista i tak
                    // nie może wysłać wiadomości.
                    if (mention.open && e.key === "Enter") {
                      e.preventDefault();
                      const picked = mention.suggestions[mention.highlight];
                      if (picked) mention.choose(picked);
                      return;
                    }
                  }
                  // Najpierw odpowiedź, bo wybór plików trudniej odtworzyć.
                  if (e.key === "Escape" && replyTo && !editing) {
                    e.preventDefault();
                    onClearReply();
                    return;
                  }
                  const intent = composerKeyIntent(e, { editing: !!editing, staged: attached });
                  if (keyIntentPreventsDefault(intent)) e.preventDefault();
                  // Anulowanie edycji NIE może dobiec do handlera Escape okna
                  // w doku - inaczej wyjście z edycji zamyka całą rozmowę.
                  if (keyIntentStopsPropagation(intent)) e.stopPropagation();
                  if (intent === "send") submit();
                  else if (intent === "cancel-edit") onCancelEdit();
                  else if (intent === "clear-staged") staged.clear();
                }}
                onBlur={closeMentions}
                placeholder={placeholder}
                aria-label={placeholder}
                aria-invalid={limit.left < 0 || undefined}
                aria-describedby={nearLimit ? limitId : undefined}
                // Jeden wiersz na start zamiast globalnych 5rem: pole rośnie z treścią
                // (`resize`), a miejsce należy się wiadomościom. `!`, bo globalne style pól
                // spoza warstw rysowałyby drugą ramkę; fokus pokazuje ramka karty.
                className={cn(
                  "max-h-[120px] min-h-8 w-full resize-none border-0! bg-transparent! px-1 py-1 leading-relaxed shadow-none! outline-none! placeholder:text-muted-foreground pointer-coarse:min-h-11",
                  keyboard && "max-h-14",
                )}
              />
              {nearLimit && (
                <span
                  id={limitId}
                  // Odlicza bez odczytywania każdego znaku; na głos idzie dopiero przekroczenie.
                  role={limit.left < 0 ? "alert" : undefined}
                  className={cn(
                    "px-1 text-[11px] leading-snug tabular-nums",
                    limit.left < 0 ? "font-medium text-destructive" : "text-muted-foreground",
                  )}
                >
                  {limit.left < 0
                    ? t(`chat.tooLong.${limit.field}`, { max: limit.max, over: -limit.left })
                    : t("chat.tooLong.left", { left: limit.left })}
                </span>
              )}
              {mention.open && (
                <Suspense fallback={null}>
                  <MentionSuggestionList
                    placement="top"
                    label={t("chat.group.mentionListLabel")}
                    listId={mention.listId}
                    suggestions={mention.suggestions}
                    isFetching={mention.isFetching}
                    highlight={mention.highlight}
                    onHighlight={mention.setHighlight}
                    onChoose={mention.choose}
                    onNoRoom={mention.dismiss}
                  />
                </Suspense>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2">
              <div className="flex items-center gap-0.5">
                <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={cn(TOOL, emojiOpen && "bg-muted text-foreground")}
                      aria-label={t("chat.emoji")}
                      title={t("chat.emoji")}
                    >
                      <Smile className="h-4 w-4" aria-hidden />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    align="start"
                    sideOffset={8}
                    className="w-auto overflow-hidden rounded-[6px] border-border/60 bg-popover p-0 shadow-xl"
                  >
                    <Suspense
                      fallback={<div className="h-[264px] w-[288px] animate-pulse bg-muted/40" />}
                    >
                      <EmojiPicker onPick={insertEmoji} />
                    </Suspense>
                  </PopoverContent>
                </Popover>

                {!editing && (
                  <AttachmentPicker
                    onFiles={addFiles}
                    label={t("chat.attach")}
                    title={`${t("chat.attach")} (${MAX_BATCH_FILES}, ${formatBytes(MAX_BATCH_BYTES, lang)})`}
                    className={TOOL}
                  >
                    <Paperclip className="h-4 w-4" aria-hidden />
                  </AttachmentPicker>
                )}

                {/* Szybka emotka znika, gdy jest co wysłać - tak obiecuje okno wyglądu. */}
                {quickEmojiVisible(surface) && (
                  <button
                    type="button"
                    onClick={() => sendQuickEmoji()}
                    disabled={uploadingVoice}
                    className={cn(TOOL, "text-base leading-none")}
                    aria-label={t("chat.quickEmojiSend", { emoji: quickEmoji })}
                    title={t("chat.quickEmojiSend", { emoji: quickEmoji })}
                  >
                    <span aria-hidden>{quickEmoji}</span>
                  </button>
                )}
              </div>

              {primaryAction === "record" ? (
                // Puste pole pokazuje mikrofon; tekst albo plik zamienia go na wysyłkę.
                <button
                  type="button"
                  onClick={press(voice.start)}
                  disabled={uploadingVoice}
                  className={cn(TOOL, "shrink-0 text-[var(--chat-user-to)]")}
                  aria-label={t("chat.voice.record")}
                  title={t("chat.voice.record")}
                >
                  <Mic className="h-4.5 w-4.5" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={press(submit)}
                  disabled={plan.kind === "none" || plan.kind === "blocked"}
                  className="flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-[6px] bg-[var(--chat-user-to)] px-3 text-[12px] font-medium transition-opacity hover:opacity-90 disabled:opacity-35 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  style={{ color: "var(--chat-user-foreground)" }}
                  data-icon-inherit
                  aria-label={sendLabel}
                  title={sendLabel}
                >
                  {editing ? (
                    <Check className="h-4 w-4" aria-hidden />
                  ) : waiting ? (
                    <Loader2
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      aria-hidden
                    />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden />
                  )}
                  <span className={cn("hidden", !landscape && "sm:inline")}>
                    {editing ? t("chat.saveEdit") : t("chat.send")}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
});
