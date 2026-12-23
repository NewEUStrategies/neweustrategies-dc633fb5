import { useEffect, useMemo, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { countryDetailQueryOptions } from "@/lib/charts/mapFocus";
import { geoAssetQueryOptions } from "@/lib/charts/geoQuery";
import type { GeoAsset, MapRegion } from "@/lib/charts/types";

// Keep the frame, data table and legend in SSR. Start both the SVG module and
// the geometry slightly before the map scrolls into view, irrespective of animation.
export function useMapVisible(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!enabled || visible) return;
    const node = ref.current;
    const rect = node?.getBoundingClientRect();
    const reveal = () => setVisible(true);
    if (
      !node ||
      !rect ||
      typeof IntersectionObserver === "undefined" ||
      (rect.top <= window.innerHeight + 350 && rect.bottom >= -350)
    ) {
      reveal();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) reveal();
      },
      { rootMargin: "350px 0px" },
    );
    observer.observe(node);
    window.addEventListener("beforeprint", reveal);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", reveal);
    };
  }, [enabled, visible, ref]);
  return enabled && visible;
}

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
