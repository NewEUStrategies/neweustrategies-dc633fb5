// Kontrolki opcji mapy danych, których nie opisze lista pól: arkusz krajów,
// wskazane państwa i schemat barw. Dane czyta ten sam parser, który rysuje stronę.
import { useMemo } from "react";
import "@/lib/i18n-map-editor";
import { useChartEditorT } from "@/components/admin/charts/chartEditorI18n";
import { DataSheetDialog } from "@/components/admin/charts/DataSheetDialog";
import { MapDataGrid } from "@/components/admin/charts/MapDataGrid";
import { MapFocusPicker } from "@/components/admin/charts/MapFocusPicker";
import { MapScalePicker } from "@/components/admin/charts/MapScalePicker";
import {
  blockMapValues,
  readBlockMapRows,
  type MapEditorRow,
} from "@/components/admin/charts/mapGridState";
import { mapTableValues } from "@/components/admin/charts/mapTableLayout";
import { useMapCountries } from "@/components/admin/charts/useMapCountries";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { ChoroplethMap } from "@/components/charts/ChoroplethMap";
import { parseDataMapConfig } from "@/lib/charts/parse";
import { useBlockEditorLang } from "../../BlockEditorContext";
import { DataImportControl } from "../../DataImportControl";
import type { BlockControlProps } from "../blockFields";
import { useDataSheet } from "./useDataSheet";

export function MapDataControl({ label, data, patch }: BlockControlProps) {
  const t = useChartEditorT();
  const docLang = useBlockEditorLang();
  const rows: readonly MapEditorRow[] = useMemo(() => readBlockMapRows(data.values), [data.values]);
  const config = useMemo(() => ({ ...parseDataMapConfig(data), animate: false }), [data]);
  const { open, onOpenChange, initial, changed, gridRef } = useDataSheet(rows);
  const { countries, lookup } = useMapCountries(config.region, config.focusCountries, open);
  const write = (next: readonly MapEditorRow[]) => patch({ values: blockMapValues(next) });
  return (
    <PanelField label={label}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {t("chartEditor.preview.summaryMap", { count: config.values.length })}
        </span>
        <DataSheetDialog
          title={t("mapEditor.dialog.title")}
          subtitle={t("mapEditor.dialog.subtitle")}
          previewLabel={t("mapEditor.dialog.preview")}
          preview={<ChoroplethMap config={config} lang={docLang} className="my-0" />}
          open={open}
          onOpenChange={onOpenChange}
          changed={changed}
          onReset={() => initial && write(initial.value)}
        >
          <DataImportControl
            hint={t("mapEditor.import.hint")}
            preview="map"
            countryIndex={lookup.index}
            onRows={(table, layout) => {
              const { values, problems } = mapTableValues(table, lookup.index, layout);
              write(values);
              return problems;
            }}
          />
          <MapDataGrid
            ref={gridRef}
            rows={rows}
            onChange={write}
            countries={countries}
            docLang={docLang}
          />
        </DataSheetDialog>
      </div>
    </PanelField>
  );
}

export function MapFocusControl({ data, patch }: BlockControlProps) {
  return (
    <MapFocusPicker
      value={data.focusCountries}
      onFocusChange={(countries) => patch({ focusCountries: countries || null })}
      showDivisions={data.showDivisions !== false}
      onDivisionsChange={(showDivisions) => patch({ showDivisions })}
      divisionData={data.divisionData}
      onDivisionDataChange={(divisionData) => patch({ divisionData: divisionData || null })}
    />
  );
}

export function MapSchemeControl({ label, hint, data, patch }: BlockControlProps) {
  const docLang = useBlockEditorLang();
  const config = useMemo(() => parseDataMapConfig(data), [data]);
  return (
    <PanelField label={label} hint={hint}>
      <MapScalePicker config={config} docLang={docLang} onChange={(scheme) => patch({ scheme })} />
    </PanelField>
  );
}
