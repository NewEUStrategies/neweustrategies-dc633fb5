// Organism: message composer - auto-growing textarea, emoji picker,
// attachments (images + documents, 30 MB) with upload progress, WhatsApp-style
// voice notes (mic morphs into send as you type), reply bar, throttled typing
// broadcast. Enter sends, Shift+Enter breaks the line. In circles "@" suggests
// members; while that list is open Enter picks a person and never sends.
import {
  lazy,
  memo,
  Suspense,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  Mic,
  Paperclip,
  Pencil,
  Send,
  Smile,
  X,
  Image as ImageIcon,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/hooks/useAuth";
import { useFieldAboveKeyboard } from "@/lib/react/useFieldAboveKeyboard";
import { LANDSCAPE_KEYBOARD, LANDSCAPE_PHONE, useLowTouchScreen } from "@/lib/ui/touchScreen";
import "@/lib/i18n-chat";
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENT_BYTES,
  formatBytes,
  uploadChatAttachment,
  type AttachmentKind,
} from "@/lib/chat/attachments";
// Reguły kompozytora mieszkają w czystym module (`lib/chat/composerRules`) -
// tu zostaje wyłącznie sklejenie ich z DOM-em i warstwą danych.
import {
  MAX_BODY_LENGTH,
  composerKeyIntent,
  composerPrimaryAction,
  composerSubmitPlan,
  keyIntentPreventsDefault,
  keyIntentStopsPropagation,
  quickEmojiVisible,
  replyBarState,
  shouldEmitTyping,
  stageFileDecision,
  uploadErrorKey,
  uploadLooksLikeImage,
} from "@/lib/chat/composerRules";
import { appendDraft, clearDraft, getDraft, onOutsideDraft, setDraft } from "@/lib/chat/drafts";
import { DEFAULT_QUICK_EMOJI } from "@/lib/chat/themes";
import { formatVoiceDuration, useVoiceRecorder, type RecordedVoice } from "@/lib/chat/voice";
import type { SendMessageInput } from "@/lib/chat/useMessages";
import type { ChatMessage } from "@/lib/chat/types";
import type { ChatLang } from "@/lib/chat/time";
import { plainMentionText } from "@/lib/chat/messageMentions";
import type { MentionCandidate } from "@/lib/mentions/memberCandidates";
import { useMentionAutocomplete } from "@/lib/mentions/useMentionAutocomplete";
import { cn } from "@/lib/utils";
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
  /** Z argumentem: tylko gdy nadal wybrana jest ta wiadomość. */
  onClearReply: (sent?: ChatMessage) => void;
  onSend: (input: SendMessageInput) => void;
  onSaveEdit: (messageId: string, body: string) => void;
  onCancelEdit: () => void;
  onTyping: () => void;
  /** Czy pole zajmuje nowa wiadomość: tekst, plik albo nagranie. */
  busyRef?: RefObject<boolean>;
  autoFocus?: boolean;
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
    onClearReply,
    onSend,
    onSaveEdit,
    onCancelEdit,
    onTyping,
    busyRef,
    autoFocus,
  } = props;
  const { t } = useTranslation();
  const { user, tenantId } = useAuth();
  const uid = user?.id;
  // Drafts survive thread switches and reloads (localStorage, user-scoped).
  const [text, setTextState] = useState(() => (uid ? getDraft(uid, conversationId) : ""));
  const setText = (value: string | ((prev: string) => string)) => {
    const next = typeof value === "function" ? value(text) : value;
    setTextState(next);
    // The edit buffer is not a draft - only persist normal composition.
    if (uid && !editing) setDraft(uid, conversationId, next);
  };
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [uploading, setUploading] = useState<{ name: string; percent: number } | null>(null);
  // A picked attachment waits here so the user can add a caption before it is
  // uploaded+sent (WhatsApp flow). previewUrl is an object URL for images.
  const [picked, setPicked] = useState<{
    file: File;
    kind: AttachmentKind;
    previewUrl: string | null;
  } | null>(null);
  // Wgrywany plik schodzi z pola, ale nie z pamięci: po błędzie wraca do ponowienia.
  const staged = uploading ? null : picked;
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  useFieldAboveKeyboard(textareaRef);
  // Telefon poziomo: pole i narzędzia w jednym rzędzie, bo wysokość należy się
  // wiadomościom.
  const landscape = useLowTouchScreen(LANDSCAPE_PHONE);
  const keyboard = useLowTouchScreen(LANDSCAPE_KEYBOARD);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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

  const clearStaged = () => setPicked(null);
  // Adres podglądu zwalnia sprzątanie efektu: po usunięciu, zamianie i odmontowaniu.
  // Aktualizator stanu tego nie gwarantuje - po odmontowaniu React go nie wywoła.
  const stagedPreviewUrl = picked?.previewUrl;
  useEffect(() => {
    if (!stagedPreviewUrl) return;
    return () => URL.revokeObjectURL(stagedPreviewUrl);
  }, [stagedPreviewUrl]);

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

  // Validate + stage a picked file (upload happens on send, with the caption).
  const stageFile = (file: File) => {
    const decision = stageFileDecision(file);
    if (decision.outcome === "reject") {
      toast.error(t(decision.messageKey));
      return;
    }
    setPicked({
      file,
      kind: decision.kind,
      previewUrl: decision.needsPreviewUrl ? URL.createObjectURL(file) : null,
    });
    requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
  };

  // Unified submit: edit save, or staged attachment + caption, or plain text.
  const submit = async () => {
    const plan = composerSubmitPlan({
      text,
      editing,
      hasStaged: !!staged,
      canUpload: !!user && !!tenantId,
    });

    if (plan.kind === "none") return;

    if (plan.kind === "save-edit") {
      onSaveEdit(plan.messageId, plan.body);
      onCancelEdit();
      return;
    }

    if (plan.kind === "cancel-edit") {
      onCancelEdit();
      return;
    }

    if (plan.kind === "send-attachment") {
      // Zawężenie dla typów: `composerSubmitPlan` policzył już, że oba są znane.
      if (!staged || !user || !tenantId) return;
      const { file, kind } = staged;
      const caption = plan.caption; // DB caps captions at 2000
      setText("");
      if (uid) clearDraft(uid, conversationId);
      requestAnimationFrame(resize);
      setUploading({ name: file.name, percent: 0 });
      try {
        const uploaded = await uploadChatAttachment({
          file,
          tenantId,
          conversationId,
          userId: user.id,
          onProgress: (percent) => setUploading({ name: file.name, percent }),
        });
        onSend({
          conversationId,
          kind,
          body: caption,
          attachment: uploaded,
          replyToId: replyTo?.id ?? null,
        });
        clearStaged();
        if (replyTo) onClearReply(replyTo);
      } catch (err) {
        toast.error(t(uploadErrorKey(err)));
        if (caption) appendDraft(user.id, conversationId, text.trim());
      } finally {
        setUploading(null);
      }
      return;
    }

    onSend({
      conversationId,
      kind: "text",
      body: plan.body,
      replyToId: replyTo?.id ?? null,
    });
    setText("");
    if (uid) clearDraft(uid, conversationId);
    onClearReply();
    requestAnimationFrame(() => {
      resize();
      textareaRef.current?.focus({ preventScroll: true });
    });
  };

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
    requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
  };

  // --- Voice notes ---------------------------------------------------------
  const sendVoice = async (voice: RecordedVoice | null) => {
    if (!voice || !user || !tenantId) return;
    if (voice.file.size > MAX_ATTACHMENT_BYTES) {
      toast.error(t("chat.attachmentTooLarge"));
      return;
    }
    setUploading({ name: t("chat.voice.message"), percent: 0 });
    try {
      const uploaded = await uploadChatAttachment({
        file: voice.file,
        tenantId,
        conversationId,
        userId: user.id,
        onProgress: (percent) => setUploading({ name: t("chat.voice.message"), percent }),
      });
      onSend({
        conversationId,
        kind: "audio",
        attachment: { ...uploaded, duration: voice.durationSeconds },
        replyToId: replyTo?.id ?? null,
      });
      if (replyTo) onClearReply(replyTo);
    } catch {
      toast.error(t("chat.uploadFailed"));
      setPendingVoice(voice);
    } finally {
      setUploading(null);
    }
  };

  // Nagranie czeka na decyzję: wyślij albo usuń - nic nie wychodzi automatycznie.
  const [pendingVoice, setPendingVoice] = useState<RecordedVoice | null>(null);
  const recorder = useVoiceRecorder({
    onLimitReached: (voice) => setPendingVoice(voice),
    onError: (kind) =>
      toast.error(kind === "denied" ? t("chat.voice.micDenied") : t("chat.voice.unsupported")),
  });
  const recording = recorder.state !== "idle";
  useEffect(() => {
    if (!busyRef) return;
    busyRef.current =
      !editing && (text.trim() !== "" || !!picked || !!uploading || recording || !!pendingVoice);
  });

  // Stany wyliczone przez czyste reguły - JSX niżej wyłącznie je maluje.
  const replyBar = replyBarState({ editing: !!editing, replyTo, replyToAuthor });
  const surface = { editing: !!editing, text, staged: !!staged };
  const primaryAction = composerPrimaryAction({
    ...surface,
    recorderSupported: recorder.supported,
  });
  const replyPreviewText =
    replyBar.kind === "reply"
      ? replyBar.preview.kind === "deleted"
        ? t("chat.deletedMessage")
        : replyBar.preview.kind === "body"
          ? plainMentionText(replyBar.preview.body, mentionNames)
          : replyBar.preview.kind === "photo"
            ? t("chat.photo")
            : t("chat.file")
      : "";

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

  return (
    <div className={cn("border-t border-border/60 bg-card px-2 pb-2 pt-1.5", keyboard && "py-1")}>
      {replyBar.kind === "editing" && (
        <div className="mb-1.5 flex items-center justify-between gap-2 rounded-[6px] bg-muted/60 px-2.5 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px]">
            <Pencil className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
            <span className="font-medium">{t("chat.editingMessage")}</span>
          </div>
          <button
            type="button"
            onClick={onCancelEdit}
            className="flex shrink-0 items-center justify-center rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            aria-label={t("chat.cancelEdit")}
            title={t("chat.cancelEdit")}
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      )}

      {replyBar.kind === "reply" && (
        <div className="mb-1.5 flex items-start justify-between gap-2 rounded-[6px] bg-muted/60 px-2.5 py-1.5">
          <div className="min-w-0 text-[11px]">
            <span className="block font-medium text-foreground">
              {t("chat.replyingTo")}
              {replyBar.author ? ` - ${replyBar.author}` : ""}
            </span>
            <span className="block truncate text-muted-foreground">{replyPreviewText}</span>
          </div>
          <button
            type="button"
            onClick={() => onClearReply()}
            className="flex shrink-0 items-center justify-center rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            aria-label={t("chat.close")}
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      )}

      {uploading && (
        <div className="mb-1.5 rounded-[6px] bg-muted/60 px-2.5 py-1.5">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            {uploadLooksLikeImage(uploading.name) ? (
              <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
            ) : (
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
            )}
            <span className="min-w-0 flex-1 truncate">{uploading.name}</span>
            <span className="shrink-0 tabular-nums">{uploading.percent}%</span>
          </div>
          <Progress value={uploading.percent} className="mt-1 h-1" />
        </div>
      )}

      {staged && (
        <div className="mb-1.5 flex items-center gap-2.5 rounded-[6px] bg-muted/60 px-2.5 py-2">
          {staged.previewUrl ? (
            <img
              src={staged.previewUrl}
              alt={staged.file.name}
              className="h-11 w-11 shrink-0 rounded-[6px] object-cover"
            />
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] bg-background text-muted-foreground">
              <FileText className="h-5 w-5" aria-hidden />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium">{staged.file.name}</p>
            <p className="text-[10px] text-muted-foreground">
              {t("chat.caption.hint")} · {formatBytes(staged.file.size, lang)}
            </p>
          </div>
          <button
            type="button"
            onClick={clearStaged}
            className="flex shrink-0 items-center justify-center rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-destructive pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            aria-label={t("chat.caption.remove")}
            title={t("chat.caption.remove")}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      {pendingVoice ? (
        <VoiceReview
          voice={pendingVoice}
          onDelete={() => setPendingVoice(null)}
          onSend={press(() => {
            const v = pendingVoice;
            setPendingVoice(null);
            void sendVoice(v);
          })}
          labels={{
            review: t("chat.voice.review"),
            delete: t("chat.voice.delete"),
            send: t("chat.voice.send"),
          }}
        />
      ) : recording ? (
        <VoiceRecordingBar
          elapsed={formatVoiceDuration(recorder.elapsed)}
          onCancel={() => recorder.cancel()}
          onStop={press(() => void recorder.finish().then((v) => setPendingVoice(v)))}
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
            "flex w-full gap-1.5 rounded-[6px] border border-input bg-card px-2 py-1.5 transition-colors",
            landscape ? "items-end" : "flex-col",
            keyboard && "py-0",
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ATTACHMENT_ACCEPT}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) stageFile(file);
              e.target.value = "";
            }}
          />

          {/* `flex`, bo pole w zwykłym bloku dostaje pod spodem lukę linii. */}
          <div className={cn("relative flex", landscape && "min-w-0 flex-1")}>
            <textarea
              data-chat-composer-input
              ref={mention.setTextarea}
              value={text}
              rows={1}
              maxLength={MAX_BODY_LENGTH}
              // Safari na iOS ignoruje `off` i pokazuje pasek kart, haseł oraz
              // adresów. `one-time-code` wyłącza ten AutoFill bez zmiany klawiatury.
              autoComplete="one-time-code"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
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
                const intent = composerKeyIntent(e, { editing: !!editing, staged: !!staged });
                if (keyIntentPreventsDefault(intent)) e.preventDefault();
                // Anulowanie edycji NIE może dobiec do handlera Escape okna
                // w doku - inaczej wyjście z edycji zamyka całą rozmowę.
                if (keyIntentStopsPropagation(intent)) e.stopPropagation();
                if (intent === "send") void submit();
                else if (intent === "cancel-edit") onCancelEdit();
                else if (intent === "clear-staged") clearStaged();
              }}
              onBlur={closeMentions}
              placeholder={staged ? t("chat.caption.placeholder") : t("chat.inputPlaceholder")}
              aria-label={staged ? t("chat.caption.placeholder") : t("chat.inputPlaceholder")}
              // Globalne 5rem dla pól wielowierszowych zabierałoby na telefonie miejsce
              // wiadomościom; pole i tak rośnie z treścią (`resize`).
              className={cn(
                "max-h-[120px] w-full resize-none border-none bg-transparent px-1 py-1 leading-relaxed shadow-none outline-none ring-0 placeholder:text-muted-foreground focus:outline-none focus-visible:outline-none focus-visible:ring-0 pointer-coarse:min-h-11",
                keyboard && "max-h-14",
              )}
            />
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
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11",
                      emojiOpen && "bg-muted text-foreground",
                    )}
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
                    <EmojiPicker
                      onPick={(emoji) => {
                        insertEmoji(emoji);
                      }}
                    />
                  </Suspense>
                </PopoverContent>
              </Popover>

              {!editing && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!!uploading || !!staged}
                  className="flex h-8 w-8 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  aria-label={t("chat.attach")}
                  title={`${t("chat.attach")} (max ${formatBytes(30 * 1024 * 1024, lang)})`}
                >
                  <Paperclip className="h-4 w-4" aria-hidden />
                </button>
              )}

              {/*
                Szybka emotka jednym dotknięciem. Warunek widoczności jest DOKŁADNIE
                tym, co obiecuje dialog wyglądu ("gdy pole tekstu jest puste"):
                pusty tekst, brak załącznika, nie tryb edycji.

                Ten przycisk był jedynym brakującym ogniwem gotowej funkcji -
                użytkownik mógł wybrać emotkę w `ChatAppearanceDialog`, wartość
                zapisywała się w kolumnie `quick_emoji`, `ChatWindow` podawał ją
                w propsie, a `sendQuickEmoji` czekało bez wywołania. Nie widziała
                tego żadna bramka: kod się kompilował, testy przechodziły, a w UI
                po prostu nie było czym wysłać.
              */}
              {quickEmojiVisible(surface) && (
                <button
                  type="button"
                  onClick={() => sendQuickEmoji()}
                  disabled={!!uploading}
                  className="flex h-8 w-8 items-center justify-center rounded-[6px] text-base leading-none transition-colors hover:bg-muted disabled:opacity-40 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                  aria-label={t("chat.quickEmojiSend", { emoji: quickEmoji })}
                  title={t("chat.quickEmojiSend", { emoji: quickEmoji })}
                >
                  <span aria-hidden>{quickEmoji}</span>
                </button>
              )}
            </div>

            {primaryAction === "record" ? (
              // WhatsApp morph: empty input shows the mic, typing/staging swaps
              // it for send.
              <button
                type="button"
                onClick={press(() => void recorder.start())}
                disabled={!!uploading}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-[var(--chat-user-to)] transition-colors hover:bg-muted disabled:opacity-35 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                aria-label={t("chat.voice.record")}
                title={t("chat.voice.record")}
              >
                <Mic className="h-4.5 w-4.5" aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                onClick={press(() => void submit())}
                disabled={!text.trim() && !staged}
                className="flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-[6px] bg-[var(--chat-user-to)] px-3 text-[12px] font-medium transition-opacity hover:opacity-90 disabled:opacity-35 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                style={{ color: "var(--chat-user-foreground)" }}
                data-icon-inherit
                aria-label={editing ? t("chat.saveEdit") : t("chat.send")}
                title={editing ? t("chat.saveEdit") : t("chat.send")}
              >
                {editing ? (
                  <Check className="h-4 w-4" aria-hidden />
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
  );
});
