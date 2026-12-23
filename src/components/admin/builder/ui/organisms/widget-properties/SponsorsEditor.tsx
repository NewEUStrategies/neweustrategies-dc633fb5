// Organism: edytor widgetu "event-sponsors": poziomy sponsorskie, a w każdym
// lista sponsorów. Pusty sponsor zostaje na liście w panelu, choć strona go nie
// rysuje (`parseSponsorTiers`) - inaczej znikałby zaraz po dodaniu.
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import type { SchemaField } from "@/lib/builder/schemas";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { LookSection } from "@/components/admin/editor-panel";
import { EditorParts } from "../EditorParts";
import { ItemFields, SchemaItemList } from "./SchemaItemList";
import {
  itemText,
  itemsOf,
  newItemId,
  saveItems,
  saveNestedItems,
  type EditorProps,
} from "./shared";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

export function SponsorsEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.sponsorsEditor.${key}`);
  const field = (schema: SchemaField) => (
    <SchemaFieldControl field={schema} lang={lang} content={c} setContent={setContent} />
  );
  const tiers = itemsOf(c, "tiers");

  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          {field({
            key: "grayscale",
            type: "bool",
            label: text("grayscale"),
            hint: text("grayscaleHint"),
            default: true,
          })}
          {field({ key: "accentColor", type: "color", label: text("accent") })}
        </LookSection>
      }
    >
      {field({
        key: "heading",
        type: "i18nText",
        label: text("heading"),
        placeholder: text("headingPh"),
      })}
      {field({ key: "intro", type: "i18nText", label: text("intro"), rows: 2 })}
      <ItemList
        label={text("tiers")}
        items={tiers}
        onChange={saveItems("tiers", props)}
        titleOf={(tier) => itemText(tier, "name", lang)}
        create={() => ({
          id: newItemId("tier"),
          name_pl: `Poziom ${tiers.length + 1}`,
          name_en: `Tier ${tiers.length + 1}`,
          size: "md",
          sponsors: [],
        })}
        duplicate={(tier) => ({ ...tier, id: newItemId("tier") })}
      >
        {(tier, change) => (
          <>
            <ItemFields
              item={tier}
              onChange={change}
              lang={lang}
              fields={[
                { key: "name", type: "i18nText", label: text("tierName") },
                {
                  key: "size",
                  type: "select",
                  label: text("size"),
                  default: "md",
                  options: [
                    { value: "lg", label: text("sizeLg") },
                    { value: "md", label: text("sizeMd") },
                    { value: "sm", label: text("sizeSm") },
                  ],
                },
              ]}
            />
            <SchemaItemList
              label={text("sponsors")}
              items={itemsOf(tier, "sponsors")}
              onChange={saveNestedItems("sponsors", change)}
              lang={lang}
              title="name"
              fields={() => [
                { key: "name", type: "text", label: text("name") },
                { key: "logo", type: "image", label: text("logo") },
                { key: "url", type: "url", label: text("link") },
                {
                  key: "description",
                  type: "i18nText",
                  label: text("description"),
                  // `EventSponsorsView` rysuje opis tylko w największym rozmiarze.
                  hint: tier.size === "lg" ? undefined : text("descriptionHint"),
                  rows: 2,
                },
              ]}
              create={() => ({
                id: newItemId("spo"),
                name: "",
                logo: "",
                url: "",
                description_pl: "",
                description_en: "",
              })}
              duplicate={(sponsor) => ({ ...sponsor, id: newItemId("spo") })}
            />
          </>
        )}
      </ItemList>
    </EditorParts>
  );
}
