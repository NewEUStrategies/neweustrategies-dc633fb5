// Notka nad opcjami widgetu „Darowizny": waluta i miejsce wpłaty pochodzą
// z modułu darowizn, więc panel mówi, co jest ustawione TERAZ, zamiast zgadywać.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { useDonationsConfig } from "@/lib/billing/donationsConfigQuery";

export function DonationsModuleNote() {
  const { t } = useTranslation();
  const { config, target, isLoading } = useDonationsConfig();
  if (isLoading) return null;
  return (
    <div className="space-y-1 rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
      <p>{t(`builder.donationsNote.${target.kind}`)}</p>
      <p>{t("builder.donationsNote.currency", { currency: config.currency })}</p>
      <a href="/admin/donations" target="_blank" rel="noreferrer" className="underline">
        {t("builder.donationsNote.open")}
      </a>
    </div>
  );
}
