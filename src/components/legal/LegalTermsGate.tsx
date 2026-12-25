// Okno akceptacji regulaminu i belka o nadchodzącej zmianie - dla
// ZALOGOWANYCH. Montowane leniwie z `__root.tsx` dopiero po rozstrzygnięciu
// sesji, więc nie zmienia markupu SSR ani pierwszego renderu gościa.
//
// RODZAJE OKNA (`legal_terms_status().gate`, decyzje właściciela 2026-11-24):
//   * `hard` - konto założone po wdrożeniu bez akceptacji (zwykle przez
//     Google): okno nie do zamknięcia, „Akceptuję” albo „Wyloguj się”. Każde
//     pokazanie zapisuje wyświetlenie - od pierwszego biegnie 30 dni, po
//     których konto bez akceptacji jest usuwane.
//   * `soft` - konto sprzed wdrożenia bez zapisu (potwierdzenie) albo istotna
//     zmiana po wejściu w życie: okno do zamknięcia, z „Przypomnij później”
//     i drogą do zamknięcia konta. Nowy regulamin wiąże i bez kliknięcia
//     (art. 384¹ KC: powiadomienie i brak wypowiedzenia) - kliknięcie jest
//     dowodem, nie warunkiem, więc nie odcinamy treści, za które ktoś zapłacił.
//
// ZAKRES BLOKADY okna twardego: okno przykrywa każdą trasę poza dokumentami
// prawnymi i przepływami logowania (`isLegalTermsExemptPath`) - czytelnik
// może otworzyć regulamin, a publiczne treści czyta po wylogowaniu jak gość.
// To blokada interfejsu; uprawnienia w bazie się nie zmieniają.
//
// „Przypomnij później” i zamknięcie belki pamiętamy WYŁĄCZNIE w pamięci karty
// (bez zapisu na urządzeniu - rejestr cookies się nie zmienia): okno wraca po
// przeładowaniu strony albo w nowej karcie.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import "@/lib/i18n-legal-acceptance";
import { uiLang } from "@/lib/i18n/format";
import { cancelOverlayRequest, requestOverlaySlot } from "@/lib/overlayCoordinator";
import { legalRpcErrorCode, type LegalTermsStatus } from "@/lib/legal/acceptance";
import { PRIVACY_HUB_PATH } from "@/lib/legal/registration";
import { dismissedNotices, shownNotices, snoozedVersions } from "@/lib/legal/legalTermsGateMemory";
import {
  dialogAcceptanceSource,
  isLegalTermsExemptPath,
  legalVersionDate,
  pickChangeSummary,
  recordNoticeDisplayedSafely,
  useAcceptLegalTerms,
  useLegalTermsStatus,
} from "@/lib/legal/useLegalTerms";

const TERMS_PATH = "/regulamin";
const SLOT_ID = "legal-terms-gate";
/** Okno regulaminu wyprzedza nakładki marketingowe w kolejce koordynatora. */
const SLOT_PRIORITY = 100;

export function LegalTermsGate() {
  const { user, loading, signOut } = useAuth();
  const { i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const status = useLegalTermsStatus(loading ? null : user?.id);
  const exempt = isLegalTermsExemptPath(pathname);

  if (loading || !user || !status.data || exempt) return null;
  return (
    <>
      <TermsDialog status={status.data} userId={user.id} lang={lang} onSignOut={signOut} />
      <UpcomingNoticeBar status={status.data} userId={user.id} lang={lang} />
    </>
  );
}

export default LegalTermsGate;

function TermsDialog({
  status,
  userId,
  lang,
  onSignOut,
}: {
  status: LegalTermsStatus;
  userId: string;
  lang: "pl" | "en";
  onSignOut: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const accept = useAcceptLegalTerms(userId);
  const current = status.current ?? null;
  const hard = status.gate === "hard";
  const [snoozed, setSnoozed] = useState(() => (current ? snoozedVersions.has(current.id) : false));
  const wanted = Boolean(current) && status.gate !== "none" && (hard || !snoozed);
  const [granted, setGranted] = useState(false);
  const releaseRef = useRef<null | (() => void)>(null);

  // Slot koordynatora: okno nie wchodzi na baner zgód ani na inną nakładkę.
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    void requestOverlaySlot(SLOT_ID, { priority: SLOT_PRIORITY }).then((release) => {
      if (!active) {
        release();
        return;
      }
      releaseRef.current = release;
      setGranted(true);
    });
    return () => {
      active = false;
      cancelOverlayRequest(SLOT_ID);
      releaseRef.current?.();
      releaseRef.current = null;
      setGranted(false);
    };
  }, [wanted]);

  const open = wanted && granted;
  const versionId = current?.id ?? null;

  // Zapis wyświetlenia: przy KAŻDYM pokazaniu okna twardego (serwer zapisuje
  // raz na wersję, ale termin 30 dni nie może zależeć od tego, czy pierwsze
  // wywołanie doszło), przy oknie miękkim - raz na wizytę.
  useEffect(() => {
    if (!open || !versionId) return;
    void recordNoticeDisplayedSafely(versionId);
  }, [open, versionId]);

  if (!open || !current) return null;

  const date = legalVersionDate(current, lang);
  const summary = pickChangeSummary(current.change_summary, lang);
  const changeReason = status.reason === "material_change";
  const title = hard
    ? t("legalAcceptance.gate.hardTitle")
    : changeReason
      ? t("legalAcceptance.gate.softChangeTitle", { date })
      : t("legalAcceptance.gate.softLegacyTitle");
  const body = hard
    ? t("legalAcceptance.gate.hardBody", { date })
    : changeReason
      ? t("legalAcceptance.gate.softChangeBody")
      : t("legalAcceptance.gate.softLegacyBody", { date });

  const close = () => {
    releaseRef.current?.();
    releaseRef.current = null;
    setGranted(false);
  };

  const onAccept = async () => {
    try {
      await accept.mutateAsync({
        versionId: current.id,
        source: dialogAcceptanceSource(status),
        lang,
      });
      toast.success(t("legalAcceptance.gate.acceptedToast"));
      close();
    } catch (error) {
      const code = legalRpcErrorCode(error as { message?: string });
      toast.error(
        code === "legal_version_not_current"
          ? t("legalAcceptance.gate.staleToast")
          : t("legalAcceptance.gate.errorToast"),
      );
    }
  };

  const onLater = () => {
    snoozedVersions.add(current.id);
    setSnoozed(true);
    close();
  };

  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !hard) onLater();
      }}
    >
      <AlertDialogContent
        data-testid="legal-terms-dialog"
        data-gate={status.gate}
        onEscapeKeyDown={(event) => {
          if (hard) event.preventDefault();
          else onLater();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        {changeReason && summary ? (
          <section aria-label={t("legalAcceptance.gate.summaryHeading")} className="space-y-1">
            <h3 className="text-sm font-semibold">{t("legalAcceptance.gate.summaryHeading")}</h3>
            <p className="max-h-48 overflow-y-auto whitespace-pre-line text-sm text-muted-foreground">
              {summary}
            </p>
          </section>
        ) : null}
        <a
          href={TERMS_PATH}
          target="_blank"
          rel="noreferrer"
          className="text-sm underline underline-offset-2 hover:text-foreground"
        >
          {t("legalAcceptance.gate.readFull")}
        </a>
        <AlertDialogFooter className="gap-2 sm:gap-2">
          {hard ? (
            <Button type="button" variant="outline" onClick={() => void onSignOut()}>
              {t("legalAcceptance.gate.signOut")}
            </Button>
          ) : (
            <>
              <Button type="button" variant="ghost" asChild>
                <Link to={PRIVACY_HUB_PATH} onClick={onLater}>
                  {t("legalAcceptance.gate.closeAccount")}
                </Link>
              </Button>
              <Button type="button" variant="outline" onClick={onLater}>
                {t("legalAcceptance.gate.later")}
              </Button>
            </>
          )}
          <Button type="button" onClick={() => void onAccept()} disabled={accept.isPending}>
            {accept.isPending
              ? t("legalAcceptance.gate.accepting")
              : t("legalAcceptance.gate.accept")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function UpcomingNoticeBar({
  status,
  userId,
  lang,
}: {
  status: LegalTermsStatus;
  userId: string;
  lang: "pl" | "en";
}) {
  const { t } = useTranslation();
  const accept = useAcceptLegalTerms(userId);
  const upcoming = status.upcoming ?? null;
  const [dismissed, setDismissed] = useState(() =>
    upcoming ? dismissedNotices.has(upcoming.id) : false,
  );
  const [expanded, setExpanded] = useState(false);

  // Belka tylko przy ISTOTNEJ zmianie, której użytkownik jeszcze nie przyjął.
  // Gdy serwer ma już zapis wyświetlenia, belka nie wraca przy każdym
  // wejściu - chyba że pokazała się w tej karcie (wtedy zostaje do zamknięcia).
  const visible = useMemo(() => {
    if (!upcoming || !upcoming.material_change || dismissed) return false;
    if (status.upcoming_accepted) return false;
    if (status.gate === "hard") return false;
    return !status.upcoming_notice_displayed || shownNotices.has(upcoming.id);
  }, [
    upcoming,
    dismissed,
    status.upcoming_accepted,
    status.upcoming_notice_displayed,
    status.gate,
  ]);

  const upcomingId = upcoming?.id ?? null;
  useEffect(() => {
    if (!visible || !upcomingId || shownNotices.has(upcomingId)) return;
    shownNotices.add(upcomingId);
    void recordNoticeDisplayedSafely(upcomingId);
  }, [visible, upcomingId]);

  if (!visible || !upcoming) return null;

  const date = legalVersionDate(upcoming, lang);
  const summary = pickChangeSummary(upcoming.change_summary, lang);
  const dismiss = () => {
    dismissedNotices.add(upcoming.id);
    setDismissed(true);
  };
  const onAccept = async () => {
    try {
      await accept.mutateAsync({ versionId: upcoming.id, source: "notice_bar", lang });
      toast.success(t("legalAcceptance.gate.acceptedToast"));
      dismiss();
    } catch {
      toast.error(t("legalAcceptance.gate.errorToast"));
    }
  };

  return (
    <aside
      role="region"
      aria-label={t("legalAcceptance.notice.label")}
      data-testid="legal-terms-notice"
      className="fixed inset-x-3 top-3 z-50 mx-auto max-w-xl rounded-lg border border-border bg-background p-3 text-sm shadow-lg"
    >
      <div className="flex items-start gap-3">
        <p className="flex-1">{t("legalAcceptance.notice.text", { date })}</p>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t("legalAcceptance.notice.dismiss")}
          className="rounded-[6px] p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {expanded && summary ? (
        <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-line text-muted-foreground">
          {summary}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {summary ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {t("legalAcceptance.notice.details")}
          </Button>
        ) : null}
        <Button type="button" size="sm" onClick={() => void onAccept()} disabled={accept.isPending}>
          {t("legalAcceptance.notice.acceptNow")}
        </Button>
      </div>
    </aside>
  );
}
