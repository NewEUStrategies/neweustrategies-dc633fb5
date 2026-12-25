// Stan ekranu ustawień, zanim ma dane: wczytywanie albo błąd z ponowieniem.
// Nieudany odczyt nie może wyglądać jak wieczne „Ładowanie" ani jak
// wartości domyślne - te drugie zapis utrwaliłby na realnej konfiguracji.
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ensureI18n } from "@/lib/i18n-admin-settings-guard";

export interface SettingsReadState {
  readonly isError: boolean;
  readonly isFetching?: boolean;
  readonly refetch?: () => unknown;
}

export function SettingsLoadState({
  reads,
  loadingLabel,
}: {
  /** Wszystkie odczyty, bez których formularz nie powstaje. */
  reads: readonly SettingsReadState[];
  loadingLabel?: string;
}) {
  ensureI18n();
  const { t } = useTranslation();
  const failed = reads.filter((read) => read.isError);
  if (failed.length === 0) {
    return <p className="text-sm text-muted-foreground">{loadingLabel ?? t("admin.loading")}</p>;
  }
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-destructive">{t("adminSettingsGuard.loadError")}</span>
      <Button
        type="button"
        variant="outline"
        disabled={failed.some((read) => read.isFetching)}
        onClick={() => {
          for (const read of failed) void read.refetch?.();
        }}
      >
        {t("common.retry")}
      </Button>
    </div>
  );
}
