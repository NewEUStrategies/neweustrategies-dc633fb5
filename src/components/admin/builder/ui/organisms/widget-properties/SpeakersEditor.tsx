// Organism: edytor widgetu "speakers": ręczna lista prelegentów albo profile
// z CRM / wydarzenia. Filtr kategorii na stronie powstaje z pola `category`
// prelegentów, więc nie ma osobnej listy kategorii.
//
// ORGANIZACJA MA JEDNO POLE, bez bliźniaków językowych: przy źródle „baza"
// wypełnia ją jedna kolumna `company` z `get_public_speakers`, więc druga
// rubryka obiecywałaby rozróżnienie, którego publiczna projekcja nie ma.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { Input } from "@/components/ui/input";
import type { SchemaField } from "@/lib/builder/schemas";
import { asNum, asNumInRange, asOneOf, asStr } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { EventPicker } from "./EventPicker";
import { ItemFields } from "./SchemaItemList";
import { itemsOf, newItemId, saveItems, type EditorProps, type Item } from "./shared";

const SOURCES = ["manual", "directory", "event"] as const;

// Zakres liczby profili 1:1 z zapytaniem (`speakersQuery`), a strony - z widokiem
// (`SpeakersWidget`). Panel czyta tą samą klamrą, więc pokazuje to, co strona.
const LIMIT = { fallback: 24, min: 1, max: 200 } as const;
const readLimit = (v: unknown) =>
  Math.max(LIMIT.min, Math.min(LIMIT.max, Math.round(asNum(v, LIMIT.fallback))));
const readPageSize = (v: unknown) => Math.max(0, Math.round(asNum(v, 0)));

/** Liczby prelegenta tak, jak czyta je karta: napis „12" to 12, a brak to 0. */
const withCardNumbers = (item: Item): Item => ({
  ...item,
  gigs: asNum(item.gigs, 0),
  rating: asNum(item.rating, 0),
  reviews: asNum(item.reviews, 0),
});

/** Wartość spoza skali zostaje w treści, a panel mówi o niej pod polem. */
const outside = (key: string, max: number, note: string) => (item: Item) => {
  const value = asNum(item[key], 0);
  return value < 0 || value > max ? `builder.speakersEditor.${note}` : null;
};

export function SpeakersEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.speakersEditor.${key}`);
  const categoriesId = useId();
  const field = (schema: SchemaField) => (
    <SchemaFieldControl field={schema} lang={lang} content={c} setContent={setContent} />
  );

  const speakers = itemsOf(c, "speakers");
  const source = asOneOf(c.source, SOURCES, "manual");
  const pageSize = readPageSize(c.pageSize);
  const limit = readLimit(c.limit);
  const columns = String(Math.round(asNumInRange(c.columns, 3, 2, 4)));

  // Podpowiedzi z już wpisanych kategorii: filtr na stronie łączy prelegentów po
  // dokładnie tej samej nazwie.
  const categories = [
    ...new Set(speakers.map((s) => asStr(s[`category_${lang}`]).trim()).filter(Boolean)),
  ];

  return (
    <div className="space-y-3">
      {field({
        key: "heading",
        type: "i18nText",
        label: text("heading"),
        placeholder: text("speakers"),
      })}
      {field({
        key: "source",
        type: "select",
        label: text("source"),
        hint: source === "manual" ? undefined : text("sourceHint"),
        default: "manual",
        options: SOURCES.map((value) => ({ value, label: text(`source_${value}`) })),
      })}
      {source === "event" ? (
        <PropField label={text("event")}>
          <EventPicker
            value={asStr(c.eventId)}
            onChange={(id) => setContent("eventId", id)}
            lang={lang}
          />
        </PropField>
      ) : null}
      {source === "directory" ? (
        <PropField label={text("limit")}>
          <ClampedNumberInput
            value={limit}
            min={LIMIT.min}
            max={LIMIT.max}
            precision={0}
            onCommit={(v) => {
              if (v !== undefined && v !== limit) setContent("limit", v);
            }}
          />
        </PropField>
      ) : null}
      {source === "manual" ? (
        <>
          <datalist id={categoriesId}>
            {categories.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <ItemList
            label={text("speakers")}
            items={speakers}
            onChange={saveItems("speakers", props)}
            titleOf={(speaker) => asStr(speaker.name)}
            create={() => ({
              id: newItemId("sp"),
              photo: "",
              name: "",
              organization: "",
              role_pl: "",
              role_en: "",
              category_pl: "",
              category_en: "",
              gigs: 0,
              rating: 0,
              reviews: 0,
              description_pl: "",
              description_en: "",
              href: "",
            })}
            duplicate={(speaker) => ({ ...speaker, id: newItemId("sp") })}
          >
            {(speaker, change) => (
              <>
                <ItemFields
                  item={speaker}
                  onChange={change}
                  lang={lang}
                  fields={[
                    { key: "photo", type: "image", label: text("photo") },
                    { key: "name", type: "text", label: text("name") },
                    {
                      key: "organization",
                      type: "text",
                      label: text("organization"),
                      hint: text("organizationHint"),
                    },
                    { key: "role", type: "i18nText", label: text("role") },
                    { key: "description", type: "i18nText", label: text("description"), rows: 3 },
                    { key: "href", type: "url", label: text("link"), placeholder: "/author/…" },
                  ]}
                />
                <PropField
                  label={`${text("category")} (${lang.toUpperCase()})`}
                  hint={text("categoryHint")}
                >
                  <Input
                    value={asStr(speaker[`category_${lang}`])}
                    onChange={(e) => {
                      const category = e.target.value;
                      change((current) => ({ ...current, [`category_${lang}`]: category }));
                    }}
                    list={categoriesId}
                    className="h-8 text-xs"
                  />
                </PropField>
                <ItemFields
                  item={withCardNumbers(speaker)}
                  onChange={change}
                  lang={lang}
                  fields={[
                    {
                      key: "gigs",
                      type: "number",
                      label: text("gigs"),
                      note: outside("gigs", Infinity, "negativeValue"),
                      group: text("stats"),
                    },
                    {
                      key: "rating",
                      type: "number",
                      step: 0.1,
                      label: text("rating"),
                      note: outside("rating", 5, "ratingRange"),
                      group: text("stats"),
                    },
                    {
                      key: "reviews",
                      type: "number",
                      label: text("reviews"),
                      note: outside("reviews", Infinity, "negativeValue"),
                      group: text("stats"),
                    },
                  ]}
                />
              </>
            )}
          </ItemList>
        </>
      ) : null}

      <PanelSection id="content.behaviour" title={text("behaviour")}>
        {source === "manual"
          ? null
          : field({
              key: "openProfile",
              type: "bool",
              label: text("openProfile"),
              hint: text("openProfileHint"),
              default: true,
            })}
        {field({
          key: "enableSearch",
          type: "bool",
          label: text("search"),
          hint: text("searchHint"),
          default: true,
        })}
        {field({
          key: "enableSort",
          type: "bool",
          label: text("sorting"),
          hint: text("sortingHint"),
          default: true,
        })}
        <PropField label={text("pageSize")} hint={text("pageSizeHint")}>
          <ClampedNumberInput
            value={pageSize}
            min={0}
            precision={0}
            onCommit={(v) => {
              if (v !== undefined && v !== pageSize) setContent("pageSize", v);
            }}
          />
        </PropField>
        {pageSize > 0
          ? field({
              key: "pageMode",
              type: "select",
              label: text("loadMode"),
              default: "button",
              options: [
                { value: "button", label: text("loadButton") },
                { value: "scroll", label: text("loadScroll") },
              ],
            })
          : null}
      </PanelSection>
      <PanelSection id="content.appearance" title={text("appearance")}>
        <PropField label={text("columns")}>
          <SegmentedControl
            label={text("columns")}
            value={columns}
            options={["2", "3", "4"].map((value) => ({ value, label: value }))}
            onChange={(value) => setContent("columns", Number(value))}
          />
        </PropField>
        {field({ key: "accentColor", type: "color", label: text("accent") })}
      </PanelSection>
    </div>
  );
}
