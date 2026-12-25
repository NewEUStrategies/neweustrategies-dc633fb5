// Kontrolki opcji wykresu, których nie opisze lista pól: arkusz danych i kolory
// serii. Dane czyta ten sam parser, który rysuje stronę.
import { useMemo } from "react";
import { ChartDataGrid } from "@/components/admin/charts/ChartDataGrid";
import {
  blockGridChanges,
  gridReplace,
  gridSetSeriesColor,
  readBlockGrid,
  type ChartGridValue,
} from "@/components/admin/charts/chartGridState";
import { useChartEditorT } from "@/components/admin/charts/chartEditorI18n";
import { DataSheetDialog } from "@/components/admin/charts/DataSheetDialog";
import { SeriesColorList } from "@/components/admin/charts/SeriesColorList";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { Chart } from "@/components/charts/Chart";
import { useBlocksI18n } from "@/lib/blocks/i18n";
import { tableToChartData } from "@/lib/charts/importTable";
import { MAX_CATEGORIES, chartKindOf, parseChartConfig } from "@/lib/charts/parse";
import { isChartPalette } from "@/lib/charts/seriesStyle";
import { MAX_SERIES } from "@/lib/charts/types";
import { useBlockEditorLang } from "../../BlockEditorContext";
import { DataImportControl } from "../../DataImportControl";
import type { BlockControlProps, BlockData } from "../blockFields";
import { useDataSheet } from "./useDataSheet";

const paletteOf = (data: BlockData) => (isChartPalette(data.palette) ? data.palette : "focus");

/** Zapis siatki do bloku; `null` zdejmuje ustawienie, które siatka usunęła. */
const gridPatch = (grid: ChartGridValue): BlockData =>
  Object.fromEntries(
    Object.entries(blockGridChanges(grid)).map(([key, value]) => [key, value ?? null]),
  );

export function ChartDataControl({ label, data, patch }: BlockControlProps) {
  const t = useChartEditorT();
  const bt = useBlocksI18n();
  const docLang = useBlockEditorLang();
  const grid = useMemo(() => readBlockGrid(data), [data]);
  const config = useMemo(() => ({ ...parseChartConfig(data), animate: false }), [data]);
  const { open, onOpenChange, initial, changed, gridRef } = useDataSheet(grid);
  const write = (next: ChartGridValue) => patch(gridPatch(next));
  return (
    <PanelField label={label}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {t("chartEditor.preview.summaryChart", {
            categories: grid.model.categories.length,
            series: grid.model.series.length,
          })}
        </span>
        <DataSheetDialog
          title={t("chartEditor.sheet.title")}
          subtitle={t("chartEditor.sheet.subtitle")}
          previewLabel={t("chartEditor.sheet.preview")}
          preview={<Chart config={config} lang={docLang} className="my-0" />}
          footnote={t("chartEditor.sheet.limits", {
            categories: MAX_CATEGORIES,
            series: MAX_SERIES,
          })}
          open={open}
          onOpenChange={onOpenChange}
          changed={changed}
          onReset={() => initial && write(initial.value)}
        >
          <DataImportControl
            hint={bt.editor("dataImport", "hintChart")}
            preview="chart"
            onRows={(rows, layout) => {
              const table = tableToChartData(rows, layout);
              write(gridReplace(grid, table));
              return table.problems;
            }}
          />
          <ChartDataGrid
            ref={gridRef}
            value={grid}
            onChange={write}
            kind={config.kind}
            palette={config.palette}
            docLang={docLang}
          />
        </DataSheetDialog>
      </div>
    </PanelField>
  );
}

export function SeriesColorsControl({ label, hint, data, patch }: BlockControlProps) {
  const grid = useMemo(() => readBlockGrid(data), [data]);
  return (
    <PanelField label={label} hint={hint}>
      <SeriesColorList
        label={label}
        kind={chartKindOf(data)}
        palette={paletteOf(data)}
        accentSeries={grid.accentSeries}
        categories={grid.model.categories}
        series={grid.model.series}
        onPick={(index, slot) => patch(gridPatch(gridSetSeriesColor(grid, index, slot)))}
      />
    </PanelField>
  );
}
