// Pliki z wczytanych wiadomości w osobnym oknie: zdjęcia z galerią na cały ekran
// i dokumenty.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, ImageIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import "@/lib/i18n-chat";
import { conversationMedia, type PhotoTarget } from "@/lib/chat/conversationMedia";
import type { ChatLang } from "@/lib/chat/time";
import type { ChatMessage } from "@/lib/chat/types";
import { ChatGallery } from "./ChatGallery";
import { MediaDocumentList, MediaPhotoGrid } from "./MediaLists";

export interface MediaHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Od najstarszej, jak w wątku. */
  messages: readonly ChatMessage[];
  lang: ChatLang;
}

export function MediaHistoryDialog({
  open,
  onOpenChange,
  messages,
  lang,
}: MediaHistoryDialogProps) {
  const { t } = useTranslation();
  const [photo, setPhoto] = useState<PhotoTarget | null>(null);
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
  const { photos, documents } = useMemo(
    () => conversationMedia(newestFirst, Date.now()),
    [newestFirst],
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl gap-3 p-4 sm:p-5">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-base">{t("chat.mediaHistory.title")}</DialogTitle>
            <DialogDescription className="text-xs">
              {t("chat.mediaHistory.subtitle")}
            </DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="photos" className="w-full">
            <TabsList className="grid w-full grid-cols-2 pointer-coarse:h-13">
              <TabsTrigger value="photos" className="gap-1.5 text-xs">
                <ImageIcon className="h-3.5 w-3.5" aria-hidden />
                {t("chat.mediaHistory.tabMedia")}
                <Count value={photos.length} />
              </TabsTrigger>
              <TabsTrigger value="documents" className="gap-1.5 text-xs">
                <FileText className="h-3.5 w-3.5" aria-hidden />
                {t("chat.mediaHistory.tabFiles")}
                <Count value={documents.length} />
              </TabsTrigger>
            </TabsList>

            <TabsContent value="photos" className="mt-3">
              {photos.length === 0 ? (
                <Empty text={t("chat.mediaHistory.emptyMedia")} />
              ) : (
                <ScrollArea className="h-[52vh] pr-2">
                  <MediaPhotoGrid
                    photos={photos}
                    lang={lang}
                    onOpen={setPhoto}
                    className="sm:grid-cols-4"
                  />
                </ScrollArea>
              )}
            </TabsContent>

            <TabsContent value="documents" className="mt-3">
              {documents.length === 0 ? (
                <Empty text={t("chat.mediaHistory.emptyFiles")} />
              ) : (
                <ScrollArea className="h-[52vh] pr-2">
                  <MediaDocumentList documents={documents} lang={lang} />
                </ScrollArea>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
      <ChatGallery messages={newestFirst} target={photo} onTargetChange={setPhoto} />
    </>
  );
}

function Count({ value }: { value: number }) {
  return (
    <span className="ml-1 rounded-[6px] bg-muted px-1.5 text-[10px] tabular-nums text-muted-foreground">
      {value}
    </span>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-[6px] border border-dashed border-border/60 py-8 text-center text-xs text-muted-foreground">
      {text}
    </div>
  );
}
