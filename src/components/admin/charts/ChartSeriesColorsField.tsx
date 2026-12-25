// Pole schematu `chartSeriesColors` - kolory serii widgetu wykresu. Zapis jest
// napisem POZYCYJNYM numerów slotów („3;4;8" - seria 1, 2, 3), bo tak czyta go
// `widgetChartConfig`; redaktor widzi próbki przy nazwach serii.
import { PropField } from "@/components/admin/builder/ui/atoms/PropField";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import type { SchemaFieldEditorProps } from "@/lib/builder/schemas";
import { parseChartData } from "@/lib/charts/csv";
import { parseChartKind } from "@/lib/charts/parse";
import { isChartPalette } from "@/lib/charts/seriesStyle";
import { asStr } from "@/lib/content-model/contentValue";
import { accentIndex, parseSeriesColors, widgetSeriesColors } from "./chartGridState";
import { SeriesColorList } from "./SeriesColorList";

export function ChartSeriesColorsField({ field, content, setContent }: SchemaFieldEditorProps) {
  const bl = useBuilderLabel();
  const label = bl(field.label) ?? field.label;
  const data = parseChartData(asStr(content.data));
  const slots = parseSeriesColors(content[field.key]);
  const series = data.series.map((s, i) => ({ ...s, colorSlot: slots[i] ?? s.colorSlot }));
  return (
    <PropField label={label} hint={bl(field.hint)}>
      <SeriesColorList
        label={label}
        kind={parseChartKind(asStr(content.kind))}
        palette={isChartPalette(content.palette) ? content.palette : "focus"}
        accentSeries={accentIndex(content.accentSeries, series.length) ?? 0}
        categories={data.categories}
        series={series}
        onPick={(index, colorSlot) =>
          setContent(
            field.key,
            widgetSeriesColors(series.map((s, i) => (i === index ? { ...s, colorSlot } : s))),
          )
        }
      />
    </PropField>
  );
}
