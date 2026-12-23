// Arkusz danych wykresu w CMS Elementor: wspólne okno (`DataSheetDialog`), ta sama
// siatka co w CMS Gutenberg i podgląd rysowany tym, co rysuje strona.
//
// ZAPIS. Siatka trzyma dane, kolory serii i akcenty razem (`ChartGridValue`),
// a do widgetu wracają JEDNĄ łatką: jedno działanie autora to jeden krok
// historii, a przesunięta albo usunięta seria nie gubi swojego koloru. Zmiana
// liczb i układu idzie od razu, pisanie nazwy serii albo kategorii - po 150 ms,
// żeby historia nie dostawała kroku na każdą literę.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DataImportControl } from "@/components/admin/blocks/DataImportControl";
import { ChartDataGrid } from "@/components/admin/charts/ChartDataGrid";
import { useChartEditorT } from "@/components/admin/charts/chartEditorI18n";
import {
  gridReplace,
  readWidgetGrid,
  widgetContentSignature,
  widgetGridPatch,
  widgetGridSignature,
  type ChartGridValue,
} from "@/components/admin/charts/chartGridState";
import { DataSheetDialog } from "@/components/admin/charts/DataSheetDialog";
import { Chart } from "@/components/charts/Chart";
import type { ContentPatch } from "@/lib/builder/schemas";
import { needsTextCellFix, safeTextCell, tableToChartData } from "@/lib/charts/importTable";
import { MAX_CATEGORIES, parseChartKind } from "@/lib/charts/parse";
import { isChartPalette } from "@/lib/charts/seriesStyle";
import { MAX_SERIES } from "@/lib/charts/types";
import { widgetChartConfig } from "@/lib/charts/widgetConfig";

interface Props {
  /** Dane w zapisie średnikowym widgetu. */
  value: string;
  content: Record<string, unknown>;
  /** Język treści: nazwy domyślne serii i podgląd. */
  lang: "pl" | "en";
  /** Zapis wielu kluczy jako jeden krok historii. */
  onPatch: (patch: ContentPatch) => void;
}

/** Klucz danych w treści widgetu wykresu. */
const DATA_KEY = "data";
const SYNC_DEBOUNCE_MS = 150;

/**
 * Etykieta wpisywana w siatce - bez średnika i złamania wiersza, których
 * format średnikowy nie uniesie. Bez przycinania spacji: autor jest w trakcie
 * pisania, a spacja na końcu to zwykle początek następnego słowa.
 */
const withoutSeparators = (raw: string) => raw.replace(/;/g, ",").replace(/[\n\r]+/g, " ");

/** Zmiana WYŁĄCZNIE nazw serii albo etykiet kategorii - jedyna, którą arkusz odkłada. */
function onlyLabelsChanged(prev: ChartGridValue, next: ChartGridValue): boolean {
  const a = prev.model;
  const b = next.model;
  return (
    prev.accentSeries === next.accentSeries &&
    prev.accentCategory === next.accentCategory &&
    // Wyczyszczona komórka z nieodczytanym napisem zostawia lukę jak była,
    // ale zdejmuje napis - to zmiana danych, nie etykiety.
    prev.raw === next.raw &&
    a.categories.length === b.categories.length &&
    a.series.length === b.series.length &&
    a.series.every((series, i) => {
      const other = b.series[i];
      return (
        other !== undefined &&
        other.colorSlot === series.colorSlot &&
        other.values.length === series.values.length &&
        other.values.every((value, row) => value === series.values[row])
      );
    })
  );
}

export function ChartDataSpreadsheetDialog({ value, content, lang, onPatch }: Props) {
  const t = useChartEditorT();
  const [open, setOpen] = useState(false);
  const [grid, setGrid] = useState<ChartGridValue>(() => readWidgetGrid(value, content, lang));
  const latestGrid = useRef(grid);
  latestGrid.current = grid;
  /** Dane z chwili otwarcia - do nich wraca „Przywróć". */
  const initial = useRef(grid);
  /** Podpis stanu ostatnio wysłanego albo wczytanego: rozpoznaje echo własnego zapisu. */
  const synced = useRef(widgetGridSignature(grid));
  const latest = useRef({ value, content, lang, onPatch });
  latest.current = { value, content, lang, onPatch };
  const incoming = widgetContentSignature(value, content);

  // Arkusz czyta treść przy otwarciu i po zmianie Z ZEWNĄTRZ (cofnięcie
  // w historii). Echo własnego zapisu go nie przebudowuje: autor mógł w tym
  // czasie wpisać kolejną komórkę, a ponowne wczytanie by ją skasowało.
  const wasOpen = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!open || (!justOpened && incoming === synced.current)) return;
    const source = latest.current;
    const next = readWidgetGrid(source.value, source.content, source.lang);
    setGrid(next);
    if (justOpened) initial.current = next;
    synced.current = widgetGridSignature(next);
  }, [open, incoming]);

  /** `true`, gdy było co zapisać. */
  const save = useCallback((next: ChartGridValue): boolean => {
    const signature = widgetGridSignature(next);
    if (signature === synced.current) return false;
    synced.current = signature;
    latest.current.onPatch(widgetGridPatch(next, DATA_KEY));
    return true;
  }, []);

  useEffect(() => {
    if (!open || widgetGridSignature(grid) === synced.current) return;
    const timer = setTimeout(() => save(latestGrid.current), SYNC_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [grid, open, save]);

  const change = (next: ChartGridValue) => {
    const later = onlyLabelsChanged(latestGrid.current, next);
    latestGrid.current = next;
    setGrid(next);
    if (!later) save(next);
  };

  // Liczone WYŁĄCZNIE przy otwartym oknie: składa się z całej treści widgetu,
  // a panel z zamkniętym oknem nie może czytać treści hurtem - bramka wierności
  // ustawień liczy odczyty panelu klucz po kluczu.
  const preview = useMemo(
    () =>
      open
        ? {
            ...widgetChartConfig({ ...content, ...widgetGridPatch(grid, DATA_KEY) }, lang),
            // Wykres przeskakuje tu przy każdej zmianie, a animacja na każdą
            // komórkę byłaby migotaniem.
            animate: false,
          }
        : null,
    [open, content, grid, lang],
  );

  return (
    <DataSheetDialog
      title={t("chartEditor.sheet.title")}
      subtitle={t("chartEditor.sheet.subtitle")}
      previewLabel={t("chartEditor.sheet.preview")}
      preview={preview ? <Chart config={preview} lang={lang} className="my-0" /> : null}
      footnote={t("chartEditor.sheet.limits", { categories: MAX_CATEGORIES, series: MAX_SERIES })}
      open={open}
      onOpenChange={(next) => {
        if (!next) save(latestGrid.current);
        setOpen(next);
      }}
      changed={open && widgetGridSignature(grid) !== widgetGridSignature(initial.current)}
      onReset={() => change(initial.current)}
    >
      <DataImportControl
        preview="chart"
        onRows={(rows, layout) => {
          const table = tableToChartData(rows, layout);
          // Średnik w nazwie („Kraków; Polska") rozbiłby wiersz na dwie kolumny.
          // Podmiana zmienia nazwę, więc jest policzona i zgłoszona.
          const adjusted = [...table.series.map((s) => s.name), ...table.categories].filter(
            needsTextCellFix,
          ).length;
          change(
            gridReplace(latestGrid.current, {
              categories: table.categories.map(safeTextCell),
              series: table.series.map((s) => ({ ...s, name: safeTextCell(s.name) })),
            }),
          );
          return adjusted > 0
            ? [...table.problems, { code: "labelsAdjusted" as const, count: adjusted }]
            : table.problems;
        }}
      />
      <ChartDataGrid
        value={grid}
        onChange={change}
        kind={parseChartKind(typeof content.kind === "string" ? content.kind : undefined)}
        palette={isChartPalette(content.palette) ? content.palette : "focus"}
        docLang={lang}
        sanitizeLabel={withoutSeparators}
        // Ctrl+Z w siatce: odłożony zapis idzie PRZED cofnięciem historii.
        onFlush={() => save(latestGrid.current)}
      />
    </DataSheetDialog>
  );
}
