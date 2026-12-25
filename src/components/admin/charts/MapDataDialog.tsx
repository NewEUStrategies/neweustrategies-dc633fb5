// Arkusz danych mapy w CMS Elementor: wspólne okno (`DataSheetDialog`), ta sama
// siatka co w CMS Gutenberg i mapa rysowana tym, co rysuje strona. Każda zmiana
// siatki idzie do widgetu od razu, więc jedno działanie to jeden krok historii.
import { useEffect, useMemo, useRef, useState } from "react";
import "@/lib/i18n-map-editor";
import { DataImportControl } from "@/components/admin/blocks/DataImportControl";
import { ChoroplethMap } from "@/components/charts/ChoroplethMap";
import { parseMapFocus } from "@/lib/charts/mapFocus";
import type { MapRegion } from "@/lib/charts/types";
import { widgetMapConfig } from "@/lib/charts/widgetConfig";
import { useChartEditorT } from "./chartEditorI18n";
import { DataSheetDialog } from "./DataSheetDialog";
import { MapDataGrid } from "./MapDataGrid";
import { readWidgetMapRows, widgetMapText, type MapEditorRow } from "./mapGridState";
import { mapTableValues } from "./mapTableLayout";
import { useMapCountries } from "./useMapCountries";

interface Props {
  /** Tekst pola danych („ISO2; wartość" na wiersz). */
  value: string;
  onChange: (next: string) => void;
  region: MapRegion;
  content: Record<string, unknown>;
  /** Język treści: nazwy krajów, liczby i podgląd. */
  lang: "pl" | "en";
}

export function MapDataDialog({ value, onChange, region, content, lang }: Props) {
  const t = useChartEditorT();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<readonly MapEditorRow[]>(() => readWidgetMapRows(value));
  /** Dane z chwili otwarcia - do nich wraca „Przywróć". */
  const initial = useRef(rows);
  /** Tekst ostatnio wysłany albo wczytany: rozpoznaje echo własnego zapisu. */
  const synced = useRef(value);

  // Zasób regionu wczytuje się dopiero z otwartym oknem.
  const focusCountries = open ? content.focusCountries : undefined;
  const focus = useMemo(() => parseMapFocus(focusCountries), [focusCountries]);
  const { countries, lookup } = useMapCountries(region, focus, open);

  // Siatka czyta treść przy otwarciu i po zmianie Z ZEWNĄTRZ (cofnięcie
  // w historii), ale nie po echu własnego zapisu.
  const wasOpen = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!open || (!justOpened && value === synced.current)) return;
    const next = readWidgetMapRows(value);
    setRows(next);
    if (justOpened) initial.current = next;
    synced.current = value;
  }, [open, value]);

  const change = (next: readonly MapEditorRow[]) => {
    setRows(next);
    const text = widgetMapText(next);
    if (text === synced.current) return;
    synced.current = text;
    onChange(text);
  };

  // Liczone WYŁĄCZNIE przy otwartym oknie: składa się z całej treści widgetu,
  // a bramka wierności ustawień liczy odczyty panelu klucz po kluczu.
  const preview = useMemo(
    () =>
      open
        ? { ...widgetMapConfig({ ...content, data: widgetMapText(rows) }, lang), animate: false }
        : null,
    [open, content, rows, lang],
  );

  return (
    <DataSheetDialog
      title={t("mapEditor.dialog.title")}
      subtitle={t("mapEditor.dialog.subtitle")}
      previewLabel={t("mapEditor.dialog.preview")}
      preview={preview ? <ChoroplethMap config={preview} lang={lang} className="my-0" /> : null}
      open={open}
      onOpenChange={setOpen}
      changed={open && widgetMapText(rows) !== widgetMapText(initial.current)}
      onReset={() => change(initial.current)}
    >
      <DataImportControl
        hint={t("mapEditor.import.hint")}
        preview="map"
        countryIndex={lookup.index}
        onRows={(table, layout) => {
          const { values, problems } = mapTableValues(table, lookup.index, layout);
          change(values);
          return problems;
        }}
      />
      <MapDataGrid rows={rows} onChange={change} countries={countries} docLang={lang} />
    </DataSheetDialog>
  );
}
