// Nieudany odczyt listy treści: zdanie i ponowienie zamiast stanu pustego,
// który udawałby, że niczego nie ma.
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ensureI18n } from "@/lib/i18n-admin-content-access";

export function ContentLoadError({ onRetry, busy }: { onRetry: () => void; busy?: boolean }) {
  ensureI18n();
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-3 p-6 text-sm">
      <span className="text-destructive">{t("adminContentAccess.loadError")}</span>
      <Button type="button" variant="outline" disabled={busy} onClick={onRetry}>
        {t("adminContentAccess.retry")}
      </Button>
    </div>
  );
}
