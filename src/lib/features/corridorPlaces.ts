// Miejscowości mapy połączeń: węzły i przystanki tras jako jedna lista bez powtórzeń.
import { CORRIDOR_SAMPLE } from "./corridorSample";
import { parseCorridors } from "./parse";
import { pickBi, type CorridorMapConfig, type CorridorPoint, type FeatureLang } from "./types";

export interface CorridorPlace {
  lat: number;
  lon: number;
  /** Nazwa w języku strony; pusta, gdy autor podał same współrzędne. */
  name: string;
  /** Węzeł z pola „Markery"; reszta to przystanki tras. */
  node: boolean;
  /** Numery tras, które tędy prowadzą. */
  routes: number[];
}

/** Tyle stopni (ok. 25 km) dzieli najwyżej dwa wpisy tej samej miejscowości. */
const SAME_DEG = 0.23;

const apart = (a: CorridorPoint, b: CorridorPoint) =>
  Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));

// Mapy wstawione, zanim przykład dostał nazwy, mają te same współrzędne bez podpisów.
const SAMPLE = parseCorridors(CORRIDOR_SAMPLE).flatMap((corridor) => corridor.points);

/** Miejscowości oraz trasy jako ciągi ich numerów. */
export function corridorPlaces(
  { corridors, markers }: Pick<CorridorMapConfig, "corridors" | "markers">,
  lang: FeatureLang,
): { places: CorridorPlace[]; routes: number[][] } {
  const places: CorridorPlace[] = [];
  const find = (point: CorridorPoint): number => {
    const named = point.label ?? SAMPLE.find((s) => apart(s, point) < SAME_DEG / 4)?.label;
    const name = named ? pickBi(named, lang) : "";
    // Sąsiednie miasta o różnych nazwach zostają osobno, jak Gdańsk i Gdynia.
    let index = -1;
    places.forEach((place, i) => {
      const same = !name || !place.name || place.name === name;
      const closest = index < 0 ? SAME_DEG : apart(places[index], point);
      if (same && apart(place, point) < closest) index = i;
    });
    if (index < 0) {
      index = places.length;
      places.push({ lat: point.lat, lon: point.lon, name, node: false, routes: [] });
    }
    places[index].name ||= name;
    return index;
  };
  for (const marker of markers) places[find(marker)].node = true;
  const routes = corridors.map((corridor, route) =>
    corridor.points.map((point) => {
      const index = find(point);
      if (!places[index].routes.includes(route)) places[index].routes.push(route);
      return index;
    }),
  );
  return { places, routes };
}

/** Przebieg trasy słowami; punkt bez nazwy podaje współrzędne. */
export const routeText = (stops: readonly number[], places: readonly CorridorPlace[]) =>
  stops.map((i) => places[i].name || `${places[i].lat}, ${places[i].lon}`).join(" → ");
