import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ensureI18n as ensureAdminUsersI18n } from "@/lib/i18n-admin-users";
import { useLang } from "@/lib/i18n/useLang";
import { roleLabel } from "@/lib/authz/roleLabels";
import type { AppRole } from "@/lib/authz/roles";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, Fragment, useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { useAuth, useRequiredTenant } from "@/hooks/useAuth";
import { toast } from "sonner";
import {
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  UserCog,
  Mail,
  Users as UsersIcon,
  Search,
  X,
  Send,
  MoreHorizontal,
  Pencil,
  Trash2,
  Loader2,
} from "lucide-react";
import { impersonateUser } from "@/lib/admin/impersonationStart";
import { InviteUserDialog } from "@/components/admin/users/InviteUserDialog";
import { TeamImportDialog } from "@/components/admin/users/TeamImportDialog";
import {
  resendInvitationsForEmails,
  sendActivationEmailForUser,
} from "@/lib/admin/invitations.functions";
import { adminActionErrorText, adminDenialKey } from "@/lib/admin/adminActionErrors";
import { invitationErrorKey } from "@/lib/admin/invitationErrors";
import { deleteUserAccount, getUserAccountStatus } from "@/lib/admin/accountAdmin.functions";
import { accountAdminErrorKey } from "@/lib/admin/accountAdminErrors";
import {
  DIRECTORY_NONE,
  ROLE_ORDER,
  SUB_STATUSES,
  invalidateAdminUsers,
  primaryRole,
  usersDirectoryQueryOptions,
  type DirectoryGroupBy,
  type DirectorySort,
  type DirectoryUser,
  type SubStatus,
} from "@/lib/admin/usersDirectory";
import { uiLocale } from "@/lib/i18n/format";

export const Route = createFileRoute("/admin/users/")({
  component: Users,
});

type Role = AppRole;

// Roles a user can be switched to. `super_admin` may only be granted by a
// super_admin - enforced both here (option hidden) and in the DB function.
const ASSIGNABLE_ROLES: readonly Role[] = ["admin", "editor", "author", "user"];

type RoleFilter = Role | "all" | "none";
type StatusFilter = SubStatus | "all" | "none";

/** Wartość selecta: `"all"` = bez filtra. */
function filterValue<T extends string>(value: T | "all"): T | null {
  return value === "all" ? null : value;
}

// `resendInvitationsForEmails` przyjmuje do 100 adresów w jednym wywołaniu.
const RESEND_BATCH = 100;

// Etykieta statusu subskrypcji. Klucze trzymamy jawnie zamiast sklejać je ze
// statusem: statyczny klucz widzi bramka parytetu, sklejony nie.
const SUB_STATUS_LABEL_KEYS: Readonly<Record<SubStatus, string>> = {
  active: "adminUsers.subStatusActive",
  pending: "adminUsers.subStatusPending",
  refunded: "adminUsers.subStatusRefunded",
  canceled: "adminUsers.subStatusCanceled",
};

function statusLabel(t: TFunction, s: SubStatus): string {
  return t(SUB_STATUS_LABEL_KEYS[s]);
}

function statusVariant(s: SubStatus): "default" | "secondary" | "outline" | "destructive" {
  if (s === "active") return "default";
  if (s === "pending") return "secondary";
  if (s === "canceled") return "outline";
  return "destructive";
}

function Users() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-admin-users.ts.
  ensureAdminUsersI18n();
  const { t, i18n } = useTranslation();
  const lang = useLang();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const tenantId = useRequiredTenant();
  const [sortKey, setSortKey] = useState<DirectorySort>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [subFilter, setSubFilter] = useState<string>("all"); // "all" | "none" | id planu
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [groupBy, setGroupBy] = useState<DirectoryGroupBy>("role");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  // Id -> e-mail: zaznaczenie przechodzi między stronami, a akcja zbiorcza
  // potrzebuje adresów także tych osób, których wierszy już nie widać.
  const [selected, setSelected] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [lastClickedId, setLastClickedId] = useState<string | null>(null);
  const [bulkRole, setBulkRole] = useState<Role | "">("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [roleConfirmOpen, setRoleConfirmOpen] = useState(false);
  const resendBulkFn = useServerFn(resendInvitationsForEmails);
  const debouncedSearch = useDebouncedValue(search, 250);
  const directory = useQuery({
    ...usersDirectoryQueryOptions(tenantId, {
      search: debouncedSearch,
      role: filterValue(roleFilter),
      plan: filterValue(subFilter),
      subStatus: filterValue(statusFilter),
      groupBy,
      sort: sortKey,
      descending: sortDir === "desc",
      page,
      pageSize,
    }),
    // Listę czyta administrator; redaktorowi baza odmawia, a nie oddaje pustki.
    enabled: isAdmin,
  });
  const data = directory.isError ? undefined : directory.data;
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const total = data?.total ?? 0;

  // Zmiana filtra, szukania, porządku albo rozmiaru strony zaczyna od początku.
  const restart = <T,>(apply: (value: T) => void) => {
    return (value: T) => {
      apply(value);
      setPage(1);
    };
  };

  // Lista skurczyła się pod nogami (usunięte konta, zmiana roli przy filtrze):
  // strona za końcem wyglądałaby jak „Brak wyników" przy niezerowym liczniku.
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const beyondEnd = data !== undefined && !directory.isPlaceholderData && page > lastPage;
  useEffect(() => {
    if (beyondEnd) setPage(lastPage);
  }, [beyondEnd, lastPage]);

  const planName = (plan: { name_pl: string | null; name_en: string | null }) =>
    pickLocalized(plan, "name", lang, "-");

  // Podział z DANYCH, nie z selecta: po jego zmianie przez chwilę widać jeszcze
  // poprzedni wynik, którego klucze należą do poprzedniego podziału.
  const groupedBy = data?.groupBy ?? "none";
  const groupLabel = (key: string): string => {
    if (groupedBy === "role") return roleLabel(t, key as Role);
    if (key === DIRECTORY_NONE) return t("adminUsers.subscription");
    if (groupedBy === "sub_status") return statusLabel(t, key as SubStatus);
    const plan = data?.plans.find((entry) => entry.id === key);
    return plan ? planName(plan) : "-";
  };

  // Wiersze przychodzą już w kolejności grup; licznik grupy jest z całej bazy.
  const groups = useMemo(() => {
    const buckets = new Map<string, DirectoryUser[]>();
    for (const row of rows) {
      const bucket = buckets.get(row.group_key);
      if (bucket) bucket.push(row);
      else buckets.set(row.group_key, [row]);
    }
    const counts = new Map(data?.groups.map((group) => [group.key, group.count]));
    return Array.from(buckets, ([key, groupRows]) => ({
      key,
      count: counts.get(key) ?? groupRows.length,
      rows: groupRows,
    }));
  }, [rows, data]);

  const toggleSort = (k: DirectorySort) => {
    setPage(1);
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "created_at" ? "desc" : "asc");
    }
  };

  const SortIcon = ({ k }: { k: DirectorySort }) => {
    if (sortKey !== k) return <ArrowUpDown className="inline w-3 h-3 ml-1 opacity-50" />;
    return sortDir === "asc" ? (
      <ArrowUp className="inline w-3 h-3 ml-1" />
    ) : (
      <ArrowDown className="inline w-3 h-3 ml-1" />
    );
  };

  const changeRole = async (uid: string, role: Role) => {
    const { error } = await supabase.rpc("change_user_role", {
      _target_user_id: uid,
      _new_role: role,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t("admin.saved"));
    invalidateAdminUsers(qc);
  };

  // Bieżący użytkownik nie może zmienić własnej roli - traktujemy go jako
  // niezaznaczalnego, żeby akcje zbiorcze nie wywalały RPC z błędem.
  const isSelectable = useCallback((id: string) => id !== user?.id, [user?.id]);

  const toggleRow = useCallback(
    (id: string, shift: boolean) => {
      if (!isSelectable(id)) return;
      setSelected((prev) => {
        const next = new Map(prev);
        const emailOf = new Map(rows.map((u) => [u.id, u.email]));
        if (shift && lastClickedId && lastClickedId !== id) {
          const ids = rows.map((u) => u.id);
          const a = ids.indexOf(lastClickedId);
          const b = ids.indexOf(id);
          if (a !== -1 && b !== -1) {
            const [lo, hi] = a < b ? [a, b] : [b, a];
            const shouldSelect = !prev.has(id);
            for (let i = lo; i <= hi; i++) {
              const rid = ids[i];
              if (!isSelectable(rid)) continue;
              if (shouldSelect) next.set(rid, emailOf.get(rid) ?? null);
              else next.delete(rid);
            }
            setLastClickedId(id);
            return next;
          }
        }
        if (next.has(id)) next.delete(id);
        else next.set(id, emailOf.get(id) ?? null);
        setLastClickedId(id);
        return next;
      });
    },
    [isSelectable, lastClickedId, rows],
  );

  const selectableRows = useMemo(
    () => rows.filter((u) => isSelectable(u.id)),
    [rows, isSelectable],
  );
  const allVisibleSelected =
    selectableRows.length > 0 && selectableRows.every((u) => selected.has(u.id));
  const someVisibleSelected = !allVisibleSelected && selectableRows.some((u) => selected.has(u.id));
  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const u of selectableRows) {
        if (allVisibleSelected) next.delete(u.id);
        else next.set(u.id, u.email);
      }
      return next;
    });
  };
  const clearSelection = () => {
    setSelected(new Map());
    setLastClickedId(null);
  };

  const openBulkRoleConfirm = () => {
    if (!bulkRole || selected.size === 0) return;
    if (bulkRole === "super_admin" && !isSuperAdmin) return;
    setRoleConfirmOpen(true);
  };

  const applyBulkRole = async () => {
    if (!bulkRole || selected.size === 0) return;
    if (bulkRole === "super_admin" && !isSuperAdmin) return;
    setRoleConfirmOpen(false);
    setBulkBusy(true);
    let ok = 0;
    let fail = 0;
    for (const id of selected.keys()) {
      const { error } = await supabase.rpc("change_user_role", {
        _target_user_id: id,
        _new_role: bulkRole,
      });
      if (error) {
        fail += 1;
        console.warn("[admin/users] bulk role failed", id, error.message);
      } else {
        ok += 1;
      }
    }
    setBulkBusy(false);
    if (ok > 0) toast.success(t("adminUsers.bulkRoleUpdated", { count: ok }));
    if (fail > 0) toast.error(t("adminUsers.bulkRoleFailed", { count: fail }));
    setBulkRole("");
    clearSelection();
    invalidateAdminUsers(qc);
  };

  const bulkResendInvites = async () => {
    if (selected.size === 0) return;
    const emails = Array.from(selected.values()).filter((email): email is string => !!email);
    if (emails.length === 0) {
      toast.error(t("adminUsers.emails"));
      return;
    }
    setBulkBusy(true);
    try {
      const results: { ok: boolean }[] = [];
      const missing: string[] = [];
      for (let from = 0; from < emails.length; from += RESEND_BATCH) {
        const res = await resendBulkFn({
          data: { emails: emails.slice(from, from + RESEND_BATCH) },
        });
        results.push(...res.results);
        missing.push(...res.missing);
      }
      const okCount = results.filter((r) => r.ok).length;
      const failCount = results.length - okCount;
      if (okCount > 0) toast.success(t("adminUsers.invitesSent", { count: okCount }));
      if (failCount > 0) toast.error(t("adminUsers.invitesFailed", { count: failCount }));
      if (missing.length > 0)
        toast.info(t("adminUsers.withoutInvitation", { count: missing.length }));
      qc.invalidateQueries({ queryKey: ["user-invitations"] });
    } catch (e) {
      toast.error(adminActionErrorText(e, t));
    } finally {
      setBulkBusy(false);
    }
  };

  const locale = uiLocale(i18n.language);

  const clearFilters = () => {
    setSearch("");
    setRoleFilter("all");
    setSubFilter("all");
    setStatusFilter("all");
    setPage(1);
  };
  const filtersActive =
    search !== "" || roleFilter !== "all" || subFilter !== "all" || statusFilter !== "all";
  const allTotal = data?.all_total ?? 0;

  if (!isAdmin) {
    return (
      <div>
        <h1 className="font-display text-3xl font-bold">{t("admin.users.title")}</h1>
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {t("adminUsers.adminRoleRequired")}
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6 gap-3 flex-wrap">
        <h1 className="font-display text-3xl font-bold">{t("admin.users.title")}</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin/users/invitations">
              <Mail className="w-4 h-4 mr-1" />
              {t("adminUsers.invitations")}
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <UsersIcon className="w-4 h-4 mr-1" />
            {t("adminUsers.importTeamONas")}
          </Button>
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <Mail className="w-4 h-4 mr-1" />
            {t("adminUsers.inviteUser")}
          </Button>
        </div>
      </div>

      <InviteUserDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        onDone={() => invalidateAdminUsers(qc)}
      />
      <TeamImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        pageSlug="o-nas"
        onDone={() => invalidateAdminUsers(qc)}
      />

      {/* Toolbar: search + filters + grouping */}
      <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => restart(setSearch)(e.target.value)}
            placeholder={t("adminUsers.searchNameEmailSlug")}
            aria-label={t("adminUsers.searchNameEmailSlug")}
            className="pl-8"
          />
        </div>

        <Select value={roleFilter} onValueChange={(v) => restart(setRoleFilter)(v as RoleFilter)}>
          <SelectTrigger className="w-[170px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("adminUsers.allRoles")}</SelectItem>
            {ROLE_ORDER.map((r) => (
              <SelectItem key={r} value={r}>
                {roleLabel(t, r)}
              </SelectItem>
            ))}
            <SelectItem value="none">{t("adminUsers.role")}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={subFilter} onValueChange={restart(setSubFilter)}>
          <SelectTrigger className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("adminUsers.allSubscriptions")}</SelectItem>
            <SelectItem value="none">{t("adminUsers.subscription")}</SelectItem>
            {(data?.plans ?? []).map((plan) => (
              <SelectItem key={plan.id} value={plan.id}>
                {planName(plan)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={statusFilter}
          onValueChange={(v) => restart(setStatusFilter)(v as StatusFilter)}
        >
          <SelectTrigger className="w-[170px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("adminUsers.allStatuses")}</SelectItem>
            {SUB_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {statusLabel(t, s)}
              </SelectItem>
            ))}
            <SelectItem value="none">{t("adminUsers.subscription")}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={groupBy} onValueChange={(v) => restart(setGroupBy)(v as DirectoryGroupBy)}>
          <SelectTrigger className="w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("adminUsers.grouping")}</SelectItem>
            <SelectItem value="role">{t("adminUsers.groupRole")}</SelectItem>
            <SelectItem value="sub_plan">{t("adminUsers.groupPlan")}</SelectItem>
            <SelectItem value="sub_status">{t("adminUsers.groupSubscriptionStatus")}</SelectItem>
          </SelectContent>
        </Select>

        {filtersActive && (
          <Button variant="ghost" onClick={clearFilters}>
            <X className="w-3.5 h-3.5 mr-1" />
            {t("adminUsers.clear")}
          </Button>
        )}

        <div className="ml-auto text-muted-foreground tabular-nums">
          {data && (total === allTotal ? total : `${total} / ${allTotal}`)}
        </div>
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs">
          <span className="font-medium tabular-nums">
            {selected.size} {t("adminUsers.selected")}
          </span>
          <span className="mx-1 h-4 w-px bg-border" />

          <Select value={bulkRole} onValueChange={(v) => setBulkRole(v as Role)}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder={t("adminUsers.bulkChangeRole")} />
            </SelectTrigger>
            <SelectContent>
              {isSuperAdmin && (
                <SelectItem value="super_admin">{roleLabel(t, "super_admin")}</SelectItem>
              )}
              {ASSIGNABLE_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {roleLabel(t, r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button disabled={!bulkRole || bulkBusy} onClick={openBulkRoleConfirm}>
            <UserCog className="w-3.5 h-3.5 mr-1" />
            {t("adminUsers.applyRole")}
          </Button>

          <Button variant="outline" disabled={bulkBusy} onClick={bulkResendInvites}>
            <Send className="w-3.5 h-3.5 mr-1" />
            {t("adminUsers.resendInvitations")}
          </Button>

          <Button variant="ghost" className="ml-auto" onClick={clearSelection} disabled={bulkBusy}>
            <X className="w-3.5 h-3.5 mr-1" />
            {t("adminUsers.clearSelection")}
          </Button>
        </div>
      )}

      <Dialog open={roleConfirmOpen} onOpenChange={setRoleConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("adminUsers.confirmRoleChange")}</DialogTitle>
            <DialogDescription>
              {t("adminUsers.bulkRoleSummary", {
                count: selected.size,
                role: bulkRole ? roleLabel(t, bulkRole) : "-",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRoleConfirmOpen(false)}
              disabled={bulkBusy}
            >
              {t("adminUsers.cancel")}
            </Button>
            <Button size="sm" onClick={applyBulkRole} disabled={bulkBusy}>
              {t("adminUsers.yesChangeRole")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {data?.subscriptionsFailed && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {t("adminUsers.subscriptionsFailed")}
        </p>
      )}

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3 w-10">
                <Checkbox
                  checked={
                    allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false
                  }
                  onCheckedChange={toggleAllVisible}
                  aria-label={t("adminUsers.selectAll")}
                />
              </th>
              <th
                className="text-left p-3 cursor-pointer select-none"
                onClick={() => toggleSort("display_name")}
              >
                {t("admin.users.name")}
                <SortIcon k="display_name" />
              </th>
              <th
                className="text-left p-3 cursor-pointer select-none"
                onClick={() => toggleSort("email")}
              >
                Email
                <SortIcon k="email" />
              </th>
              <th
                className="text-left p-3 cursor-pointer select-none"
                onClick={() => toggleSort("role")}
              >
                {t("admin.users.role")}
                <SortIcon k="role" />
              </th>
              <th className="text-left p-3">{t("adminUsers.subscription2")}</th>
              <th
                className="text-left p-3 cursor-pointer select-none"
                onClick={() => toggleSort("created_at")}
              >
                {t("admin.users.created")}
                <SortIcon k="created_at" />
              </th>
              <th className="text-right p-3 w-20"></th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.key}>
                {groupedBy !== "none" && (
                  <tr className="bg-muted/40 border-t border-border">
                    <td
                      colSpan={7}
                      className="px-3 py-2 text-xs uppercase tracking-wide font-semibold text-muted-foreground"
                    >
                      {groupLabel(g.key)}
                      <span className="ml-2 text-[10px] font-normal opacity-70 tabular-nums">
                        {g.count}
                      </span>
                    </td>
                  </tr>
                )}
                {g.rows.map((u) => {
                  const sub = u.subscription;
                  return (
                    <tr
                      key={u.id}
                      className={
                        "border-t border-border hover:bg-muted/20 cursor-pointer " +
                        (selected.has(u.id) ? "bg-primary/5" : "")
                      }
                      onClick={() => navigate({ to: "/admin/users/$id", params: { id: u.id } })}
                    >
                      <td className="p-3 w-10" onClick={(e) => e.stopPropagation()}>
                        {isSelectable(u.id) ? (
                          <span
                            role="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleRow(u.id, e.shiftKey);
                            }}
                            className="inline-flex"
                          >
                            <Checkbox
                              checked={selected.has(u.id)}
                              onCheckedChange={() => {}}
                              tabIndex={-1}
                              aria-label={u.display_name ?? u.email ?? u.id}
                            />
                          </span>
                        ) : (
                          <span className="inline-block w-4 h-4" />
                        )}
                      </td>
                      <td className="p-3 font-medium">
                        <div className="flex items-center gap-2">
                          {u.avatar_url ? (
                            <img
                              src={u.avatar_url}
                              alt=""
                              className="w-7 h-7 rounded-[5px] object-cover"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-[5px] bg-muted" />
                          )}
                          {u.display_name ?? "-"}
                        </div>
                      </td>
                      <td className="p-3 text-muted-foreground">{u.email}</td>
                      <td className="p-3" onClick={(e) => e.stopPropagation()}>
                        {u.id === user?.id ? (
                          <Badge>{roleLabel(t, primaryRole(u.roles))}</Badge>
                        ) : (
                          <Select
                            value={primaryRole(u.roles)}
                            onValueChange={(v) => changeRole(u.id, v as Role)}
                          >
                            <SelectTrigger className="w-36">
                              <SelectValue placeholder="-" />
                            </SelectTrigger>
                            <SelectContent>
                              {isSuperAdmin && (
                                <SelectItem value="super_admin">
                                  {roleLabel(t, "super_admin")}
                                </SelectItem>
                              )}
                              {ASSIGNABLE_ROLES.map((r) => (
                                <SelectItem key={r} value={r}>
                                  {roleLabel(t, r)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </td>
                      <td className="p-3">
                        {sub ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Badge variant="outline" className="font-normal">
                              {planName(sub)}
                            </Badge>
                            <Badge variant={statusVariant(sub.status)} className="text-[10px]">
                              {statusLabel(t, sub.status)}
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {new Date(u.created_at).toLocaleDateString(locale)}
                      </td>
                      <td
                        className="p-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <UserActionsMenu
                          account={u}
                          currentUserId={user?.id ?? null}
                          canImpersonate={isSuperAdmin}
                          onChanged={() => invalidateAdminUsers(qc)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-sm text-muted-foreground">
                  {directory.isError ? (
                    // Awaria albo odmowa to nie „Brak wyników".
                    <span
                      role="alert"
                      className="inline-flex flex-wrap items-center justify-center gap-3"
                    >
                      <span className="text-destructive">
                        {t(adminDenialKey(directory.error) ?? "adminUsers.listFailed")}
                      </span>
                      <Button
                        variant="outline"
                        disabled={directory.isFetching}
                        onClick={() => void directory.refetch()}
                      >
                        {t("common.retry")}
                      </Button>
                    </span>
                  ) : data && !beyondEnd ? (
                    t(filtersActive ? "adminUsers.noMatch" : "adminUsers.results")
                  ) : (
                    t("adminUsers.loading")
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <AdminPagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={restart(setPageSize)}
        />
      </div>
    </div>
  );
}

function UserActionsMenu({
  account,
  currentUserId,
  canImpersonate,
  onChanged,
}: {
  account: Pick<DirectoryUser, "id" | "display_name" | "email" | "slug">;
  currentUserId: string | null;
  canImpersonate: boolean;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fetchStatus = useServerFn(getUserAccountStatus);
  const sendActivation = useServerFn(sendActivationEmailForUser);
  const removeAccount = useServerFn(deleteUserAccount);
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [busyAction, setBusyAction] = useState<"activation" | "delete" | null>(null);
  const { data: status } = useQuery({
    queryKey: ["admin-user-account-status", account.id],
    queryFn: () => fetchStatus({ data: { userId: account.id } }),
    enabled: open,
  });
  const isSelf = account.id === currentUserId;
  const sendCount = status?.invitationSendCount ?? 0;
  const canSendActivation = status ? status.state !== "active" && sendCount < 5 : false;
  const activationLabel = status?.invitationId
    ? t("adminUsers.resendActivationEmail")
    : t("adminUsers.sendActivationEmail");

  const openEditor = () => {
    setOpen(false);
    void navigate({ to: "/admin/users/$id", params: { id: account.id } });
  };

  const handleActivation = async () => {
    if (!canSendActivation || busyAction) return;
    setBusyAction("activation");
    try {
      const result = await sendActivation({ data: { userId: account.id } });
      if (!result.ok) {
        throw new Error(
          result.error
            ? t(invitationErrorKey(result.error))
            : t("adminUsers.activationResendError"),
        );
      }
      toast.success(t("adminUsers.activationResent"));
      await qc.invalidateQueries({ queryKey: ["admin-user-account-status", account.id] });
      setOpen(false);
    } catch (error) {
      toast.error(adminActionErrorText(error, t));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    if (!account.email || busyAction) return;
    setBusyAction("delete");
    try {
      await removeAccount({ data: { userId: account.id, confirmEmail } });
      toast.success(t("adminUsers.deleteAccountDone"));
      setDeleteOpen(false);
      setConfirmEmail("");
      onChanged();
    } catch (error) {
      toast.error(t(accountAdminErrorKey(error)));
    } finally {
      setBusyAction(null);
    }
  };

  const confirmationMatches =
    Boolean(account.email) && confirmEmail.trim().toLowerCase() === account.email?.toLowerCase();

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8 rounded-[6px]"
            aria-label={t("adminUsers.moreActions")}
            title={t("adminUsers.moreActions")}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 rounded-[6px] p-1.5 font-display">
          <Button
            variant="ghost"
            className="h-9 w-full justify-start rounded-[4px]"
            onClick={openEditor}
          >
            <Pencil className="mr-2 h-4 w-4" />
            {t("adminUsers.editAccount")}
          </Button>
          {status?.state !== "active" && (
            <Button
              variant="ghost"
              className="h-auto min-h-9 w-full justify-start rounded-[4px] py-2"
              disabled={!canSendActivation || busyAction === "activation"}
              onClick={() => void handleActivation()}
            >
              {busyAction === "activation" ? (
                <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Mail className="mr-2 h-4 w-4 shrink-0" />
              )}
              <span className="flex min-w-0 flex-col items-start text-left">
                <span>{activationLabel}</span>
                {status && (
                  <span className="text-xs font-normal text-muted-foreground">
                    {t("adminUsers.activationSendUsage", { count: sendCount, limit: 5 })}
                  </span>
                )}
              </span>
            </Button>
          )}
          {canImpersonate && !isSelf && (
            <Button
              variant="ghost"
              className="h-9 w-full justify-start rounded-[4px]"
              onClick={async () => {
                setOpen(false);
                try {
                  await impersonateUser(
                    account.id,
                    account.display_name ?? account.email ?? account.id,
                  );
                  toast.success(t("adminUsers.impersonationActive"));
                  window.location.assign("/profile");
                } catch (error) {
                  toast.error(adminActionErrorText(error, t));
                }
              }}
            >
              <UserCog className="mr-2 h-4 w-4" />
              {t("adminUsers.sign")}
            </Button>
          )}
          {!isSelf && (
            <Button
              variant="ghost"
              className="h-9 w-full justify-start rounded-[4px] text-destructive hover:text-destructive"
              onClick={() => {
                setOpen(false);
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              {t("adminUsers.deleteAccount")}
            </Button>
          )}
        </PopoverContent>
      </Popover>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="font-display">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminUsers.deleteAccountConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("adminUsers.deleteAccountConfirmDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={confirmEmail}
            onChange={(event) => setConfirmEmail(event.target.value)}
            placeholder={account.email ?? t("adminUsers.deleteAccountConfirmPlaceholder")}
            aria-label={t("adminUsers.deleteAccountConfirmPlaceholder")}
            className="rounded-[6px]"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>{t("adminUsers.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!confirmationMatches || busyAction === "delete"}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              {busyAction === "delete" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("adminUsers.deleteAccountSubmit")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
