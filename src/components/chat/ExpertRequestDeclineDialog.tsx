// Odrzucenie zapytania jest nieodwracalne i zużywa pulę nadawcy, więc pyta
// o potwierdzenie - z miejscem na powód, który nadawca zobaczy.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EXPERT_REQUEST_LIMITS, textLength } from "@/lib/chat/expertRequestForm";
import { CountedField } from "./CountedField";

export interface ExpertRequestDeclineDialogProps {
  subject: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function ExpertRequestDeclineDialog({
  subject,
  busy,
  onClose,
  onConfirm,
}: ExpertRequestDeclineDialogProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const tooLong = textLength(reason) > EXPERT_REQUEST_LIMITS.note;

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent className="max-h-[90dvh] max-w-md overflow-y-auto rounded-[6px]">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("expertRequest.confirmDecline.title")}</AlertDialogTitle>
          <AlertDialogDescription className="flex flex-col gap-2">
            <span className="break-words text-xs font-semibold text-foreground">{subject}</span>
            <span>{t("expertRequest.confirmDecline.description")}</span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <CountedField
          label={t("expertRequest.confirmDecline.reasonLabel")}
          hint={t("expertRequest.confirmDecline.reasonHint")}
          value={reason}
          max={EXPERT_REQUEST_LIMITS.note}
          onChange={setReason}
          rows={3}
          error={tooLong ? t("expertRequest.confirmDecline.tooLong") : undefined}
        />
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-[6px] pointer-coarse:min-h-11">
            {t("expertRequest.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={busy || tooLong}
            className="rounded-[6px] bg-destructive text-destructive-foreground hover:bg-destructive/90 pointer-coarse:min-h-11"
            onClick={(event) => {
              // Okno zamyka dopiero wynik z serwera - odmowa zostawia wpisany powód.
              event.preventDefault();
              onConfirm(reason);
            }}
          >
            {t("expertRequest.confirmDecline.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
