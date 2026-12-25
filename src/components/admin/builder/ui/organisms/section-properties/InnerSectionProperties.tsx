// Opcje sekcji wewnętrznej: „Układ / Styl / Zaawansowane".
//
// Dotąd panel pokazywał tu jedno zdanie („wybierz kolumnę, aby ją edytować"),
// choć renderer czyta układ, tło, obramowanie, widoczność i regułę dostępu.
// Lista opcji odpowiada dokładnie temu, co rysuje `RenderInner`.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { OptionTabs, PanelSection } from "@/components/admin/editor-panel";
import type { InnerSectionNode } from "@/lib/builder/types";
import { BackgroundEditor, BorderEditor } from "../../molecules";
import { AdvancedSections } from "../AdvancedSections";
import { LayoutPane } from "./LayoutPane";
import { hasSettings } from "./hasSettings";

interface Props {
  section: InnerSectionNode;
  onChange: (mut: (s: InnerSectionNode) => void) => void;
  /** Zakładka opcji trzymana przez edytor - ta sama przy kolejnych elementach. */
  tab?: string;
  onTabChange?: (tab: string) => void;
}

export function InnerSectionProperties({ section, onChange, tab, onTabChange }: Props) {
  const { t } = useTranslation();
  const [ownTab, setOwnTab] = useState("layout");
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
              nested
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
              <PanelSection
                id="section.background"
                title={t("builder.stylePane.background")}
                modified={hasSettings(section.background)}
              >
                <BackgroundEditor
                  value={section.background}
                  onChange={(mut) =>
                    onChange((s) => {
                      s.background = s.background ?? {};
                      mut(s.background);
                    })
                  }
                />
              </PanelSection>
              <PanelSection
                id="section.border"
                title={t("builder.stylePane.border")}
                defaultOpen={false}
                modified={hasSettings(section.border)}
              >
                <BorderEditor
                  value={section.border}
                  onChange={(mut) =>
                    onChange((s) => {
                      s.border = s.border ?? {};
                      mut(s.border);
                    })
                  }
                />
              </PanelSection>
            </>
          ),
        },
        {
          id: "advanced",
          label: t("editorPanel.options.advanced"),
          content: (
            <AdvancedSections
              value={section.advanced}
              onChange={(mut) =>
                onChange((s) => {
                  s.advanced = s.advanced ?? {};
                  mut(s.advanced);
                })
              }
              accessNote={t("builder.sectionProps.accessNote")}
            />
          ),
        },
      ]}
    />
  );
}
