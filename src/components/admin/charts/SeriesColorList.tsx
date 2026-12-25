// Kolory serii: próbka KOLORU NARYSOWANEGO przy nazwie każdej serii. Pod paletą
// ról pierwsze serie zamiast próbnika mają nazwę roli - ich kolor zmienia wybór
// serii wyróżnionej. Seria bez farby na rysunku (kolumna osi X wykresu
// punktowego) nie ma próbki.
import { useState } from "react";
import type { ChartPalette } from "@/lib/charts/seriesStyle";
import type { ChartKind, ChartSeries } from "@/lib/charts/types";
import { ChartColorPicker, ColorSwatch, SeriesRoleChip } from "./ChartColorPicker";
import { drawnSeriesSwatches } from "./chartColorSlots";
import { useChartEditorT } from "./chartEditorI18n";

interface Props {
  label: string;
  kind: ChartKind;
  palette: ChartPalette;
  accentSeries: number;
  categories: readonly string[];
  series: readonly ChartSeries[];
  onPick: (series: number, colorSlot: number) => void;
}

export function SeriesColorList({
  label,
  kind,
  palette,
  accentSeries,
  categories,
  series,
  onPick,
}: Props) {
  const t = useChartEditorT();
  const [open, setOpen] = useState<number | null>(null);
  if (series.length === 0) {
    return <p className="text-[11px] text-muted-foreground">{t("chartEditor.colors.empty")}</p>;
  }
  const swatches =
    drawnSeriesSwatches(
      kind,
      { categories: [...categories], series: [...series] },
      accentSeries,
      palette,
    ) ?? [];
  return (
    <>
      <ul className="space-y-1" aria-label={label}>
        {series.map(({ name, colorSlot }, index) => {
          const swatch = swatches[index] ?? null;
          const shownName = name || t("chartEditor.grid.seriesN", { n: index + 1 });
          return (
            <li key={index} className="flex items-center gap-2 text-xs">
              {swatch === null ? (
                <span aria-hidden className="mx-1 inline-block h-4 w-4 shrink-0" />
              ) : swatch.pickable ? (
                <ChartColorPicker
                  slot={colorSlot}
                  paint={swatch.color}
                  label={t("chartEditor.colors.pickerLabel", { name: shownName })}
                  open={open === index}
                  onOpenChange={(next) => setOpen(next ? index : null)}
                  onChange={(slot) => onPick(index, slot)}
                />
              ) : (
                <ColorSwatch color={swatch.color} className="mx-1" />
              )}
              <span className="min-w-0 flex-1 truncate">{shownName}</span>
              {swatch?.role != null ? <SeriesRoleChip role={swatch.role} /> : null}
            </li>
          );
        })}
      </ul>
      {swatches.some((swatch) => swatch?.role != null) ? (
        <p className="mt-1 text-[11px] text-muted-foreground">
          {t("chartEditor.colors.customHint")}
        </p>
      ) : null}
    </>
  );
}
