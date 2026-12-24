// Panel `/admin/expert-requests` - przegląd i rozstrzyganie „Zapytań do
// eksperta" całego obszaru roboczego. Autoryzację, granicę tenanta i przejścia
// statusu egzekwuje RPC (`resolve_expert_request`, SECURITY DEFINER); panel
// tylko relayuje intencję i tłumaczy odmowę na klucz i18n.
import { Navigate, createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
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
  head: () => ({
    meta: [
      { title: "Zapytania do ekspertów - Admin" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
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
  const { t } = useTranslation();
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
      <header>
        <h1 className="text-xl font-bold uppercase italic tracking-tight text-foreground">
          {t("expertRequest.admin.title")}
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">{t("expertRequest.admin.subtitle")}</p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={filterId}
          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
        >
          {t("expertRequest.admin.filter")}
        </label>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger id={filterId} className="h-9 w-56 rounded-[6px]">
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
                  {row.status === "declined" && row.decline_reason && (
                    <p className="mt-1 whitespace-pre-line break-words text-xs">
                      <span className="font-semibold">
                        {t("expertRequest.inbox.declineReason")}:{" "}
                      </span>
                      {row.decline_reason}
                    </p>
                  )}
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
                        className="rounded-[6px]"
                        disabled={resolve.isPending}
                        onClick={() => setDeclining(row)}
                      >
                        {t("expertRequest.actions.decline")}
                      </Button>
                      <Button
                        size="sm"
                        className="rounded-[6px]"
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
                <TableCell colSpan={4} className="text-center text-xs text-muted-foreground">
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
