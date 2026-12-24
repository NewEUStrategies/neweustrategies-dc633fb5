// Nieudany odczyt listy panelu: komunikat i ponowienie w miejscu treści.
// Osobny stan, bo „brak danych" po błędzie zapytania to nieprawda o bazie.
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function AdminLoadError({
  message,
  onRetry,
  retrying = false,
  className,
}: {
  /** Własne zdanie ekranu; domyślnie ogólne „nie udało się wczytać danych". */
  message?: string;
  onRetry: () => void;
  retrying?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className={cn("flex flex-wrap items-center justify-center gap-3 p-8", className)}
    >
      <span className="text-destructive">{message ?? t("admin.loadFailed")}</span>
      <Button type="button" variant="outline" disabled={retrying} onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
