import { describe, expect, it } from "vitest";
import { corridorPlaces, routeText } from "../corridorPlaces";
import { CORRIDOR_SAMPLE, CORRIDOR_SAMPLE_NODES } from "../corridorSample";
import { parseCorridorMarkers, parseCorridors } from "../parse";
import type { FeatureLang } from "../types";

const read = (corridors: string, markers = "", lang: FeatureLang = "pl") =>
  corridorPlaces(
    { corridors: parseCorridors(corridors), markers: parseCorridorMarkers(markers) },
    lang,
  );
const names = ({ places }: ReturnType<typeof read>) => places.map((place) => place.name);

describe("miejscowości mapy połączeń", () => {
  it("węzeł i przystanki tej samej miejscowości to jedna kropka z numerami jej tras", () => {
    const map = read(
      "A; 1; 52.23,21.01 Warszawa > 50.06,19.94 Kraków\nB; 2; 52.52,13.40 Berlin > 52.2,21.0 Warszawa",
      "52.25,21; Warszawa",
    );
    expect(names(map)).toEqual(["Warszawa", "Kraków", "Berlin"]);
    expect(map.places[0]).toMatchObject({ node: true, routes: [0, 1] });
    expect(map.routes).toEqual([
      [0, 1],
      [2, 0],
    ]);
  });

  it("sąsiednie miasta o różnych nazwach zostają osobno", () => {
    expect(names(read("A; 1; 54.35,18.65 Gdańsk > 54.52,18.53 Gdynia"))).toEqual([
      "Gdańsk",
      "Gdynia",
    ]);
  });

  it("nazwa jest w języku strony, a punkt bez nazwy podaje współrzędne", () => {
    const { places, routes } = read("A; 1; 52.23,21.01 Warszawa|Warsaw > 40,-20", "", "en");
    expect(routeText(routes[0], places)).toBe("Warsaw → 40, -20");
  });

  it("mapa z przykładem sprzed podpisów ma te same nazwy, co obecny przykład", () => {
    const bare = CORRIDOR_SAMPLE.replace(/(,-?[\d.]+) [^>\n]+/g, "$1 ");
    expect(bare).not.toContain("Warszawa");
    const now = read(CORRIDOR_SAMPLE, CORRIDOR_SAMPLE_NODES);
    expect(names(now)).not.toContain("");
    expect(read(bare, CORRIDOR_SAMPLE_NODES)).toEqual(now);
  });
});
