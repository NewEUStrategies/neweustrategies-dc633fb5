// Pliki wewnątrz dymka (powierzchnię i kolor tekstu daje dymek): jedno zdjęcie
// w swoich proporcjach, kilka jako album, dokumenty jako zwarte wiersze. Także
// głosówki, pliki w drodze (postęp z przerwaniem) i po terminie (sama nazwa).
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Hourglass } from "lucide-react";
import "@/lib/i18n-chat";
import { albumTiles, photoBox } from "@/lib/chat/attachmentPresentation";
import { expiryDate } from "@/lib/chat/attachmentRetention";
import { messageMedia, type PhotoTarget } from "@/lib/chat/conversationMedia";
import type { ChatAttachment } from "@/lib/chat/messageAttachments";
import { useOutgoingProgress } from "@/lib/chat/outbox";
import type { ChatLang } from "@/lib/chat/time";
import type { ChatMessage } from "@/lib/chat/types";
import { cn } from "@/lib/utils";
import { AttachmentAudio } from "./AttachmentContent";
import { AttachmentDocument } from "./AttachmentDocument";
import { AttachmentPhoto } from "./AttachmentPhoto";
import { ImageLightbox } from "./ImageLightbox";
import { UploadProgress } from "./UploadProgress";

/** Tyle wierszy widać od razu; dłuższa lista rozwija się na życzenie. */
const VISIBLE_ROWS = 4;

type PhotoWithPath = ChatAttachment & { path: string };
const hasPath = (file: ChatAttachment): file is PhotoWithPath => file.path !== null;

function PhotoAlbum({
  photos,
  onOpen,
}: {
  photos: readonly PhotoWithPath[];
  onOpen: (index: number) => void;
}) {
  const { t } = useTranslation();
  const [first] = photos;
  if (photos.length === 1) {
    const box = photoBox(first);
    return (
      <AttachmentPhoto
        path={first.path}
        name={first.name}
        label={t("chat.files.openOne")}
        onOpen={() => onOpen(0)}
        // Wąskie zdjęcie z podpisem albo dokumentami wypełnia dymek na szerokość.
        className="min-w-full rounded-[12px]"
      >
        {/* Rozpórka z wymiarów zdjęcia: miejsce jest gotowe przed wczytaniem. */}
        <svg
          width={box.width}
          height={box.height}
          viewBox={`0 0 ${box.width} ${box.height}`}
          className="block h-auto max-w-full"
          aria-hidden
        />
      </AttachmentPhoto>
    );
  }
  const { shown, rest } = albumTiles(photos.length);
  return (
    <div className="grid w-64 max-w-full grid-cols-2 gap-0.5 overflow-hidden rounded-[12px]">
      {photos.slice(0, shown).map((photo, index) => {
        const covered = rest > 0 && index === shown - 1;
        return (
          <AttachmentPhoto
            // Miejsce, a nie ścieżka: po wysłaniu lokalny podgląd dostaje ścieżkę
            // z magazynu i kafelek nie może wtedy mrugnąć.
            key={index}
            path={photo.path}
            name={photo.name}
            label={
              covered
                ? t("chat.files.openMore", { rest })
                : t("chat.files.openPhoto", { index: index + 1, total: photos.length })
            }
            onOpen={() => onOpen(index)}
            className={cn(
              "w-full",
              photos.length === 3 && index === 0 ? "col-span-2 aspect-[2/1]" : "aspect-square",
            )}
          >
            {covered && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-xl font-semibold tabular-nums text-white">
                +{rest}
              </span>
            )}
          </AttachmentPhoto>
        );
      })}
    </div>
  );
}

export interface MessageAttachmentsProps {
  message: ChatMessage;
  mine: boolean;
  /** Otwiera galerię całej rozmowy. Bez tego dymek pokazuje własną, z tej wiadomości. */
  onOpen?: (target: PhotoTarget) => void;
}

export function MessageAttachments({ message, mine, onOpen }: MessageAttachmentsProps) {
  const { t, i18n } = useTranslation();
  const lang: ChatLang = i18n.language === "en" ? "en" : "pl";
  const [now] = useState(() => Date.now());
  const { photos, documents, expiry } = useMemo(() => messageMedia(message, now), [message, now]);
  const [opened, setOpened] = useState<number | null>(null);
  const [allRows, setAllRows] = useState(false);
  const progress = useOutgoingProgress(message.id);

  const album = photos.filter(hasPath);
  const rows = [...photos.filter((photo) => !hasPath(photo)), ...documents];
  const voice = message.kind === "audio";
  if (!voice && album.length === 0 && rows.length === 0) return null;

  const uploading = message.pending && progress !== null;
  const visibleRows =
    allRows || rows.length <= VISIBLE_ROWS + 1 ? rows : rows.slice(0, VISIBLE_ROWS);

  return (
    <div
      role="group"
      aria-label={t(voice ? "chat.voice.message" : "chat.files.group")}
      className="flex w-fit min-w-full max-w-full flex-col gap-1"
    >
      {voice && (
        <AttachmentAudio
          path={expiry.state === "expired" ? null : message.attachment_path}
          duration={message.attachment_duration}
          mine={mine}
        />
      )}

      {album.length > 0 && (
        <div className="relative max-w-full">
          <PhotoAlbum
            photos={album}
            onOpen={(index) =>
              onOpen ? onOpen({ messageId: message.id, index }) : setOpened(index)
            }
          />
          {uploading && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <UploadProgress
                messageId={message.id}
                percent={progress}
                className="pointer-events-auto rounded-full bg-black/60 text-white"
              />
            </div>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <div className="w-64 max-w-full divide-y divide-current/15">
          {visibleRows.map((file, index) => (
            <AttachmentDocument
              key={index}
              file={file}
              lang={lang}
              expired={expiry.state === "expired"}
              action={
                uploading && album.length === 0 && index === 0 ? (
                  <UploadProgress messageId={message.id} percent={progress} className="-my-1" />
                ) : undefined
              }
            />
          ))}
          {visibleRows.length < rows.length && (
            <button
              type="button"
              onClick={() => setAllRows(true)}
              className="block w-full rounded-[6px] px-2.5 py-2 text-left text-xs font-medium hover:bg-current/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current pointer-coarse:min-h-11"
            >
              {t("chat.files.showAll", { total: rows.length })}
            </button>
          )}
        </div>
      )}

      {expiry.state === "scheduled" && (
        <span
          className={cn(
            "flex items-center gap-1 px-2 text-[11px] leading-4",
            expiry.soon ? "font-semibold" : !mine && "text-muted-foreground",
          )}
          data-icon-inherit
        >
          {expiry.soon && <Hourglass className="h-3 w-3" aria-hidden />}
          {t("chat.files.expiresOn", { date: expiryDate(expiry.at, now, lang) })}
        </span>
      )}

      {!onOpen && album.length > 0 && (
        <ImageLightbox
          open={opened !== null}
          onOpenChange={(open) => !open && setOpened(null)}
          photos={album}
          index={opened ?? 0}
          onIndexChange={setOpened}
        />
      )}
    </div>
  );
}
