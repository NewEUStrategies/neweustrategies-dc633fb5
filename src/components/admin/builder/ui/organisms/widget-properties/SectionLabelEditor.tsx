// Organism: etykieta sekcji - warianty wybiera się po wyglądzie, resztę opisuje schemat.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import {
  DEFAULT_LABEL_VARIANT,
  SECTION_LABEL_SCHEMA,
  labelVariant,
} from "@/lib/builder/headingSchemas";
import {
  SECTION_LABEL_VARIANTS,
  SectionLabelRender,
  readSectionLabelProps,
} from "@/lib/builder/sectionLabelVariants";
import { asBool } from "@/lib/content-model/contentValue";
import { PreviewTiles } from "../../molecules/PreviewTiles";
import { SchemaEditor } from "../SchemaFields";
import type { EditorProps } from "./shared";

/** Rozmiary wpisane w panelu nie mieszczą się w kafelku - rysuje je kanwa. */
const TILE_SIZES = {
  labelSize: undefined,
  actionSize: undefined,
  numberSize: undefined,
  categorySize: undefined,
};

export function SectionLabelEditor({ c, lang, setContent }: Omit<EditorProps, "updateContent">) {
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  // Ten sam odczyt co na stronie.
  const shown = readSectionLabelProps(c, lang, {
    labelFallback: t("builder.sectionLabelEditor.previewLabel"),
    actionFallback: t("builder.sectionLabelEditor.more"),
  });
  return (
    <SchemaEditor
      fields={SECTION_LABEL_SCHEMA}
      content={c}
      lang={lang}
      setContent={setContent}
      controls={{
        variant: (
          <PreviewTiles
            label={bl("Wariant")}
            value={labelVariant(c.variant)}
            options={SECTION_LABEL_VARIANTS.map(({ value, label }) => ({
              value,
              label: bl(label),
            }))}
            onChange={(variant) => setContent("variant", variant)}
            preview={(variant) => (
              <div className="flex min-h-12 items-center px-2 py-1.5">
                <div className="w-full min-w-0">
                  <SectionLabelRender
                    {...shown}
                    {...TILE_SIZES}
                    href={undefined}
                    category={shown.category ?? t("builder.sectionLabelEditor.previewCategory")}
                    showRule={asBool(c.showRule, variant !== DEFAULT_LABEL_VARIANT)}
                    variant={variant}
                    size="sm"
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
