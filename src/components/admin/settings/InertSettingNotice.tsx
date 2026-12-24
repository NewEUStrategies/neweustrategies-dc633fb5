// Uczciwa informacja przy ustawieniu, którego serwis jeszcze nie czyta.
import { useTranslation } from "react-i18next";
import { Info } from "@/lib/lucide-shim";
import { ensureI18n } from "@/lib/i18n-admin-settings-guard";

export function InertSettingNotice({ scope = "field" }: { scope?: "field" | "section" }) {
  ensureI18n();
  const { t } = useTranslation();
  return (
    <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
      <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t(`adminSettingsGuard.inert.${scope}`)}</span>
    </p>
  );
}
