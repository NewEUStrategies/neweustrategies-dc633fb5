import type { DOMAttributes } from "react";
import type { GeoAsset, MapDivision } from "@/lib/charts/types";
import type { MapPaint } from "./mapPaint";
import type { ActiveCountry } from "./useMapInteraction";

interface CountryPanelProps {
  country: GeoAsset["countries"][number];
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  paint: MapPaint;
  regional: boolean;
  matches: (id: string) => boolean;
  valueById: ReadonlyMap<string, number>;
  paintDivision: (id: string, value: number) => MapPaint;
  showDivisions: boolean;
  active: (ActiveCountry | null)[];
  titleOf: (division?: MapDivision) => string;
  divisionName: (division: MapDivision) => string;
  events: (division?: MapDivision) => DOMAttributes<SVGPathElement>;
}

export function MapCountryPanel({
  country: c,
  x,
  y,
  width,
  height,
  label,
  paint,
  showDivisions,
  regional,
  matches,
  valueById,
  paintDivision,
  active,
  titleOf,
  divisionName,
  events,
}: CountryPanelProps) {
  const targets = showDivisions && c.divisions?.length ? c.divisions : [undefined];
  const fit = (width - 12) / (label.length * 0.58);
  const heading = Math.min(16, Math.max(10, fit));
  const tight = fit < 10 && width > 12;
  return (
    <g transform={"translate(" + x + "," + y + ")"}>
      <text
        className="neh-map-panel-title"
        x={width / 2}
        y={heading + 2}
        textAnchor="middle"
        fontSize={heading}
        textLength={tight ? width - 12 : undefined}
        lengthAdjust={tight ? "spacingAndGlyphs" : undefined}
      >
        {label}
      </text>
      <svg
        x={4}
        y={heading + 10}
        width={Math.max(1, width - 8)}
        height={Math.max(1, height - heading - 14)}
        viewBox="0 0 1600 1280"
      >
        {c.context && (
          <path className="neh-map-context" d={c.context} vectorEffect="non-scaling-stroke" />
        )}
        {!regional && (
          <path
            d={c.d}
            opacity={matches(c.id) ? undefined : 0.16}
            fill={paint.fill}
            style={{ fill: paint.style }}
            fillRule="evenodd"
          />
        )}
        {targets.map((division) => {
          const key = regional && division ? division.id : c.id;
          const value = valueById.get(key);
          const fill = regional
            ? value === undefined
              ? paint
              : paintDivision(key, value)
            : undefined;
          return (
            <path
              key={division?.id ?? c.id}
              fill={fill?.fill}
              style={fill ? { fill: fill.style } : undefined}
              opacity={matches(key) ? undefined : 0.16}
              className="neh-country neh-map-area"
              data-division={division && divisionName(division)}
              data-nodata={value === undefined || undefined}
              d={division?.d ?? c.d}
              fillRule="evenodd"
              vectorEffect="non-scaling-stroke"
              tabIndex={0}
              role="img"
              aria-label={titleOf(division)}
              {...events(division)}
            />
          );
        })}
        <path className="neh-map-border" d={c.d} vectorEffect="non-scaling-stroke" />
        {active.map(
          (item, index) =>
            item?.id === c.id && (
              <g key={index} className="neh-map-outline" aria-hidden="true">
                <path
                  d={item.division?.d ?? c.d}
                  className="neh-map-outline-halo"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={item.division?.d ?? c.d}
                  className="neh-map-outline-ink"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ),
        )}
      </svg>
    </g>
  );
}
