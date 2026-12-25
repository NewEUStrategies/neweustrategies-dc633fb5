// /admin/community/chat - rozmowy najemcy w liczbach. Rozmowy są prywatne, więc
// baza oddaje redakcji sam ich obraz statystyczny (`admin_list_conversations`):
// bez treści, tytułów i uczestników. Zgłoszone wiadomości ma kolejka zgłoszeń
// na /admin/community.
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fetchAdminConversations, type AdminConversation } from "@/lib/admin/community";
import { USER_REPORTS_ANCHOR } from "@/lib/admin/network";
import { adminPageHead } from "@/lib/adminPageHead";
import { formatDateTime, formatDateTimeAttr, formatNumber } from "@/lib/i18n/format";
import { ensureI18n as ensureAdminCommunityI18n } from "@/lib/i18n-admin-community";

export const Route = createFileRoute("/admin/community/chat")({
  head: () =>
    adminPageHead(
      "Rozmowy w czacie - Społeczność",
      "Liczba osób i wiadomości, ostatnia aktywność i otwarte zgłoszenia, bez wglądu w treść rozmów. Panel administracyjny New European Strategies.",
    ),
  component: AdminCommunityChat,
});

const DAY_SECONDS = 86_400;

function AdminCommunityChat() {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const conversationsQ = useQuery({
    queryKey: ["admin-community-conversations", page, pageSize],
    queryFn: () => fetchAdminConversations({ page, pageSize }),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const conversations = conversationsQ.data;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={t("adminCommunity.chat.title")}
        description={
          <>
            {t("adminCommunity.chat.privacyNote")}{" "}
            <Link
              to="/admin/community"
              hash={USER_REPORTS_ANCHOR}
              className="font-medium text-foreground underline underline-offset-4"
            >
              {t("adminCommunity.chat.reportsLink")}
            </Link>
          </>
        }
      />

      <Card>
        <CardContent className="p-0">
          {!conversations ? (
            conversationsQ.isError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 p-6 text-sm text-destructive"
              >
                {t("adminCommunity.chat.loadFailed")}
                <Button size="sm" variant="outline" onClick={() => conversationsQ.refetch()}>
                  {t("adminCommunity.chat.retry")}
                </Button>
              </div>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">
                {t("adminCommunity.chat.loading")}
              </p>
            )
          ) : conversations.rows.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("adminCommunity.chat.empty")}</p>
          ) : (
            <>
              <ConversationsTable rows={conversations.rows} />
              <AdminPagination
                page={page}
                pageSize={pageSize}
                total={conversations.total}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ConversationsTable({ rows }: { rows: AdminConversation[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <Table className="min-w-[44rem]">
      <caption className="sr-only">{t("adminCommunity.chat.title")}</caption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t("adminCommunity.chat.kind")}</TableHead>
          <TableHead scope="col">{t("adminCommunity.chat.people")}</TableHead>
          <TableHead scope="col">{t("adminCommunity.chat.messages")}</TableHead>
          <TableHead scope="col">{t("adminCommunity.chat.lastActivity")}</TableHead>
          <TableHead scope="col">{t("adminCommunity.chat.disappearing")}</TableHead>
          <TableHead scope="col">{t("adminCommunity.chat.openReports")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="font-medium">
              {t(
                row.kind === "group"
                  ? "adminCommunity.chat.kindCircle"
                  : "adminCommunity.chat.kindDirect",
              )}
            </TableCell>
            <TableCell className="tabular-nums">
              {formatNumber(row.participant_count, lang)}
            </TableCell>
            <TableCell className="tabular-nums">{formatNumber(row.message_count, lang)}</TableCell>
            <TableCell>
              {row.last_message_at ? (
                <time dateTime={formatDateTimeAttr(row.last_message_at)}>
                  {formatDateTime(row.last_message_at, lang)}
                </time>
              ) : (
                <span className="text-muted-foreground">{t("adminCommunity.chat.noActivity")}</span>
              )}
            </TableCell>
            <TableCell>
              {row.message_ttl_seconds ? (
                t("adminCommunity.chat.disappearAfter", {
                  count: Math.round(row.message_ttl_seconds / DAY_SECONDS),
                })
              ) : (
                <span className="text-muted-foreground">
                  {t("adminCommunity.chat.disappearOff")}
                </span>
              )}
            </TableCell>
            <TableCell className="tabular-nums">
              {row.open_reports > 0 ? (
                <Link
                  to="/admin/community"
                  hash={USER_REPORTS_ANCHOR}
                  aria-label={t("adminCommunity.chat.openReportsLink", { count: row.open_reports })}
                  className="inline-flex min-h-6 min-w-6 items-center font-semibold text-destructive underline underline-offset-4"
                >
                  {formatNumber(row.open_reports, lang)}
                </Link>
              ) : (
                formatNumber(0, lang)
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
