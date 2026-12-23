// Pole schematu `chartAccent` - seria (`accentSeries`) albo wycinek
// (`accentCategory`) wyróżniony akcentem. Zapis jest indeksem liczonym od zera,
// a redaktor wybiera nazwę. Wybór domyślny (pierwsza seria, największy wycinek)
// zapisuje `null`, tak samo jak arkusz danych.
import { PropField } from "@/components/admin/builder/ui/atoms/PropField";
import { ChoiceSelect } from "@/components/admin/editor-panel/fields/ChoiceSelect";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import type { SchemaFieldEditorProps } from "@/lib/builder/schemas";
import { parseChartData } from "@/lib/charts/csv";
import { parseChartKind } from "@/lib/charts/parse";
import { asStr } from "@/lib/content-model/contentValue";
import { accentSeriesChoices } from "./chartColorSlots";
import { accentIndex } from "./chartGridState";
import { useChartEditorT } from "./chartEditorI18n";

export function ChartAccentField({ field, content, setContent }: SchemaFieldEditorProps) {
  const bl = useBuilderLabel();
  const t = useChartEditorT();
  const data = parseChartData(asStr(content.data));
  const slices = field.key === "accentCategory";
  const options = slices
    ? [
        { value: "", label: t("chartEditor.accent.categoryAuto") },
        ...data.categories.map((name, i) => ({
          value: String(i),
          label: name || t("chartEditor.grid.categoryN", { n: i + 1 }),
        })),
      ]
    : accentSeriesChoices(parseChartKind(asStr(content.kind)), data).map(({ index, name }) => ({
        value: String(index),
        label: name || t("chartEditor.grid.seriesN", { n: index + 1 }),
      }));
  const stored = String(
    accentIndex(content[field.key], slices ? data.categories.length : data.series.length) ?? "",
  );
  const value = options.some((option) => option.value === stored) ? stored : options[0]?.value;

  return (
    <PropField label={bl(field.label)} hint={bl(field.hint)}>
      {data.series.length === 0 || value === undefined ? (
        <p className="text-[11px] text-muted-foreground">{t("chartEditor.colors.empty")}</p>
      ) : (
        <ChoiceSelect
          value={value}
          options={options}
          onChange={(next) =>
            setContent(field.key, next === "" || (!slices && next === "0") ? null : Number(next))
          }
        />
      )}
    </PropField>
  );
}
