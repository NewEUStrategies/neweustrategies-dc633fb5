// Miejscowości mapy połączeń: węzły i przystanki tras jako jedna lista bez powtórzeń.
import { CORRIDOR_SAMPLE } from "./corridorSample";
import { parseCorridors } from "./parse";
import {
  pickBi,
  type BiText,
  type CorridorMapConfig,
  type CorridorPoint,
  type FeatureLang,
} from "./types";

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

/** Tyle stopni (ok. 25 km) dzieli najwyżej dwa wpisy miejscowości o tej samej nazwie. */
const SAME_NAME_DEG = 0.23;
/** Wpis bez nazwy łączy się z sąsiadem z ok. 6 km: Gdańsk i Gdynię dzieli 20 km. */
const NAMELESS_DEG = 0.06;
/** W tym samym punkcie (ok. 1 km) stoi jedna miejscowość, choćby wpisy różniły się nazwą. */
const SAME_POINT_DEG = 0.01;

const apart = (a: CorridorPoint, b: CorridorPoint) =>
  Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));

/** Z jakiej odległości dwa wpisy to ta sama miejscowość. */
const reach = (a?: BiText, b?: BiText) => {
  if (!a || !b) return NAMELESS_DEG;
  return a.pl === b.pl || a.en === b.en ? SAME_NAME_DEG : SAME_POINT_DEG;
};

// Mapy wstawione, zanim przykład dostał nazwy, mają te same współrzędne bez podpisów.
const SAMPLE = parseCorridors(CORRIDOR_SAMPLE).flatMap((corridor) => corridor.points);

/** Miejscowości oraz trasy jako ciągi ich numerów. */
export function corridorPlaces(
  { corridors, markers }: Pick<CorridorMapConfig, "corridors" | "markers">,
  lang: FeatureLang,
): { places: CorridorPlace[]; routes: number[][] } {
  const found: Array<CorridorPoint & Pick<CorridorPlace, "node" | "routes">> = [];
  const find = (point: CorridorPoint) => {
    let index = -1;
    found.forEach((place, i) => {
      const distance = apart(place, point);
      const closer = index < 0 || distance < apart(found[index], point);
      if (closer && distance < reach(place.label, point.label)) index = i;
    });
    if (index < 0) index = found.push({ ...point, node: false, routes: [] }) - 1;
    found[index].label ??= point.label;
    return index;
  };
  for (const marker of markers) found[find(marker)].node = true;
  const routes = corridors.map((corridor, route) =>
    corridor.points.map((point) => {
      const index = find(point);
      if (!found[index].routes.includes(route)) found[index].routes.push(route);
      return index;
    }),
  );
  const places = found.map(({ label, ...place }) => {
    const known = label ?? SAMPLE.find((point) => apart(point, place) < NAMELESS_DEG)?.label;
    return { ...place, name: known ? pickBi(known, lang) : "" };
  });
  return { places, routes };
}

/** Przebieg trasy słowami; punkt bez nazwy podaje współrzędne. */
export const routeText = (stops: readonly number[], places: readonly CorridorPlace[]) =>
  stops.map((i) => places[i].name || `${places[i].lat}, ${places[i].lon}`).join(" → ");
