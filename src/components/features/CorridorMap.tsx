// Mapa korytarzy transportowych i infrastrukturalnych.
//
// Na państwach z widocznymi granicami (`MapCountries`) leżą trasy, a na nich miejscowości: węzły
// jako pełne kropki i przystanki jako obrączki w kolorze trasy, każda z nazwą (`MapLabels`).
// Wskazane państwo ma podświetlony kontur, wskazana trasa albo miejscowość wycisza pozostałe
// trasy. Komplet tras z przystankami niesie też tabela pod mapą.
//
// SSR: rama, legenda i tabela są w HTML z serwera; kontury państw dochodzą, gdy mapa zbliża się
// do okna, w miejsce o proporcjach regionu (`mapAspect`, jak w ChoroplethMap).
import { useCallback, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CorridorMapConfig, FeatureLang } from "@/lib/features/types";
import { pickBi } from "@/lib/features/types";
import { geoAssetQueryOptions } from "@/lib/charts/geoQuery";
import { mapAspect, mapBox } from "@/lib/charts/geoAspect";
import { corridorPlaces, routeText } from "@/lib/features/corridorPlaces";
import { bendPoint, corridorPath, makeGeoProjector } from "@/lib/features/geoProject";
import { curvePoints, placeLabels, SMALL_MAP } from "@/lib/maps/mapLabels";
import { MAP_BORDER, MAP_NODATA_SWATCH } from "@/lib/maps/mapTone";
import { closeUp, isInside } from "@/lib/maps/worldMapGeo";
import { useContainerWidth } from "@/hooks/useContainerWidth";
import { useMapVisible } from "@/hooks/useMapVisible";
import { useTapAwayDismiss } from "@/hooks/useTapAwayDismiss";
import { useRevealOnScroll, revealClassName } from "@/hooks/useRevealOnScroll";
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { MovingMapTooltip, type TooltipHandle } from "@/components/charts/MovingMapTooltip";
import { MapCountries, type CountryStyle } from "@/components/maps/MapCountries";
import { MapLabels, MapLabelStyles } from "@/components/maps/MapLabels";
import { usePointedPlace } from "@/components/maps/usePointedPlace";
import { FeatureFrame, FeatureDataTable, FEATURE_TABLE_CLS } from "./FeatureFrame";

const L = {
  pl: {
    empty: "Brak korytarzy do wyświetlenia.",
    loadError: "Nie udało się wczytać mapy.",
    map: "Mapa korytarzy",
    corridor: "Korytarz",
    route: "Trasa",
    node: "Węzeł",
    data: "Pokaż korytarze i węzły",
  },
  en: {
    empty: "No corridors to display.",
    loadError: "Map failed to load.",
    map: "Corridor map",
    corridor: "Corridor",
    route: "Route",
    node: "Node",
    data: "Show corridors and nodes",
  },
} as const;

const CSS = `
.nes-corridor-map{--nes-country-hi:color-mix(in oklab,var(--foreground) 70%,var(--brand));--nes-country-tint:.14;--nes-map-accent:var(--brand);container-type:inline-size}
.nes-corridor-drawing{pointer-events:none}
.nes-corridor,.nes-corridor-place{transition:opacity .2s ease}
.nes-corridor[data-dim]{opacity:.2}
.nes-corridor-place[data-dim]{opacity:.4}
.nes-corridor path{fill:none;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.nes-corridor-casing{stroke:var(--card);stroke-width:5px}
.nes-corridor-line{stroke-width:2.5px}
.nes-corridor-hit{stroke:transparent;stroke-width:16px;pointer-events:stroke;cursor:pointer}
.nes-corridor-place{outline:none;cursor:pointer}
.nes-corridor-dot{fill:var(--card);stroke-width:2.2px;vector-effect:non-scaling-stroke;transform-box:fill-box;transform-origin:center;transition:transform .2s ease}
.nes-corridor-place[data-node] .nes-corridor-dot{fill:var(--foreground)}
.nes-corridor-place:is(:focus-visible,[data-active]) .nes-corridor-dot{transform:scale(1.3)}
.nes-corridor-place:focus-visible .nes-corridor-dot{stroke:var(--brand)}
.nes-corridor-hit-dot{fill:transparent;pointer-events:all}
@media (prefers-reduced-motion:reduce){.nes-corridor,.nes-corridor-place,.nes-corridor-dot{transition:none}}
`;

const highlighted: CSSProperties = {
  fill: `color-mix(in oklab, var(--brand) 34%, ${MAP_NODATA_SWATCH})`,
  stroke: "color-mix(in oklab, var(--foreground) 55%, var(--brand))",
};
const surroundings: CSSProperties = { fillOpacity: 0.5 };

interface Props {
  config: CorridorMapConfig;
  lang: FeatureLang;
  className?: string;
}

export function CorridorMap(props: Props) {
  const { config, lang, className } = props;
  const empty = config.corridors.length === 0 && config.markers.length === 0;
  return (
    <>
      <MapLabelStyles />
      {empty ? (
        <div
          className={`not-prose my-6 rounded-2xl border border-dashed border-border bg-muted/20 p-6 text-center text-sm text-muted-foreground ${className ?? ""}`}
        >
          {L[lang].empty}
        </div>
      ) : (
        <Corridors {...props} />
      )}
    </>
  );
}

function Corridors({ config, lang, className }: Props) {
  const t = L[lang];
  const { ref: mapRef, width } = useContainerWidth<HTMLDivElement>(720);
  const { ref: revealRef, state } = useRevealOnScroll<HTMLDivElement>(config.animate);
  const near = useMapVisible(mapRef, true);
  const query = useQuery({ ...geoAssetQueryOptions(config.region), enabled: near });
  const geo = near ? query.data : undefined;

  const { places, routes } = useMemo(() => corridorPlaces(config, lang), [config, lang]);
  const drawing = useMemo(() => {
    const project = makeGeoProjector(geo?.proj);
    if (!geo || !project) return null;
    const [x, y, w, h] = geo.viewBox.split(" ").map(Number);
    const dots = places.map(({ lat, lon, name, node, routes: through }, i) => ({
      key: String(i),
      xy: project(lon, lat),
      point: { label: name },
      weight: (node ? 100 : 0) + through.length,
      node,
      routes: through,
    }));
    const region = { x, y, w, h };
    const points = dots.map((dot) => dot.xy);
    const view = width < SMALL_MAP ? closeUp(points, region) : region;
    const lines = routes.map((stops) => stops.map((i) => dots[i].xy));
    const path = lines.flatMap((line) =>
      line.slice(1).flatMap((b, i) => curvePoints(line[i], bendPoint(line[i], b), b)),
    );
    const spots = placeLabels(dots, path, view, width);
    // Nazwa wyłączona w panelu czeka na wskazanie kropki, jak ta, na którą nie ma miejsca.
    for (const { key, node } of dots) {
      const spot = spots.get(key);
      if (spot && (config.labels === "none" || (config.labels === "nodes" && !node))) {
        spots.set(key, { ...spot, from: null });
      }
    }
    return { view, dots, lines, layout: { wide: spots, small: spots, tiny: spots } };
  }, [geo, places, routes, config.labels, width]);

  // Wyróżnione państwa na końcu, żeby kontur sąsiada nie przykrył ich granicy.
  const marked = useMemo(() => new Set(config.highlightCountries), [config.highlightCountries]);
  const countries = useMemo(
    () =>
      [...(geo?.countries ?? [])].sort(
        (a, b) => Number(marked.has(a.id)) - Number(marked.has(b.id)),
      ),
    [geo, marked],
  );
  const styleOf = useCallback<CountryStyle>(
    ({ id, near: around }) => (marked.has(id) ? highlighted : around ? surroundings : undefined),
    [marked],
  );

  const [pointedRoute, setRoute] = useState<number | null>(null);
  // W edytorze wskazana trasa mogła właśnie zniknąć z listy.
  const route = pointedRoute !== null && config.corridors[pointedRoute] ? pointedRoute : null;
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const tooltip = useRef<TooltipHandle>(null);
  const pointRoute = (e: MouseEvent<SVGPathElement>, i: number) => {
    const box = mapRef.current?.getBoundingClientRect();
    if (!box) return;
    const at = { x: e.clientX - box.left, y: e.clientY - box.top };
    tooltip.current?.move(at);
    if (route === i && tip) return;
    setRoute(i);
    setTip(at);
  };
  const leaveRoute = useCallback(() => {
    setRoute(null);
    setTip(null);
  }, []);
  useTapAwayDismiss(route !== null, revealRef, leaveRoute);
  const { pointed, clear, eventsOf } = usePointedPlace(revealRef, leaveRoute);

  /** Wskazanie z legendy: trasa jest wyróżniona, a dymek z mapy należał do poprzedniej. */
  const pickRoute = (i: number) => {
    setTip(null);
    setRoute(i);
  };

  const aspect = mapAspect(config.region, geo);
  const active = drawing?.dots.find((dot) => dot.key === pointed);
  const lit = route !== null ? [route] : (active?.routes ?? []);
  const isDim = (key: string) =>
    lit.length > 0 && !drawing?.dots[Number(key)].routes.some((through) => lit.includes(through));
  const nameOf = (i: number) => pickBi(config.corridors[i].name, lang);
  const colorOf = (i: number) => `var(--chart-${config.corridors[i].colorSlot})`;
  /** Jednostki rysunku na piksel ekranu: kropki mają stałą wielkość. */
  const px = (drawing?.view.w ?? 0) / width;

  const table = (
    <div className="space-y-4">
      <table className={FEATURE_TABLE_CLS.table}>
        <thead>
          <tr>
            <th scope="col" className={FEATURE_TABLE_CLS.th}>
              {t.corridor}
            </th>
            <th scope="col" className={FEATURE_TABLE_CLS.th}>
              {t.route}
            </th>
          </tr>
        </thead>
        <tbody>
          {routes.map((stops, i) => (
            <tr key={i}>
              <th scope="row" className={`${FEATURE_TABLE_CLS.td} font-medium`}>
                <span
                  aria-hidden
                  className="mr-2 inline-block h-2 w-4 rounded-full align-middle"
                  style={{ background: colorOf(i) }}
                />
                {nameOf(i)}
              </th>
              <td className={FEATURE_TABLE_CLS.td}>{routeText(stops, places)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {config.markers.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {config.markers.map((m, i) => (
            <li key={i}>
              <span className="font-medium text-foreground">{t.node}:</span> {pickBi(m.label, lang)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <FeatureFrame
      title={config.title}
      description={config.description}
      source={config.source}
      className={className}
      footer={<FeatureDataTable label={t.data}>{table}</FeatureDataTable>}
    >
      <WidgetStyleSheet name="nes-corridor-map" css={CSS} />
      <div ref={revealRef} className={revealClassName(state)}>
        <div
          ref={mapRef}
          className="nes-corridor-map relative w-full"
          style={mapBox(aspect)}
          onMouseLeave={clear}
        >
          {near && query.isError ? (
            <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-muted/30 text-sm text-muted-foreground">
              {t.loadError}
            </div>
          ) : drawing ? (
            <>
              <MapCountries
                countries={countries}
                view={drawing.view}
                lang={lang}
                place={active?.xy ?? null}
                land={MAP_NODATA_SWATCH}
                border={MAP_BORDER}
                styleOf={styleOf}
                onPoint={leaveRoute}
              />
              <svg
                viewBox={`${drawing.view.x} ${drawing.view.y} ${drawing.view.w} ${drawing.view.h}`}
                className="nes-corridor-drawing absolute inset-0 h-full w-full"
                role="group"
                aria-label={config.title || t.map}
              >
                {drawing.lines.map((line, i) => {
                  const d = corridorPath(line);
                  return (
                    <g
                      key={i}
                      className="nes-feature-reveal"
                      style={{ ["--nes-i" as string]: i }}
                      aria-hidden
                    >
                      <g
                        className="nes-corridor"
                        data-dim={lit.length > 0 && !lit.includes(i) ? "" : undefined}
                      >
                        <path d={d} className="nes-corridor-casing" />
                        <path d={d} className="nes-corridor-line" style={{ stroke: colorOf(i) }} />
                        <path
                          d={d}
                          className="nes-corridor-hit"
                          onPointerMove={(e) => e.pointerType !== "touch" && pointRoute(e, i)}
                          onPointerLeave={(e) => e.pointerType !== "touch" && leaveRoute()}
                          onClick={(e) => pointRoute(e, i)}
                        />
                      </g>
                    </g>
                  );
                })}
                {drawing.dots.map(({ key, xy, point: { label }, node, routes: through }) => {
                  // Miejscowość bez nazwy albo poza kadrem nie jest celem dla klawiatury.
                  const named = label !== "" && isInside(drawing.view, xy);
                  return (
                    <g
                      key={key}
                      className="nes-corridor-place"
                      data-node={node ? "" : undefined}
                      data-active={pointed === key ? "" : undefined}
                      data-dim={isDim(key) ? "" : undefined}
                      tabIndex={named ? 0 : undefined}
                      role={named ? "img" : undefined}
                      aria-label={named ? [label, ...through.map(nameOf)].join(", ") : undefined}
                      aria-hidden={named ? undefined : true}
                      {...eventsOf(key)}
                    >
                      <circle
                        cx={xy.x}
                        cy={xy.y}
                        r={(node ? 5 : 3.6) * px}
                        className="nes-corridor-dot"
                        data-tip-avoid=""
                        style={{
                          stroke: node
                            ? "var(--card)"
                            : through.length === 1
                              ? colorOf(through[0])
                              : "var(--foreground)",
                        }}
                      />
                      <circle cx={xy.x} cy={xy.y} r={11 * px} className="nes-corridor-hit-dot" />
                    </g>
                  );
                })}
              </svg>
              <MapLabels
                places={drawing.dots}
                layout={drawing.layout}
                view={drawing.view}
                pointed={pointed}
                isDim={isDim}
                eventsOf={eventsOf}
              />
            </>
          ) : (
            <div
              aria-hidden
              className="skeleton-shimmer absolute inset-0 rounded-lg"
              style={{ opacity: 0.6 }}
            />
          )}

          <MovingMapTooltip
            key={route}
            handle={tooltip}
            visible={tip !== null && route !== null}
            x={tip?.x ?? 0}
            y={tip?.y ?? 0}
            containerWidth={width}
            avoidAnchor
            title={route === null ? "" : nameOf(route)}
            rows={[]}
            facts={
              route === null
                ? []
                : [{ label: t.route, value: routeText(routes[route], places), wide: true }]
            }
          />
        </div>

        {/* Legenda korytarzy: wskazanie nazwy wycisza na mapie pozostałe trasy. */}
        {config.corridors.length > 0 && (
          <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {config.corridors.map((_, i) => (
              <li
                key={i}
                className="flex items-center gap-1.5"
                onPointerEnter={(e) => e.pointerType !== "touch" && pickRoute(i)}
                onPointerLeave={(e) => e.pointerType !== "touch" && leaveRoute()}
                onClick={() => pickRoute(i)}
              >
                <span
                  aria-hidden
                  className="h-[3px] w-4 shrink-0 rounded-full"
                  style={{ background: colorOf(i) }}
                />
                <span className="text-xs text-muted-foreground">{nameOf(i)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FeatureFrame>
  );
}
