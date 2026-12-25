// Panel `/admin/expert-requests` - przegląd i rozstrzyganie „Zapytań do
// eksperta" całego obszaru roboczego. Autoryzację, granicę tenanta i przejścia
// statusu egzekwuje RPC (`resolve_expert_request`, SECURITY DEFINER); panel
// tylko relayuje intencję i tłumaczy odmowę na klucz i18n.
import { Navigate, createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminPageHead } from "@/lib/adminPageHead";
import { formatDateTime, formatDateTimeAttr } from "@/lib/i18n/format";
import { useAuth } from "@/hooks/useAuth";
import { ExpertRequestDeclineDialog } from "@/components/chat/ExpertRequestDeclineDialog";
import { ExpertRequestStatusBadge } from "@/components/chat/ExpertRequestCard";
import {
  useAdminExpertRequests,
  useResolveExpertRequest,
  type AdminExpertRequestRow,
} from "@/lib/chat/useExpertRequests";
import { expertRequestErrorI18nKey } from "@/lib/chat/expertRequestErrors";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";

export const Route = createFileRoute("/admin/expert-requests")({
  ssr: false,
  head: () =>
    adminPageHead("Zapytania do ekspertów", "Kolejka sformalizowanych zapytań do ekspertów."),
  component: AdminExpertRequests,
});

/** Ukrycie pozycji w menu niczego nie chroni: baza wpuszcza tu tylko super_admina. */
function AdminExpertRequests() {
  const { isSuperAdmin, loading } = useAuth();
  if (loading) return null;
  return isSuperAdmin ? <ExpertRequestsPanel /> : <Navigate to="/admin" />;
}

const STATUSES = ["pending", "approved", "declined", "answered", "cancelled"] as const;

function ExpertRequestsPanel() {
  ensureExpertRequestI18n();
  const { t, i18n } = useTranslation();
  const filterId = useId();
  const [status, setStatus] = useState<string>("pending");
  const [declining, setDeclining] = useState<AdminExpertRequestRow | null>(null);
  const q = useAdminExpertRequests(status === "all" ? null : status);
  const resolve = useResolveExpertRequest();
  const rows = q.data?.pages.flat() ?? [];
  const total = rows[0]?.total_count ?? 0;

  function act(row: AdminExpertRequestRow, action: "approve" | "decline", note?: string) {
    resolve.mutate(
      { requestId: row.id, action, ...(note ? { note } : {}) },
      {
        onSuccess: () => {
          setDeclining(null);
          toast.success(
            t(
              action === "approve"
                ? "expertRequest.admin.doneApprove"
                : "expertRequest.confirmDecline.doneToast",
            ),
          );
        },
        onError: (error) => {
          toast.error(t(expertRequestErrorI18nKey(error)));
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <AdminPageHeader
        title={t("expertRequest.admin.title")}
        description={t("expertRequest.admin.subtitle")}
      />

      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={filterId}
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          {t("expertRequest.admin.filter")}
        </label>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger id={filterId} className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("expertRequest.admin.filterAll")}</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`expertRequest.status.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {q.isSuccess && (
          <span role="status" className="text-xs text-muted-foreground">
            {t("expertRequest.admin.countTotal", { count: total })}
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded-[6px] border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("expertRequest.admin.columnPeople")}</TableHead>
              <TableHead>{t("expertRequest.fields.subject")}</TableHead>
              <TableHead>{t("expertRequest.admin.columnSent")}</TableHead>
              {/* Ta sama etykieta wymiaru „status”, co filtr nad tabelą. */}
              <TableHead>{t("expertRequest.admin.filter")}</TableHead>
              <TableHead className="text-right">{t("expertRequest.admin.columnActions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="min-w-40 align-top text-xs">
                  <Person label={t("expertRequest.inbox.from")} name={row.sender_name} />
                  <Person label={t("expertRequest.inbox.to")} name={row.recipient_name} />
                </TableCell>
                <TableCell className="min-w-56 max-w-md align-top">
                  <p className="break-words text-sm font-semibold">{row.subject}</p>
                  <p className="mt-0.5 whitespace-pre-line break-words text-xs text-muted-foreground">
                    {row.reason}
                  </p>
                  {row.questions.length > 0 && (
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                        {t("expertRequest.inbox.questions")} ({row.questions.length})
                      </summary>
                      <ol className="m-0 mt-1 list-decimal space-y-0.5 pl-5">
                        {row.questions.map((question, index) => (
                          <li key={index} className="break-words">
                            {question}
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                  {row.status === "declined" && row.decline_reason && (
                    <p className="mt-1 whitespace-pre-line break-words text-xs">
                      <span className="font-semibold">
                        {t("expertRequest.inbox.declineReason")}:{" "}
                      </span>
                      {row.decline_reason}
                    </p>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap align-top text-xs tabular-nums text-muted-foreground">
                  <time dateTime={formatDateTimeAttr(row.created_at)}>
                    {formatDateTime(row.created_at, i18n.language)}
                  </time>
                </TableCell>
                <TableCell className="align-top">
                  <ExpertRequestStatusBadge status={row.status} />
                </TableCell>
                <TableCell className="text-right align-top">
                  {row.status === "pending" && (
                    <div className="flex justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={resolve.isPending}
                        onClick={() => setDeclining(row)}
                      >
                        {t("expertRequest.actions.decline")}
                      </Button>
                      <Button
                        size="sm"
                        disabled={resolve.isPending}
                        onClick={() => act(row, "approve")}
                      >
                        {t("expertRequest.admin.approve")}
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-xs text-muted-foreground">
                  <EmptyState
                    loading={q.isPending}
                    error={q.error}
                    onRetry={() => void q.refetch()}
                  />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {q.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          className="self-center rounded-[6px]"
          disabled={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        >
          {t("expertRequest.admin.loadMore")}
        </Button>
      )}

      {declining && (
        <ExpertRequestDeclineDialog
          subject={declining.subject}
          busy={resolve.isPending}
          onClose={() => setDeclining(null)}
          onConfirm={(reason) => act(declining, "decline", reason.trim())}
        />
      )}
    </div>
  );
}

function Person({ label, name }: { label: string; name: string | null }) {
  const { t } = useTranslation();
  return (
    <p className="break-words">
      <span className="text-muted-foreground">{label} </span>
      <span className="font-semibold">{name ?? t("expertRequest.unknownPerson")}</span>
    </p>
  );
}

/** Pusta tabela, brak odpowiedzi i brak uprawnień to trzy różne wiadomości. */
function EmptyState({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  if (loading) return <span role="status">{t("expertRequest.box.loading")}</span>;
  if (!error) return <span>{t("expertRequest.admin.empty")}</span>;
  const key = expertRequestErrorI18nKey(error);
  const forbidden = key === "expertRequest.error.forbidden";
  return (
    <span role="alert" className="inline-flex flex-wrap items-center justify-center gap-2 py-2">
      {t(forbidden ? key : "expertRequest.box.loadError")}
      {!forbidden && (
        <Button size="sm" variant="outline" className="rounded-[6px]" onClick={onRetry}>
          {t("expertRequest.box.retry")}
        </Button>
      )}
    </span>
  );
}
