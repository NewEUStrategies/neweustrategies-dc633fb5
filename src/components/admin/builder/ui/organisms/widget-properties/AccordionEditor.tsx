// Organism: FAQ-style accordion editor.
import { VariantPicker } from "../../molecules/VariantPicker";
import { LookSection } from "@/components/admin/editor-panel";
import { EditorParts } from "../EditorParts";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, saveItems, type EditorProps } from "./shared";
import { asOneOf } from "@/lib/content-model/contentValue";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

/** Warianty, które renderer accordionu (SimpleWidgets) naprawdę rysuje. */
const ACCORDION_VARIANTS = ["bordered", "separated", "minimal"] as const;

export function AccordionEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          <VariantPicker
            label={t("builder.accordionEditor.variant")}
            value={asOneOf(c.variant, ACCORDION_VARIANTS, "bordered")}
            options={[
              { value: "bordered", label: t("builder.accordionEditor.variantBordered") },
              { value: "separated", label: t("builder.accordionEditor.variantSeparated") },
              { value: "minimal", label: t("builder.accordionEditor.variantMinimal") },
            ]}
            onChange={(next) => setContent("variant", next)}
            hint={t("builder.accordionEditor.variantHint")}
          />
        </LookSection>
      }
    >
      <SchemaItemList
        label={t("builder.accordionEditor.title")}
        items={itemsOf(c, "items")}
        onChange={saveItems("items", props)}
        lang={lang}
        title="q"
        fields={() => [
          { key: "q", type: "i18nText", label: t("builder.accordionEditor.question") },
          { key: "a", type: "i18nHtml", label: t("builder.accordionEditor.answer") },
        ]}
        // Oba języki od razu: pozycja dodana przy wersji angielskiej nie miała
        // polskich kluczy, więc polska strona pokazywała puste pytanie.
        create={() => ({
          q_pl: t("builder.accordionEditor.defaultQuestion", { lng: "pl" }),
          q_en: t("builder.accordionEditor.defaultQuestion", { lng: "en" }),
          a_pl: t("builder.accordionEditor.defaultAnswer", { lng: "pl" }),
          a_en: t("builder.accordionEditor.defaultAnswer", { lng: "en" }),
        })}
      />
    </EditorParts>
  );
}
