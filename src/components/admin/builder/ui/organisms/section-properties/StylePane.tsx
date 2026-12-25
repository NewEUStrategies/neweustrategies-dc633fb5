// Organism: Section Style tab (background, overlay, border, shape dividers, typography).
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { SectionNode, Device } from "@/lib/builder/types";
import { PanelSection } from "@/components/admin/editor-panel";
import {
  BackgroundEditor,
  OverlayEditor,
  BorderEditor,
  ShapeEditor,
  TypographyEditor,
} from "../../molecules";
import { hasSettings } from "./hasSettings";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

type Mut = (mut: (s: SectionNode) => void) => void;
const ensure = <T extends object>(v: T | undefined): T => v ?? ({} as T);
export function StylePane({
  section,
  device,
  onChange,
}: {
  section: SectionNode;
  device: Device;
  onChange: Mut;
}) {
  const { t } = useTranslation();
  const sp = (k: string) => t(`builder.stylePane.${k}`);
  return (
    <>
      <PanelSection
        id="section.background"
        title={sp("background")}
        modified={hasSettings(section.background) || hasSettings(section.backgroundHover)}
      >
        <Tabs defaultValue="normal">
          <TabsList className="grid grid-cols-2 w-full h-7">
            <TabsTrigger value="normal" className="text-xs">
              {sp("normal")}
            </TabsTrigger>
            <TabsTrigger value="hover" className="text-xs">
              {sp("hover")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="normal" className="mt-2 space-y-3">
            <BackgroundEditor
              video
              value={section.background}
              onChange={(mut) =>
                onChange((s) => {
                  s.background = ensure(s.background);
                  mut(s.background!);
                })
              }
            />
          </TabsContent>
          <TabsContent value="hover" className="mt-2 space-y-3">
            <BackgroundEditor
              value={section.backgroundHover}
              onChange={(mut) =>
                onChange((s) => {
                  s.backgroundHover = ensure(s.backgroundHover);
                  mut(s.backgroundHover!);
                })
              }
            />
          </TabsContent>
        </Tabs>
      </PanelSection>

      <PanelSection
        id="section.overlay"
        title={sp("overlay")}
        defaultOpen={false}
        modified={hasSettings(section.overlay)}
      >
        <OverlayEditor
          value={section.overlay}
          onChange={(mut) =>
            onChange((s) => {
              s.overlay = ensure(s.overlay);
              mut(s.overlay!);
            })
          }
        />
      </PanelSection>

      <PanelSection
        id="section.border"
        title={sp("border")}
        defaultOpen={false}
        modified={hasSettings(section.border)}
      >
        <BorderEditor
          value={section.border}
          onChange={(mut) =>
            onChange((s) => {
              s.border = ensure(s.border);
              mut(s.border!);
            })
          }
        />
      </PanelSection>

      <PanelSection
        id="section.shapeTop"
        title={sp("shapeTop")}
        defaultOpen={false}
        modified={hasSettings(section.shapeDividerTop)}
      >
        <ShapeEditor
          value={section.shapeDividerTop}
          onChange={(mut) =>
            onChange((s) => {
              s.shapeDividerTop = ensure(s.shapeDividerTop);
              mut(s.shapeDividerTop!);
            })
          }
        />
      </PanelSection>
      <PanelSection
        id="section.shapeBottom"
        title={sp("shapeBottom")}
        defaultOpen={false}
        modified={hasSettings(section.shapeDividerBottom)}
      >
        <ShapeEditor
          value={section.shapeDividerBottom}
          onChange={(mut) =>
            onChange((s) => {
              s.shapeDividerBottom = ensure(s.shapeDividerBottom);
              mut(s.shapeDividerBottom!);
            })
          }
        />
      </PanelSection>

      <PanelSection
        id="section.typography"
        title={sp("typography")}
        defaultOpen={false}
        modified={hasSettings(section.typography)}
      >
        <TypographyEditor
          value={section.typography}
          device={device}
          onChange={(mut) =>
            onChange((s) => {
              s.typography = ensure(s.typography);
              mut(s.typography!);
            })
          }
        />
      </PanelSection>
    </>
  );
}
