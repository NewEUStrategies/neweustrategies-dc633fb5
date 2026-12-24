// Pasek zapisu ekranów ustawień z wiedzą o uprawnieniach. Powód nieczynnego
// przycisku pokazuje nad ekranem wspólna bramka panelu (`AdminAccessGate`).
import type { ComponentProps } from "react";
import { SaveBar } from "@/components/admin/settings/fields";
import { useCanSaveSettings, type SettingsWriteLevel } from "@/lib/admin/settingsAccess";

export function SettingsSaveBar({
  level = "admin",
  disabled,
  ...bar
}: ComponentProps<typeof SaveBar> & { level?: SettingsWriteLevel }) {
  const canSave = useCanSaveSettings(level);
  return <SaveBar {...bar} disabled={disabled || !canSave} />;
}
