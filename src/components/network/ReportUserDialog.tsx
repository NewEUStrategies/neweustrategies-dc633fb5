// Zgłoszenie do moderacji tenanta: osoby albo jednej wiadomości czatu. Dialog
// kontrolowany - osobę zgłasza popover ConnectButton (`AuthorMoreMenu` ->
// `ConnectButton`) i menu rozmowy, wiadomość - działania dymka. Dedup i rate
// limit egzekwuje DB (report_user, report_chat_message).
//
// `ReportUserButton` - samodzielny przycisk owijający ten dialog - został
// USUNIĘTY 20260913 razem ze swoimi czterema przypadkami testowymi. Był
// wyeksportowany i pokryty testami, ale NIE MIAŁ ANI JEDNEGO konsumenta
// produkcyjnego: pokrycie wyglądało jak zdrowie i nic nie sygnalizowało, że
// nikt go nie woła. Metryka nagradzała trzymanie kodu bez użytkownika.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useReportMessage, useReportUser } from "@/lib/network/useConnections";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { toastError } from "@/lib/toastError";
import "@/lib/i18n-network";

const REASONS = ["spam", "harassment", "impersonation", "inappropriate", "other"] as const;
const DETAILS_MAX = 1000;

type ReportUserDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & (
  | { userId: string; displayName: string; messageId?: undefined }
  /** Tryb wiadomości; null = dialog zamknięty, czeka na następny cel. */
  | { messageId: string | null }
);

export function ReportUserDialog(props: ReportUserDialogProps) {
  const { open, onOpenChange, messageId } = props;
  const { t } = useTranslation();
  const reportUser = useReportUser();
  const reportMessage = useReportMessage();
  const [reason, setReason] = useState<(typeof REASONS)[number]>("spam");
  const [details, setDetails] = useState("");
  // Baza sprzed migracji: w miejsce formularza wchodzi jedno zdanie, bez toasta.
  const [unavailable, setUnavailable] = useState(false);

  // Dopisek o jednej wiadomości nie może pójść ze zgłoszeniem następnej, a spóźniona
  // odpowiedź o jednej - zamknąć formularza otwartego już dla innej.
  const currentTarget = useRef(messageId);
  useEffect(() => {
    currentTarget.current = messageId;
    if (!messageId) return;
    setReason("spam");
    setDetails("");
    setUnavailable(false);
  }, [messageId]);

  const submit = () => {
    const close = () => {
      if (currentTarget.current !== messageId) return;
      onOpenChange(false);
      setDetails("");
    };
    const done = {
      onSuccess: () => {
        close();
        toast.success(t("network.reportedToast"));
      },
      onError: (e: Error) => {
        const msg = e.message;
        if (msg.includes("rate limited")) toast.error(t("network.reportRateLimited"));
        else if (msg.includes("message not available")) {
          close();
          toast.error(t("network.reportMessageGone"));
        } else if (messageId && isMigrationPending(e)) setUnavailable(true);
        else toastError(e, "save");
      },
    };
    if (props.messageId === undefined) {
      reportUser.mutate({ userId: props.userId, reason, details }, done);
    } else if (props.messageId !== null) {
      reportMessage.mutate({ messageId: props.messageId, reason, details }, done);
    }
  };

  const title =
    props.messageId === undefined
      ? t("network.reportTitle", { name: props.displayName })
      : t("network.reportMessageTitle");
  const description = unavailable
    ? t("network.reportMessageUnavailable")
    : props.messageId === undefined
      ? t("network.reportBody")
      : t("network.reportMessageBody");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription role={unavailable ? "status" : undefined}>
            {description}
          </DialogDescription>
        </DialogHeader>
        {!unavailable && (
          <>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("network.reportReasonLabel")}</p>
                <Select
                  value={reason}
                  onValueChange={(next) => setReason(next as (typeof REASONS)[number])}
                >
                  <SelectTrigger aria-label={t("network.reportReasonLabel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {t(`network.reportReasons.${r}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("network.reportDetailsLabel")}</p>
                <Textarea
                  value={details}
                  maxLength={DETAILS_MAX}
                  rows={3}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder={t("network.reportDetailsPlaceholder")}
                  aria-label={t("network.reportDetailsLabel")}
                  className="resize-none text-sm"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="destructive"
                disabled={reportUser.isPending || reportMessage.isPending}
                onClick={submit}
                className="gap-1.5"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden />
                {t("network.reportSubmit")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
