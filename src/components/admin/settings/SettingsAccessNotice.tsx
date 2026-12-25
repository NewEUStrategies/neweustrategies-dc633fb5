// Dlaczego „Zapisz" jest nieczynne: rola nie zapisuje tych ustawień.
import { useTranslation } from "react-i18next";
import { useCanSaveSettings, type SettingsWriteLevel } from "@/lib/admin/settingsAccess";
import { ensureI18n } from "@/lib/i18n-admin-settings-guard";

export function SettingsAccessNotice({ level = "admin" }: { level?: SettingsWriteLevel }) {
  ensureI18n();
  const { t } = useTranslation();
  if (useCanSaveSettings(level)) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {t(`adminSettingsGuard.readOnly.${level}`)}
    </p>
  );
}
