// Shared by dashboard, CMS and builder. Keep the table, caption and scale in
// the server render. The interactive surface is requested near the viewport.
import { lazy, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DataMapConfig, MapRegion } from "@/lib/charts/types";
import { CHART_SLOTS, type ChartThemeName } from "@/lib/charts/palette";
import { useMapGeometry } from "./useMapGeometry";
import { mapValues, type MapFilter } from "./mapValues";
import type { MapCanvasProps } from "./MapCanvas";
import { mapAspect, mapBox } from "@/lib/charts/geoAspect";

import type { ChartLang } from "@/lib/charts/format";
import { useContainerWidth } from "@/hooks/useContainerWidth";
import { useMapVisible } from "@/hooks/useMapVisible";
import { useRevealOnScroll, revealClassName } from "@/hooks/useRevealOnScroll";
import {
  ChartFrame,
  ChartNotes,
  CHART_TABLE_CLS,
  type ChartCaption,
  type ChartExportKeyItem,
  type ChartNote,
  type ChartPanelMeta,
} from "./ChartFrame";
import { sourceLine } from "./chartFacts";
import { MapLegend } from "./MapLegend";
import {
  classRangeLabel,
  MAP_INTERACTION_KEYS,
  MAP_METHOD_KEYS,
  MAP_NODATA_SWATCH,
  MAP_SCHEME_KEYS,
  mapPaintOf,
  formatMapValue,
  type MapPaint,
  type MapT,
} from "./mapPaint";
import "@/lib/i18n-charts-map";

const InteractiveMap = lazy(() => import("./MapCanvas"));

interface DataMapProps {
  config: DataMapConfig;
  /** Na pulpicie nazwa miary jest już w tytule. Zero oznacza brak ruchu. */
  dashboard?: boolean;
  onFocusChange?: (countries: string) => void;
  lang: ChartLang;
  className?: string;
  /** Numery przypisów źródeł nadane przez artykuł (`precomputeFootnotes`). */
  footnoteNumbers?: ReadonlyMap<string, number>;
  /** `embedded` - bez karty i przycisków (osadzenie ma własny nagłówek). */
  variant?: "panel" | "embedded";
}

export function ChoroplethMap({
  config,
  lang,
  className,
  footnoteNumbers,
  variant = "panel",
  dashboard = false,
  onFocusChange,
}: DataMapProps) {
  // Dwa haki, bo dwie nakładki: linia źródła tooltipa jest WSPÓLNA
  // z wykresami (`charts.tip.*`, `sourceLine`), reszta napisów mapy żyje
  // w `chartsMap.*`. Hak mapy stoi DRUGI - bramka rozjazdu kod-słownik
  // przypisuje literał `t("...")` do ostatniego haka nad nim.
  const { t: chartsScoped } = useTranslation("translation", { keyPrefix: "charts" });
  const { t: mapScoped } = useTranslation("translation", { keyPrefix: "chartsMap" });
  const t: MapT = (key, values) => mapScoped(key, { lng: lang, ...values });
  const chartsT = (key: string, values?: Record<string, string | number>): string =>
    chartsScoped(key, { lng: lang, ...values });

  const { ref: revealRef, state: revealState } = useRevealOnScroll<HTMLDivElement>(config.animate, {
    onMount: true,
  });
  const [detail, setDetail] = useState<{ region: MapRegion; id: string } | null>(null);
  const configured = config.focusCountries?.join(",") || "";
  const selected = configured || (detail?.region === config.region ? detail.id : "");
  const focus = useMemo(() => (selected ? selected.split(",") : []), [selected]);
  const detailed = focus.length > 0;
  const showDivisions = config.showDivisions !== false;
  const drawMap = dashboard || config.values.length > 0 || detailed;
  const active = useMapVisible(revealRef, drawMap);
  const geo = useMapGeometry(config.region, focus, active);
  const model = useMemo(
    () => mapValues(config, geo.data, focus, lang),
    [config, geo.data, focus, lang],
  );
  const {
    table: tableValues,
    regional,
    drawn,
    dropped,
    scale,
    ranks,
    nameOf,
    valueById,
    colors,
    showNoData,
  } = model;
  const [selection, select] = useState<{ scale: typeof scale; filter: MapFilter } | null>(null);
  const filter = config.showLegend && selection?.scale === scale ? selection.filter : null;
  const navigate = (id: string) => {
    if (onFocusChange) onFocusChange(id);
    else setDetail(id ? { region: config.region, id } : null);
  };
  const regionHelp = t(regional ? "detail.regionalHelp" : "detail.help");
  const unit = config.unit;
  // Reuse formatted labels across pointer, focus and slider events.
  const numbers = useMemo(() => {
    const values = [...new Set(tableValues.map((row) => row.value))];
    return new Map(values.map((value) => [value, formatMapValue(value, lang, unit)]));
  }, [tableValues, lang, unit]);
  const fmt = (value: number): string => numbers.get(value) ?? formatMapValue(value, lang, unit);
  const paintOf = (value: number, theme: ChartThemeName, id?: string): MapPaint => {
    const slot = id ? colors.get(id) : undefined;
    if (slot) return { style: "var(--chart-" + slot + ")", fill: CHART_SLOTS[slot - 1][theme] };
    return mapPaintOf(scale, config.scheme, value, theme);
  };
  const colorOf = (value: number): string => paintOf(value, "light").style;
  const accents = [...new Set(colors.values())].map((slot) => {
    const entries = [...colors].filter(([, color]) => color === slot);
    return {
      color: "var(--chart-" + slot + ")",
      label:
        entries.length === 1
          ? nameOf(entries[0][0]) + " · " + fmt(valueById.get(entries[0][0])!)
          : t("detail.highlight", { n: entries.length }),
    };
  });
  const source = sourceLine(chartsT, config);
  const [whole, setWhole] = useState<Record<string, boolean>>({});
  // An author may have entered a value for an island outside the default crop.
  const fullExtent = (country: NonNullable<typeof geo.data>["countries"][number]) =>
    whole[country.id] ??
    (regional &&
      !!country.main &&
      !!country.divisions?.some(
        (d) => valueById.has(d.id) && !country.main?.divisions?.some((m) => m.id === d.id),
      ));
  const panels = detailed
    ? (geo.data?.countries ?? []).map((country) =>
        country.main && !fullExtent(country) ? { ...country, ...country.main } : country,
      )
    : [];
  const adjustable = panels.filter((c) => c.main);
  const closeups = adjustable.filter((c) => !fullExtent(c)).map((c) => c.id);
  const canvasKey = [
    focus.join(","),
    closeups.join(","),
    showDivisions,
    regional,
    config.region,
  ].join("|");
  const hasDivisions = showDivisions && panels.some((c) => c.divisions?.length);
  const hasContext = panels.some((c) => c.context);
  const missing = showDivisions
    ? panels.filter((c) => !c.divisions?.length).map((c) => nameOf(c.id))
    : [];
  const boundaries = [
    { label: t("detail.border"), kind: "border", color: "var(--foreground)" },
    ...(hasDivisions
      ? [{ label: t("detail.divisions"), kind: "division", color: "var(--chart-ink2)" }]
      : []),
    ...(hasContext
      ? [{ label: t("detail.neighbours"), kind: "context", color: "var(--chart-ink3)" }]
      : []),
  ];

  // ---- „Jak czytać" - zdania mapy zamiast zdań o osiach i seriach.
  const schemeName = t(MAP_SCHEME_KEYS[config.scheme]);
  const coloursText =
    config.scheme === "diverging"
      ? t("read.coloursDiverging", { scheme: schemeName, midpoint: fmt(scale.midpoint ?? 0) })
      : t("read.coloursSequential", { scheme: schemeName });
  const scaleText =
    scale.kind === "classed"
      ? t("read.scaleClassed", {
          n: scale.classes.length,
          method: t(MAP_METHOD_KEYS[config.method]),
        })
      : t("read.scaleContinuous", { method: t("methods.continuous") });

  // Klucz PNG i SVG korzysta z tych samych kolorów i etykiet co legenda.
  const exportKey = (): ChartExportKeyItem[] => {
    if (!config.showLegend) return [];
    const items: ChartExportKeyItem[] =
      scale.kind === "classed"
        ? scale.classes.map((c) => ({
            label: classRangeLabel(t, c.from, c.to, lang, unit),
            color: c.color,
          }))
        : scale.classes.map((s) => ({ label: fmt(s.from), color: colorOf(s.from) }));
    const unique = items.filter((item, i) => items.findIndex((x) => x.label === item.label) === i);
    unique.push(...accents);
    if (showNoData) unique.push({ label: t("noData"), color: MAP_NODATA_SWATCH });
    if (detailed) {
      for (const boundary of boundaries)
        unique.push({
          label: boundary.label,
          color: boundary.color,
          lineWidth: boundary.kind === "border" ? 2 : 1,
        });
    }
    return unique;
  };

  const meta: ChartPanelMeta = {
    family: "map",
    help: {
      elements: hasDivisions ? regionHelp : t("read.elements"),
      colours: `${coloursText} ${scaleText}`,
      interactions: t(MAP_INTERACTION_KEYS[scale.kind]),
    },
    exportKey,
    demo: config.demo,
    provenance: config.provenance,
    sources: config.sources,
    footnoteNumbers,
    // Mapa nie rysuje pasma, celu ani suwaka zakresu.
    hasBand: false,
    hasTarget: false,
    zoomable: false,
  };

  const caption: ChartCaption = {
    source: config.source,
    sourceDate: config.sourceDate,
    unit: dashboard ? "" : unit,
    sampleSize: config.sampleSize,
    // Kartogram nie ma osi wartości, więc nie ma czego uciąć, i nie liczy
    // udziałów, więc nie ma sumy kontrolnej do zgłoszenia.
    zeroBaselineBroken: false,
    shareSumMismatch: null,
    notesShows: config.notesShows,
    notesSurprising: config.notesSurprising,
    notesHidden: config.notesHidden,
    caption: config.caption,
  };

  const frameProps = {
    title: config.title,
    description: config.description,
    lang,
    metric: null,
    // Legenda mapy to `MapLegend` pod rysunkiem, nie legenda serii ramy.
    legend: [],
    showLegend: false,
    caption,
    className,
    meta,
    variant,
  };

  // Tabela danych - przy pustym zestawie zostają same nagłówki (komunikat
  // stoi raz, w miejscu rysunku, a nie drugi raz w panelu danych).
  const table = (
    <table className={CHART_TABLE_CLS.table}>
      <thead>
        <tr>
          <th scope="col" className={CHART_TABLE_CLS.th}>
            {t(regional ? "table.division" : "table.country")}
          </th>
          <th scope="col" className={CHART_TABLE_CLS.thNum}>
            {t("table.value")}
          </th>
        </tr>
      </thead>
      <tbody>
        {[...tableValues]
          .sort((a, b) => b.value - a.value)
          .map((v) => (
            <tr key={v.id}>
              <th scope="row" className={`${CHART_TABLE_CLS.td} font-medium`}>
                {nameOf(v.id)}
              </th>
              <td className={CHART_TABLE_CLS.tdNum}>{fmt(v.value)}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );

  // PUSTY ZESTAW zostaje panelem: tytuł, źródło i rama stoją, a w miejscu
  // rysunku jest komunikat o wysokości regionu. Goła notka zamiast karty
  // zmieniała wysokość widgetu i gubiła tytuł, który autor już wpisał.
  // Bez przycisków PNG/SVG: nie ma rysunku, więc eksport kończyłby się
  // zawsze komunikatem o błędzie.
  if (!drawMap) {
    return (
      <ChartFrame {...frameProps} table={table} exportable={false}>
        <MapEmpty region={config.region} text={t("empty")} />
      </ChartFrame>
    );
  }

  const notes: ChartNote[] =
    detailed && dropped.length > 0
      ? [{ key: "outside", text: t("detail.outside", { n: dropped.length }), defect: false }]
      : dropped.length > 0
        ? [
            {
              key: "outside",
              text: t("notes.outside", { ids: dropped.map(nameOf).join(", ") }),
              defect: false,
            },
          ]
        : [];

  const canvas = {
    lang,
    detailed,
    showDivisions,
    nationalLabel: t(regional ? "detail.regional" : "detail.national"),
    regional,
    navigate: !configured || onFocusChange ? navigate : undefined,
    matches: (id: string) => model.matches(filter, id),
    retry: geo.retry,
    active,
    region: config.region,
    geo: detailed && geo.data ? { ...geo.data, countries: panels } : geo.data,
    closeups,
    focusCount: focus.length,
    mainLabel: t("detail.main"),
    geoError: geo.isError,
    label: config.title,
    valueById,
    paintOf,
    nameOf,
    formatValue: fmt,
    tipData: { scale, ranks, total: drawn.length, unit, source },
    loadError: t("loadError"),
  };

  const extent = adjustable.map(({ id }) => (
    <div
      key={id}
      role="group"
      className="neh-map-extent"
      aria-label={t("detail.frame") + " · " + nameOf(id)}
    >
      <span>{nameOf(id)}</span>
      {[false, true].map((full) => (
        <button
          key={String(full)}
          type="button"
          aria-pressed={!closeups.includes(id) === full}
          onClick={() => setWhole((prev) => ({ ...prev, [id]: full }))}
        >
          {t(full ? "detail.full" : "detail.main")}
        </button>
      ))}
    </div>
  ));

  const legend = config.showLegend ? (
    <>
      <MapLegend
        scale={scale}
        colorOf={colorOf}
        method={config.method}
        lang={lang}
        unit={unit}
        showNoData={showNoData}
        thresholds={model.thresholds}
        filter={filter}
        onFilter={(next) => select(next ? { scale, filter: next } : null)}
        accents={accents}
      />
      {panels.length > 0 && (
        <div className="neh-map-detail-key">
          <div className="neh-map-legend">
            {boundaries.map(({ kind, label }) => (
              <span className="neh-map-legend-item" key={kind}>
                <span aria-hidden className="neh-map-line" data-kind={kind} />
                {label}
              </span>
            ))}
          </div>
          {hasDivisions && <p>{regionHelp}</p>}
          {missing.length > 0 && <p>{t("detail.missing", { names: missing.join(", ") })}</p>}
          {panels.length > 1 && <p>{t("detail.separate")}</p>}
          <p>{t("detail.source")}</p>
        </div>
      )}
    </>
  ) : null;

  return (
    <ChartFrame
      {...frameProps}
      table={table}
      renderExpanded={(height) => (
        <>
          <MapCanvas key={canvasKey} {...canvas} maxHeight={height} />
          {extent}
          {legend}
          {/* Nota o kodach spoza regionu jedzie też do powiększenia: legenda
              liczy domenę z krajów narysowanych, więc bez noty okno nie
              mówiłoby, czego na rysunku brakuje. */}
          <ChartNotes notes={notes} />
        </>
      )}
    >
      <div ref={revealRef} className={revealClassName(revealState)}>
        <MapCanvas key={canvasKey} {...canvas} />
        {extent}
        {legend}
        <ChartNotes notes={notes} />
      </div>
    </ChartFrame>
  );
}

/** Pusty zestaw: komunikat w pudełku o wysokości rysunku regionu. */
function MapEmpty({ region, text }: { region: MapRegion; text: string }) {
  return (
    <div
      className="neh-map-empty flex w-full items-center justify-center text-sm text-muted-foreground"
      style={mapBox(mapAspect(region, undefined))}
    >
      <p role="status" className="m-0">
        {text}
      </p>
    </div>
  );
}

function MapCanvas({
  active,
  maxHeight,
  region,
  focusCount,
  detailed,
  geo,
  ...props
}: Omit<MapCanvasProps, "size"> & {
  active: boolean;
  maxHeight?: number;
  region: MapRegion;
  focusCount: number;
}) {
  const { ref, width } = useContainerWidth<HTMLDivElement>(720);
  const count = detailed ? focusCount : 1;
  const stacked =
    count === 2 && width < 560 && (maxHeight === undefined || maxHeight > width * 1.1);
  const aspect = detailed ? (stacked ? 1.72 : 0.86 / count) : mapAspect(region, geo);
  const drawWidth =
    maxHeight === undefined ? width : Math.max(1, Math.min(width, Math.floor(maxHeight / aspect)));
  const mapHeight = Math.round(drawWidth * aspect);
  const placeholder = (
    <div
      aria-hidden
      className="skeleton-shimmer absolute inset-0 rounded-lg"
      style={{ opacity: 0.6 }}
    />
  );
  return (
    <div ref={ref} className="neh-map-slot w-full">
      <div
        data-chart-canvas
        className="neh-map-canvas relative w-full"
        style={
          maxHeight === undefined
            ? mapBox(aspect)
            : { height: mapHeight, width: drawWidth, marginInline: "auto" }
        }
      >
        {active ? (
          <Suspense fallback={placeholder}>
            <InteractiveMap
              {...props}
              detailed={detailed}
              geo={geo}
              size={{ drawWidth, mapHeight, stacked, count }}
            />
          </Suspense>
        ) : (
          placeholder
        )}
      </div>
    </div>
  );
}
