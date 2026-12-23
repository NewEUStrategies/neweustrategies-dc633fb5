// Organism: Mega menu editor - trigger + columns (links/category/featured).
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { LookSection, SegmentedControl } from "@/components/admin/editor-panel";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { FIXED_MENU_WIDTH_PX } from "@/components/megaMenu/MegaMenu";
import { supabase } from "@/integrations/supabase/client";
import type { SchemaField } from "@/lib/builder/schemas";
import { asNum, asNumInRange, asOneOf, asStr } from "@/lib/content-model/contentValue";
import { MEGA_MENU_ICON_NAMES } from "@/lib/megaMenu/showcaseIcons";
import { PropField, FocalPointPicker } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { EditorParts } from "../EditorParts";
import { ItemFields, SchemaItemList } from "./SchemaItemList";
import {
  itemText,
  itemsOf,
  saveItems,
  saveNestedItems,
  type EditorProps,
  type Item,
} from "./shared";

const ASPECTS = ["16/10", "16/9", "4/3", "1/1", "3/4"] as const;

const newLink = () => ({ label_pl: "Nowy link", label_en: "New link", href: "" });

function useTexts() {
  const { t } = useTranslation();
  return (key: string) => t(`builder.megaMenuEditor.${key}`);
}

export function MegaMenuEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const text = useTexts();
  const field = (schema: SchemaField) => (
    <SchemaFieldControl field={schema} lang={lang} content={c} setContent={setContent} />
  );
  const choice = <V extends string>(
    key: string,
    label: string,
    value: V,
    options: readonly V[],
    hint?: string,
  ) => (
    <PropField label={text(label)} hint={hint}>
      <SegmentedControl
        label={text(label)}
        value={value}
        options={options.map((option) => ({ value: option, label: text(`${key}_${option}`) }))}
        onChange={(next) => setContent(key, next)}
      />
    </PropField>
  );

  return (
    <EditorParts
      look={
        <LookSection>
          {" "}
          {choice(
            "layout",
            "layout",
            asOneOf(c.layout, ["classic", "showcase"], "classic"),
            ["classic", "showcase"],
            text("layoutHint"),
          )}
          {field({
            key: "width",
            type: "select",
            label: text("panelWidth"),
            default: "container",
            options: ["container", "fluid", "fixed"].map((value) => ({
              value,
              label: text(`width_${value}`),
            })),
          })}
          {c.width === "fixed" ? (
            <SchemaFieldControl
              field={{
                key: "widthPx",
                type: "number",
                label: text("widthPx"),
                min: 320,
                max: 1920,
                step: 20,
                default: FIXED_MENU_WIDTH_PX,
              }}
              lang={lang}
              content={{ widthPx: asNum(c.widthPx, FIXED_MENU_WIDTH_PX) }}
              // Strona nie ma zapasu dla pustej szerokości, więc pole jej nie zapisuje.
              setContent={(key, value) => setContent(key, value ?? FIXED_MENU_WIDTH_PX)}
            />
          ) : null}
        </LookSection>
      }
    >
      {field({
        key: "trigger",
        type: "i18nText",
        label: text("triggerLabel"),
        placeholder: text("triggerPh"),
      })}
      {field({ key: "href", type: "url", label: text("labelUrl"), placeholder: "/produkty" })}
      <ItemList
        label={text("columns")}
        items={itemsOf(c, "columns")}
        onChange={saveItems("columns", props)}
        titleOf={(column) => itemText(column, "title", lang) || asStr(column.categorySlug)}
        create={() => ({
          title_pl: "Nowa kolumna",
          title_en: "New column",
          links: [newLink()],
        })}
        duplicate={(column) => ({ ...column })}
      >
        {(column, change) => <ColumnFields column={column} onChange={change} lang={lang} />}
      </ItemList>
      {choice("triggerOn", "opening", asOneOf(c.triggerOn, ["hover", "click"], "hover"), [
        "hover",
        "click",
      ])}
    </EditorParts>
  );
}

function ColumnFields({
  column,
  onChange,
  lang,
}: {
  column: Item;
  onChange: (next: (column: Item) => Item) => void;
  lang: "pl" | "en";
}) {
  const text = useTexts();
  // Jak `MegaMenu`: każdy rodzaj inny niż „category" to kolumna linków.
  // Nieznany rodzaj (stary/importowany zapis) nie może zostawić kolumny bez
  // żadnych pól.
  const kind = column.kind === "category" ? "category" : "links";

  return (
    <>
      <PropField label={text("columnType")}>
        <SegmentedControl
          label={text("columnType")}
          value={kind}
          options={[
            { value: "links", label: text("typeLinks") },
            { value: "category", label: text("typeCategory") },
          ]}
          onChange={(next) => onChange((current) => ({ ...current, kind: next }))}
        />
      </PropField>
      {kind === "category" ? (
        <CategoryFields column={column} onChange={onChange} lang={lang} />
      ) : null}
      <ItemFields
        item={column}
        onChange={onChange}
        lang={lang}
        fields={[
          {
            key: "title",
            type: "i18nText",
            label: text("columnHeading"),
            hint: kind === "category" ? text("categoryHeadingHint") : undefined,
          },
          { key: "href", type: "url", label: text("headerLink") },
        ]}
      />
      {kind === "links" ? (
        <>
          <SchemaItemList
            label={text("links")}
            items={itemsOf(column, "links")}
            onChange={saveNestedItems("links", onChange)}
            lang={lang}
            title="label"
            fields={() => [
              { key: "label", type: "i18nText", label: text("linkLabel") },
              { key: "href", type: "url", label: text("linkUrl") },
              { key: "desc", type: "i18nText", label: text("linkDesc"), rows: 2 },
              {
                key: "icon",
                type: "select",
                label: text("icon"),
                options: [
                  { value: "", label: text("none") },
                  ...MEGA_MENU_ICON_NAMES.map((name) => ({
                    value: name,
                    label: text(`icons.${name}`),
                  })),
                ],
              },
            ]}
            create={newLink}
          />
          {/* Lista na jedną pozycję: karta jest albo jej nie ma. */}
          <ItemList
            label={text("featuredCard")}
            items={itemsOf({ featured: [column.featured] }, "featured")}
            max={1}
            onChange={(_, change) =>
              onChange((current) => ({
                ...current,
                featured: change(itemsOf({ featured: [current.featured] }, "featured"))[0] ?? null,
              }))
            }
            titleOf={(card) => itemText(card, "title", lang)}
            create={() => ({ title_pl: "Tytuł", title_en: "Title" })}
          >
            {(card, change) => <FeaturedFields card={card} onChange={change} lang={lang} />}
          </ItemList>
        </>
      ) : null}
    </>
  );
}

function FeaturedFields({
  card,
  onChange,
  lang,
}: {
  card: Item;
  onChange: (next: (card: Item) => Item) => void;
  lang: "pl" | "en";
}) {
  const text = useTexts();
  const focal = {
    focalX: asNumInRange(card.focalX, 50, 0, 100),
    focalY: asNumInRange(card.focalY, 50, 0, 100),
  };
  const axis = (key: "focalX" | "focalY", name: string) => (
    <ClampedNumberInput
      value={focal[key]}
      min={0}
      max={100}
      ariaLabel={`${text("focalPoint")}: ${name} (%)`}
      onCommit={(next) => onChange((current) => ({ ...current, [key]: next ?? 50 }))}
    />
  );
  return (
    <>
      <ItemFields
        item={card}
        onChange={onChange}
        lang={lang}
        fields={[
          { key: "title", type: "i18nText", label: text("cardTitle") },
          { key: "excerpt", type: "i18nText", label: text("cardDesc"), rows: 2 },
          { key: "href", type: "url", label: text("linkUrl") },
          { key: "cta", type: "i18nText", label: text("cardCta") },
          { key: "image", type: "image", label: text("image") },
          {
            key: "aspectRatio",
            type: "select",
            label: text("aspect"),
            default: "16/10",
            options: ASPECTS.map((value) => ({ value, label: value.replace("/", ":") })),
          },
        ]}
      />
      {asStr(card.image) ? (
        <PropField label={text("focalPoint")}>
          <FocalPointPicker
            image={asStr(card.image)}
            x={focal.focalX}
            y={focal.focalY}
            aspectCls={aspectClassFor(asStr(card.aspectRatio) || "16/10")}
            placeholderColor={asStr(card.placeholderColor) || undefined}
            onChange={(focalX, focalY) => onChange((current) => ({ ...current, focalX, focalY }))}
          />
          <div className="mt-1 grid grid-cols-2 gap-1">
            {axis("focalX", "X")}
            {axis("focalY", "Y")}
          </div>
        </PropField>
      ) : null}
      <ItemFields
        item={card}
        onChange={onChange}
        lang={lang}
        fields={[
          {
            key: "placeholderColor",
            type: "color",
            label: text("placeholderBg"),
            inheritedValue: "#e5e7eb",
          },
        ]}
      />
    </>
  );
}

function CategoryFields({
  column,
  onChange,
  lang,
}: {
  column: Item;
  onChange: (next: (column: Item) => Item) => void;
  lang: "pl" | "en";
}) {
  const { i18n } = useTranslation();
  const text = useTexts();
  const slug = asStr(column.categorySlug);
  const { data: categories = [] } = useQuery({
    queryKey: ["mega-menu-cats"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("categories")
        .select("slug, name_pl, name_en")
        .order("name_pl");
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <>
      <PropField label={text("category")}>
        <Select
          value={slug || "__none"}
          onValueChange={(next) =>
            onChange((current) => ({ ...current, categorySlug: next === "__none" ? "" : next }))
          }
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">{text("none")}</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.slug} value={category.slug}>
                {(i18n.language === "en" ? category.name_en : "") || category.name_pl}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>
      <ItemFields
        // Liczba wpisów czytana jak w `MegaMenu`: także z napisu, w granicach 1-8.
        item={{ ...column, postCount: Math.min(Math.max(Number(column.postCount) || 4, 1), 8) }}
        onChange={onChange}
        lang={lang}
        fields={[
          {
            key: "postCount",
            type: "number",
            label: text("postCount"),
            min: 1,
            max: 8,
            default: 4,
          },
          {
            key: "viewAllHref",
            type: "url",
            label: text("viewAllLink"),
            placeholder: `/category/${slug || "…"}`,
          },
        ]}
      />
    </>
  );
}

function aspectClassFor(ratio: string): string {
  if (ratio === "16/9") return "aspect-[16/9]";
  if (ratio === "4/3") return "aspect-[4/3]";
  if (ratio === "1/1") return "aspect-square";
  if (ratio === "3/4") return "aspect-[3/4]";
  return "aspect-[16/10]";
}
