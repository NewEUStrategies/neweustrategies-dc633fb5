// Panel `/admin/expert-requests` - przegląd i rozstrzyganie „Zapytań do
// eksperta" całego obszaru roboczego. Autoryzację, granicę tenanta i przejścia
// statusu egzekwuje RPC (`resolve_expert_request`, SECURITY DEFINER); panel
// tylko relayuje intencję i tłumaczy odmowę na klucz i18n.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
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
import {
  useAdminExpertRequests,
  useResolveExpertRequest,
  type ExpertRequestRow,
} from "@/lib/chat/useExpertRequests";
import { expertRequestErrorI18nKey, expertRequestErrorKey } from "@/lib/chat/expertRequestErrors";
import { usePeerProfiles } from "@/lib/chat/useConversations";
import { formatDateTime } from "@/lib/i18n/format";
import { EXPERT_REQUEST_RESULT_STATUS } from "@/lib/chat/expertRequestStatus";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";
import { adminPageHead } from "@/lib/adminPageHead";

export const Route = createFileRoute("/admin/expert-requests")({
  ssr: false,
  head: () =>
    adminPageHead("Zapytania do ekspertów", "Kolejka sformalizowanych zapytań do ekspertów."),
  component: AdminExpertRequests,
});

const STATUSES = ["pending", "approved", "declined", "answered", "cancelled"] as const;

type AdminAction = "approve" | "decline";

function AdminExpertRequests() {
  ensureExpertRequestI18n();
  const { t, i18n } = useTranslation();
  const filterId = useId();
  const [status, setStatus] = useState<string>("pending");
  const q = useAdminExpertRequests(status === "all" ? null : status);
  const resolve = useResolveExpertRequest();
  const rows = q.data ?? [];
  const people = usePeerProfiles(rows.flatMap((row) => [row.sender_id, row.recipient_id]));

  async function act(row: ExpertRequestRow, action: AdminAction) {
    try {
      const res = await resolve.mutateAsync({ requestId: row.id, action });
      toast.success(
        t(`expertRequest.status.${res?.status ?? EXPERT_REQUEST_RESULT_STATUS[action]}`),
      );
    } catch (error) {
      toast.error(t(expertRequestErrorI18nKey(error)));
    }
  }

  const person = (id: string) => (
    <Link to="/admin/users/$id" params={{ id }} className="font-medium hover:underline">
      {people.data?.get(id)?.display_name || t("expertRequest.admin.hiddenPerson")}
    </Link>
  );

  return (
    <div>
      <AdminPageHeader
        title={t("expertRequest.admin.title")}
        description={t("expertRequest.admin.subtitle")}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor={filterId} className="text-[13px] font-medium">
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
        {q.data ? (
          <span className="ml-auto text-muted-foreground">
            {t("expertRequest.admin.countTotal", { count: rows.length })}
          </span>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card p-0!">
        {q.isError && expertRequestErrorKey(q.error) === "forbidden" ? (
          <p role="alert" className="m-0 p-8 text-center text-muted-foreground">
            {t("expertRequest.admin.noAccess")}
          </p>
        ) : q.isError ? (
          <AdminLoadError
            message={t("expertRequest.admin.loadFailed")}
            onRetry={() => void q.refetch()}
            retrying={q.isFetching}
          />
        ) : (
          <Table aria-busy={q.isPending || undefined}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("expertRequest.fields.subject")}</TableHead>
                <TableHead>{t("expertRequest.admin.columnPeople")}</TableHead>
                <TableHead>{t("expertRequest.admin.columnSent")}</TableHead>
                {/* Ta sama etykieta wymiaru „status”, co filtr nad tabelą. */}
                <TableHead>{t("expertRequest.admin.filter")}</TableHead>
                <TableHead className="text-right">
                  {t("expertRequest.admin.columnActions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="max-w-md align-top">
                    <p className="m-0 font-semibold">{row.subject}</p>
                    <p className="m-0 mt-0.5 text-muted-foreground">{row.reason}</p>
                    {row.questions.length > 0 ? (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                          {t("expertRequest.inbox.questions")} ({row.questions.length})
                        </summary>
                        <ol className="m-0 mt-1 list-decimal space-y-0.5 pl-5">
                          {row.questions.map((question, index) => (
                            <li key={index}>{question}</li>
                          ))}
                        </ol>
                      </details>
                    ) : null}
                  </TableCell>
                  <TableCell className="align-top">
                    {person(row.sender_id)}
                    <span aria-hidden="true" className="px-1.5 text-muted-foreground">
                      →
                    </span>
                    {person(row.recipient_id)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap align-top tabular-nums text-muted-foreground">
                    {formatDateTime(row.created_at, i18n.language)}
                  </TableCell>
                  <TableCell className="align-top">
                    <span className="inline-flex h-6 items-center whitespace-nowrap rounded-md border border-border px-2 text-[12px] font-medium leading-none">
                      {t(`expertRequest.status.${row.status}`)}
                    </span>
                  </TableCell>
                  <TableCell className="align-top">
                    {row.status === "pending" && (
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          disabled={resolve.isPending}
                          onClick={() => act(row, "decline")}
                        >
                          {t("expertRequest.actions.decline")}
                        </Button>
                        <Button disabled={resolve.isPending} onClick={() => act(row, "approve")}>
                          {t("expertRequest.actions.approve")}
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    {q.isPending ? t("admin.loading") : t("expertRequest.admin.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
