import type { ChartLang } from "@/lib/charts/format";
import type { DataMapConfig, GeoAsset, MapDatum, DivisionColor } from "@/lib/charts/types";
import { countryLabel, countryName } from "@/lib/charts/countryName";
import { mapScale } from "@/lib/charts/kinds/mapScale";
import { rankById } from "./mapPaint";

export type MapFilter =
  { kind: "empty" } | { kind: "class"; index: number } | { kind: "minimum"; value: number } | null;

// Never compare a national aggregate with a subdivision in one colour scale.
// Join by source id using the full extent, so changing the crop keeps the scale stable.
export function mapValues(
  config: DataMapConfig,
  geo: GeoAsset | undefined,
  focus: readonly string[],
  lang: ChartLang,
) {
  const names = new Map<string, string>();
  const ids = new Set(geo?.countries.map((c) => c.id) ?? focus);
  const regions: MapDatum[] = [];
  const colors = new Map<string, DivisionColor>();
  const labels = new Map<string, string>();
  let total = 0;
  for (const c of geo?.countries ?? []) {
    const country = countryName(c, lang) || c.en || c.pl || c.id;
    names.set(c.id, country);
    if (!focus.length || config.showDivisions === false) continue;
    total += c.divisions?.length || 1;
    for (const division of c.divisions ?? []) {
      const row = config.divisionData?.[division.id];
      if (!row) continue;
      const name = division[lang] || division.en;
      labels.set(division.id, name + " · " + country);
      regions.push({ id: division.id, value: row.value });
      if (row.color) colors.set(division.id, row.color);
    }
  }
  const regional = regions.length > 0;
  const table = regional ? regions : config.values;
  const drawn = regional || (!geo && !focus.length) ? table : table.filter((v) => ids.has(v.id));
  const dropped = drawn === table ? [] : table.filter((v) => !ids.has(v.id)).map((v) => v.id);
  const valueById = new Map(drawn.map((v) => [v.id, v.value]));
  const nameOf = (id: string) =>
    labels.get(id) ??
    names.get(id) ??
    // The outline asset names only the countries of the drawn region.
    ((geo || focus.length) && /^[A-Z]{2}$/.test(id) ? countryLabel(id, lang) : id);
  const scale = mapScale(
    drawn.map((v) => v.value),
    config.scheme,
    config.classes,
    config.method,
    config.midpoint,
  );
  const showNoData =
    !geo ||
    (regional
      ? total > regions.length
      : geo.countries.some((c) => !c.near && !valueById.has(c.id)));
  const matches = (filter: MapFilter, id: string) => {
    const value = valueById.get(id);
    if (!filter) return true;
    if (filter.kind === "empty") return value === undefined;
    if (value === undefined) return false;
    return filter.kind === "minimum"
      ? value >= filter.value
      : scale.classIndexOf(value) === filter.index;
  };
  return {
    regional,
    thresholds: [...new Set(valueById.values())].sort((a, b) => a - b),
    table,
    drawn,
    dropped,
    valueById,
    nameOf,
    colors,
    scale,
    showNoData,
    matches,
    ranks: rankById(drawn),
  };
}
