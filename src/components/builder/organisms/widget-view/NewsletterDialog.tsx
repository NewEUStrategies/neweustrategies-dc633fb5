// Okienko z formularzem newslettera dla wariantów bez formularza na stronie
// (ikona, odnośnik). Ładowane dopiero po kliknięciu, więc nagłówek z ikoną nie
// ciągnie formularza do kodu startowego strony.
import { useTranslation } from "react-i18next";
import { NewsletterForm } from "@/components/NewsletterForm";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useNewsletterInlineSettings } from "@/hooks/useNewsletterSettings";
import { Loader2 } from "@/lib/lucide-shim";
import type { Lang } from "./frame";

export interface NewsletterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  lang: Lang;
  source: string;
  config: Record<string, unknown>;
}

export function NewsletterDialog({
  open,
  onOpenChange,
  title,
  lang,
  source,
  config,
}: NewsletterDialogProps) {
  const { t } = useTranslation();
  const { data: settings, isPending } = useNewsletterInlineSettings();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[90dvh] max-w-2xl overflow-y-auto [&_.nl-shell]:border-0 [&_.nl-shell]:py-0"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        {settings?.enabled ? (
          <NewsletterForm lang={lang} variant="inline" source={source} widgetConfig={config} />
        ) : isPending ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-hidden />
        ) : (
          // Formularz przy wyłączonym newsletterze nie rysuje nic - bez tego
          // zdania osoba zobaczyłaby puste okienko.
          <p role="status" className="py-4 text-sm text-muted-foreground">
            {t("newsletterForm.unavailable")}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
