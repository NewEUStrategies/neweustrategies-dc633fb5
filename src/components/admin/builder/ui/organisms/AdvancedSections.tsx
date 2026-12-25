// Ustawienia zaawansowane wspólne dla widgetu, kolumny i sekcji: widoczność,
// animacja, dostęp, identyfikatory i własny CSS. Jedno źródło - trzy panele
// miały trzy kopie, które zdążyły się rozjechać w napisach i kolejności.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { PanelSection } from "@/components/admin/editor-panel";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AdvancedSettings } from "@/lib/builder/types";
import { PropField } from "../atoms/PropField";
import { AccessControl } from "../molecules/AccessControl";
import { MotionControl } from "../molecules/MotionControl";
import { VisibilityControl } from "../molecules/VisibilityControl";

interface Props {
  value: AdvancedSettings | undefined;
  onChange: (mut: (advanced: AdvancedSettings) => void) => void;
  /** Uwaga pod regułami dostępu (kontenery: „w edytorze zawsze widoczne"). */
  accessNote?: string;
  /** Własny CSS - kolumna go nie obsługuje. */
  customCss?: boolean;
}

export function AdvancedSections({ value, onChange, accessNote, customCss = false }: Props) {
  const { t } = useTranslation();
  return (
    <>
      <PanelSection
        id="advanced.visibility"
        title={t("builder.widgetProps.visibility")}
        modified={Object.values(value?.hideOn ?? {}).some(Boolean)}
      >
        <VisibilityControl value={value} onChange={onChange} />
      </PanelSection>

      <PanelSection
        id="advanced.motion"
        title={t("builder.widgetProps.motion")}
        defaultOpen={false}
        modified={(value?.animation ?? "none") !== "none"}
      >
        <MotionControl value={value} onChange={onChange} />
      </PanelSection>

      <PanelSection
        id="advanced.access"
        title={t("builder.widgetProps.access")}
        defaultOpen={false}
        modified={(value?.access?.auth ?? "any") !== "any" || !!value?.access?.roles?.length}
      >
        <AccessControl value={value} onChange={onChange} />
        {accessNote ? <p className="text-[11px] text-muted-foreground">{accessNote}</p> : null}
      </PanelSection>

      <PanelSection
        id="advanced.identifiers"
        title={t("builder.widgetProps.identifiers")}
        defaultOpen={false}
        modified={!!value?.htmlId || !!value?.cssClass}
      >
        <PropField label={t("builder.widgetProps.htmlId")}>
          <Input
            value={value?.htmlId ?? ""}
            onChange={(e) =>
              onChange((a) => {
                a.htmlId = e.target.value || undefined;
              })
            }
          />
        </PropField>
        <PropField label={t("builder.widgetProps.cssClass")}>
          <Input
            value={value?.cssClass ?? ""}
            onChange={(e) =>
              onChange((a) => {
                a.cssClass = e.target.value || undefined;
              })
            }
          />
        </PropField>
      </PanelSection>

      {customCss ? (
        <PanelSection
          id="advanced.css"
          title={t("builder.widgetProps.customCss")}
          defaultOpen={false}
          modified={!!value?.customCss}
        >
          <Textarea
            rows={5}
            aria-label={t("builder.widgetProps.customCss")}
            value={value?.customCss ?? ""}
            onChange={(e) =>
              onChange((a) => {
                a.customCss = e.target.value || undefined;
              })
            }
            className="font-mono"
            placeholder=".my-class { color: red; }"
          />
        </PanelSection>
      ) : null}
    </>
  );
}
