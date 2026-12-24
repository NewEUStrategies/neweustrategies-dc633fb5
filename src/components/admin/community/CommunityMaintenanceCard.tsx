// Zadania crona uruchamiane z panelu od razu. Działają w całej instalacji, więc
// serwer wpuszcza tylko administratora platformy, a karta nie stoi u innych.
import { useMutation } from "@tanstack/react-query";
import { Calendar, RefreshCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { purgeExpiredMessages, runEventReminders } from "@/lib/admin/community";

/** Odmowa `requirePlatformAdmin`: rola super_admin poza najemcą domyślnym nie wystarcza. */
const NOT_PLATFORM_ADMIN = "platform admin role (super_admin) required";

export function CommunityMaintenanceCard() {
  const { t } = useTranslation();
  const { isSuperAdmin } = useAuth();

  const failed = (error: Error, fallback: string) =>
    toast.error(
      t(
        error.message.includes(NOT_PLATFORM_ADMIN)
          ? "adminCommunity.overview.platformAdminOnly"
          : fallback,
      ),
    );

  const purgeM = useMutation({
    mutationFn: purgeExpiredMessages,
    onSuccess: (count) => toast.success(t("adminCommunity.overview.purgedMessages", { count })),
    onError: (error) => failed(error, "adminCommunity.overview.purgeFailed"),
  });

  const remindersM = useMutation({
    mutationFn: runEventReminders,
    onSuccess: (count) =>
      toast.success(t("adminCommunity.overview.remindersDispatched", { count })),
    onError: (error) => failed(error, "adminCommunity.overview.remindersFailed"),
  });

  if (!isSuperAdmin) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {t("adminCommunity.overview.maintenanceActions")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => purgeM.mutate()} disabled={purgeM.isPending}>
          <RefreshCcw className="h-4 w-4" aria-hidden />
          {t("adminCommunity.overview.purgeExpiredMessages")}
        </Button>
        <Button
          variant="outline"
          onClick={() => remindersM.mutate()}
          disabled={remindersM.isPending}
        >
          <Calendar className="h-4 w-4" aria-hidden />
          {t("adminCommunity.overview.runEventReminders")}
        </Button>
      </CardContent>
    </Card>
  );
}
