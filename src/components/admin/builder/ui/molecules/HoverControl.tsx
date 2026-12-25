// Molecule: hover-state editor (bg, text, transform, shadow, transition).
import { useTranslation } from "react-i18next";
import type { HoverStyle } from "@/lib/builder/types";
import { Switch } from "@/components/ui/switch";
import { PropField } from "../atoms/PropField";
import { ColorField } from "../atoms/ColorField";
import { ClampedNumberInput } from "../atoms/ClampedNumberInput";
import { StepperInput } from "../atoms/StepperInput";
import { ShadowField } from "./ShadowField";
import "@/lib/i18n-builder";

interface Props {
  value: HoverStyle | undefined;
  /** Widget rysuje napis albo ikonę, więc kolor tekstu coś w nim zmieni. */
  colorsText?: boolean;
  onChange: (next: HoverStyle | undefined) => void;
}

export function HoverControl({ value, colorsText = true, onChange }: Props) {
  const { t } = useTranslation();
  const v = value ?? {};
  const set = (patch: Partial<HoverStyle>) => onChange({ ...v, ...patch });
  const enabled = !!value;

  return (
    <div className="space-y-3">
      <PropField label={t("builder.hover.enable")} inline>
        <Switch
          checked={enabled}
          onCheckedChange={(on) => onChange(on ? (value ?? { transitionMs: 200 }) : undefined)}
        />
      </PropField>

      {enabled && (
        <>
          <PropField label={t("builder.hover.bg")}>
            <ColorField
              value={v.bgColor}
              placeholder={t("builder.hover.same")}
              onChange={(bgColor) => set({ bgColor })}
            />
          </PropField>
          {colorsText || v.textColor ? (
            <PropField label={t("builder.hover.text")}>
              <ColorField
                value={v.textColor}
                placeholder={t("builder.hover.same")}
                onChange={(textColor) => set({ textColor })}
              />
            </PropField>
          ) : null}
          <PropField label={t("builder.hover.scale")} inline>
            <ClampedNumberInput
              // W treści stoi mnożnik CSS, a redaktor myśli procentami.
              value={v.scale === undefined ? undefined : Math.round(v.scale * 1000) / 10}
              min={50}
              max={200}
              precision={1}
              allowEmpty
              emptyStart={100}
              placeholder="100"
              onCommit={(percent) =>
                set({ scale: percent === undefined ? undefined : Math.round(percent * 10) / 1000 })
              }
              className="w-24"
            />
          </PropField>
          <PropField
            label={t("builder.hover.translateY")}
            hint={t("builder.hover.translateYHint")}
            inline
          >
            <StepperInput
              value={v.translateY}
              placeholder="0"
              onChange={(translateY) => set({ translateY })}
              className="w-24"
            />
          </PropField>
          <PropField label={t("builder.hover.radius")} inline>
            <StepperInput
              value={v.borderRadius}
              placeholder={t("builder.hover.same")}
              min={0}
              onChange={(borderRadius) => set({ borderRadius })}
              className="w-24"
            />
          </PropField>
          <ShadowField
            label={t("builder.hover.shadow")}
            value={v.shadow}
            onChange={(shadow) => set({ shadow })}
          />
          <PropField label={t("builder.hover.transition")} inline>
            <ClampedNumberInput
              value={v.transitionMs}
              min={0}
              step={20}
              allowEmpty
              emptyStart={200}
              placeholder="200"
              onCommit={(transitionMs) => set({ transitionMs })}
              className="w-24"
            />
          </PropField>
        </>
      )}
    </div>
  );
}
