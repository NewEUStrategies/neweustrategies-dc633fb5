// Rozmieszczenie nazw na mapie: co widzi czytelnik na mapie o danej szerokości.
import { describe, expect, it } from "vitest";
import { placeLabels } from "../mapLabels";
import { fitViewBox, pointPercent, resolveArcs, resolveMarkers } from "../worldMapGeo";

type City = [name: string, lat: number, lng: number];
const HUB: City = ["Bruksela", 50.85, 4.35];
const FEW: City[] = [
  ["Warszawa", 52.23, 21.01],
  ["Berlin", 52.52, 13.4],
  ["Kijów", 50.45, 30.52],
  ["Waszyngton", 38.9, -77.04],
];
const DENSE: City[] = [
  ...FEW.slice(0, 3),
  ["Paryż", 48.86, 2.35],
  ["Praga", 50.09, 14.42],
  ["Wiedeń", 48.21, 16.37],
  ["Rzym", 41.9, 12.5],
  ["Madryt", 40.42, -3.7],
];

const point = ([label, lat, lng]: City) => ({ label, lat, lng });

function layout(cities: City[]) {
  const arcs = resolveArcs(cities.map((c) => ({ start: point(HUB), end: point(c) })));
  const markers = resolveMarkers(arcs);
  const view = fitViewBox(
    arcs.flatMap((a) => [a.startPoint, a.endPoint]),
    "auto",
  );
  return { markers, view, places: placeLabels(markers, arcs, view) };
}

/** Ramki nazw widocznych na mapie o tej szerokości; odstępy jak w `world-map.css`. */
function visible({ markers, view, places }: ReturnType<typeof layout>, width: number) {
  const height = (width * view.h) / view.w;
  const small = width < 500;
  return markers.flatMap((m) => {
    const place = places.get(m.key);
    if (!place || place.from === null || place.from > width) return [];
    const { left, top } = pointPercent(view, m.xy);
    const w = (m.point.label ?? "").length * (small ? 5.4 : 6) + (small ? 14 : 18);
    const h = small ? 18.5 : 21.75;
    const { spot } = place;
    const x =
      (left / 100) * width +
      (spot === "e"
        ? 9
        : spot === "w"
          ? -9 - w
          : spot[1] === "e"
            ? -8
            : spot[1] === "w"
              ? 8 - w
              : -w / 2);
    const y =
      (top / 100) * height +
      (spot === "n2"
        ? -2 * h - 13
        : spot === "s2"
          ? h + 13
          : spot[0] === "n"
            ? -h - 9
            : spot[0] === "s"
              ? 9
              : -h / 2);
    return [{ name: m.point.label, x, y, w, h }];
  });
}

describe("nazwy na mapie", () => {
  it.each([
    ["kilka miast", FEW],
    ["dziewięć stolic obok siebie", DENSE],
  ])("%s: nazwy nie nachodzą na siebie ani nie wychodzą poza mapę", (_, cities) => {
    const map = layout(cities);
    for (const width of [180, 250, 294, 420, 600, 800, 1200]) {
      const boxes = visible(map, width);
      expect(boxes.length).toBeGreaterThan(0);
      boxes.forEach((a, i) => {
        expect(a.x, `${a.name} przy ${width} px`).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w, `${a.name} przy ${width} px`).toBeLessThanOrEqual(width);
        for (const b of boxes.slice(0, i)) {
          const apart =
            a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
          expect(apart, `${a.name} i ${b.name} przy ${width} px`).toBe(true);
        }
      });
    }
  });

  it("na pełnej szerokości widać każdą nazwę, a na najmniejszej - centralę połączeń", () => {
    const map = layout(DENSE);
    expect(visible(map, 1000)).toHaveLength(9);
    expect(visible(map, 170).map((b) => b.name)).toContain("Bruksela");
  });

  it("punkt bez nazwy nie zajmuje miejsca, a ten sam układ wychodzi za każdym razem", () => {
    const { markers, places } = layout([["", 52.23, 21.01], ...FEW.slice(1)]);
    expect(places.size).toBe(markers.length - 1);
    expect([...layout(DENSE).places]).toEqual([...layout(DENSE).places]);
  });
});
