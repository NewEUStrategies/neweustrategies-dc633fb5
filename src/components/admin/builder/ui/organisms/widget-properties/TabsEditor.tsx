// Organism: tab content editor (HTML per language).
import { LookSection, SegmentedControl } from "@/components/admin/editor-panel";
import { asOneOf } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { EditorParts } from "../EditorParts";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, saveItems, type EditorProps } from "./shared";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

const ORIENTATIONS = ["horizontal", "vertical"] as const;
const ALIGNMENTS = ["left", "center", "right", "justify"] as const;

export function TabsEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const orientation = asOneOf(c.orientation, ORIENTATIONS, "horizontal");
  const layout = t("builder.tabsEditor.layout");
  const align = t("builder.tabsEditor.align");
  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          <PropField label={layout} hint={t(`builder.tabsEditor.${orientation}Hint`)}>
            <SegmentedControl
              label={layout}
              value={orientation}
              options={ORIENTATIONS.map((value) => ({
                value,
                label: t(`builder.tabsEditor.${value}`),
              }))}
              onChange={(value) => setContent("orientation", value)}
            />
          </PropField>
          {orientation === "horizontal" ? (
            <PropField label={align}>
              <SegmentedControl
                label={align}
                value={asOneOf(c.tabAlign, ALIGNMENTS, "left")}
                options={ALIGNMENTS.map((value) => ({
                  value,
                  label: t(`builder.tabsEditor.${value}`),
                }))}
                onChange={(value) => setContent("tabAlign", value)}
              />
            </PropField>
          ) : null}
        </LookSection>
      }
    >
      <SchemaItemList
        label={t("builder.tabsEditor.title")}
        items={itemsOf(c, "tabs")}
        onChange={saveItems("tabs", props)}
        lang={lang}
        title="label"
        fields={() => [
          { key: "label", type: "i18nText", label: t("builder.tabsEditor.label") },
          { key: "icon", type: "icon", label: t("builder.tabsEditor.icon") },
          { key: "html", type: "i18nHtml", label: t("builder.tabsEditor.html"), rows: 6 },
        ]}
        create={() => ({
          label_pl: "Nowa",
          label_en: "New",
          html_pl: "<p>Treść…</p>",
          html_en: "<p>Content…</p>",
        })}
      />
    </EditorParts>
  );
}
