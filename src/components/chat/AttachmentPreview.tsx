// Podgląd PDF-a w ramce przeglądarki, bez wychodzenia z rozmowy, z pobraniem
// i otwarciem w nowej karcie.
import { useTranslation } from "react-i18next";
import { Download, ExternalLink, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import "@/lib/i18n-chat";
import { attachmentDownloadUrl } from "@/lib/chat/attachments";

export interface PdfPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  url: string | null;
  name: string | null;
}

export function PdfPreviewDialog({ open, onOpenChange, url, name }: PdfPreviewDialogProps) {
  const { t } = useTranslation();
  const title = name ?? t("chat.preview.pdfTitle");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[88vh] max-h-[88vh] max-w-[96vw] flex-col gap-0 p-0 sm:max-w-[92vw] [&>button]:hidden"
        aria-label={title}
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <div className="flex items-center gap-1.5 border-b border-border/60 bg-card px-3 py-2">
          <span className="min-w-0 flex-1 truncate text-xs font-medium sm:text-sm">{title}</span>
          {/* W kodzie przed odnośnikami: fokus startuje tutaj, a z ramki PDF tabulator nie
              wraca na początek okna, więc odnośniki przed przyciskiem omijałby zawsze. */}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="order-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t("chat.preview.close")}
            title={t("chat.preview.close")}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
          {url && (
            <>
              <a
                href={attachmentDownloadUrl(url, title)}
                download={title}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-[6px] px-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={t("chat.preview.download")}
              >
                <Download className="h-3.5 w-3.5" aria-hidden />
                <span className="hidden sm:inline">{t("chat.preview.download")}</span>
              </a>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-[6px] px-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={t("chat.preview.openInNewTab")}
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                <span className="hidden sm:inline">{t("chat.preview.openInNewTab")}</span>
              </a>
            </>
          )}
        </div>
        <div className="min-h-0 flex-1 bg-muted">
          {url ? (
            <iframe
              src={`${url}#toolbar=1&navpanes=0`}
              title={title}
              className="h-full w-full border-0"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {t("chat.preview.pdfLoading")}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
