// Molecule: enter-animation preset + duration/delay/easing/distance + play-once toggle.
import { useTranslation } from "react-i18next";
import type { AdvancedSettings, MotionPreset, MotionEasing } from "@/lib/builder/types";
import "@/lib/i18n-builder";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ClampedNumberInput } from "../atoms/ClampedNumberInput";
import { PropField } from "../atoms/PropField";

interface Props {
  value: AdvancedSettings | undefined;
  onChange: (mut: (a: AdvancedSettings) => void) => void;
}

const PRESETS: readonly MotionPreset[] = [
  "none",
  "fade",
  "slide-up",
  "slide-down",
  "slide-left",
  "slide-right",
  "zoom",
  "zoom-out",
  "bounce",
  "flip-x",
  "flip-y",
  "rotate",
  "skew",
  "blur",
  "reveal-up",
  "reveal-down",
  "tilt",
  "swing",
  "pulse",
  "rubber",
];

const EASINGS: readonly MotionEasing[] = [
  "ease-out",
  "ease",
  "ease-in",
  "ease-in-out",
  "linear",
  "spring",
  "bounce",
];

const WITH_DISTANCE: readonly MotionPreset[] = [
  "slide-up",
  "slide-down",
  "slide-left",
  "slide-right",
  "bounce",
  "reveal-up",
  "reveal-down",
];

export function MotionControl({ value, onChange }: Props) {
  const { t } = useTranslation();
  const preset = value?.animation ?? "none";
  // Puste pole = wartość domyślna z podpowiedzi. Dotąd wyczyszczenie zapisywało
  // zero, więc animacja z czasem 0 ms po prostu znikała.
  const amount = (
    key: "animationDuration" | "animationDelay" | "animationDistance",
    label: string,
    placeholder: string,
    range: { max?: number; step: number },
  ) => (
    <PropField label={label}>
      <ClampedNumberInput
        value={value?.[key]}
        onCommit={(next) =>
          onChange((a) => {
            a[key] = next;
          })
        }
        min={0}
        max={range.max}
        step={range.step}
        allowEmpty
        placeholder={placeholder}
      />
    </PropField>
  );
  return (
    <div className="space-y-3">
      <PropField label={t("builder.motion.effect")}>
        <Select
          value={preset}
          onValueChange={(v) =>
            onChange((a) => {
              a.animation = v as MotionPreset;
            })
          }
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRESETS.map((option) => (
              <SelectItem key={option} value={option}>
                {t(`builder.motion.presets.${option}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>
      {preset === "none" ? null : (
        <>
          <PropField label={t("builder.motion.easing")}>
            <Select
              value={value?.animationEasing ?? "ease-out"}
              onValueChange={(v) =>
                onChange((a) => {
                  a.animationEasing = v as MotionEasing;
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EASINGS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`builder.motion.easings.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PropField>
          <div className="grid grid-cols-2 gap-2">
            {amount("animationDuration", t("builder.motion.duration"), "600", { step: 50 })}
            {amount("animationDelay", t("builder.motion.delay"), "0", { step: 50 })}
          </div>
          {WITH_DISTANCE.includes(preset)
            ? amount("animationDistance", t("builder.motion.distance"), "24", { max: 400, step: 4 })
            : null}
          <label className="flex items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={value?.animationOnce !== false}
              onChange={(e) =>
                onChange((a) => {
                  a.animationOnce = e.target.checked;
                })
              }
            />
            {t("builder.motion.playOnce")}
          </label>
        </>
      )}
    </div>
  );
}
