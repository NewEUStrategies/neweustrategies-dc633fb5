// Akcje moderacji czatu, które baza dopuszcza tylko części redakcji. Rolę czyta
// przycisk, nie trasa: redaktor moderuje wiadomości, ale rozmowy usuwa
// administrator (`conversations_staff_delete` - DELETE redaktora kasuje zero
// wierszy), a czyszczenie wygasłych jest zadaniem instalacji
// (`requirePlatformAdmin`). Bez roli przycisku nie ma.
import { useTranslation } from "react-i18next";
import { RefreshCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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

export function PurgeExpiredMessagesButton({
  pending,
  onPurge,
}: {
  pending: boolean;
  onPurge: () => void;
}) {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const { isSuperAdmin } = useAuth();
  if (!isSuperAdmin) return null;
  return (
    <Button variant="outline" size="sm" onClick={onPurge} disabled={pending}>
      <RefreshCcw className="w-4 h-4 mr-2" />
      {t("adminCommunity.chat.purge")}
    </Button>
  );
}
