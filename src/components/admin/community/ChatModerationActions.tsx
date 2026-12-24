// Akcje moderacji czatu, które baza dopuszcza tylko części redakcji. Rolę czyta
// przycisk, nie trasa: redaktor moderuje wiadomości, ale rozmowy usuwa
// administrator (`conversations_staff_delete` - DELETE redaktora kasuje zero
// wierszy), a czyszczenie wygasłych jest zadaniem instalacji
// (`requirePlatformAdmin`). Bez roli przycisku nie ma.
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Calendar, RefreshCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { purgeExpiredMessages, runEventReminders } from "@/lib/admin/community";
import { usePlatformAdmin } from "@/lib/admin/platformAdmin";
import { confirmDialog } from "@/lib/appDialogs";
import { useAuth } from "@/hooks/useAuth";
import { ensureI18n as ensureAdminCommunityI18n } from "@/lib/i18n-admin-community";

/** Usunięcie rozmowy: ikona w wierszu listy albo pełny przycisk w podglądzie. */
export function DeleteConversationButton({
  iconOnly = false,
  onDelete,
}: {
  iconOnly?: boolean;
  onDelete: () => void;
}) {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  if (!isAdmin) return null;
  if (iconOnly) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className="text-destructive hover:bg-destructive/10"
        aria-label={t("adminCommunity.chat.deleteConversation")}
        onClick={onDelete}
      >
        <Trash2 className="w-4 h-4" />
      </Button>
    );
  }
  return (
    <Button variant="destructive" onClick={onDelete}>
      <Trash2 className="w-4 h-4 mr-2" />
      {t("adminCommunity.chat.deleteConversation")}
    </Button>
  );
}

/** Czyści wygasłe wiadomości całej instalacji - po potwierdzeniu. */
export function PurgeExpiredMessagesButton({ onPurged }: { onPurged?: () => void }) {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const platformAdmin = usePlatformAdmin();
  const purge = useMutation({
    mutationFn: purgeExpiredMessages,
    onSuccess: (count) => {
      onPurged?.();
      toast.success(t("adminCommunity.overview.purgedMessages", { count }));
    },
    onError: () => toast.error(t("adminCommunity.overview.purgeFailed")),
  });
  if (!platformAdmin) return null;
  return (
    <Button
      variant="outline"
      disabled={purge.isPending}
      onClick={async () => {
        const confirmed = await confirmDialog({
          title: t("adminCommunity.overview.purgeConfirmTitle"),
          description: t("adminCommunity.overview.purgeConfirmBody"),
          confirmLabel: t("adminCommunity.overview.purgeConfirmAction"),
          destructive: true,
        });
        if (confirmed) purge.mutate();
      }}
    >
      <RefreshCcw className="size-4" aria-hidden="true" />
      {t("adminCommunity.overview.purgeExpiredMessages")}
    </Button>
  );
}

/** Ręczne uruchomienie zadań, które zwykle odpala harmonogram instalacji. */
export function CommunityMaintenanceCard() {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const platformAdmin = usePlatformAdmin();
  const reminders = useMutation({
    mutationFn: runEventReminders,
    onSuccess: (count) =>
      toast.success(t("adminCommunity.overview.remindersDispatched", { count })),
    onError: () => toast.error(t("adminCommunity.overview.remindersFailed")),
  });
  if (!platformAdmin) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {t("adminCommunity.overview.maintenanceActions")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-3">
        <PurgeExpiredMessagesButton />
        <Button variant="outline" onClick={() => reminders.mutate()} disabled={reminders.isPending}>
          <Calendar className="size-4" aria-hidden="true" />
          {t("adminCommunity.overview.runEventReminders")}
        </Button>
      </CardContent>
    </Card>
  );
}
