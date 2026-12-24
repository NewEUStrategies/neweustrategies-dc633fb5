// „Brak uprawnień" zamiast pustej listy - patrz `useAdminOnly`.
import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";
import { ensureI18n } from "@/lib/i18n-admin-only";

export function AdminOnlyNotice() {
  ensureI18n();
  const { t } = useTranslation();
  return (
    <div
      role="status"
      data-testid="admin-only-notice"
      className="flex items-start gap-3 rounded-[6px] border border-border bg-muted/40 p-4"
    >
      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div>
        <p className="text-sm font-medium">{t("adminOnly.title")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("adminOnly.body")}</p>
      </div>
    </div>
  );
}
