// Pole schematu `mapFocus`: państwa pokazane zamiast całego regionu.
import type { SchemaFieldEditorProps } from "@/lib/builder/schemas";
import { MapFocusPicker } from "./MapFocusPicker";

export function MapFocusField({ field, content, setContent }: SchemaFieldEditorProps) {
  const { showDivisions } = content;
  return (
    <MapFocusPicker
      value={content[field.key]}
      onFocusChange={(countries) => setContent(field.key, countries)}
      showDivisions={showDivisions !== "off" && showDivisions !== false}
      onDivisionsChange={(show) => setContent("showDivisions", show ? "on" : "off")}
      divisionData={content.divisionData}
      onDivisionDataChange={(data) => setContent("divisionData", data)}
    />
  );
}
