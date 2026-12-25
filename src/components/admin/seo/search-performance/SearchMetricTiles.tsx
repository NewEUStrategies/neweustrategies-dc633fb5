// Molekuła: kafelki wyników z porównaniem okresów.
import { useTranslation } from "react-i18next";
import { Eye, MousePointerClick, Newspaper, Sparkles, Target, TrendingUp } from "@/lib/lucide-shim";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import type { Comparison, SearchTotals } from "@/lib/analytics/gscPerformance";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";
import { changeNote, searchFormat } from "./format";

const METRICS = {
  clicks: { icon: MousePointerClick, field: "clicks" },
  impressions: { icon: Eye, field: "impressions" },
  ctr: { icon: Target, field: "ctr" },
  position: { icon: TrendingUp, field: "position" },
  aiImpressions: { icon: Sparkles, field: "impressions" },
  aiClicks: { icon: Sparkles, field: "clicks" },
  discoverImpressions: { icon: Newspaper, field: "impressions" },
  discoverClicks: { icon: Newspaper, field: "clicks" },
  nonBrandedClicks: { icon: MousePointerClick, field: "clicks" },
  brandedClicks: { icon: MousePointerClick, field: "clicks" },
} as const;

export interface SearchMetric {
  id: keyof typeof METRICS;
  totals: Comparison<SearchTotals>;
}

export function SearchMetricTiles({ metrics }: { metrics: readonly SearchMetric[] }) {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {metrics.map(({ id, totals: { current, previous } }) => {
        const { icon, field } = METRICS[id];
        const show = (totals: SearchTotals): string =>
          field === "ctr"
            ? format.percent(totals.ctr)
            : field === "position"
              ? format.position(totals.position)
              : format.count(totals[field]);
        const note =
          field === "clicks" || field === "impressions"
            ? changeNote(t, current[field], previous[field], show(previous))
            : {
                hint: t("adminSearchPerformance.before", { value: show(previous) }),
                tone: "neutral" as const,
              };
        return (
          <AdminMetricTile
            key={id}
            icon={icon}
            label={t(`adminSearchPerformance.metrics.${id}`)}
            value={show(current)}
            hint={note.hint}
            tone={note.tone}
          />
        );
      })}
    </div>
  );
}
