// Szerokość i wysokość widgetu, osobno dla komputera, tabletu i telefonu.
// Mniejszy ekran bez własnej wartości bierze ją z komputera i kontrolka mówi to
// wprost, zamiast pokazywać cudzą wartość jako własną. Wyjątek: na telefonie
// widget we własnym wierszu zajmuje bez własnej wartości całą kolumnę.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import type { SegmentOption } from "@/components/admin/editor-panel/SegmentedControl";
import { FIT_CONTENT_WIDGETS, getStr } from "@/components/builder/organisms/widget-view/frame";
import { ownOnDevice, setOnDevice } from "@/lib/builder/deviceValue";
import type { AdvancedSettings, Device, WidgetNode } from "@/lib/builder/types";
import {
  WIDGET_HEIGHT_MAX_PX,
  WIDGET_HEIGHT_MIN_PX,
  seedWidthForMode,
  widgetWidthMode,
  widgetWidthValue,
  type WidgetWidthMode,
} from "@/lib/builder/widgetPanelValues";
import { PropField } from "../atoms";
import { ClampedNumberInput } from "../atoms/ClampedNumberInput";

interface Props {
  widget: WidgetNode;
  device: Device;
  onChange: (mut: (advanced: AdvancedSettings) => void) => void;
}

const DEFAULT_HEIGHT_PX = 480;

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-[11px] leading-snug text-muted-foreground">{children}</p>
);

function DeviceNote({ device }: { device: Device }) {
  const { t } = useTranslation();
  return (
    <Note>{t("builder.widgetProps.deviceHint", { device: t(`builder.devices.${device}`) })}</Note>
  );
}

export function WidgetWidth({ widget, device, onChange }: Props) {
  const { t } = useTranslation();
  const own = ownOnDevice(widget.advanced?.width, device);
  const canInherit =
    device === "tablet" || (device === "mobile" && widget.advanced?.layout === "inline");
  const mode = widgetWidthMode(own);
  const write = (width: typeof own) =>
    onChange((a) => {
      a.width = setOnDevice(a.width, device, width);
    });
  const options: SegmentOption<WidgetWidthMode | "inherit">[] = [
    { value: "full", label: t("builder.widgetProps.widthFull") },
    { value: "percent", label: t("builder.widgetProps.widthPercent") },
    { value: "px", label: t("builder.widgetProps.widthPixels") },
  ];
  if (canInherit) {
    options.unshift({ value: "inherit", label: t("builder.widgetProps.asOnDesktop") });
  }
  // Zapisany wybór zostaje na liście także tam, gdzie nic nie daje.
  if (FIT_CONTENT_WIDGETS.has(widget.type) || mode === "wrapped") {
    options.push({ value: "wrapped", label: t("builder.widgetProps.widthWrapped") });
  }
  return (
    <PanelSection
      id="advanced.width"
      title={t("builder.widgetProps.widgetWidth")}
      modified={canInherit ? own !== undefined : mode !== "full"}
    >
      <SegmentedControl
        label={t("builder.widgetProps.widgetWidth")}
        columns={2}
        value={canInherit && own === undefined ? "inherit" : mode}
        onChange={(next) => write(next === "inherit" ? undefined : seedWidthForMode(next))}
        options={options}
      />
      {mode === "percent" || mode === "px" ? (
        <PropField
          label={t(
            `builder.widgetProps.${mode === "percent" ? "widthPercentValue" : "widthPixelValue"}`,
          )}
        >
          <ClampedNumberInput
            value={widgetWidthValue(own, mode)}
            min={mode === "percent" ? 1 : 8}
            max={mode === "percent" ? 100 : 4000}
            precision={2}
            stepper
            onCommit={(next) => {
              if (next !== undefined) write(mode === "percent" ? `${next}%` : next);
            }}
          />
        </PropField>
      ) : null}
      <DeviceNote device={device} />
    </PanelSection>
  );
}

export function WidgetHeight({ widget, device, onChange }: Props) {
  const { t } = useTranslation();
  const own = ownOnDevice(widget.advanced?.height, device);
  const write = (height: typeof own) =>
    onChange((a) => {
      a.height = setOnDevice(a.height, device, height);
    });
  const ratio = widget.type === "image" ? getStr(widget.content, "ratio") : "";
  const locked = ratio !== "" && ratio !== "auto";
  return (
    <PanelSection
      id="advanced.height"
      title={t("builder.widgetProps.dimensions")}
      defaultOpen={false}
      modified={own !== undefined}
    >
      {locked ? (
        <Note>{t("builder.widgetProps.dimensionsRatioLock", { ratio })}</Note>
      ) : (
        <>
          <SegmentedControl
            label={t("builder.widgetProps.dimensions")}
            columns={device === "desktop" ? undefined : 2}
            value={typeof own === "number" ? "fixed" : own === "auto" ? "hug" : "auto"}
            onChange={(next) =>
              write(next === "auto" ? undefined : next === "hug" ? "auto" : DEFAULT_HEIGHT_PX)
            }
            options={[
              {
                value: "auto",
                label: t(
                  `builder.widgetProps.${device === "desktop" ? "dimensionsAuto" : "asOnDesktop"}`,
                ),
              },
              { value: "fixed", label: t("builder.widgetProps.dimensionsFixed") },
              { value: "hug", label: t("builder.widgetProps.dimensionsHug") },
            ]}
          />
          {typeof own === "number" ? (
            <PropField label={t("builder.widgetProps.dimensionsPx")} inline>
              <ClampedNumberInput
                value={own}
                min={WIDGET_HEIGHT_MIN_PX}
                max={WIDGET_HEIGHT_MAX_PX}
                step={10}
                stepper
                className="w-24"
                onCommit={(next) => next !== undefined && write(next)}
              />
            </PropField>
          ) : null}
          <DeviceNote device={device} />
        </>
      )}
    </PanelSection>
  );
}
