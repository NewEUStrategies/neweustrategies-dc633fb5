// Organism: galeria zdjęć - lista obrazów z opisami i sposób ich ułożenia.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { IMAGE_ALT_HINT, WIDGET_SCHEMAS, type SchemaField } from "@/lib/builder/schemas";
import { galleryItems } from "@/lib/builder/galleryImages";
import { toJson } from "@/lib/builder/types";
import { EditorParts, type EditorPart } from "../EditorParts";
import { SchemaGroups } from "../SchemaFields";
import { SchemaItemList } from "./SchemaItemList";
import type { EditorProps } from "./shared";

const IMAGE_FIELDS: readonly SchemaField[] = [
  { key: "src", type: "image", label: "Obraz" },
  {
    key: "alt",
    type: "i18nText",
    label: "Opis obrazu",
    rows: 2,
    hint: IMAGE_ALT_HINT,
    describes: "src",
  },
];

export function GalleryEditor({ c, lang, setContent, updateContent }: EditorProps) {
  const { t } = useTranslation();
  const options = (part: EditorPart) => (
    <SchemaGroups
      nested
      part={part}
      fields={WIDGET_SCHEMAS.gallery ?? []}
      content={c}
      lang={lang}
      setContent={setContent}
    />
  );
  return (
    <EditorParts look={options("style")}>
      <SchemaItemList
        label={t("builder.galleryEditor.images")}
        items={galleryItems(c.images)}
        onChange={(items, change) => {
          if (!updateContent) return setContent("images", toJson(items));
          updateContent((content) => {
            content.images = toJson(change(galleryItems(content.images)));
          });
        }}
        lang={lang}
        title="alt"
        fields={() => IMAGE_FIELDS}
        create={() => ({ src: "" })}
      />
      {options("content")}
    </EditorParts>
  );
}
