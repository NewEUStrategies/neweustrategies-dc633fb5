// Mapa Europy ma otoczenie, a granice są wszędzie takie same jak na mapie szczegółowej.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapValues } from "@/components/charts/mapValues";
import { parseDataMapConfig } from "@/lib/charts/parse";
import { GEO_ASSET_URL, type GeoAsset, type MapRegion } from "@/lib/charts/types";
import { makeGeoProjector } from "@/lib/features/geoProject";
import { EU_COUNTRIES } from "@/lib/tracker/euCountries";

const asset = (region: MapRegion) =>
  JSON.parse(readFileSync(`public${GEO_ASSET_URL[region]}`, "utf8")) as GeoAsset;

/** Kraj, w którego kształcie leży punkt (reguła parzystości, jak w rysunku). */
function countryAt(geo: GeoAsset, lon: number, lat: number): string | undefined {
  const at = makeGeoProjector(geo.proj)!(lon, lat);
  return geo.countries.find(({ d }) => {
    let inside = false;
    for (const ring of d.split("Z").filter(Boolean)) {
      const n = (ring.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      const relative = ring.includes("l");
      const points: [number, number][] = [];
      for (let i = 0; i + 1 < n.length; i += 2) {
        const last = relative && points.length ? points[points.length - 1] : [0, 0];
        points.push([last[0] + n[i], last[1] + n[i + 1]]);
      }
      points.forEach(([x, y], i) => {
        const [px, py] = points[(i || points.length) - 1];
        if (y > at.y !== py > at.y && at.x < ((px - x) * (at.y - y)) / (py - y) + x)
          inside = !inside;
      });
    }
    return inside;
  })?.id;
}

describe("geometria map", () => {
  it("rysuje wokół Europy sąsiadów, którzy nie włączają legendy „brak danych”", () => {
    const geo = asset("europe");
    const near = geo.countries.filter((c) => c.near).map((c) => c.id);
    expect(near).toEqual(expect.arrayContaining(["MA", "TN", "EG", "SY", "IQ", "KZ", "GL"]));
    expect(EU_COUNTRIES.filter((c) => near.includes(c.code))).toEqual([]);

    const region = geo.countries.filter((c) => !c.near);
    const values = (ids: string[]) =>
      mapValues(parseDataMapConfig({ values: ids.map((id) => ({ id, value: 1 })) }), geo, [], "pl");
    expect(values(region.map((c) => c.id)).showNoData).toBe(false);
    expect(values(["PL"]).showNoData).toBe(true);
    expect(values(["PL", "MA"]).dropped).toEqual([]);
  });

  it.each(["world", "europe", "asia"] as const)(
    "zalicza Krym do Ukrainy tak jak mapa szczegółowa: %s",
    (region) => {
      const geo = asset(region);
      const at = countryAt(geo, 34.1, 44.95);
      expect(at).toBe(geo.countries.some((c) => c.id === "UA") ? "UA" : undefined);
      expect(countryAt(geo, 37.6, 55.75)).toBe("RU");
    },
  );
});
