// Kraje, które narysuje mapa, i skorowidz ich nazw - z tego samego zasobu, z którego
// korzysta strona. Wskazane państwa (`focus`) zastępują cały region.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { geoAssetQueryOptions } from "@/lib/charts/geoQuery";
import { detailCountries } from "@/lib/charts/mapFocus";
import type { MapRegion } from "@/lib/charts/types";
import { mapCountryLookup } from "./mapGridState";

export function useMapCountries(
  region: MapRegion,
  focus: readonly string[] | undefined,
  enabled = true,
) {
  const { data } = useQuery({
    ...geoAssetQueryOptions(region),
    enabled: enabled && !focus?.length,
  });
  const countries = useMemo(
    () => (focus?.length ? detailCountries(focus) : data?.countries),
    [focus, data],
  );
  const lookup = useMemo(() => mapCountryLookup(countries), [countries]);
  return { countries, lookup };
}
