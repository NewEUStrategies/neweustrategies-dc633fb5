// Siatka zdjęć i lista dokumentów z wielu wiadomości - wspólne dla panelu
// bocznego i okna historii. Plik po terminie zostaje na liście z samą nazwą.
import { useTranslation } from "react-i18next";
import { ImageOff } from "lucide-react";
import "@/lib/i18n-chat";
import { expiryDate } from "@/lib/chat/attachmentRetention";
import type { MediaItem, PhotoTarget } from "@/lib/chat/conversationMedia";
import { dayLabel, type ChatLang } from "@/lib/chat/time";
import { cn } from "@/lib/utils";
import { AttachmentDocument } from "./AttachmentDocument";
import { AttachmentPhoto } from "./AttachmentPhoto";

export function MediaPhotoGrid({
  photos,
  lang,
  onOpen,
  className,
}: {
  photos: readonly MediaItem[];
  lang: ChatLang;
  onOpen: (target: PhotoTarget) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const day = useDayLabel(lang);
  return (
    <ul className={cn("grid grid-cols-3 gap-1", className)}>
      {photos.map(({ id, messageId, index, createdAt, file }) => {
        const name = file.name || t("chat.photo");
        return (
          <li key={id}>
            {file.path ? (
              <AttachmentPhoto
                path={file.path}
                name={`${name} · ${day(createdAt)}`}
                label={`${t("chat.files.openOne")}: ${name}, ${day(createdAt)}`}
                onOpen={() => onOpen({ messageId, index })}
                className="aspect-square w-full rounded-[6px]"
              />
            ) : (
              <div
                className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-[6px] border border-dashed border-border px-1.5 text-center text-[10px] leading-tight text-muted-foreground"
                title={name}
              >
                <ImageOff className="h-4 w-4" aria-hidden />
                <span className="line-clamp-2 w-full break-words">{name}</span>
                <span>{t("chat.files.expiredPhoto")}</span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function MediaDocumentList({
  documents,
  lang,
}: {
  documents: readonly MediaItem[];
  lang: ChatLang;
}) {
  const { t } = useTranslation();
  const day = useDayLabel(lang);
  return (
    <ul className="flex flex-col gap-1.5">
      {documents.map(({ id, createdAt, file, expiry }) => (
        <li key={id} className="rounded-[6px] border border-border/60 bg-background">
          <AttachmentDocument
            file={file}
            lang={lang}
            expired={expiry.state === "expired"}
            detail={[
              day(createdAt),
              expiry.state === "scheduled" &&
                expiry.soon &&
                t("chat.files.expiresOn", { date: expiryDate(expiry.at, Date.now(), lang) }),
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </li>
      ))}
    </ul>
  );
}

function useDayLabel(lang: ChatLang): (iso: string) => string {
  const { t } = useTranslation();
  const words = { today: t("chat.today"), yesterday: t("chat.yesterday") };
  return (iso) => dayLabel(iso, lang, words);
}
