// Popup display/trigger settings form (admin editor, "Ustawienia" tab).
// Fully controlled: receives the parsed PopupSettings and emits a full copy on
// every change; the parent owns persistence.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  PopupAudience,
  PopupPosition,
  PopupSettings,
  PopupTrigger,
  PopupWidth,
} from "@/lib/builder/popups";

interface Props {
  value: PopupSettings;
  onChange: (next: PopupSettings) => void;
}

const pathsToText = (paths: string[]) => paths.join("\n");
const textToPaths = (text: string) =>
  text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

export function PopupSettingsPane({ value, onChange }: Props) {
  const { t } = useTranslation();
  const uid = useId();
  const fieldId = (key: string) => `${uid}-${key}`;
  const set = <K extends keyof PopupSettings>(key: K, v: PopupSettings[K]) =>
    onChange({ ...value, [key]: v });

  return (
    <div className="grid max-w-4xl gap-6 md:grid-cols-2">
      <section className="space-y-4">
        <h2 className="m-0">{t("admin.popups.settings.triggerSection")}</h2>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("trigger")}>{t("admin.popups.settings.trigger")}</Label>
          <Select value={value.trigger} onValueChange={(v) => set("trigger", v as PopupTrigger)}>
            <SelectTrigger id={fieldId("trigger")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="immediate">
                {t("admin.popups.settings.triggerImmediate")}
              </SelectItem>
              <SelectItem value="delay">{t("admin.popups.settings.triggerDelay")}</SelectItem>
              <SelectItem value="scroll">{t("admin.popups.settings.triggerScroll")}</SelectItem>
              <SelectItem value="exit-intent">{t("admin.popups.settings.triggerExit")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {value.trigger === "delay" && (
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("delaySeconds")}>
              {t("admin.popups.settings.delaySeconds")}
            </Label>
            <Input
              id={fieldId("delaySeconds")}
              type="number"
              min={0}
              value={value.delaySeconds}
              onChange={(e) => set("delaySeconds", Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
        )}

        {value.trigger === "scroll" && (
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("scrollPercent")}>
              {t("admin.popups.settings.scrollPercent")}
            </Label>
            <Input
              id={fieldId("scrollPercent")}
              type="number"
              min={1}
              max={100}
              value={value.scrollPercent}
              onChange={(e) =>
                set("scrollPercent", Math.min(100, Math.max(1, Number(e.target.value) || 1)))
              }
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("frequencyDays")}>
            {t("admin.popups.settings.frequencyDays")}
          </Label>
          <Input
            id={fieldId("frequencyDays")}
            type="number"
            min={0}
            value={value.frequencyDays}
            onChange={(e) => set("frequencyDays", Math.max(0, Number(e.target.value) || 0))}
          />
          <p className="text-xs text-muted-foreground">
            {t("admin.popups.settings.frequencyHint")}
          </p>
        </div>

        <h2 className="m-0 pt-2">{t("admin.popups.settings.targetingSection")}</h2>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("audience")}>{t("admin.popups.settings.audience")}</Label>
          <Select value={value.audience} onValueChange={(v) => set("audience", v as PopupAudience)}>
            <SelectTrigger id={fieldId("audience")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">{t("admin.popups.settings.audienceAny")}</SelectItem>
              <SelectItem value="guest">{t("admin.popups.settings.audienceGuest")}</SelectItem>
              <SelectItem value="user">{t("admin.popups.settings.audienceUser")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <p className="m-0 font-medium">{t("admin.popups.settings.devices")}</p>
          {(["desktop", "tablet", "mobile"] as const).map((d) => (
            <div key={d} className="flex items-center justify-between gap-2">
              <Label htmlFor={fieldId(d)} className="font-normal">
                {d === "desktop"
                  ? t("admin.popups.settings.deviceDesktop")
                  : d === "tablet"
                    ? t("admin.popups.settings.deviceTablet")
                    : t("admin.popups.settings.deviceMobile")}
              </Label>
              <Switch
                id={fieldId(d)}
                checked={value.devices[d]}
                onCheckedChange={(checked) => set("devices", { ...value.devices, [d]: checked })}
              />
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("includePaths")}>{t("admin.popups.settings.includePaths")}</Label>
          <Textarea
            id={fieldId("includePaths")}
            rows={3}
            value={pathsToText(value.includePaths)}
            onChange={(e) => set("includePaths", textToPaths(e.target.value))}
            placeholder={"/\n/post/*\n/pricing"}
          />
          <p className="text-xs text-muted-foreground">{t("admin.popups.settings.pathsHint")}</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("excludePaths")}>{t("admin.popups.settings.excludePaths")}</Label>
          <Textarea
            id={fieldId("excludePaths")}
            rows={3}
            value={pathsToText(value.excludePaths)}
            onChange={(e) => set("excludePaths", textToPaths(e.target.value))}
            placeholder={"/checkout/*"}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="m-0">{t("admin.popups.settings.appearanceSection")}</h2>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("width")}>{t("admin.popups.settings.width")}</Label>
          <Select value={value.width} onValueChange={(v) => set("width", v as PopupWidth)}>
            <SelectTrigger id={fieldId("width")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sm">{t("admin.popups.settings.widthSm")}</SelectItem>
              <SelectItem value="md">{t("admin.popups.settings.widthMd")}</SelectItem>
              <SelectItem value="lg">{t("admin.popups.settings.widthLg")}</SelectItem>
              <SelectItem value="xl">{t("admin.popups.settings.widthXl")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("position")}>{t("admin.popups.settings.position")}</Label>
          <Select value={value.position} onValueChange={(v) => set("position", v as PopupPosition)}>
            <SelectTrigger id={fieldId("position")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="center">{t("admin.popups.settings.positionCenter")}</SelectItem>
              <SelectItem value="top">{t("admin.popups.settings.positionTop")}</SelectItem>
              <SelectItem value="bottom">{t("admin.popups.settings.positionBottom")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("overlayColor")}>{t("admin.popups.settings.overlayColor")}</Label>
          <Input
            id={fieldId("overlayColor")}
            value={value.overlayColor}
            onChange={(e) => set("overlayColor", e.target.value)}
            placeholder="rgba(0,0,0,0.7)"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={fieldId("borderRadius")}>{t("admin.popups.settings.borderRadius")}</Label>
          <Input
            id={fieldId("borderRadius")}
            type="number"
            min={0}
            value={value.borderRadiusPx}
            onChange={(e) => set("borderRadiusPx", Math.max(0, Number(e.target.value) || 0))}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={fieldId("showCloseButton")} className="font-normal">
            {t("admin.popups.settings.showCloseButton")}
          </Label>
          <Switch
            id={fieldId("showCloseButton")}
            checked={value.showCloseButton}
            onCheckedChange={(v) => set("showCloseButton", v)}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={fieldId("closeOnOverlay")} className="font-normal">
            {t("admin.popups.settings.closeOnOverlay")}
          </Label>
          <Switch
            id={fieldId("closeOnOverlay")}
            checked={value.closeOnOverlay}
            onCheckedChange={(v) => set("closeOnOverlay", v)}
          />
        </div>
      </section>
    </div>
  );
}
