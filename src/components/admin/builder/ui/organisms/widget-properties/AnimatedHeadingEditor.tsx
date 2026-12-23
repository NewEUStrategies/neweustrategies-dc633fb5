// Organism: nagłówek animowany - kształt wybiera się po wyglądzie, a każdy
// fragment nagłówka może prowadzić pod własny adres.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { PanelSection } from "@/components/admin/editor-panel";
import { toWidgetLink, type AnimatedHeadingLinkKey } from "@/lib/builder/animatedHeadingLinks";
import {
  AnimatedHeadingRender,
  resolveAnimatedHeadingShape,
} from "@/lib/builder/animatedHeadingVariants";
import { ANIMATED_HEADING_SCHEMA, headingShapes, shapeForMode } from "@/lib/builder/headingSchemas";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import { toJson, type Json } from "@/lib/builder/types";
import { asStr } from "@/lib/content-model/contentValue";
import { LinkPicker } from "../../molecules/LinkPicker";
import { PreviewTiles } from "../../molecules/PreviewTiles";
import { SchemaEditor } from "../SchemaFields";
import type { EditorProps } from "./shared";

const LINKS = [
  ["linkWhole", "builder.animatedHeadingEditor.linkWhole"],
  ["linkBefore", "builder.animatedHeadingEditor.linkBefore"],
  ["linkHighlight", "builder.animatedHeadingEditor.linkHighlight"],
  ["linkAfter", "builder.animatedHeadingEditor.linkAfter"],
] as const satisfies ReadonlyArray<readonly [AnimatedHeadingLinkKey, string]>;

export function AnimatedHeadingEditor({ c, lang, setContent }: Omit<EditorProps, "updateContent">) {
  const { t } = useTranslation();
  const bl = useBuilderLabel();

  const setField = (key: string, value: Json) => {
    setContent(key, value);
    // Efekty po najechaniu mają własne kształty, więc zmiana efektu zmienia też kształt.
    if (key === "mode") setContent("shape", shapeForMode(c.shape, asStr(value)));
  };

  const links = (
    <PanelSection
      id="content.animatedHeading.links"
      title={t("builder.animatedHeadingEditor.links")}
      hint={t("builder.animatedHeadingEditor.linksHint")}
      defaultOpen={false}
      modified={LINKS.some(([key]) => toWidgetLink(c[key]))}
    >
      {LINKS.map(([key, label]) => (
        <div key={key} className="space-y-1.5">
          <h4>{t(label)}</h4>
          {key === "linkWhole" ? (
            <p className="text-[11px] text-muted-foreground">
              {t("builder.animatedHeadingEditor.linkWholeHint")}
            </p>
          ) : null}
          <LinkPicker
            value={toWidgetLink(c[key])}
            lang={lang}
            onChange={(link) => setContent(key, link ? toJson(link) : null)}
          />
        </div>
      ))}
    </PanelSection>
  );

  return (
    <SchemaEditor
      fields={ANIMATED_HEADING_SCHEMA}
      content={c}
      lang={lang}
      setContent={setField}
      after={links}
      controls={{
        shape: (
          <PreviewTiles
            label={bl("Kształt")}
            columns={3}
            value={resolveAnimatedHeadingShape(c.shape, c.mode)}
            options={headingShapes(c.mode).map(({ value, label }) => ({ value, label: bl(label) }))}
            onChange={(shape) => setContent("shape", shape)}
            preview={(shape) => (
              <div className="flex h-12 items-center justify-center">
                <div className="origin-center scale-[0.42] leading-none">
                  <AnimatedHeadingRender
                    config={{
                      mode: "highlight",
                      shape,
                      tag: "h6",
                      highlight: "Abc",
                      accentColor: asStr(c.accentColor) || undefined,
                      durationMs: 1200,
                      loop: false,
                    }}
                    preview
                  />
                </div>
              </div>
            )}
          />
        ),
      }}
    />
  );
}
