// Państwa mapy świata: kształty z pliku o tym samym rzucie i kadrze co obraz lądu. Osobny chunk,
// bo strona pokazuje obraz od razu, a kształty dochodzą, gdy mapa zbliża się do okna.
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { geoAssetQueryOptions } from "@/lib/charts/geoQuery";
import type { MapSheet } from "@/lib/maps/worldMapGeo";
import { MapCountries } from "./MapCountries";

export default function WorldMapCountries({
  shapes,
  ...map
}: Omit<ComponentProps<typeof MapCountries>, "countries"> & {
  shapes: NonNullable<MapSheet["shapes"]>;
}) {
  const countries = useQuery(geoAssetQueryOptions(shapes)).data?.countries;
  return countries ? <MapCountries countries={countries} {...map} /> : null;
}
