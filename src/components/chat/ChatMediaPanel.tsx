// Panel plików rozmowy: zdjęcia, dokumenty i wiadomości oznaczone gwiazdką. Obok
// wątku staje dopiero w szerokim oknie; w wąskim (szuflada 380 px, telefon)
// nakrywa wątek, zamiast ścisnąć oba do nieczytelnych pasków.
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FileText, ImageIcon, Mic, Star, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import "@/lib/i18n-chat";
import { conversationMedia, type PhotoTarget } from "@/lib/chat/conversationMedia";
import { messageAttachments } from "@/lib/chat/messageAttachments";
import { useStarredMessages, type StarredEntry } from "@/lib/chat/stars";
import { clockTime, dayLabel, type ChatLang } from "@/lib/chat/time";
import { useConversationFiles, type ConversationFiles } from "@/lib/chat/useConversationFiles";
import { cn } from "@/lib/utils";
import { ChatGallery } from "./ChatGallery";
import { ChatMessageText } from "./ChatMessageText";
import { MediaDocumentList, MediaPhotoGrid } from "./MediaLists";

interface Props {
  readonly conversationId: string;
  readonly enabled: boolean;
  readonly onClose: () => void;
  readonly className?: string;
  /** Krąg: slug -> nazwa członka (oznaczone gwiazdką). */
  readonly mentionNames?: ReadonlyMap<string, string>;
}

const TAB = "gap-1 px-2 text-[11px] pointer-coarse:min-h-11 data-[state=active]:text-foreground";
const PANE = "mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-2";

export const ChatMediaPanel = memo(function ChatMediaPanel({
  conversationId,
  enabled,
  onClose,
  className,
  mentionNames,
}: Props) {
  const { t, i18n } = useTranslation();
  const lang: ChatLang = i18n.language === "en" ? "en" : "pl";
  const [tab, setTab] = useState("photos");
  const [photo, setPhoto] = useState<PhotoTarget | null>(null);
  const files = useConversationFiles(conversationId, enabled);
  const starredQ = useStarredMessages(conversationId, enabled && tab === "starred");
  const { photos, documents } = useMemo(
    () => conversationMedia(files.messages, Date.now()),
    [files.messages],
  );
  const panelRef = useFocusWhileOpen();
  // „24+": starsze strony jeszcze nie przyszły.
  const total = (count: number) => (
    <span className="font-normal tabular-nums">
      ({count}
      {files.hasMore && "+"})
    </span>
  );

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Inaczej ten sam Escape zamknąłby całe okno rozmowy w doku.
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
      className={cn(
        "absolute inset-y-0 right-0 z-30 flex w-full min-w-0 flex-col border-l border-border/60 bg-background outline-none @min-[42rem]:static @min-[42rem]:w-[280px] @min-[42rem]:shrink-0",
        className,
      )}
      aria-label={t("chat.mediaPanel.title")}
    >
      <header className="flex items-center gap-2 px-2.5 py-1.5">
        <h2 className="flex-1 truncate text-[12px] font-semibold">{t("chat.mediaPanel.title")}</h2>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          aria-label={t("chat.mediaPanel.close")}
          title={t("chat.mediaPanel.close")}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </header>
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
        <TabsList
          aria-label={t("chat.mediaPanel.title")}
          className="mx-2 mb-1 w-auto shrink-0 pointer-coarse:h-13"
        >
          <TabsTrigger value="photos" className={TAB}>
            <ImageIcon className="h-3 w-3" aria-hidden />
            {t("chat.mediaPanel.tabPhotos")}
            {total(photos.length)}
          </TabsTrigger>
          <TabsTrigger value="documents" className={TAB}>
            <FileText className="h-3 w-3" aria-hidden />
            {t("chat.mediaPanel.tabFiles")}
            {total(documents.length)}
          </TabsTrigger>
          <TabsTrigger value="starred" className={TAB}>
            <Star className="h-3 w-3" aria-hidden />
            {t("chat.mediaPanel.tabStarred")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="photos" className={PANE}>
          <FilesPane
            files={files}
            empty={photos.length === 0}
            emptyText={t("chat.mediaPanel.emptyPhotos")}
          >
            <MediaPhotoGrid photos={photos} lang={lang} onOpen={setPhoto} />
          </FilesPane>
        </TabsContent>

        <TabsContent value="documents" className={PANE}>
          <FilesPane
            files={files}
            empty={documents.length === 0}
            emptyText={t("chat.mediaPanel.emptyFiles")}
          >
            <MediaDocumentList documents={documents} lang={lang} />
          </FilesPane>
        </TabsContent>

        <TabsContent value="starred" className={PANE}>
          {starredQ.isLoading ? (
            <Note text={t("chat.mediaPanel.loading")} />
          ) : !starredQ.data?.length ? (
            <Note text={t("chat.mediaPanel.emptyStarred")} />
          ) : (
            <ul className="flex flex-col gap-1.5">
              {starredQ.data.map((entry) => (
                <StarredRow
                  key={entry.message_id}
                  message={entry.message}
                  lang={lang}
                  mentionNames={mentionNames}
                />
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
      <ChatGallery messages={files.messages} target={photo} onTargetChange={setPhoto} />
    </aside>
  );
});

/** Fokus wchodzi do panelu, a po zamknięciu wraca tam, skąd przyszedł. */
function useFocusWhileOpen() {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const panel = ref.current;
    const before = document.activeElement;
    panel?.focus({ preventScroll: true });
    return () => {
      const lost =
        document.activeElement === document.body || panel?.contains(document.activeElement);
      if (lost && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}

function Note({ text }: { text: string }) {
  return <p className="py-6 text-center text-[11px] text-muted-foreground">{text}</p>;
}

function FilesPane({
  files,
  empty,
  emptyText,
  children,
}: {
  files: ConversationFiles;
  empty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (files.loading && empty) return <Note text={t("chat.mediaPanel.loading")} />;
  const more = files.hasMore || files.failed;
  return (
    <>
      {/* „Brak zdjęć" to prawda dopiero po ostatniej stronie. */}
      {empty ? !more && <Note text={emptyText} /> : children}
      {files.failed && <Note text={t("chat.files.loadError")} />}
      {more && (
        <button
          type="button"
          onClick={files.loadMore}
          disabled={files.loadingMore}
          className="mt-2 w-full rounded-[6px] py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 pointer-coarse:min-h-11"
        >
          {t(
            files.loadingMore
              ? "chat.mediaPanel.loading"
              : files.failed
                ? "chat.files.loadAgain"
                : "chat.files.loadMore",
          )}
        </button>
      )}
    </>
  );
}

function StarredRow({
  message,
  lang,
  mentionNames,
}: {
  message: StarredEntry["message"];
  lang: ChatLang;
  mentionNames?: ReadonlyMap<string, string>;
}) {
  const { t } = useTranslation();
  if (!message) return null;
  const names = messageAttachments(message).map((file) => file.name);
  const words = { today: t("chat.today"), yesterday: t("chat.yesterday") };
  return (
    <li className="rounded-[6px] border border-border/60 bg-background px-2.5 py-2">
      <div className="line-clamp-3 break-words text-[12px] leading-snug">
        {message.body?.trim() ? (
          <ChatMessageText text={message.body} mentions={mentionNames} />
        ) : message.kind === "audio" ? (
          <>
            <Mic className="mr-1 inline h-3 w-3 text-muted-foreground" aria-hidden />
            {t("chat.voice.message")}
          </>
        ) : (
          names.join(", ") || t(message.kind === "image" ? "chat.photo" : "chat.file")
        )}
      </div>
      <div className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
        <Star className="h-2.5 w-2.5 fill-current text-brand" aria-hidden />
        {dayLabel(message.created_at, lang, words)}, {clockTime(message.created_at, lang)}
      </div>
    </li>
  );
}
