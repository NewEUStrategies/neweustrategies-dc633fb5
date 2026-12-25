// Organism: lista z oceną. Ustawienia opisuje schemat (`ratedListSchema`), a edytor
// dokłada własną listę pozycji z ocenami.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { AdminDatePicker } from "@/components/admin/blocks/AdminDatePicker";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { itemDay } from "@/lib/builder/itemDate";
import { useAdminLang } from "@/lib/builder/labelsEn";
import { RATED_LIST_SCHEMA, RATED_LIST_SOURCE } from "@/lib/builder/ratedListSchema";
import type { SchemaField } from "@/lib/builder/schemas";
import { asNum, asStr } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { AuthorSection } from "../../molecules/AuthorDisplayControl";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { EditorParts } from "../EditorParts";
import { SchemaGroups } from "../SchemaFields";
import { ItemFields } from "./SchemaItemList";
import { itemText, itemsOf, saveItems, type EditorProps, type Item } from "./shared";

// Ocena pozycji: renderer rysuje pasek `Math.min(100, Math.max(0, rating * 10))`%,
// czyli skalę 0-10 z krokiem 0,1 (etykieta „na 10").
const RATING = { min: 0, max: 10, step: 0.1, precision: 1 } as const;

const FORMATS = ["standard", "video", "gallery", "quote", "audio", "link"] as const;

const OPTIONS = RATED_LIST_SCHEMA.filter((field) => field !== RATED_LIST_SOURCE);

export function RatedListEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const schema = { fields: OPTIONS, content: c, lang, setContent };
  return (
    <EditorParts
      look={
        <>
          <SchemaGroups nested part="style" {...schema} />
          <AuthorSection part="style" c={c} lang={lang} setContent={setContent} />
        </>
      }
    >
      <SchemaFieldControl
        field={RATED_LIST_SOURCE}
        content={c}
        lang={lang}
        setContent={setContent}
      />
      {c.source === "dynamic" ? null : (
        <ItemList
          label={t("builder.ratedListEditor.listItems")}
          items={itemsOf(c, "items")}
          onChange={saveItems("items", props)}
          titleOf={(item) => itemText(item, "title", lang)}
          create={() => ({
            title_pl: "Nowa pozycja",
            title_en: "New item",
            excerpt_pl: "",
            excerpt_en: "",
            author: "",
            rating: 0,
            href: "",
          })}
          duplicate={(item) => ({ ...item })}
        >
          {(item, change) => <EntryFields item={item} onChange={change} lang={lang} />}
        </ItemList>
      )}
      <SchemaGroups nested part="content" {...schema} />
      <AuthorSection part="content" c={c} lang={lang} setContent={setContent} />
    </EditorParts>
  );
}

function EntryFields({
  item,
  onChange,
  lang,
}: {
  item: Item;
  onChange: (next: (item: Item) => Item) => void;
  lang: "pl" | "en";
}) {
  const { t } = useTranslation();
  const adminLang = useAdminLang();
  const text = (key: string, values?: Record<string, unknown>) =>
    t(`builder.ratedListEditor.${key}`, values);
  const date = asStr(item.date);
  const rating = asNum(item.rating, 0);
  const fields = (schema: readonly SchemaField[]) => (
    <ItemFields item={item} onChange={onChange} lang={lang} fields={schema} />
  );
  return (
    <>
      {fields([
        { key: "title", type: "i18nText", label: text("title") },
        { key: "excerpt", type: "i18nText", label: text("excerptField"), rows: 2 },
        // Bez linku tytuł nie jest klikalny, a „Czytaj więcej” nigdy się nie
        // rysuje, mimo że panel ma dla niego całą sekcję.
        { key: "href", type: "url", label: text("itemLink"), placeholder: "/post/…" },
        {
          key: "category",
          type: "i18nText",
          label: text("category"),
          placeholder: text("categoryPh"),
        },
        { key: "author", type: "text", label: text("author") },
      ])}
      <PropField label={text("rating")}>
        {/* Wartość pokazana dosłownie (strona pisze ją obok paska bez klamry),
            zapis domknięty do skali paska. */}
        <ClampedNumberInput
          value={rating}
          min={RATING.min}
          max={RATING.max}
          step={RATING.step}
          precision={RATING.precision}
          onCommit={(v) => {
            if (v !== undefined && v !== rating) {
              onChange((current) => ({ ...current, rating: v }));
            }
          }}
        />
      </PropField>
      <PropField
        label={text("date")}
        hint={date.trim() && !itemDay(date) ? text("dateUnreadable", { text: date }) : undefined}
      >
        <AdminDatePicker
          value={itemDay(date)}
          lang={adminLang}
          onChange={(day) => onChange((current) => ({ ...current, date: day ?? "" }))}
        />
      </PropField>
      {fields([
        {
          key: "format",
          type: "select",
          label: text("postFormat"),
          default: "standard",
          options: FORMATS.map((value) => ({ value, label: text(`format_${value}`) })),
        },
      ])}
    </>
  );
}
