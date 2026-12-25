// Lista pozycji widgetu (karty, logotypy, zakładki). Pola pozycji opisuje ten
// sam schemat, co opcje całego widgetu: link podpowiada strony serwisu, obraz
// otwiera bibliotekę mediów, a treść z formatowaniem ma edytor.
import { Fragment, type ComponentProps } from "react";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import type { SchemaField } from "@/lib/builder/schemas";
import { asStr } from "@/lib/content-model/contentValue";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { itemText, type Item } from "./shared";

type ListProps = ComponentProps<typeof ItemList<Item>>;

interface Props extends Pick<ListProps, "label" | "items" | "onChange" | "create" | "max"> {
  /** Klucz tekstu, który nazywa zwiniętą pozycję (dwujęzyczny bez `_pl` / `_en`). */
  title: string | ((item: Item) => string);
  fields: (item: Item) => readonly SchemaField[];
  /** Kopia pozycji z własnym identyfikatorem; domyślnie zwykła kopia. */
  duplicate?: (item: Item) => Item;
  lang: "pl" | "en";
}

export function SchemaItemList({
  title,
  fields,
  lang,
  duplicate = (item) => ({ ...item }),
  ...list
}: Props) {
  return (
    <ItemList
      {...list}
      titleOf={typeof title === "string" ? (item) => itemText(item, title, lang) : title}
      imageOf={(item) => {
        const image = fields(item).find((field) => field.type === "image");
        return image ? asStr(item[image.key]) : "";
      }}
      duplicate={duplicate}
    >
      {(item, change) => (
        <ItemFields item={item} onChange={change} lang={lang} fields={fields(item)} />
      )}
    </ItemList>
  );
}

/** Pola jednej pozycji. Kolejne z tym samym `group` stoją pod wspólnym nagłówkiem. */
export function ItemFields({
  item,
  onChange,
  lang,
  fields,
}: {
  item: Item;
  onChange: (next: (item: Item) => Item) => void;
  lang: "pl" | "en";
  fields: readonly SchemaField[];
}) {
  return fields.map((field, index) => (
    <Fragment key={field.key}>
      {field.group && field.group !== fields[index - 1]?.group ? (
        <h4 className="pt-1">{field.group}</h4>
      ) : null}
      <SchemaFieldControl
        field={field}
        lang={lang}
        content={item}
        setContent={(key, value) => onChange((current) => ({ ...current, [key]: value }))}
      />
    </Fragment>
  ));
}
