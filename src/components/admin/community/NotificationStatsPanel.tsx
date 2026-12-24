// Liczby powiadomień i czyszczenie nieudanych subskrypcji push.
//
// Oba RPC obejmują urządzenia wszystkich członków, więc wpuszczają wyłącznie
// administratora. Redaktor zostaje na ekranie (panel harmonogramu ma dla niego
// treść), a w miejscu liczb dostaje zdanie zamiast sześciu kresek.
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell, Trash2, Mail, Smartphone, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { cleanupFailedPushSubscriptions, fetchNotificationStats } from "@/lib/admin/community";
import { ensureI18n as ensureAdminCommunityI18n } from "@/lib/i18n-admin-community";

export function NotificationStatsPanel() {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { isAdmin } = useAuth();

  const q = useQuery({
    queryKey: ["admin-notification-stats"],
    queryFn: fetchNotificationStats,
    enabled: isAdmin,
    staleTime: 30_000,
  });

  const cleanupM = useMutation({
    mutationFn: cleanupFailedPushSubscriptions,
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["admin-notification-stats"] });
      toast.success(t("adminCommunity.notifications.removedFailedSubscriptions", { count: n }));
    },
    onError: () => toast.error(t("adminCommunity.notifications.failed")),
  });

  const s = q.data;

  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          {t("adminCommunity.notifications.adminOnly")}
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      {q.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("adminCommunity.notifications.loadFailed")}
        </p>
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Stat
          icon={Smartphone}
          label={t("adminCommunity.notifications.pushActive")}
          value={s?.push_subscriptions_active}
        />
        <Stat
          icon={AlertTriangle}
          label={t("adminCommunity.notifications.pushFailed")}
          value={s?.push_subscriptions_failed}
          tone="warn"
        />
        <Stat
          icon={Bell}
          label={t("adminCommunity.notifications.sent24h")}
          value={s?.notifications_last_24h}
        />
        <Stat
          icon={Bell}
          label={t("adminCommunity.notifications.unread")}
          value={s?.notifications_unread}
        />
        <Stat
          icon={Mail}
          label={t("adminCommunity.notifications.dailyDigest")}
          value={s?.digest_daily_users}
        />
        <Stat
          icon={Mail}
          label={t("adminCommunity.notifications.weeklyDigest")}
          value={s?.digest_weekly_users}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t("adminCommunity.notifications.maintenance")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => cleanupM.mutate()} disabled={cleanupM.isPending}>
            <Trash2 className="w-4 h-4 mr-2" />
            {t("adminCommunity.notifications.purgeFailedPushSubscriptions")}
          </Button>
        </CardContent>
      </Card>
    </>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Bell;
  label: string;
  value: number | undefined;
  tone?: "warn";
}) {
  return (
    <Card>
      <CardContent className="p-3 space-y-1">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Icon className={"w-3.5 h-3.5 " + (tone === "warn" ? "text-destructive" : "")} />
          {label}
        </div>
        <div className="text-2xl font-semibold tabular-nums">{value ?? "-"}</div>
      </CardContent>
    </Card>
  );
}
