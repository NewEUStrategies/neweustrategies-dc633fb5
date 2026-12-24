// Państwa na mapie świata i na mapie połączeń: ląd z widocznymi granicami, a po wskazaniu
// podświetlenie z konturem i nazwa.
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { WidgetStyleSheet } from "@/components/builder/organisms/widget-view/widgetStyleSheets";
import { MovingMapTooltip, type TooltipHandle } from "@/components/charts/MovingMapTooltip";
import { useTapAwayDismiss } from "@/hooks/useTapAwayDismiss";
import { countryName } from "@/lib/charts/countryName";
import type { GeoAssetCountry } from "@/lib/charts/types";
import type { Point2D, ViewBox } from "@/lib/maps/worldMapGeo";
import { COUNTRY_HIGHLIGHT_CSS, CountryHighlight } from "./CountryHighlight";

// Grubość granic w pikselach ekranu. Na wspólnej granicy leżą dwa kontury, więc widać ją mocniej
// niż brzeg morza. Szerokość mapy (`cqi`) podaje kontener mapy.
const CSS = `
.nes-map-countries .neh-country{stroke-width:clamp(.5px,.12cqi,1px);stroke-linejoin:round;vector-effect:non-scaling-stroke}
${COUNTRY_HIGHLIGHT_CSS}`;

/** Chwila na przejście z państwa na kropkę, która podświetla to samo państwo. */
const REST_MS = 120;

export type CountryStyle = (country: GeoAssetCountry) => CSSProperties | undefined;

const Shapes = memo(function Shapes({
  countries,
  styleOf,
}: {
  countries: readonly GeoAssetCountry[];
  styleOf?: CountryStyle;
}) {
  return countries.map((country) => (
    <path
      key={country.id}
      className="neh-country"
      data-country={country.id}
      d={country.d}
      fillRule="evenodd"
      style={styleOf?.(country)}
    />
  ));
});

/** Państwo, w którym leży punkt mapy; stolica nad wodą szuka najbliższego brzegu. */
function countryAt(svg: SVGSVGElement | null, { x, y }: Point2D): string | null {
  const paths = Array.from(svg?.querySelectorAll<SVGPathElement>("[data-country]") ?? []);
  if (!svg?.createSVGPoint || !paths[0]?.isPointInFill) return null;
  for (const [dx, dy] of [
    [0, 0],
    [3, 0],
    [-3, 0],
    [0, 3],
    [0, -3],
  ]) {
    const at = svg.createSVGPoint();
    at.x = x + dx;
    at.y = y + dy;
    const found = paths.find((path) => path.isPointInFill(at));
    if (found) return found.getAttribute("data-country");
  }
  return null;
}

interface Pointed extends Point2D {
  id: string;
  width: number;
  /** Wskaźnik już zszedł: nazwa znika od razu, podświetlenie po chwili. */
  left?: boolean;
}

export function MapCountries({
  countries,
  view,
  lang,
  place,
  land,
  border,
  styleOf,
  onPoint,
}: {
  countries: readonly GeoAssetCountry[];
  view: ViewBox;
  lang: "pl" | "en";
  /** Wskazana miejscowość: podświetla swoje państwo, ale nazwę ma własną. */
  place: Point2D | null;
  /** Kolor lądu i granic. */
  land: string;
  border: string;
  /** Wygląd wybranych państw; reszta ma kolor lądu. */
  styleOf?: CountryStyle;
  /** Wskaźnik jest nad mapą, na państwie albo na morzu. */
  onPoint?: () => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const tooltip = useRef<TooltipHandle>(null);
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const [placed, setPlaced] = useState<string | null>(null);
  useEffect(() => () => clearTimeout(resting.current), []);

  const leave = useCallback(() => {
    clearTimeout(resting.current);
    resting.current = setTimeout(() => setPointed(null), REST_MS);
    setPointed((now) => now && { ...now, left: true });
  }, []);
  useTapAwayDismiss(pointed !== null, svg, leave);
  const point = (e: MouseEvent<SVGSVGElement>) => {
    onPoint?.();
    const id = (e.target as Element).getAttribute("data-country");
    if (!id) return leave();
    clearTimeout(resting.current);
    const box = e.currentTarget.getBoundingClientRect();
    const at = { x: e.clientX - box.left, y: e.clientY - box.top };
    tooltip.current?.move(at);
    setPointed((now) => (now?.id === id && !now.left ? now : { id, ...at, width: box.width }));
  };

  useEffect(() => {
    setPlaced(place && countryAt(svg.current, place));
    if (place) setPointed(null);
  }, [countries, place]);

  const shown = countries.find((c) => c.id === (pointed?.id ?? placed)) ?? null;
  return (
    <>
      <WidgetStyleSheet name="nes-map-countries" css={CSS} />
      <svg
        ref={svg}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="nes-map-countries absolute inset-0 h-full w-full"
        aria-hidden
        onPointerMove={(e) => e.pointerType !== "touch" && point(e)}
        onPointerLeave={(e) => e.pointerType !== "touch" && leave()}
        onClick={point}
      >
        <g className="neh-map-countries" style={{ fill: land, stroke: border }}>
          <Shapes countries={countries} styleOf={styleOf} />
        </g>
        <CountryHighlight shape={shown} />
      </svg>
      <MovingMapTooltip
        key={pointed?.id}
        handle={tooltip}
        visible={pointed !== null && !pointed.left}
        x={pointed?.x ?? 0}
        y={pointed?.y ?? 0}
        containerWidth={pointed?.width ?? 0}
        avoidAnchor
        nameOnly
        title={shown ? countryName(shown, lang) : ""}
        rows={[]}
      />
    </>
  );
}
