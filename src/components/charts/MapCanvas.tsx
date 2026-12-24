import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { GeoAsset, MapDivision } from "@/lib/charts/types";
import { MAP_DETAIL_CODES } from "@/lib/charts/mapFocus";
import type { ChartThemeName } from "@/lib/charts/palette";
import type { MapScale } from "@/lib/charts/kinds/mapScale";
import type { TooltipFact, TooltipRow } from "./ChartTooltip";
import { useMapInteraction } from "./useMapInteraction";
import {
  classRangeLabel,
  MAP_NODATA_SWATCH,
  noDataPaint,
  type MapPaint,
  type MapT,
} from "./mapPaint";
import { MapCountryPanel } from "./MapCountryPanel";
import { MovingMapTooltip } from "./MovingMapTooltip";

function themeOf(): ChartThemeName {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export interface MapCanvasProps {
  lang: "pl" | "en";
  detailed: boolean;
  showDivisions: boolean;
  nationalLabel: string;
  regional: boolean;
  matches: (id: string) => boolean;
  navigate?: (id: string) => void;
  retry: () => void;
  size: { drawWidth: number; mapHeight: number; stacked: boolean; count: number };
  closeups: string[];
  mainLabel: string;

  geo: GeoAsset | undefined;
  geoError: boolean;
  /** Etykieta grupy SVG - tytuł mapy; pusty = bez atrybutu. */
  label: string;

  valueById: ReadonlyMap<string, number>;
  paintOf: (value: number, theme: ChartThemeName, id?: string) => MapPaint;
  nameOf: (id: string) => string;
  formatValue: (value: number) => string;
  tipData: {
    scale: MapScale;
    ranks: ReadonlyMap<string, number>;
    total: number;
    unit: string;
    source: string | null;
  };
  loadError: string;
}

/**
 * Płótno mapy: SVG z krajami, nakładka obrysu i tooltip. Osobny
 * komponent, bo rysuje się DWA RAZY - w panelu i w oknie powiększenia - i każde
 * płótno ma własną szerokość i stan wskazania.
 */
export default function MapCanvas({
  lang,
  detailed,
  showDivisions,
  nationalLabel,
  closeups,
  regional,
  matches,
  navigate,
  retry,
  size: { drawWidth, mapHeight, stacked, count },
  mainLabel,
  geo,
  geoError,
  label,
  valueById,
  paintOf,
  nameOf,
  formatValue,
  tipData: { scale, ranks, total, unit, source },
  loadError,
}: MapCanvasProps) {
  const { t: scoped } = useTranslation("translation", { keyPrefix: "chartsMap" });
  const t: MapT = (key, values) => scoped(key, { lng: lang, ...values });
  const {
    svgRef,
    tooltip,
    view,
    shown,
    shownPointed,
    shownFocused,
    outlined,
    outlinedIds,
    outlinedSet,
    handlers,
    onFocus,
    setFocused,
    dataKey,
  } = useMapInteraction({ geo, regional, detailed, valueById, navigate, drawWidth });
  const tipOf = (
    id: string,
  ): { rows: TooltipRow[]; facts: TooltipFact[]; source: string | null } => {
    const value = valueById.get(id);
    if (value === undefined) {
      return {
        rows: [
          { name: t("tip.value"), value: t("noData"), colorSlot: null, color: MAP_NODATA_SWATCH },
        ],
        facts: [],
        source: null,
      };
    }
    const facts: TooltipFact[] = [];
    const rank = ranks.get(id);
    if (rank !== undefined && (!detailed || total > 1)) {
      facts.push({
        label: t("tip.rank"),
        value: t("tip.rankValue", { rank, total: total }),
      });
    }
    const classIndex = scale.classIndexOf(value);
    if (classIndex !== null) {
      const c = scale.classes[classIndex];
      facts.push({ label: t("tip.range"), value: classRangeLabel(t, c.from, c.to, lang, unit) });
    }
    return {
      rows: [
        {
          name: t("tip.value"),
          value: formatValue(value),
          colorSlot: null,
          // Próbka w kolorze, którym kraj jest NAMALOWANY - nie slot palety.
          color: paintOf(value, "light", id).style,
        },
      ],
      facts,
      source,
    };
  };

  const tip = shown ? tipOf(dataKey(shown.id, shown.division)) : null;
  const noDataLabel = t("noData");
  const textOf = (id: string) => {
    const v = valueById.get(id);
    return v === undefined ? noDataLabel : formatValue(v);
  };
  const divisionName = (division: MapDivision) => division[lang] || division.en;
  const panelWidth = stacked ? drawWidth : drawWidth / count;
  const panelHeight = stacked ? mapHeight / count : mapHeight;

  let drawing: ReactNode;
  if (geoError) {
    drawing = (
      <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">
        {loadError}{" "}
        <button type="button" className="ml-2 underline" onClick={retry}>
          {t("detail.retry")}
        </button>
      </div>
    );
  } else if (geo) {
    const theme = themeOf();
    const nodata = noDataPaint(theme);
    drawing = (
      <svg
        ref={svgRef}
        width={drawWidth}
        height={mapHeight}
        viewBox={detailed ? "0 0 " + drawWidth + " " + mapHeight : geo.viewBox}
        preserveAspectRatio="xMidYMid meet"
        // group (nie img): kraje z danymi są fokusowalne.
        role="group"
        aria-label={label || undefined}
        className="block"
        {...view.handlers}
        data-zoom={view.zoom}
        style={{ touchAction: view.zoom > 1 ? "none" : "auto" }}
      >
        <g ref={view.content} className="neh-map-view">
          {detailed ? (
            <g className="neh-map-panels">
              {geo.countries.map((c, i) => {
                const value = valueById.get(c.id);
                const paint = value === undefined ? nodata : paintOf(value, theme);
                const name = nameOf(c.id);
                const valueText = value === undefined ? noDataLabel : formatValue(value);
                const label =
                  name +
                  (regional ? "" : " · " + valueText) +
                  (closeups.includes(c.id) ? " · " + mainLabel : "");
                return (
                  <MapCountryPanel
                    key={c.id}
                    country={c}
                    x={stacked ? 0 : i * panelWidth}
                    y={stacked ? i * panelHeight : 0}
                    width={panelWidth}
                    height={panelHeight}
                    label={label}
                    paint={paint}
                    showDivisions={showDivisions}
                    regional={regional}
                    matches={matches}
                    valueById={valueById}
                    paintDivision={(d, v) => paintOf(v, theme, d)}
                    active={[shownFocused, shownPointed]}
                    titleOf={(division) => {
                      const title = division ? divisionName(division) + " · " + name : name;
                      return (
                        title +
                        " · " +
                        (division ? nationalLabel + " " : "") +
                        (regional ? textOf(dataKey(c.id, division)) : valueText)
                      );
                    }}
                    divisionName={divisionName}
                    events={(division) => ({
                      ...handlers(c.id, valueById.has(dataKey(c.id, division)), division),
                      onFocus: (event) => onFocus(event, c.id, division),
                      onBlur: () => setFocused(null),
                    })}
                  />
                );
              })}
            </g>
          ) : (
            <g className="neh-map-countries">
              {/* Najpierw kraje bez danych (otoczenie regionu bledsze), potem z danymi. */}
              {geo.countries
                .filter((c) => !valueById.has(c.id))
                .map((c) => (
                  <path
                    key={c.id}
                    d={c.d}
                    className="neh-country"
                    data-nodata="true"
                    data-active={outlinedSet.has(c.id) || undefined}
                    opacity={!matches(c.id) ? 0.16 : c.near ? 0.5 : undefined}
                    fill={nodata.fill}
                    style={{ fill: nodata.style }}
                    vectorEffect="non-scaling-stroke"
                    fillRule="evenodd"
                    {...handlers(c.id, false)}
                  />
                ))}
              {geo.countries
                .filter((c) => valueById.has(c.id))
                .map((c) => {
                  const value = valueById.get(c.id) as number;
                  const paint = paintOf(value, theme);
                  return (
                    <path
                      key={c.id}
                      d={c.d}
                      className="neh-country"
                      data-active={outlinedSet.has(c.id) || undefined}
                      opacity={matches(c.id) ? undefined : 0.16}
                      vectorEffect="non-scaling-stroke"
                      fill={paint.fill}
                      // style, nie atrybut - var() w atrybutach prezentacyjnych
                      // SVG nie jest wspierany wszędzie.
                      style={{ fill: paint.style }}
                      fillRule="evenodd"
                      tabIndex={0}
                      role="img"
                      // nameOf, nie c.pl/c.en wprost: zasób geometrii bywa
                      // niepełny, a etykieta to JEDYNY kanał dostępu do tego
                      // regionu na obrazku - bez fallbacku czytnik ogłaszał
                      // "wartość bez podmiotu". Tabela i tooltip idą tą samą
                      // drogą, więc nazwa jest wszędzie ta sama.
                      aria-label={`${nameOf(c.id)}: ${formatValue(value)}`}
                      {...handlers(c.id, true)}
                      onFocus={(e) => onFocus(e, c.id)}
                      onBlur={() => setFocused((a) => (a !== null && a.id === c.id ? null : a))}
                    />
                  );
                })}
            </g>
          )}
          {!detailed && outlined.length > 0 && (
            // Najpierw WSZYSTKIE halo, potem wszystkie tusze: przy dwóch
            // sąsiadach (fokus i wskazanie) halo drugiego nie zamaluje tuszu
            // pierwszego na wspólnej granicy.
            <g className="neh-map-outline" data-outline={outlinedIds.join(" ")} aria-hidden="true">
              {outlined.map((shape) => (
                <path
                  key={`halo-${shape.id}`}
                  d={shape.d}
                  fillRule="evenodd"
                  className="neh-map-outline-halo"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {outlined.map((shape) => (
                <path
                  key={`ink-${shape.id}`}
                  d={shape.d}
                  fillRule="evenodd"
                  className="neh-map-outline-ink"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          )}
        </g>
      </svg>
    );
  } else {
    drawing = (
      <div
        aria-hidden
        className="skeleton-shimmer absolute inset-0 rounded-lg"
        style={{ opacity: 0.6 }}
      />
    );
  }

  return (
    <>
      {drawing}
      {geo && (
        <div
          className="neh-map-zoom"
          role="group"
          aria-label={t("detail.navigation")}
          onKeyDown={view.handlers.onKeyDown}
        >
          <output aria-live="polite">{Math.round(view.zoom * 100)}%</output>
          <button
            type="button"
            disabled={view.zoom >= 8}
            aria-label={t("detail.zoomIn")}
            title={t("detail.zoomIn")}
            onClick={() => view.change(1)}
          >
            +
          </button>
          <button
            type="button"
            disabled={view.zoom <= 1}
            aria-label={t("detail.zoomOut")}
            title={t("detail.zoomOut")}
            onClick={() => view.change(-1)}
          >
            −
          </button>
          {view.zoom > 1 && (
            <button
              type="button"
              aria-label={t("detail.reset")}
              title={t("detail.reset")}
              onClick={view.reset}
            >
              ↺
            </button>
          )}
        </div>
      )}
      {geo && !detailed && navigate && shown?.source !== "touch" && (
        <span className="neh-map-guide">{t(view.zoom > 1 ? "detail.drag" : "detail.open")}</span>
      )}
      {detailed && navigate && (
        <button className="neh-map-back" type="button" onClick={() => navigate("")}>
          <span aria-hidden>←&nbsp;</span>
          {t("detail.back")}
        </button>
      )}
      {!detailed &&
        navigate &&
        shown?.source === "touch" &&
        MAP_DETAIL_CODES.includes(shown.id) && (
          <button
            className="neh-map-back"
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => navigate(shown.id)}
          >
            {nameOf(shown.id)}
            <span aria-hidden>&nbsp;→</span>
          </button>
        )}
      <MovingMapTooltip
        key={[shown?.source, shown?.id, shown?.division?.id].join("/")}
        handle={tooltip}
        visible={tip !== null}
        x={shown?.x ?? 0}
        y={shown?.y ?? 0}
        containerWidth={drawWidth}
        avoidAnchor
        title={
          shown?.division ? divisionName(shown.division) : shown !== null ? nameOf(shown.id) : ""
        }
        note={shown?.division ? nameOf(shown.id) + " · " + nationalLabel : undefined}
        rows={tip?.rows ?? []}
        facts={tip?.facts ?? []}
        source={tip?.source ?? null}
      />
    </>
  );
}
