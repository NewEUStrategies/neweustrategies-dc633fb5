// Dane przeglądu: treści, zapisane oceny i ruch z Google. Każde źródło może
// nie dojść osobno - brak ruchu nie zasłania ocen i odwrotnie.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { PeriodChoice } from "@/components/admin/seo/search-performance/format";
import { useAuth } from "@/hooks/useAuth";
import { listGscSites } from "@/lib/analytics/gsc.functions";
import { propertyFor } from "@/lib/analytics/gscPerformance";
import { getPageMetrics } from "@/lib/analytics/gscPerformance.functions";
import { analyticsGscPagesKey, analyticsGscSitesKey } from "@/lib/analytics/queryKeys";
import { contentScoresKey, fetchScoreOverview } from "@/lib/seo/contentMeasurements";
import { trafficByPath } from "@/lib/seo/contentScores";
import { useStaticHomepage } from "@/lib/seo/useStaticHomepage";
import { fetchContentRows } from "./contentRows";

/** Dlaczego nie ma ruchu - każda przyczyna wymaga od redakcji czegoś innego. */
export type TrafficState = "loading" | "ready" | "adminOnly" | "notConnected" | "failed";

export function useContentResults(tenantId: string, origin: string | null, period: PeriodChoice) {
  const { isAdmin } = useAuth();
  const { reading, homepageMode, staticHomepage } = useStaticHomepage(tenantId);
  // Bez strony głównej jej ścieżka byłaby zwykłym slugiem i nie trafiła w dane Google.
  const homepageKnown =
    Boolean(reading) && (homepageMode === "latest_posts" || !staticHomepage.isPending);
  const homepageId = staticHomepage.data?.id ?? null;

  const content = useQuery({
    queryKey: ["admin-seo-results", tenantId, homepageId],
    enabled: Boolean(tenantId) && homepageKnown,
    staleTime: 60_000,
    queryFn: () => fetchContentRows(tenantId, homepageId),
  });
  const scores = useQuery({
    queryKey: contentScoresKey(tenantId),
    enabled: Boolean(tenantId),
    staleTime: 60_000,
    queryFn: fetchScoreOverview,
  });

  const readSites = useServerFn(listGscSites);
  const readPages = useServerFn(getPageMetrics);
  const sites = useQuery({
    queryKey: analyticsGscSitesKey(tenantId),
    enabled: Boolean(tenantId) && isAdmin,
    staleTime: 5 * 60_000,
    queryFn: () => readSites(),
  });
  const siteUrl =
    origin && sites.data
      ? propertyFor(
          `${origin}/`,
          sites.data.sites.map((s) => s.siteUrl),
        )
      : null;
  const metrics = useQuery({
    queryKey: analyticsGscPagesKey(tenantId, { siteUrl: siteUrl ?? "", ...period }),
    enabled: Boolean(tenantId && siteUrl),
    staleTime: 30 * 60_000,
    queryFn: () => readPages({ data: { siteUrl: siteUrl ?? "", ...period } }),
  });

  const { data } = metrics;
  const traffic = useMemo(
    () =>
      data?.configured ? { byPath: trafficByPath(data.pages), period: data.periods.current } : null,
    [data],
  );
  const state: TrafficState = !isAdmin
    ? "adminOnly"
    : sites.isError || metrics.isError
      ? "failed"
      : traffic
        ? "ready"
        : (sites.data && !siteUrl) || data?.configured === false
          ? "notConnected"
          : "loading";

  return {
    content,
    scores,
    traffic,
    trafficState: state,
    periods: data?.periods,
    retryTraffic: () => void (sites.isError ? sites.refetch() : metrics.refetch()),
    retryingTraffic: sites.isFetching || metrics.isFetching,
  };
}
