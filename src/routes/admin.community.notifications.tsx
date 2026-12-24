// /admin/community/notifications - statystyki push + digestów, ZDROWIE
// HARMONOGRAMU doręczeń i akcje utrzymaniowe.
//
// Panel zdrowia (SchedulerHealthPanel) jest tu pierwszy świadomie: dyspozytor
// push/digestów jest kompletny, ale bez działającego harmonogramu nic nie
// wychodzi - a rosnąca kolejka wygląda dokładnie jak brak powiadomień do
// wysłania. Statystyki poniżej mówią „ile", panel mówi „czy w ogóle biegnie".
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureAdminCommunityI18n } from "@/lib/i18n-admin-community";
import { Bell } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SchedulerHealthPanel } from "@/components/admin/community/SchedulerHealthPanel";
import { NotificationStatsPanel } from "@/components/admin/community/NotificationStatsPanel";

export const Route = createFileRoute("/admin/community/notifications")({
  head: () => ({ meta: [{ title: "Notifications · Community · Admin" }] }),
  component: NotificationsAdmin,
});

function NotificationsAdmin() {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Bell className="w-4 h-4" />
        <h2 className="text-lg font-semibold">{t("adminCommunity.notifications.notifications")}</h2>
      </div>

      <SchedulerHealthPanel />

      <NotificationStatsPanel />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("adminCommunity.notifications.info")}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p>{t("adminCommunity.notifications.perUserPreferencesManage")}</p>
          <p>{t("adminCommunity.notifications.pushQueueNotificationPush")}</p>
          <p>{t("adminCommunity.notifications.stateEachPathRecent")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
