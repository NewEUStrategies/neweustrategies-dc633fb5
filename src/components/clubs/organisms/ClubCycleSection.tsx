// Cykle pracy na stronie harmonogramu: bieżący, zaplanowane i archiwum.
//
// Osobno od `ClubSchedule`, bo tamten kończy się wcześniej przy błędzie
// i pustej liście etapów, a cykl istnieje niezależnie od etapów.
import { lazy, Suspense, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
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
import { ClubCycleCard } from "@/components/clubs/molecules/ClubCycleCard";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import { closedCycles, isCycleRunning, openCycles, type ClubCycle } from "@/lib/clubs/cycleTypes";
import { useClubCycles, useDeleteClubCycle } from "@/lib/clubs/useClubCycles";
import { useClubMilestones } from "@/lib/clubs/useClubWorkspace";

const ClubCycleDialog = lazy(() =>
  import("@/components/clubs/molecules/ClubCycleDialog").then((m) => ({
    default: m.ClubCycleDialog,
  })),
);

/** Dłuższe archiwum startuje zwinięte, żeby nie zepchnąć etapów poza ekran. */
const ARCHIVE_OPEN_MAX = 3;

export function ClubCycleSection({
  clubId,
  clubSlug,
  canManage,
}: {
  clubId: string;
  clubSlug: string;
  canManage: boolean;
}) {
  const { t } = useTranslation();
  const cyclesQ = useClubCycles(clubId);
  // Ta sama lista, którą rysuje `ClubSchedule` pod spodem (wspólny cache):
  // sekcja wchodzi razem z nią, więc nie spycha gotowych etapów w dół.
  const milestonesQ = useClubMilestones(clubId);
  const remove = useDeleteClubCycle(clubId);
  // `null` = nowy cykl, `undefined` = formularz zamknięty.
  const [editing, setEditing] = useState<ClubCycle | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<ClubCycle | null>(null);
  // Fokus po usunięciu cyklu i po zapisie, który przeniósł kartę do innej
  // części: przycisku, który otworzył okno, już wtedy nie ma.
  const addRef = useRef<HTMLButtonElement>(null);
  const deletedRef = useRef(false);

  if (milestonesQ.isPending || cyclesQ.isPending) return null;
  if (cyclesQ.data === undefined) {
    return <ClubErrorNotice onRetry={() => void cyclesQ.refetch()} />;
  }
  const { available, rows } = cyclesQ.data;
  // Klub, który nie prowadzi cykli, nie musi tego ogłaszać każdemu czytelnikowi.
  if (!available || (rows.length === 0 && !canManage)) return null;

  const running = rows.filter(isCycleRunning);
  const planned = openCycles(rows).filter((cycle) => !isCycleRunning(cycle));
  const closed = closedCycles(rows);

  const card = (cycle: ClubCycle) => {
    const editable = canManage && cycle.can_manage;
    return (
      <ClubCycleCard
        key={cycle.id}
        clubId={clubId}
        clubSlug={clubSlug}
        cycle={cycle}
        onEdit={editable ? () => setEditing(cycle) : undefined}
        // Rozpoczęty i zamknięty cykl zostaje w archiwum - baza też go nie usunie.
        onDelete={editable && cycle.status === "planned" ? () => setDeleting(cycle) : undefined}
      />
    );
  };

  return (
    <section aria-labelledby="club-cycles-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="club-cycles-title" className="text-lg font-semibold">
          {t("club.cycle.title")}
        </h2>
        {canManage ? (
          <Button ref={addRef} size="sm" variant="outline" onClick={() => setEditing(null)}>
            <Plus aria-hidden="true" />
            {t("club.cycle.add")}
          </Button>
        ) : null}
      </div>

      {running.length > 0 ? (
        running.map(card)
      ) : (
        <p className="text-sm text-muted-foreground">{t("club.cycle.none")}</p>
      )}

      {planned.length > 0 ? (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">{t("club.cycle.planned")}</h3>
          {planned.map(card)}
        </div>
      ) : null}

      {closed.length > 0 ? (
        // Rozwinięte tylko wtedy, gdy nic nie trwa: inaczej pod ręką mają być
        // bieżący cykl i etapy, a nie to, co klub już skończył. Wyjątek: ktoś
        // przyszedł z powiadomienia i pytanie o zgodę czeka w zamkniętym cyklu.
        <details
          open={
            closed.some((cycle) => cycle.my_role_pending) ||
            (closed.length === rows.length && closed.length <= ARCHIVE_OPEN_MAX)
          }
        >
          <summary className="cursor-pointer py-2 text-sm font-semibold">
            {t("club.cycle.archive")} ({closed.length})
          </summary>
          <div className="space-y-3">{closed.map(card)}</div>
        </details>
      ) : rows.length > 0 ? (
        <p className="text-sm text-muted-foreground">{t("club.cycle.archiveEmpty")}</p>
      ) : null}

      {/* Formularz ciągnie listy członków, dokumentów i dyskusji - otwiera się
          rzadko, więc jego kod przyjeżdża dopiero po kliknięciu. */}
      {editing !== undefined ? (
        <Suspense fallback={null}>
          <ClubCycleDialog
            clubId={clubId}
            initial={editing}
            fallbackFocusRef={addRef}
            onClose={() => setEditing(undefined)}
          />
        </Suspense>
      ) : null}

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            if (!deletedRef.current) return;
            deletedRef.current = false;
            event.preventDefault();
            addRef.current?.focus({ preventScroll: true });
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t("club.cycle.form.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("club.cycle.form.deleteLead")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("club.eventForm.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              // Do czasu świeżej listy usunięty cykl jeszcze na niej stoi.
              disabled={remove.isPending}
              onClick={() => {
                if (deleting === null) return;
                deletedRef.current = true;
                remove.mutate(deleting.id, {
                  onSuccess: () => toast.success(t("club.cycle.form.deleted")),
                  onError: () => toast.error(t("club.cycle.error.save")),
                });
              }}
            >
              {t("club.eventForm.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
