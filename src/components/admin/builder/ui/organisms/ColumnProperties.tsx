// Opcje kolumny: „Układ / Styl / Zaawansowane" wspólnego panelu edytorów.
import { useState } from "react";
import type {
  ColumnNode,
  Device,
  CommonStyle,
  AdvancedSettings,
  Mode,
  Themed,
} from "@/lib/builder/types";
import {
  OptionTabs,
  PanelSection,
  SegmentedControl,
  StyleContextBar,
} from "@/components/admin/editor-panel";
import { Undo as RotateCcw } from "@/lib/lucide-shim";
import { columnSpan } from "@/lib/builder/deviceValue";
import { pickMode } from "@/lib/builder/themed";
import { setMode as setThemedMode, isModeOverridden, resetMode } from "@/lib/builder/themedWrites";
import { PropField } from "../atoms/PropField";
import { ClampedNumberInput } from "../atoms/ClampedNumberInput";
import { StepperInput } from "../atoms/StepperInput";

import { ColorField } from "../atoms/ColorField";
import { SpacingControl } from "../molecules/SpacingControl";
import { AdvancedSections } from "./AdvancedSections";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

interface Props {
  column: ColumnNode;
  device: Device;
  mode?: Mode;
  onModeChange?: (m: Mode) => void;
  onChange: (mut: (c: ColumnNode) => void) => void;
  /** Zakładka opcji trzymana przez edytor - ta sama przy kolejnych elementach. */
  tab?: string;
  onTabChange?: (tab: string) => void;
}

export function ColumnProperties({
  column,
  device,
  mode = "light",
  onModeChange,
  onChange,
  tab,
  onTabChange,
}: Props) {
  const { t } = useTranslation();
  const [ownTab, setOwnTab] = useState("layout");
  const cp = (k: string, o?: Record<string, unknown>) => t(`builder.columnProps.${k}`, o);
  const setStyle = (mut: (s: CommonStyle) => void) =>
    onChange((c) => {
      c.style = c.style ?? {};
      mut(c.style);
    });
  const setAdvanced = (mut: (a: AdvancedSettings) => void) =>
    onChange((c) => {
      c.advanced = c.advanced ?? {};
      mut(c.advanced);
    });
  const setSpan = (n: number) =>
    onChange((c) => {
      c.span = { ...(c.span ?? {}), [device]: n };
    });

  // Kolor kolumny renderer czyta przez `pickMode` BEZ odwracania (`columnColor`
  // w `BuilderRenderer`): płaska wartość obowiązuje w obu trybach. Dlatego
  // kolumna zostaje przy ogólnym `setMode` - edycja jasnego stempluje ciemny
  // jego dotychczasową wartością i wygląd ciemnego trybu się nie zmienia.
  // Rodzina `*Invertible*` jest dla ramki widgetu, która płaską odwraca.
  type ColorKey = "bgColor" | "textColor";
  const getColor = (key: ColorKey): string | undefined =>
    pickMode<string>(column.style?.[key] as Themed<string> | undefined, mode);
  const setColor = (key: ColorKey, v: string | undefined) =>
    setStyle((s) => {
      (s[key] as Themed<string> | undefined) = setThemedMode<string>(
        s[key] as Themed<string> | undefined,
        mode,
        v,
      );
    });
  const isOver = (key: ColorKey) =>
    isModeOverridden(column.style?.[key] as Themed<string> | undefined, mode);
  const resetColor = (key: ColorKey) =>
    setStyle((s) => {
      const next = resetMode<string>(s[key] as Themed<string> | undefined, mode);
      if (next == null) delete (s as Record<string, unknown>)[key];
      else (s[key] as Themed<string> | undefined) = next;
    });

  const minHeight = parseInt(String(column.style?.minHeight ?? ""), 10);
  const borderRadius =
    typeof column.style?.borderRadius === "string" ? column.style.borderRadius : "";
  const hasSpacing = [column.style?.padding, column.style?.margin].some(
    (sides) => !!sides && Object.keys(sides).length > 0,
  );

  return (
    <OptionTabs
      value={tab ?? ownTab}
      onValueChange={onTabChange ?? setOwnTab}
      tabs={[
        {
          id: "layout",
          label: t("editorPanel.options.layout"),
          content: (
            <>
              <StyleContextBar device={device} />
              <div className="space-y-3 p-3">
                {device === "mobile" ? (
                  <p className="text-[12px] leading-snug text-muted-foreground">
                    {cp("widthPhone")}
                  </p>
                ) : (
                  <PropField label={cp("width")} hint={cp("widthHint")}>
                    <ClampedNumberInput
                      value={columnSpan(column.span, device)}
                      min={1}
                      max={12}
                      onCommit={(v) => setSpan(v ?? 12)}
                    />
                  </PropField>
                )}
                <PropField label={cp("minHeight")} hint={cp("minHeightHint")}>
                  <ClampedNumberInput
                    value={Number.isNaN(minHeight) ? undefined : minHeight}
                    min={0}
                    max={2000}
                    allowEmpty
                    placeholder="auto"
                    onCommit={(v) =>
                      setStyle((s) => {
                        s.minHeight = v === undefined ? undefined : `${v}px`;
                      })
                    }
                  />
                </PropField>
                <PropField label={cp("hAlign")}>
                  <SegmentedControl
                    label={cp("hAlign")}
                    value={column.contentAlign ?? "auto"}
                    onChange={(align) =>
                      onChange((c) => {
                        c.contentAlign = align === "auto" ? undefined : align;
                      })
                    }
                    options={[
                      {
                        value: "auto",
                        label: t("builder.common.autoAlign"),
                        title: t("builder.common.autoAlignHint"),
                      },
                      { value: "start", label: t("builder.common.left") },
                      { value: "center", label: t("builder.common.center") },
                      { value: "end", label: t("builder.common.right") },
                    ]}
                  />
                </PropField>
                <PropField label={cp("vAlign")}>
                  <SegmentedControl
                    label={cp("vAlign")}
                    value={column.verticalAlign ?? "start"}
                    onChange={(align) =>
                      onChange((c) => {
                        c.verticalAlign = align;
                      })
                    }
                    options={[
                      { value: "start", label: t("builder.common.top") },
                      { value: "center", label: t("builder.common.center") },
                      { value: "end", label: t("builder.common.bottom") },
                      { value: "stretch", label: cp("stretch") },
                    ]}
                  />
                </PropField>
              </div>
            </>
          ),
        },
        {
          id: "style",
          label: t("editorPanel.options.style"),
          content: (
            <>
              <StyleContextBar device={device} mode={mode} onModeChange={onModeChange} />
              <PanelSection
                id="style.colors"
                title={mode === "dark" ? cp("colorsDark") : cp("colorsLight")}
                modified={isOver("bgColor") || isOver("textColor")}
              >
                <ThemedColorRow
                  label={cp("bg")}
                  value={getColor("bgColor")}
                  onChange={(v) => setColor("bgColor", v)}
                  overridden={isOver("bgColor")}
                  onReset={() => resetColor("bgColor")}
                />
                <ThemedColorRow
                  label={cp("text")}
                  value={getColor("textColor")}
                  onChange={(v) => setColor("textColor", v)}
                  overridden={isOver("textColor")}
                  onReset={() => resetColor("textColor")}
                />
              </PanelSection>
              <PanelSection id="style.spacing" title={cp("spacing")} modified={hasSpacing}>
                <SpacingControl style={column.style} device={device} onChange={setStyle} />
              </PanelSection>
              <PanelSection
                id="style.radius"
                title={t("builder.widgetProps.cornerRounding")}
                defaultOpen={false}
                modified={borderRadius !== ""}
              >
                <PropField label={t("builder.widgetProps.radiusPx")}>
                  <StepperInput
                    value={borderRadius}
                    placeholder="8px"
                    min={0}
                    onChange={(radius) =>
                      setStyle((s) => {
                        s.borderRadius = radius;
                      })
                    }
                  />
                </PropField>
              </PanelSection>
            </>
          ),
        },
        {
          id: "advanced",
          label: t("editorPanel.options.advanced"),
          content: (
            <AdvancedSections
              value={column.advanced}
              onChange={setAdvanced}
              accessNote={cp("accessNote")}
            />
          ),
        },
      ]}
    />
  );
}

function ThemedColorRow({
  label,
  value,
  onChange,
  overridden,
  onReset,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  overridden: boolean;
  onReset: () => void;
}) {
  const { t } = useTranslation();
  return (
    <PropField
      label={
        <span className="inline-flex items-center gap-1.5">
          {label}
          {overridden && (
            <>
              <span
                className="inline-block w-1.5 h-1.5 rounded-full bg-brand"
                aria-label={t("builder.columnProps.overridden")}
                title={t("builder.columnProps.overriddenInMode")}
              />
              <button
                type="button"
                onClick={onReset}
                title={t("builder.columnProps.resetGlobal")}
                className="inline-flex items-center text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </>
          )}
        </span>
      }
    >
      <ColorField
        value={value}
        onChange={onChange}
        placeholder={t("builder.columnProps.inheritGlobal")}
      />
    </PropField>
  );
}
