import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { countryDetailQueryOptions } from "@/lib/charts/mapFocus";
import { geoAssetQueryOptions } from "@/lib/charts/geoQuery";
import type { GeoAsset, MapRegion } from "@/lib/charts/types";

function useCountry(id: string | undefined, active: boolean) {
  return useQuery({ ...countryDetailQueryOptions(id ?? ""), enabled: active && !!id });
}

export function useMapGeometry(region: MapRegion, ids: readonly string[], active: boolean) {
  const overview = useQuery({ ...geoAssetQueryOptions(region), enabled: active && !ids.length });
  const primary = useCountry(ids[0], active);
  const comparison = useCountry(ids[1], active);
  const first = primary.data;
  const second = comparison.data;
  const size = ids.length;
  const data = useMemo<GeoAsset | undefined>(() => {
    if (!size) return overview.data;
    if (!first || (size === 2 && !second)) return;
    return {
      v: 1,
      license: "Natural Earth Admin 1 v5.1.1 (public domain)",
      viewBox: "0 0 " + 1600 * size + " 1280",
      countries: second ? [first, second] : [first],
    };
  }, [size, first, second, overview.data]);
  return {
    // Kontury bywają w pamięci po innej mapie, zanim ta przejmie HTML z serwera.
    data: active ? data : undefined,
    isError: size ? primary.isError || comparison.isError : overview.isError,
    retry: () => {
      if (!size) void overview.refetch();
      else for (const d of [primary, comparison]) if (d.isError) void d.refetch();
    },
  };
}
