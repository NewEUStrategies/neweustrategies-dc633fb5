// Okno „Zapytanie do eksperta". Otwiera je `expertRequestDialogBus`: po odmowie
// `chat: expert requires inmail` albo wprost z przycisku na profilu eksperta.
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ExpertRequestPrefill } from "@/lib/chat/expertRequestDialogBus";
import { expertRequestErrorI18nKey } from "@/lib/chat/expertRequestErrors";
import type { ExpertRequestContent } from "@/lib/chat/expertRequestForm";
import { expertRequestQuotaState } from "@/lib/chat/expertRequestQuota";
import {
  useExpertRequestRecipient,
  useMyExpertRequestQuota,
  useSendExpertRequest,
} from "@/lib/chat/useExpertRequests";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";
import { ChatAvatar } from "./ChatAvatar";
import { ExpertRequestForm } from "./ExpertRequestForm";
import { ExpertRequestQuotaNote } from "./ExpertRequestQuotaNote";

export interface ExpertRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefill: ExpertRequestPrefill;
}

export function ExpertRequestDialog({ open, onOpenChange, prefill }: ExpertRequestDialogProps) {
  ensureExpertRequestI18n();
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Przewija się tylko środek. Klik obok okna go nie zamyka: na telefonie
          łatwo trafić w tło, a razem z oknem znikał cały wpisany tekst. */}
      <DialogContent
        className="flex max-h-[90dvh] max-w-2xl flex-col gap-0 p-0"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="border-b border-border/60 px-4 py-4 pr-12 text-left sm:px-6 sm:pr-12">
          <DialogTitle className="text-base">{t("expertRequest.dialogTitle")}</DialogTitle>
          <DialogDescription className="text-xs">
            {t("expertRequest.dialogSubtitle")}
          </DialogDescription>
        </DialogHeader>
        {/* Nowy odbiorca to nowy formularz - treść pisana dla jednej osoby nie
            może polecieć do drugiej. */}
        <DialogBody
          key={prefill.recipientId}
          prefill={prefill}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function DialogBody({ prefill, onClose }: { prefill: ExpertRequestPrefill; onClose: () => void }) {
  const { t } = useTranslation();
  const modules = useCommunityModules();
  const quota = useMyExpertRequestQuota().data;
  const recipient = useExpertRequestRecipient(prefill.recipientId).data;
  const send = useSendExpertRequest();

  const quotaState = quota ? expertRequestQuotaState(quota) : null;
  // Powód, dla którego zapytania nie da się wysłać, pada PRZED formularzem -
  // a nie po napisaniu dwóch tysięcy znaków.
  const moduleOn = modules.chat_enabled && modules.expert_requests_enabled;
  const unavailable = !moduleOn
    ? t("expertRequest.unavailable.module")
    : recipient?.accepting === false
      ? t("expertRequest.unavailable.recipient")
      : null;
  const blocked = unavailable !== null || quotaState === "none" || quotaState === "exhausted";

  const name = prefill.recipientName ?? recipient?.name ?? t("expertRequest.unknownPerson");
  const role = [recipient?.title, recipient?.company].filter(Boolean).join(", ");

  function submit(content: ExpertRequestContent) {
    // Potwierdzenie pada także wtedy, gdy ktoś zamknął okno w trakcie wysyłania.
    // Odmowę pokazuje formularz (`send.error`).
    send
      .mutateAsync({ recipientId: prefill.recipientId, ...content }, { onSuccess: () => onClose() })
      .then(
        () => toast.success(t("expertRequest.sentToast")),
        () => undefined,
      );
  }

  const intro = (
    <>
      <div className="flex items-center gap-3 rounded-[6px] border border-border bg-muted/40 p-3">
        <ChatAvatar name={name} avatarUrl={prefill.recipientAvatar ?? recipient?.avatar} />
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">{t("expertRequest.recipientLabel")}</p>
          <p className="break-words text-sm font-semibold text-foreground">{name}</p>
          {role && <p className="break-words text-xs text-muted-foreground">{role}</p>}
        </div>
      </div>
      {unavailable ? (
        <p
          role="status"
          className="rounded-[6px] border border-brand/40 bg-brand/10 px-3 py-2 text-sm text-brand-ink dark:text-brand"
        >
          {unavailable}
        </p>
      ) : (
        quota && <ExpertRequestQuotaNote quota={quota} />
      )}
    </>
  );
  const pricing =
    !unavailable && quotaState !== null && quotaState !== "direct" ? (
      <Link
        to="/pricing"
        onClick={onClose}
        className="inline-flex min-h-6 items-center gap-1.5 self-start text-xs font-medium text-foreground underline underline-offset-2 pointer-coarse:min-h-11"
      >
        {t(
          quotaState === "none" ? "expertRequest.plansWithRequests" : "expertRequest.plansWithMore",
        )}
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
      </Link>
    ) : null;

  if (blocked) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 sm:px-6">
        {intro}
        {pricing}
        <Button
          type="button"
          variant="outline"
          className="h-9 self-end rounded-[6px] pointer-coarse:min-h-11"
          onClick={onClose}
        >
          {t("expertRequest.close")}
        </Button>
      </div>
    );
  }

  return (
    <ExpertRequestForm
      initialSubject={prefill.subject ?? ""}
      intro={intro}
      outro={pricing}
      busy={send.isPending}
      failure={send.error ? t(expertRequestErrorI18nKey(send.error)) : null}
      onSubmit={submit}
      onCancel={onClose}
    />
  );
}
