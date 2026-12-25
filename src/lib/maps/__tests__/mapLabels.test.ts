// Rozmieszczenie nazw na mapie: co widzi czytelnik na mapie o danej szerokości.
import { describe, expect, it } from "vitest";
import { arcPoints, labelLayout, type LabelPlace } from "../mapLabels";
import { mapFrame, pointPercent, resolveArcs, resolveMarkers, type MapFit } from "../worldMapGeo";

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

const CAPITALS: City[] = [
  ...DENSE,
  ["Ateny", 37.98, 23.73],
  ["Sztokholm", 59.33, 18.07],
  ["Helsinki", 60.17, 24.94],
  ["Tallinn", 59.44, 24.75],
  ["Ryga", 56.95, 24.1],
  ["Wilno", 54.69, 25.28],
  ["Bratysława", 48.15, 17.11],
  ["Budapeszt", 47.5, 19.04],
  ["Bukareszt", 44.43, 26.1],
  ["Sofia", 42.7, 23.32],
  ["Lizbona", 38.72, -9.14],
  ["Dublin", 53.35, -6.26],
  ["Kopenhaga", 55.68, 12.57],
  ["Lublana", 46.06, 14.51],
  ["Zagrzeb", 45.81, 15.98],
];

const point = ([label, lat, lng]: City) => ({ label, lat, lng });

function layout(cities: City[], fit: MapFit = "auto") {
  const routes = cities.map((c) => ({ start: point(HUB), end: point(c) }));
  const { sheet, view } = mapFrame(
    routes.flatMap(({ start, end }) => [start, end]),
    fit,
  );
  const arcs = resolveArcs(routes, sheet);
  const markers = resolveMarkers(arcs);
  return { markers, view, places: labelLayout(markers, arcPoints(arcs), view) };
}

/** Lewy górny róg nazwy względem kropki; odstępy jak w `LABEL_PLACES_CSS`. */
function corner(spot: LabelPlace["spot"], w: number, h: number): [number, number] {
  const row = spot.endsWith("2") ? h + 4 : 0;
  const x = { e: 9, w: -9 - w, ne: -8, se: -8, nw: 8 - w, sw: 8 - w }[spot as string] ?? -w / 2;
  if (spot === "e" || spot === "w") return [x, -h / 2];
  return [x, spot.startsWith("n") ? -h - 9 - row : 9 + row];
}

/** Ramki nazw widocznych na mapie o tej szerokości. */
function visible({ markers, view, places }: ReturnType<typeof layout>, width: number) {
  const height = (width * view.h) / view.w;
  const small = width < 500;
  const map = places[small ? (width < 230 ? "tiny" : "small") : "wide"];
  return markers.flatMap((m) => {
    const place = map.get(m.key);
    if (!place || place.from === null || place.from > width) return [];
    const { left, top } = pointPercent(view, m.xy);
    const dot = { x: (left / 100) * width, y: (top / 100) * height };
    const w = (m.point.label ?? "").length * (small ? 5.2 : 5.8) + (small ? 14 : 18);
    const h = small ? 18.5 : 21.75;
    const [x, y] = corner(place.spot, w, h);
    return [{ name: m.point.label, dot, x: dot.x + x, y: dot.y + y, w, h }];
  });
}

describe("nazwy na mapie", () => {
  it.each([
    ["kilka miast", FEW],
    ["dziewięć stolic obok siebie", DENSE],
    ["dwadzieścia cztery stolice", CAPITALS],
  ])("%s: nazwy nie nachodzą na siebie ani nie wychodzą poza mapę", (_, cities) => {
    const map = layout(cities);
    for (const width of [167, 180, 237, 294, 420, 600, 800, 1200]) {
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

  it("na pełnej szerokości widać każdą nazwę i żadna nie zakrywa cudzej kropki", () => {
    const boxes = visible(layout(DENSE), 800);
    expect(boxes).toHaveLength(9);
    for (const a of boxes) {
      for (const { name, dot } of boxes) {
        const covered = dot.x > a.x && dot.x < a.x + a.w && dot.y > a.y && dot.y < a.y + a.h;
        expect(covered, `${a.name} zakrywa ${name}`).toBe(false);
      }
    }
  });

  it("kreska prowadząca od nazwy do kropki nie przechodzi przez cudzą nazwę", () => {
    for (const [cities, widths] of [
      [FEW, [237, 294, 390, 480, 800]],
      [DENSE, [500, 640, 800]],
      [CAPITALS, [500, 640, 800]],
    ] as const) {
      for (const width of widths) {
        const boxes = visible(layout([...cities]), width);
        for (const a of boxes) {
          if (a.x + a.w <= a.dot.x || a.x >= a.dot.x) continue;
          const [top, end] = a.y > a.dot.y ? [a.dot.y, a.y] : [a.y + a.h, a.dot.y];
          for (const b of boxes) {
            const crossed =
              b !== a &&
              a.dot.x > b.x &&
              a.dot.x < b.x + b.w &&
              b.y < end - 2 &&
              b.y + b.h > top + 2;
            expect(crossed, `${a.name} przez ${b.name} przy ${width} px`).toBe(false);
          }
        }
      }
    }
  });

  it("na małej mapie zostaje nazwa centrali połączeń, a na telefonie mieszczą się wszystkie", () => {
    for (const cities of [FEW, DENSE, CAPITALS]) {
      for (const fit of ["auto", "world"] as const) {
        const map = layout(cities, fit);
        for (const width of [167, 190, 237, 294, 360]) {
          const names = visible(map, width).map((b) => b.name);
          expect(names, `${cities.length} miast, ${fit}, ${width} px`).toContain("Bruksela");
        }
      }
    }
    expect(visible(layout(FEW), 294)).toHaveLength(5);
  });

  it("punkt bez nazwy nie zajmuje miejsca, a ten sam układ wychodzi za każdym razem", () => {
    const { markers, places } = layout([["", 52.23, 21.01], ...FEW.slice(1)]);
    expect(places.wide.size).toBe(markers.length - 1);
    expect([...layout(DENSE).places.small]).toEqual([...layout(DENSE).places.small]);
  });
});
