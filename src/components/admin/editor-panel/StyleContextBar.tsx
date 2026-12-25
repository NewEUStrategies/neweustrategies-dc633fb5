// Pasek nad opcjami wyglądu: dla którego ekranu i trybu kolorów redaktor
// właśnie ustawia wartości. Bez niego zmiana „nie działała", bo zapisywała się
// dla innego urządzenia niż oglądane.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { Monitor, Moon, Smartphone, Sun, Tablet } from "lucide-react";
import { SegmentedControl } from "./SegmentedControl";

type PanelDevice = "desktop" | "tablet" | "mobile";
type PanelMode = "light" | "dark";

const DEVICE_ICON = { desktop: Monitor, tablet: Tablet, mobile: Smartphone } as const;

interface Props {
  device: PanelDevice;
  mode?: PanelMode;
  onModeChange?: (mode: PanelMode) => void;
}

export function StyleContextBar({ device, mode, onModeChange }: Props) {
  const { t } = useTranslation();
  const Icon = DEVICE_ICON[device];
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
      <p
        className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground"
        title={t("editorPanel.context.deviceHint")}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate text-[12px]">{t(`editorPanel.context.${device}`)}</span>
      </p>
      {mode && onModeChange ? (
        <SegmentedControl
          label={t("editorPanel.context.mode")}
          value={mode}
          onChange={onModeChange}
          options={[
            { value: "light", label: t("editorPanel.context.light"), icon: Sun },
            { value: "dark", label: t("editorPanel.context.dark"), icon: Moon },
          ]}
        />
      ) : null}
    </div>
  );
}
