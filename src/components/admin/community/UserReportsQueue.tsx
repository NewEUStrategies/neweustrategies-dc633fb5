// Kolejka otwartych zgłoszeń użytkowników. Kopia zgłoszonej wiadomości to jedyna
// droga redakcji do treści prywatnej rozmowy, dlatego usunięcie wiadomości stoi
// tutaj, a nie na liście rozmów. Reguły egzekwuje baza; ten widok mówi z góry,
// czego odmówi, i tłumaczy odmowę na zwykły tekst.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { ReportedMessageCopy } from "@/components/admin/community/ReportedMessageCopy";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import {
  fetchUserReports,
  removeReportedMessage,
  reportConflict,
  reportedMessageOf,
  reportErrorKey,
  resolveUserReport,
  USER_REPORTS_ANCHOR,
  type UserReportRow,
} from "@/lib/admin/network";

const REASON_LABEL_KEYS: Record<string, string> = {
  spam: "adminCommunity.overview.reasonSpam",
  harassment: "adminCommunity.overview.reasonHarassment",
  impersonation: "adminCommunity.overview.reasonImpersonation",
  inappropriate: "adminCommunity.overview.reasonInappropriate",
  other: "adminCommunity.overview.reasonOther",
};

type Resolution = "resolved" | "dismissed";

export function UserReportsQueue() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [toRemove, setToRemove] = useState<string | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());

  const reportsQ = useQuery({
    queryKey: ["admin-user-reports", "open"],
    queryFn: () => fetchUserReports("open"),
    staleTime: 15_000,
  });
  // Odmowa „nie ma takiego zgłoszenia" znaczy, że lista na ekranie jest
  // nieaktualna, więc odświeżamy ją także po błędzie.
  const refreshQueue = () => {
    void qc.invalidateQueries({ queryKey: ["admin-user-reports"] });
    void qc.invalidateQueries({ queryKey: ["admin-community-conversations"] });
  };
  const resolveM = useMutation({
    mutationFn: ({ id, action }: { id: string; action: Resolution }) =>
      resolveUserReport(id, action),
    onSuccess: () => toast.success(t("adminCommunity.overview.reportResolved")),
    onError: (error) => toast.error(t(reportErrorKey(error, "resolve"))),
    onSettled: refreshQueue,
  });
  const removeM = useMutation({
    mutationFn: removeReportedMessage,
    onSuccess: (_result, messageId) => {
      setRemoved((ids) => new Set(ids).add(messageId));
      toast.success(t("adminCommunity.overview.messageRemoved"));
    },
    onError: (error) => toast.error(t(reportErrorKey(error, "remove"))),
    onSettled: refreshQueue,
  });

  const reports = reportsQ.data;
  const total = reports?.[0]?.total_count ?? 0;

  // Odnośnik z listy rozmów prowadzi do kolejki. Przeglądarka przewija do kotwicy,
  // zanim dojadą dane powyżej, i zostaje na górze strony - przewijamy, gdy
  // kolejka jest już gotowa.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const settled = reportsQ.isFetched;
  useEffect(() => {
    if (settled && window.location.hash === `#${USER_REPORTS_ANCHOR}`) {
      headingRef.current?.scrollIntoView({ block: "start" });
    }
  }, [settled]);

  return (
    <div>
      <h3
        ref={headingRef}
        id={USER_REPORTS_ANCHOR}
        className="mb-2 flex scroll-mt-32 items-center gap-2 text-sm font-medium"
      >
        <Flag className="w-4 h-4" aria-hidden="true" />
        {t("adminCommunity.overview.userReports")}
        {total > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-destructive px-1.5 text-[11px] font-semibold text-destructive-foreground">
            {total}
          </span>
        )}
      </h3>
      {!reports ? (
        reportsQ.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            {t("adminCommunity.overview.reportsFailed")}
            <Button size="sm" variant="outline" onClick={() => reportsQ.refetch()}>
              {t("adminCommunity.overview.retry")}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("adminCommunity.overview.reportsLoading")}
          </p>
        )
      ) : reports.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("adminCommunity.overview.noOpenReports")}
        </p>
      ) : (
        <>
          <ul className="space-y-2">
            {reports.map((report) => (
              <UserReportItem
                key={report.id}
                report={report}
                viewerId={user?.id ?? null}
                busy={resolveM.isPending || removeM.isPending}
                messageRemoved={report.message_id !== null && removed.has(report.message_id)}
                onResolve={(action) => resolveM.mutate({ id: report.id, action })}
                onRemove={setToRemove}
              />
            ))}
          </ul>
          {total > reports.length && (
            <p className="mt-2 text-xs text-muted-foreground">
              {t("adminCommunity.overview.reportsShown", { shown: reports.length, total })}
            </p>
          )}
        </>
      )}
      <ConfirmDialog
        state={
          toRemove
            ? {
                title: t("adminCommunity.overview.removeMessageTitle"),
                description: t("adminCommunity.overview.removeMessageBody"),
                confirmLabel: t("adminCommunity.overview.removeMessage"),
                destructive: true,
                onConfirm: () => removeM.mutate(toRemove),
              }
            : null
        }
        onOpenChange={(open) => {
          if (!open) setToRemove(null);
        }}
      />
    </div>
  );
}

function UserReportItem({
  report,
  viewerId,
  busy,
  messageRemoved,
  onResolve,
  onRemove,
}: {
  report: UserReportRow;
  viewerId: string | null;
  busy: boolean;
  messageRemoved: boolean;
  onResolve: (action: Resolution) => void;
  onRemove: (messageId: string) => void;
}) {
  const { t } = useTranslation();
  const message = reportedMessageOf(report);
  const messageId = report.message_id;
  const conflict = reportConflict(report, viewerId);
  const reasonKey = REASON_LABEL_KEYS[report.reason];
  return (
    <li className="rounded-lg border border-border/60 bg-muted/30 p-3">
      <p className="text-sm font-medium">
        {report.reporter_name ?? t("adminCommunity.overview.reporterHidden")} →{" "}
        {report.reported_name}
        <span className="ml-2 rounded-[6px] bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
          {reasonKey ? t(reasonKey) : report.reason}
        </span>
      </p>
      {report.details && (
        <p className="mt-0.5 break-words text-xs text-muted-foreground">{report.details}</p>
      )}
      {message && <ReportedMessageCopy message={message} />}
      {conflict ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {t(
            conflict === "reported"
              ? "adminCommunity.overview.conflictReported"
              : "adminCommunity.overview.conflictReporter",
          )}
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onResolve("resolved")}>
            {t("adminCommunity.overview.resolve")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onResolve("dismissed")}>
            {t("adminCommunity.overview.dismiss")}
          </Button>
          {messageRemoved ? (
            <span className="text-xs text-muted-foreground">
              {t("adminCommunity.overview.messageRemoved")}
            </span>
          ) : (
            // Usunąć wiadomość może tylko ten, kto widzi jej kopię.
            messageId &&
            message &&
            !message.restricted && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive sm:ml-auto"
                disabled={busy}
                onClick={() => onRemove(messageId)}
              >
                {t("adminCommunity.overview.removeMessage")}
              </Button>
            )
          )}
        </div>
      )}
    </li>
  );
}
