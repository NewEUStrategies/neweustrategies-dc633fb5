// Panel organizacji członkowskich: członkostwo korporacyjne / partner
// strategiczny sprzedawane offline, z wieloma kontami-miejscami. Admin zakłada
// organizację (warstwa + limit miejsc), a następnie zaprasza konta do miejsc.
// Limit i rola miejsc egzekwowane serwerowo (RPC org_add_seat); current_
// membership_tier() rozstrzyga potem realną warstwę zajętego miejsca.
import { confirmDialog } from "@/lib/appDialogs";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureAdminOrganizationsI18n } from "@/lib/i18n-admin-organizations";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Landmark, Building2, Plus, Trash2, Users, Mail, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { AdminOnlyNotice } from "@/components/admin/billing/AdminOnlyNotice";
import { useAdminOnly } from "@/components/admin/billing/useAdminOnly";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { billingKeys } from "@/lib/billing/keys";
import {
  TEAM_TIER_MAX_SEATS,
  isTeamSeatsMaxError,
  teamSeatAddBlocked,
} from "@/lib/organizations/teamSeats";
import { TeamSeatCapNotice } from "@/components/admin/organizations/TeamSeatCapNotice";
import { useMembershipTiers, tierName, type MembershipTierRow } from "@/lib/billing/tiers";
import {
  fetchOrganizations,
  updateOrganization,
  deleteOrganization,
  fetchAdminOrgSeats,
  addOrgSeat,
  removeOrgSeat,
  type OrganizationRow,
} from "@/lib/admin/membership-admin";

export const Route = createFileRoute("/admin/organizations")({
  component: AdminOrganizationsPage,
});

type Lang = "pl" | "en";

const ORGS_KEY = billingKeys.admin.memberOrgs();

function AdminOrganizationsPage() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-admin-organizations.ts.
  ensureAdminOrganizationsI18n();
  const { t, i18n } = useTranslation();
  const lang: Lang = i18n.language === "en" ? "en" : "pl";

  const tiersQ = useMembershipTiers();
  const tiers = useMemo<MembershipTierRow[]>(() => tiersQ.data ?? [], [tiersQ.data]);

  // Warstwy organizacyjne: preferuj rangę >= 30 (korporacja / partner); gdy seed
  // ich nie ma, pozwól wybrać spośród wszystkich aktywnych, by formularz działał.
  const tierOptions = useMemo<MembershipTierRow[]>(() => {
    const high = tiers.filter((t) => t.rank >= 30);
    return high.length > 0 ? high : tiers;
  }, [tiers]);

  const tierLabel = (key: string): string => {
    const tier = tiers.find((t) => t.key === key);
    return tier ? `${tierName(tier, lang)}` : key;
  };

  // RLS oddaje redaktorowi zero wierszy, a panel mówił „Brak organizacji".
  const allowed = useAdminOnly();
  const orgsQ = useQuery({ queryKey: ORGS_KEY, queryFn: fetchOrganizations, enabled: allowed });
  void tierOptions;

  const orgs = orgsQ.data ?? [];

  return (
    <div className="space-y-4 p-5">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("adminOrganizations.memberOrganizations")}
          </h1>
          <p className="mt-0.5 max-w-3xl text-xs text-muted-foreground">
            {t("adminOrganizations.corporateMembershipStrategicPartnershipMultiple")}
          </p>
        </div>
        {allowed ? (
          <Button asChild size="sm" className="h-8">
            <Link to="/admin/organizations/new">
              <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              {t("adminOrganizations.newOrganization")}
            </Link>
          </Button>
        ) : null}
      </header>

      {!allowed ? (
        <AdminOnlyNotice />
      ) : orgsQ.isError ? (
        <AdminLoadError
          message={t("adminOrganizations.loadError")}
          retrying={orgsQ.isFetching}
          onRetry={() => void orgsQ.refetch()}
        />
      ) : orgsQ.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("adminOrganizations.loading")}</p>
      ) : orgs.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("adminOrganizations.organizationsYetCreateFirstOne")}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {orgs.map((org) => (
            <OrgCard key={org.id} org={org} tierLabel={tierLabel(org.tier_key)} />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Karta organizacji: dane, przełącznik statusu, usuwanie oraz zarządzanie
// miejscami (osadzony SeatManager).
// ---------------------------------------------------------------------------
function OrgCard({ org, tierLabel }: { org: OrganizationRow; tierLabel: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();

  const setStatus = useMutation({
    mutationFn: (active: boolean) =>
      updateOrganization(org.id, { status: active ? "active" : "suspended" }),
    onSuccess: () => {
      toast.success(t("adminOrganizations.statusUpdated"));
      void qc.invalidateQueries({ queryKey: ORGS_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removeOrg = useMutation({
    mutationFn: () => deleteOrganization(org.id),
    onSuccess: () => {
      toast.success(t("adminOrganizations.organizationDeleted"));
      void qc.invalidateQueries({ queryKey: ORGS_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const isActive = org.status === "active";

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-start justify-between gap-2 text-base">
          <span className="flex min-w-0 items-center gap-2">
            <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{org.name}</span>
          </span>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
            aria-label={t("adminOrganizations.deleteOrganization")}
            disabled={removeOrg.isPending}
            onClick={async () => {
              if (
                await confirmDialog({
                  title: t("adminOrganizations.deleteConfirmList", { name: org.name }),
                  destructive: true,
                  confirmLabel: t("adminOrganizations.delete"),
                })
              ) {
                removeOrg.mutate();
              }
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </CardTitle>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="text-[10px]">
            {tierLabel}
          </Badge>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {t("adminOrganizations.seatLimit")}: {org.seats_limit}
          </span>
          <Button asChild size="sm" variant="outline" className="ml-auto h-6 text-[10px]">
            <Link to="/admin/organizations/$id" params={{ id: org.id }}>
              <Settings2 className="mr-1 h-3 w-3" aria-hidden="true" />
              {t("adminOrganizations.manage")}
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2">
          <div className="flex items-center gap-2">
            <Switch
              checked={isActive}
              onCheckedChange={(v) => setStatus.mutate(v)}
              disabled={setStatus.isPending}
              aria-label={t("adminOrganizations.organizationStatus")}
            />
            <span className="text-xs">
              {isActive ? t("adminOrganizations.active") : t("adminOrganizations.suspended")}
            </span>
          </div>
          {org.contact_email ? (
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{org.contact_email}</span>
            </span>
          ) : null}
        </div>

        <SeatManager orgId={org.id} seatsLimit={org.seats_limit} tierKey={org.tier_key} />
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Zarządzanie miejscami organizacji: licznik użyte/limit, lista miejsc oraz
// dodawanie po e-mailu z rolą. Limit i unikalność egzekwuje RPC org_add_seat.
// ---------------------------------------------------------------------------
function SeatManager({
  orgId,
  seatsLimit,
  tierKey,
}: {
  orgId: string;
  seatsLimit: number;
  /** Próg organizacji - Zespół ma najwyżej 20 aktywnych miejsc (I9b). */
  tierKey: string;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const seatsKey = billingKeys.admin.orgSeats(orgId);

  const seatsQ = useQuery({
    queryKey: seatsKey,
    queryFn: () => fetchAdminOrgSeats(orgId),
  });
  const seats = seatsQ.data ?? [];
  const used = seats.length;
  // Zespół: 21. aktywne miejsce odrzuca baza (20261020160300) - także przy
  // limicie ponad 20 sprzed reguły, więc licznik limitu tego nie wyłapie.
  const activeSeats = seats.filter(
    (seat) => seat.status !== "suspended" && seat.status !== "grace",
  ).length;
  const atLimit = used >= seatsLimit || teamSeatAddBlocked(tierKey, activeSeats);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"owner" | "member">("member");

  const addSeat = useMutation({
    mutationFn: () => addOrgSeat(orgId, email.trim(), role),
    onSuccess: () => {
      toast.success(t("adminOrganizations.seatAdded"));
      setEmail("");
      void qc.invalidateQueries({ queryKey: seatsKey });
    },
    onError: (err: Error) => {
      const msg = err.message.toLowerCase();
      if (isTeamSeatsMaxError(err.message)) {
        toast.error(t("adminOrganizations.teamCap.rejected", { max: TEAM_TIER_MAX_SEATS }));
      } else if (msg.includes("limit")) {
        toast.error(t("adminOrganizations.seatLimitReached"));
      } else if (msg.includes("exists")) {
        toast.error(t("adminOrganizations.seatAlreadyExists"));
      } else if (msg.includes("invalid email")) {
        toast.error(t("adminOrganizations.invalidEmail"));
      } else {
        toast.error(t("adminOrganizations.couldAddSeat"));
      }
    },
  });

  const removeSeat = useMutation({
    mutationFn: (seatId: string) => removeOrgSeat(seatId),
    onSuccess: () => {
      toast.success(t("adminOrganizations.seatRemoved"));
      void qc.invalidateQueries({ queryKey: seatsKey });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const submitAdd = () => {
    if (!email.trim() || addSeat.isPending || atLimit) return;
    addSeat.mutate();
  };

  return (
    <div className="mt-auto space-y-2 rounded-md border border-border/60 p-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          {t("adminOrganizations.seats")}
        </span>
        <span
          className={`text-xs tabular-nums ${atLimit ? "font-semibold text-destructive" : "text-muted-foreground"}`}
        >
          {seatsQ.isError ? "-" : used}/{seatsLimit}
        </span>
      </div>
      <TeamSeatCapNotice
        tierKey={tierKey}
        requestedSeats={seatsLimit}
        base={{ tierKey, seatsLimit }}
        activeSeats={activeSeats}
      />

      {seatsQ.isError ? (
        <AdminLoadError
          className="justify-start p-0 text-xs"
          message={t("adminOrganizations.seatsLoadError")}
          retrying={seatsQ.isFetching}
          onRetry={() => void seatsQ.refetch()}
        />
      ) : seatsQ.isLoading ? (
        <p className="text-xs text-muted-foreground">{t("adminOrganizations.loading")}</p>
      ) : seats.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("adminOrganizations.seatsYetAddFirstAccount")}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {seats.map((seat) => (
            <li
              key={seat.id}
              className="flex items-center justify-between gap-2 rounded-md bg-muted/30 px-2 py-1.5"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-xs font-medium">{seat.invited_email}</span>
                <span className="flex items-center gap-1">
                  <Badge variant={seat.role === "owner" ? "default" : "secondary"}>
                    {seat.role === "owner"
                      ? t("adminOrganizations.owner")
                      : t("adminOrganizations.member")}
                  </Badge>
                  <Badge variant="outline">
                    {seat.claimed_at
                      ? t("adminOrganizations.activeSeats")
                      : t("adminOrganizations.invited")}
                  </Badge>
                </span>
              </div>
              {seat.role !== "owner" ? (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={t("adminOrganizations.removeSeat")}
                  disabled={removeSeat.isPending}
                  onClick={() => removeSeat.mutate(seat.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <div className="relative min-w-0 flex-1">
          <Mail
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label={t("adminOrganizations.accountEmail")}
            placeholder={t("adminOrganizations.accountEmail")}
            className="h-8 pl-8 text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitAdd();
              }
            }}
          />
        </div>
        <Select value={role} onValueChange={(v) => setRole(v as "owner" | "member")}>
          <SelectTrigger
            className="h-8 w-28 shrink-0 text-sm"
            aria-label={t("adminOrganizations.role")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="member">{t("adminOrganizations.member")}</SelectItem>
            <SelectItem value="owner">{t("adminOrganizations.owner")}</SelectItem>
          </SelectContent>
        </Select>
        <Button
          size="sm"
          className="h-8 shrink-0"
          disabled={!email.trim() || addSeat.isPending || atLimit}
          onClick={submitAdd}
          title={atLimit ? t("adminOrganizations.seatLimitReached") : undefined}
        >
          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {t("adminOrganizations.addSeat")}
        </Button>
      </div>
    </div>
  );
}
