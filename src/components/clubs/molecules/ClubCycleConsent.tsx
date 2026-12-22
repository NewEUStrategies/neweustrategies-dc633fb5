// Molekuła: zgoda osoby na rolę w cyklu.
//
// Prowadzący tylko proponuje; nazwisko pokazuje się członkom dopiero po zgodzie
// tej osoby, a zgodę można wycofać w każdej chwili, także po zamknięciu cyklu.
// Odpowiedź dotyczy OBU ról naraz (tak liczy ją baza), dlatego odmowa osoby,
// która jedną rolę już ma, przechodzi przez to samo okno co wycofanie zgody.
import { useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { useAuth } from "@/hooks/useAuth";
import { cycleRolesOf, type ClubCycle } from "@/lib/clubs/cycleTypes";
import { useRespondClubCycleRole } from "@/lib/clubs/useClubCycles";
import { cn } from "@/lib/utils";

export function ClubCycleConsent({
  clubId,
  cycle,
  homeRef,
  compact = false,
  className,
}: {
  clubId: string;
  cycle: ClubCycle;
  /** Dokąd idzie fokus, gdy odpowiedź zabierze przyciski, na których stał. */
  homeRef: RefObject<HTMLElement | null>;
  /**
   * Pasek w klubie: samo pytanie, krótszym tekstem, w jednym rzędzie
   * z przyciskami. Nazwa roli i wycofanie zgody stoją w harmonogramie.
   */
  compact?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const respond = useRespondClubCycleRole(clubId);
  const [confirming, setConfirming] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Okno zamknięte odpowiedzią, a nie „Anuluj": przycisku, który je otworzył,
  // zaraz nie będzie, więc oddanie mu fokusu zgubiłoby miejsce na stronie.
  const answeredRef = useRef(false);

  const viewerId = user?.id ?? null;
  const offered = cycleRolesOf(cycle, viewerId, false);
  const accepted = cycleRolesOf(cycle, viewerId, true);
  const pending = viewerId !== null && cycle.my_role_pending;
  if (!pending && (compact || accepted.length === 0)) return null;

  const goHome = (): void => homeRef.current?.focus({ preventScroll: true });
  /** Fokus wraca tylko wtedy, gdy nikt go już nie ma albo zaraz go straci. */
  const reclaimFocus = (buttonsStay: boolean): void => {
    const active = document.activeElement;
    if (active === null || active === document.body) goHome();
    else if (!buttonsStay && rootRef.current?.contains(active)) goHome();
  };

  const answer = (accept: boolean): void => {
    if (respond.isPending) return;
    respond.mutate(
      { cycleId: cycle.id, accept },
      {
        onSuccess: () => {
          toast.success(t(accept ? "club.cycle.role.accepted" : "club.cycle.role.declined"));
          reclaimFocus(false);
        },
        onError: () => {
          toast.error(t("club.cycle.error.save"));
          reclaimFocus(true);
        },
      },
    );
  };

  return (
    <div
      ref={rootRef}
      data-testid="club-cycle-consent"
      className={cn("flex flex-wrap items-center gap-2 sm:flex-nowrap", className)}
    >
      {pending ? (
        <>
          <p className="min-w-0 basis-full text-xs sm:flex-1 sm:basis-auto">
            {!compact && offered.length > 0 ? (
              <span className="font-semibold">
                {offered.map((role) => t(`club.cycle.form.${role}`)).join(", ")}.{" "}
              </span>
            ) : null}
            {t(compact ? "club.cycle.role.askShort" : "club.cycle.role.ask")}
          </p>
          <Button size="sm" disabled={respond.isPending} onClick={() => answer(true)}>
            {t("club.cycle.role.accept")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={respond.isPending}
            onClick={() => (accepted.length > 0 ? setConfirming(true) : answer(false))}
          >
            {t("club.cycle.role.decline")}
          </Button>
        </>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={respond.isPending}
          onClick={() => setConfirming(true)}
        >
          {t("club.cycle.role.withdraw")}
        </Button>
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            if (!answeredRef.current) return;
            answeredRef.current = false;
            event.preventDefault();
            goHome();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t("club.cycle.role.withdraw")}</AlertDialogTitle>
            <AlertDialogDescription>{t("club.cycle.role.withdrawHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("club.eventForm.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                answeredRef.current = true;
                answer(false);
              }}
            >
              {t("club.cycle.role.withdraw")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
