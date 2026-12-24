// Wiersz dokumentu: rodzaj, nazwa, rozmiar, podgląd PDF i pobranie. Ten sam
// w dymku, panelu bocznym i historii plików.
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Download,
  Eye,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  FileX2,
  ImageOff,
  Presentation,
} from "lucide-react";
import "@/lib/i18n-chat";
import { fileIconKind, type FileIconKind } from "@/lib/chat/attachmentPresentation";
import { attachmentDownloadUrl, formatBytes, useAttachmentUrl } from "@/lib/chat/attachments";
import { isImageAttachment, type ChatAttachment } from "@/lib/chat/messageAttachments";
import type { ChatLang } from "@/lib/chat/time";
import { PdfPreviewDialog } from "./AttachmentPreview";

const FILE_ICONS: Record<FileIconKind, typeof FileIcon> = {
  spreadsheet: FileSpreadsheet,
  presentation: Presentation,
  document: FileText,
  generic: FileIcon,
};

const ACTION =
  "flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] transition-colors hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current pointer-coarse:min-h-11 pointer-coarse:min-w-11";

export interface AttachmentDocumentProps {
  file: ChatAttachment;
  lang: ChatLang;
  /** Plik usunięty po terminie: zostaje nazwa, znika podgląd i pobieranie. */
  expired?: boolean;
  /** Dopisek po rozmiarze, np. data wysłania. */
  detail?: string;
  /** Zastępuje podgląd i pobieranie, np. postęp wysyłania. */
  action?: ReactNode;
}

export function AttachmentDocument({
  file,
  lang,
  expired = false,
  detail,
  action,
}: AttachmentDocumentProps) {
  const { t } = useTranslation();
  const [previewOpen, setPreviewOpen] = useState(false);
  const urlQ = useAttachmentUrl(expired || action ? null : file.path);
  const photo = isImageAttachment(file);
  const name = file.name || t(photo ? "chat.photo" : "chat.file");
  const Icon = expired ? (photo ? ImageOff : FileX2) : FILE_ICONS[fileIconKind(file.mime)];
  const facts = [
    expired
      ? t(photo ? "chat.files.expiredPhoto" : "chat.files.expired")
      : file.size > 0 && formatBytes(file.size, lang),
    detail,
  ].filter(Boolean);

  return (
    <div
      className="flex w-full min-w-0 items-center gap-2.5 px-2.5 py-2 pointer-coarse:min-h-14"
      data-icon-inherit
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-current/10"
        aria-hidden
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-xs font-medium leading-4" title={name}>
          {name}
        </span>
        {facts.length > 0 && (
          <span className="block truncate text-[11px] opacity-80">{facts.join(" · ")}</span>
        )}
      </span>
      {action}
      {urlQ.data && !action && (
        <span className="flex shrink-0 items-center">
          {file.mime === "application/pdf" && (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className={ACTION}
              aria-label={t("chat.files.previewFile", { name })}
              title={t("chat.preview.previewPdf")}
            >
              <Eye className="h-4 w-4" aria-hidden />
            </button>
          )}
          <a
            href={attachmentDownloadUrl(urlQ.data, name)}
            download={name}
            target="_blank"
            rel="noreferrer noopener"
            className={ACTION}
            aria-label={t("chat.files.downloadFile", { name })}
            title={t("chat.download")}
          >
            <Download className="h-4 w-4" aria-hidden />
          </a>
        </span>
      )}
      {previewOpen && (
        <PdfPreviewDialog open onOpenChange={setPreviewOpen} url={urlQ.data ?? null} name={name} />
      )}
    </div>
  );
}
