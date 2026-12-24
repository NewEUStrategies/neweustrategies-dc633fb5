// /admin/community - metryki społeczności, dostępność modułów, akcje serwisowe
// i kolejka zgłoszeń użytkowników.
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureAdminCommunityI18n } from "@/lib/i18n-admin-community";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Activity,
  Calendar,
  HelpCircle,
  MessageCircle,
  RefreshCcw,
  Users,
  UsersRound,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminBiStrip } from "@/components/admin/analytics/AdminBiStrip";
import { Button } from "@/components/ui/button";
import { CommunityModulesCard } from "@/components/admin/community/CommunityModulesCard";
import { UserReportsQueue } from "@/components/admin/community/UserReportsQueue";
import {
  fetchCommunityStats,
  purgeExpiredMessages,
  runEventReminders,
} from "@/lib/admin/community";
import { fetchNetworkStats } from "@/lib/admin/network";

export const Route = createFileRoute("/admin/community/")({
  head: () => ({ meta: [{ title: "Community · Admin" }] }),
  component: CommunityOverview,
});

function CommunityOverview() {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();

  const statsQ = useQuery({
    queryKey: ["admin-community-stats"],
    queryFn: fetchCommunityStats,
    staleTime: 15_000,
  });

  const purgeM = useMutation({
    mutationFn: purgeExpiredMessages,
    onSuccess: (count) => toast.success(t("adminCommunity.overview.purgedMessages", { count })),
    onError: () => toast.error(t("adminCommunity.overview.purgeFailed")),
  });

  const remindersM = useMutation({
    mutationFn: runEventReminders,
    onSuccess: (count) =>
      toast.success(t("adminCommunity.overview.remindersDispatched", { count })),
    onError: () => toast.error(t("adminCommunity.overview.remindersFailed")),
  });

  const stats = statsQ.data;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("adminCommunity.overview.communityPanel")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("adminCommunity.overview.moderationConfigurationChatEvents")}
        </p>
      </header>

      {/* Analityka modułu 17 - te same funkcje serwerowe co /admin/analytics */}
      <AdminBiStrip days={14} />

      {/* Metryki */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          icon={Users}
          label={t("adminCommunity.overview.conversations")}
          value={stats?.conversations_total}
        />
        <StatCard
          icon={MessageCircle}
          label={t("adminCommunity.overview.messages24h")}
          value={stats?.messages_last_24h}
        />
        <StatCard
          icon={Calendar}
          label={t("adminCommunity.overview.upcoming")}
          value={stats?.events_upcoming}
        />
        <StatCard
          icon={Calendar}
          label={t("adminCommunity.overview.drafts")}
          value={stats?.events_drafts}
        />
        <StatCard
          icon={HelpCircle}
          label={t("adminCommunity.overview.openQ")}
          value={stats?.qa_sessions_open}
        />
        <StatCard
          icon={Activity}
          label={t("adminCommunity.overview.pendingQs")}
          value={stats?.qa_questions_pending}
        />
      </div>

      <CommunityModulesCard />

      {/* Akcje serwisowe */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t("adminCommunity.overview.maintenanceActions")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => purgeM.mutate()} disabled={purgeM.isPending}>
            <RefreshCcw className="w-4 h-4 mr-2" />
            {t("adminCommunity.overview.purgeExpiredMessages")}
          </Button>
          <Button
            variant="outline"
            onClick={() => remindersM.mutate()}
            disabled={remindersM.isPending}
          >
            <Calendar className="w-4 h-4 mr-2" />
            {t("adminCommunity.overview.runEventReminders")}
          </Button>
        </CardContent>
      </Card>

      <NetworkPanel />
    </div>
  );
}

// Sieć kontaktów: metryki tenanta ("społeczność, nie audytorium") + kolejka
// zgłoszeń użytkowników. Role sprawdza baza.
function NetworkPanel() {
  const { t } = useTranslation();
  const statsQ = useQuery({
    queryKey: ["admin-network-stats"],
    queryFn: fetchNetworkStats,
    staleTime: 30_000,
  });

  const stats = statsQ.data;
  const rate =
    stats && Number(stats.responded_30d) > 0
      ? Math.round((Number(stats.accepted_30d) / Number(stats.responded_30d)) * 100)
      : null;

  return (
    <Card>
      <CardHeader>
        {/* NAGŁÓWEK POZIOMU DRUGIEGO, nie `CardTitle` (ten renderuje `<div>`).
            Kolejka zgłoszeń niżej to `<h3>` W TEJ karcie, więc potrzebuje
            rodzica `<h2>` na tej stronie. Do 2026-10 jedynym `<h2>` był
            pasek analityki (`AdminBiStrip`) - a ten od 2026-10 widzi tylko
            admin najemcy, więc redaktor wracał do przeskoku `h1` -> `h3`
            (axe: `heading-order`). Klasy = klasy `CardTitle` + układ ikony. */}
        <h2 className="flex items-center gap-2 text-base font-semibold leading-none tracking-tight">
          <UsersRound className="w-4 h-4" />
          {t("adminCommunity.overview.network")}
        </h2>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard
            icon={UsersRound}
            label={t("adminCommunity.overview.connections")}
            value={stats ? Number(stats.connections_total) : undefined}
          />
          <StatCard
            icon={Activity}
            label={t("adminCommunity.overview.pending")}
            value={stats ? Number(stats.pending_total) : undefined}
          />
          <StatCard
            icon={Users}
            label={t("adminCommunity.overview.invites30d")}
            value={stats ? Number(stats.invites_30d) : undefined}
          />
          <StatCard
            icon={Users}
            label={t("adminCommunity.overview.accepted30d")}
            value={stats ? Number(stats.accepted_30d) : undefined}
          />
          <StatCard
            icon={Activity}
            label={t("adminCommunity.overview.acceptance")}
            value={rate ?? undefined}
          />
          <StatCard
            icon={Users}
            label={t("adminCommunity.overview.connectedMembers")}
            value={stats ? Number(stats.members_with_connection) : undefined}
          />
        </div>

        <UserReportsQueue />
      </CardContent>
    </Card>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Activity;
  label: string;
  value: number | undefined;
}) {
  return (
    <Card>
      <CardContent className="p-3 space-y-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Icon className="w-3.5 h-3.5" />
          {label}
        </div>
        <div className="text-2xl font-semibold tabular-nums">{value ?? "-"}</div>
      </CardContent>
    </Card>
  );
}
