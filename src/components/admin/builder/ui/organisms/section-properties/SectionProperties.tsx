// Opcje sekcji: „Układ / Styl / Zakładki / Zaawansowane" wspólnego panelu.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { OptionTabs, StyleContextBar } from "@/components/admin/editor-panel";
import type { AdvancedSettings, Device, SectionNode } from "@/lib/builder/types";
import { AdvancedSections } from "../AdvancedSections";
import { LayoutPane } from "./LayoutPane";
import { StylePane } from "./StylePane";
import { TabsPane } from "./TabsPane";

interface Props {
  section: SectionNode;
  lang: "pl" | "en";
  device: Device;
  onChange: (mut: (s: SectionNode) => void) => void;
  /** Zakładka opcji trzymana przez edytor - ta sama przy kolejnych elementach. */
  tab?: string;
  onTabChange?: (tab: string) => void;
}

export function SectionProperties({ section, lang, device, onChange, tab, onTabChange }: Props) {
  const { t } = useTranslation();
  const [ownTab, setOwnTab] = useState("layout");
  const setAdvanced = (mut: (a: AdvancedSettings) => void) =>
    onChange((s) => {
      s.advanced = s.advanced ?? {};
      mut(s.advanced);
    });
  return (
    <OptionTabs
      value={tab ?? ownTab}
      onValueChange={onTabChange ?? setOwnTab}
      tabs={[
        {
          id: "layout",
          label: t("editorPanel.options.layout"),
          content: (
            <LayoutPane
              layout={section.layout}
              onChange={(mut) =>
                onChange((s) => {
                  s.layout = s.layout ?? {};
                  mut(s.layout);
                })
              }
            />
          ),
        },
        {
          id: "style",
          label: t("editorPanel.options.style"),
          content: (
            <>
              <StyleContextBar device={device} />
              <StylePane section={section} device={device} onChange={onChange} />
            </>
          ),
        },
        {
          id: "tabs",
          label: t("editorPanel.options.sectionTabs"),
          content: <TabsPane section={section} lang={lang} onChange={onChange} />,
        },
        {
          id: "advanced",
          label: t("editorPanel.options.advanced"),
          content: (
            <AdvancedSections
              value={section.advanced}
              onChange={setAdvanced}
              accessNote={t("builder.sectionProps.accessNote")}
              customCss
            />
          ),
        },
      ]}
    />
  );
}
