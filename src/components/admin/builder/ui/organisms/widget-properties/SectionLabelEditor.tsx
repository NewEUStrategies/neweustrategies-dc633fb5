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
import { PreviewTiles } from "../../molecules/PreviewTiles";
import { SchemaEditor } from "../SchemaFields";
import type { EditorProps } from "./shared";

export function SectionLabelEditor({ c, lang, setContent }: Omit<EditorProps, "updateContent">) {
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  // Ten sam odczyt co na stronie. Rozmiary z panelu nie mieszczą się w kafelku.
  const { labelSize, actionSize, numberSize, categorySize, ...shown } = readSectionLabelProps(
    c,
    lang,
    {
      labelFallback: t("builder.sectionLabelEditor.previewLabel"),
      actionFallback: t("builder.sectionLabelEditor.more"),
    },
  );
  const category = shown.category ?? t("builder.sectionLabelEditor.previewCategory");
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
                    href={undefined}
                    category={category}
                    showRule={
                      typeof c.showRule === "boolean"
                        ? c.showRule
                        : variant !== DEFAULT_LABEL_VARIANT
                    }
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
