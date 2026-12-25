// Lista zaproszeń użytkowników - filtrowanie po statusie, ponowne wysłanie,
// wycofanie. Dostęp tylko dla admin/super_admin (RLS + server-fn check).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
// Klucze wyników wysyłki idą do `t()` dynamicznie (`invitationErrorKey`), więc
// bramka importów nakładek ich nie widzi - nakładka jest rejestrowana wprost,
// ale NAZWANYM `ensureI18n()` w komponencie, nie importem side-effectowym:
// splitter TanStacka zostawia import bez referencji w niedzielonej części
// pliku trasy, a ta jedzie w chunku wejściowym każdej strony publicznej
// (`i18n-admin-users`, 15 kB źródeł, siedział w `app-initial`).
import { ensureI18n as ensureAdminUsersI18n } from "@/lib/i18n-admin-users";
import { adminActionErrorText, adminDenialKey } from "@/lib/admin/adminActionErrors";
import { INVITATION_ERROR_GENERIC_KEY, invitationErrorKey } from "@/lib/admin/invitationErrors";
import type { LinkOutcome, RoleOutcome } from "@/lib/admin/invitationRoleGrant";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertTriangle, CheckCircle2, Clock, Mail, Search, Users } from "@/lib/lucide-shim";
import {
  listInvitations,
  sendInvitation,
  revokeInvitation,
} from "@/lib/admin/invitations.functions";
import { invalidateAdminUsers } from "@/lib/admin/usersDirectory";
import { adminToast } from "@/lib/adminToasts";
import { ensureI18n as ensureAdminMiscRoutesI18n } from "@/lib/i18n-admin-misc-routes";
export const Route = createFileRoute("/admin/users/invitations")({
  component: InvitationsPage,
  head: () => ({
    meta: [
      { title: "Zaproszenia użytkowników | New European Strategies" },
      { name: "description", content: "Statusy zaproszeń i aktywacji kont użytkowników." },
      { property: "og:title", content: "Zaproszenia użytkowników | New European Strategies" },
      { property: "og:description", content: "Statusy zaproszeń i aktywacji kont użytkowników." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

// Wynik wycofania mówi osobno o roli i o linku; brak klucza = nie ma o czym mówić.
const ROLE_OUTCOME_KEY: Record<RoleOutcome, string | null> = {
  removed: "adminMiscRoutes.invitations.revokeRoleRemoved",
  kept: "adminMiscRoutes.invitations.revokeRoleKept",
  unknown: "adminMiscRoutes.invitations.revokeRoleUnknown",
  otherInvitation: "adminMiscRoutes.invitations.revokeRoleOther",
  none: null,
};
const LINK_OUTCOME_KEY: Record<LinkOutcome, string | null> = {
  disabled: "adminMiscRoutes.invitations.revokeLinkDisabled",
  otherInvitation: "adminMiscRoutes.invitations.revokeLinkOther",
  unavailable: "adminMiscRoutes.invitations.revokeLinkUnavailable",
  notSent: null,
};

function InvitationsPage() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureAdminMiscRoutesI18n();
  ensureAdminUsersI18n();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const list = useServerFn(listInvitations);
  const resend = useServerFn(sendInvitation);
  const revoke = useServerFn(revokeInvitation);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  // Jedna akcja naraz: drugi klik w trakcie wysłałby drugą wiadomość.
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ["user-invitations"],
    queryFn: () => list(),
  });

  const doResend = async (id: string) => {
    setBusyId(id);
    try {
      const r = await resend({ data: { id } });
      if (r.ok) {
        toast.success(adminToast.sent());
        if (r.tempPassword)
          toast.info(t("adminMiscRoutes.invitations.passwordToast", { password: r.tempPassword }));
      } else toast.error(t(invitationErrorKey(r.error)));
    } catch (cause) {
      toast.error(adminActionErrorText(cause, t));
    } finally {
      setBusyId(null);
      void qc.invalidateQueries({ queryKey: ["user-invitations"] });
    }
  };

  const doRevoke = async (id: string) => {
    setBusyId(id);
    try {
      const result = await revoke({ data: { id } });
      const description = [
        ROLE_OUTCOME_KEY[result.roleOutcome],
        LINK_OUTCOME_KEY[result.linkOutcome],
      ]
        .flatMap((key) => (key ? [t(key, { role: result.role })] : []))
        .join(" ");
      // Rola albo link, które zostały, wymagają uwagi administratora.
      const attention = result.roleOutcome === "unknown" || result.linkOutcome === "unavailable";
      toast[attention ? "warning" : "success"](t("adminMiscRoutes.invitations.revokeDone"), {
        description: description || undefined,
        duration: 10_000,
      });
      invalidateAdminUsers(qc);
    } catch (cause) {
      const key =
        adminDenialKey(cause) ??
        invitationErrorKey(cause instanceof Error ? cause.message : String(cause));
      toast.error(
        t(key === INVITATION_ERROR_GENERIC_KEY ? "adminMiscRoutes.invitations.revokeFailed" : key),
      );
    } finally {
      setBusyId(null);
      void qc.invalidateQueries({ queryKey: ["user-invitations"] });
    }
  };

  const invitations = useMemo(() => data?.invitations ?? [], [data]);
  const stats = useMemo(
    () => ({
      all: invitations.length,
      waiting: invitations.filter((inv) => inv.status === "pending" || inv.status === "sent")
        .length,
      failed: invitations.filter((inv) => inv.status === "failed" || inv.send_count >= 5).length,
      accepted: invitations.filter((inv) => inv.status === "accepted" || inv.accepted_at).length,
    }),
    [invitations],
  );
  const visible = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return invitations.filter((inv) => {
      const activated = inv.status === "accepted" || Boolean(inv.accepted_at);
      const matchesStatus =
        status === "all" ||
        (status === "accepted" && activated) ||
        (status === "waiting" && (inv.status === "pending" || inv.status === "sent")) ||
        (status === "failed" && (inv.status === "failed" || inv.send_count >= 5)) ||
        (status === "revoked" && inv.status === "revoked");
      const matchesSearch =
        !q ||
        inv.email.toLocaleLowerCase().includes(q) ||
        (inv.display_name ?? "").toLocaleLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [invitations, search, status]);
  // Wycofanie ostatniego wiersza strony nie może zostawić pustej tabeli.
  const lastPage = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const pageRows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
          new Date(value),
        )
      : "-";

  const statusLabel = (value: string, activated: boolean) => {
    if (activated) return t("adminMiscRoutes.invitations.statusAccepted");
    return t(`adminMiscRoutes.invitations.status${value.charAt(0).toUpperCase()}${value.slice(1)}`);
  };
  const summaryCards = [
    { key: "all", value: stats.all, icon: Mail },
    { key: "waiting", value: stats.waiting, icon: Clock },
    { key: "failed", value: stats.failed, icon: AlertTriangle },
    { key: "accepted", value: stats.accepted, icon: Users },
  ];

  return (
    <div className="min-w-0 font-display">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">{t("adminMiscRoutes.invitations.pageTitle")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("adminMiscRoutes.invitations.intro")}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/admin/users">{t("adminMiscRoutes.invitations.allUsers")}</Link>
        </Button>
      </div>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(({ key, value, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setStatus(key);
              setPage(1);
            }}
            className="flex min-h-20 items-center gap-3 rounded-[6px] border border-border bg-card p-4 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-[6px] bg-muted">
              <Icon className="size-5" />
            </span>
            <span>
              {/* Nieznana liczba to kreska - „0" mówiłoby, że zaproszeń nie ma. */}
              <span className="block text-2xl font-semibold">{data ? value : "-"}</span>
              <span className="text-xs text-muted-foreground">
                {t(
                  `adminMiscRoutes.invitations.summary${key.charAt(0).toUpperCase()}${key.slice(1)}`,
                )}
              </span>
            </span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            aria-label={t("adminMiscRoutes.invitations.searchPlaceholder")}
            placeholder={t("adminMiscRoutes.invitations.searchPlaceholder")}
            className="pl-9"
          />
        </div>
        <Select
          value={status}
          onValueChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["all", "waiting", "failed", "accepted", "revoked"] as const).map((value) => (
              <SelectItem key={value} value={value}>
                {t(
                  `adminMiscRoutes.invitations.filter${value.charAt(0).toUpperCase()}${value.slice(1)}`,
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto rounded-[6px] border border-border bg-card">
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colName")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colEmail")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colRole")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colMode")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colStatus")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colCreated")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colSent")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colAccepted")}</th>
              <th className="text-left p-3">{t("adminMiscRoutes.invitations.colAttempts")}</th>
              <th className="text-right p-3">{t("adminMiscRoutes.invitations.colActions")}</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((inv) => {
              const activated = inv.status === "accepted" || Boolean(inv.accepted_at);
              const sendCount = inv.send_count ?? 0;
              const open = !activated && inv.status !== "revoked";
              const canSend = open && sendCount < 5;
              return (
                <tr key={inv.id} className="border-t border-border">
                  <td className="p-3">{inv.display_name}</td>
                  <td className="p-3 text-muted-foreground">{inv.email}</td>
                  <td className="p-3">
                    <Badge variant="outline">{inv.role}</Badge>
                  </td>
                  <td className="p-3 text-xs">{inv.mode}</td>
                  <td className="p-3">
                    <Badge
                      variant={
                        activated
                          ? "default"
                          : inv.status === "failed"
                            ? "destructive"
                            : "secondary"
                      }
                      className="gap-1 rounded-[6px]"
                    >
                      {activated && <CheckCircle2 className="size-3" />}
                      {statusLabel(inv.status, activated)}
                    </Badge>
                    {inv.last_error && (
                      // Widoczny tekst to zdanie dla administratora; surowy
                      // szczegół (np. odpowiedź serwera poczty) zostaje
                      // w podpowiedzi do diagnozy. Odmowa adresata ma tu
                      // zawsze jeden kod, więc podpowiedź niczego nie zdradza.
                      <div
                        className="text-[10px] text-destructive mt-1 max-w-[200px] truncate"
                        title={inv.last_error}
                      >
                        {t(invitationErrorKey(inv.last_error))}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">{date(inv.created_at)}</td>
                  <td className="p-3 text-xs text-muted-foreground">{date(inv.sent_at)}</td>
                  <td className="p-3 text-xs text-muted-foreground">{date(inv.accepted_at)}</td>
                  <td className="p-3">
                    <Badge
                      variant={sendCount >= 5 ? "destructive" : "outline"}
                      className="rounded-[6px] tabular-nums"
                    >
                      {sendCount} / 5
                    </Badge>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    {canSend && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId !== null}
                        onClick={() => void doResend(inv.id)}
                      >
                        {inv.status === "sent"
                          ? t("adminMiscRoutes.invitations.resend")
                          : t("adminMiscRoutes.invitations.send")}
                      </Button>
                    )}
                    {/* Wyczerpany limit wysyłek nie odbiera prawa do wycofania. */}
                    {open && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId !== null}
                        onClick={() => void doRevoke(inv.id)}
                      >
                        {t("adminMiscRoutes.invitations.revoke")}
                      </Button>
                    )}
                    {inv.auth_user_id && (
                      <Button asChild size="sm" variant="ghost">
                        <Link to="/admin/users/$id" params={{ id: inv.auth_user_id }}>
                          {t("adminMiscRoutes.invitations.openAccount")}
                        </Link>
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={10} className="p-8 text-center text-sm text-muted-foreground">
                  {data ? (
                    t(
                      invitations.length > 0
                        ? "adminMiscRoutes.invitations.noMatch"
                        : "adminMiscRoutes.invitations.empty",
                    )
                  ) : error ? (
                    <span
                      role="alert"
                      className="inline-flex flex-wrap items-center justify-center gap-3"
                    >
                      <span className="text-destructive">
                        {t(adminDenialKey(error) ?? "adminMiscRoutes.invitations.listFailed")}
                      </span>
                      <Button
                        variant="outline"
                        disabled={isFetching}
                        onClick={() => void refetch()}
                      >
                        {t("common.retry")}
                      </Button>
                    </span>
                  ) : (
                    t("adminUsers.loading")
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {visible.length > 0 && (
        <AdminPagination
          page={currentPage}
          pageSize={pageSize}
          total={visible.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
