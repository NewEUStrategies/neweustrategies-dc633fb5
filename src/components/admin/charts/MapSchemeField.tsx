// Pole schematu `mapScheme`: schemat barw kartogramu w opcjach widgetu.
import { useMemo } from "react";
import { PropField } from "@/components/admin/builder/ui/atoms/PropField";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import type { SchemaFieldEditorProps } from "@/lib/builder/schemas";
import { widgetMapConfig } from "@/lib/charts/widgetConfig";
import { MapScalePicker } from "./MapScalePicker";

export function MapSchemeField({ field, content, lang, setContent }: SchemaFieldEditorProps) {
  const bl = useBuilderLabel();
  // Klucze czytane POJEDYNCZO: panel czytający treść hurtem udawałby w bramce
  // wierności ustawień, że oferuje je wszystkie.
  const { region, focusCountries, data, classes, method, midpoint, unit } = content;
  const scheme = content[field.key];
  const config = useMemo(
    () =>
      widgetMapConfig(
        { region, focusCountries, data, scheme, classes, method, midpoint, unit },
        lang,
      ),
    [region, focusCountries, data, scheme, classes, method, midpoint, unit, lang],
  );
  return (
    <PropField label={bl(field.label)} hint={bl(field.hint)}>
      <MapScalePicker
        config={config}
        docLang={lang}
        onChange={(next) => setContent(field.key, next)}
      />
    </PropField>
  );
}
