// Kopia zgłoszonej wiadomości: sam tekst i nazwy plików. Pliku nie da się stąd
// otworzyć, bo dostęp do niego mają wyłącznie uczestnicy rozmowy.
import { Paperclip } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ReportedFile, ReportedMessage } from "@/lib/admin/network";
import { formatBytes } from "@/lib/chat/attachments";
import { formatDateTime, formatDateTimeAttr, uiLang } from "@/lib/i18n/format";

export function ReportedMessageCopy({ message }: { message: ReportedMessage }) {
  const { t, i18n } = useTranslation();
  if (message.restricted) {
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        <span className="text-xs font-medium text-foreground">
          {t("adminCommunity.overview.reportedMessage")}
        </span>
        {" · "}
        {t("adminCommunity.overview.reportedMessageRestricted")}
      </p>
    );
  }
  return (
    <div className="mt-2 rounded-lg border border-border/60 bg-background p-3">
      <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        <span className="text-xs font-medium text-foreground">
          {t("adminCommunity.overview.reportedMessage")}
        </span>
        {message.conversationKind && (
          <span className="text-xs">
            {t(
              message.conversationKind === "group"
                ? "adminCommunity.overview.reportedInCircle"
                : "adminCommunity.overview.reportedInDirect",
            )}
          </span>
        )}
        {message.sentAt && (
          <time className="text-xs" dateTime={formatDateTimeAttr(message.sentAt)}>
            {t("adminCommunity.overview.reportedMessageSentAt", {
              date: formatDateTime(message.sentAt, i18n.language),
            })}
          </time>
        )}
      </p>
      {message.body && (
        // Pełna treść, bez przycinania: na jej podstawie zapada decyzja.
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.body}</p>
      )}
      {message.kind === "audio" ? (
        <p className="mt-1 text-xs text-muted-foreground">
          {t("adminCommunity.overview.reportedMessageVoice")}
        </p>
      ) : (
        message.files.length > 0 && <ReportedFiles files={message.files} />
      )}
    </div>
  );
}

function ReportedFiles({ files }: { files: ReportedFile[] }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="mt-2 text-xs text-muted-foreground">
      <p className="text-xs">{t("adminCommunity.overview.reportedMessageFiles")}</p>
      <ul className="mt-1 space-y-1">
        {files.map((file, index) => (
          <li key={index} className="flex items-baseline gap-1.5">
            <Paperclip aria-hidden="true" className="h-3 w-3 shrink-0 translate-y-0.5" />
            <span className="min-w-0 break-words text-foreground">{file.name}</span>
            {file.size !== null && (
              <span className="shrink-0">{formatBytes(file.size, uiLang(i18n.language))}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
