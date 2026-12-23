// Organism: oś czasu. Lista wpisów: nagłówek daty albo wydarzenie z ikoną lub
// zdjęciem, tytułem, opisem i autorem.
import type { SchemaField } from "@/lib/builder/schemas";
import { EditorParts } from "../EditorParts";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, itemText, saveItems, type EditorProps, type Item } from "./shared";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

const isDate = (entry: Item) => entry.type === "heading";

export function TimelineEditor(props: EditorProps) {
  const { c, lang } = props;
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.timelineEditor.${key}`);

  // Źródło ikony zależy od jej typu; brak typu renderer (`SimpleWidgets`)
  // czyta jak zdjęcie.
  const iconFields: Record<string, SchemaField> = {
    initials: { key: "initials", type: "text", label: text("initials") },
    lucide: { key: "iconName", type: "icon", label: text("iconName") },
  };
  const avatar: SchemaField = { key: "avatar", type: "image", label: text("avatarUrl") };

  const fields = (entry: Item): SchemaField[] =>
    isDate(entry)
      ? [{ key: "date", type: "i18nText", label: text("date") }]
      : [
          { key: "title", type: "i18nText", label: text("itemTitle") },
          { key: "desc", type: "i18nText", label: text("desc"), rows: 2 },
          {
            key: "iconType",
            type: "select",
            label: text("iconType"),
            default: "avatar",
            options: [
              { value: "avatar", label: text("iconAvatar") },
              { value: "initials", label: text("iconInitials") },
              { value: "lucide", label: text("iconLucide") },
            ],
          },
          iconFields[String(entry.iconType)] ?? avatar,
          { key: "titleIconName", type: "icon", label: text("titleIconName") },
          { key: "actorName", type: "text", label: text("actorName"), group: text("actor") },
          { key: "actorAvatar", type: "image", label: text("actorAvatar"), group: text("actor") },
          { key: "actorInitials", type: "text", label: text("initials"), group: text("actor") },
          { key: "actorHref", type: "url", label: text("actorHref"), group: text("actor") },
        ];

  return (
    <EditorParts>
      <SchemaItemList
        label={text("sectionTitle")}
        items={itemsOf(c, "entries")}
        onChange={saveItems("entries", props)}
        lang={lang}
        title={(entry) =>
          isDate(entry)
            ? text("heading") + ": " + itemText(entry, "date", lang)
            : itemText(entry, "title", lang)
        }
        fields={fields}
        create={[
          {
            label: text("addItem"),
            create: () => ({
              type: "item",
              iconType: "avatar",
              avatar: "",
              initials: "?",
              iconName: "FileText",
              titleIconName: "",
              title_pl: "Nowe wydarzenie",
              title_en: "New event",
              desc_pl: "",
              desc_en: "",
              actorName: "",
              actorAvatar: "",
              actorInitials: "",
              actorHref: "",
            }),
          },
          {
            label: text("addHeading"),
            create: () => ({ type: "heading", date_pl: "Nowa data", date_en: "New date" }),
          },
        ]}
      />
    </EditorParts>
  );
}
