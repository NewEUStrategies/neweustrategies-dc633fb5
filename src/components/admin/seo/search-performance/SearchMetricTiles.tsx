// Molekuła: kafelki wyników z porównaniem okresów. Zmianę w granicach przypadku
// nazywamy wprost - strzałka przy szumie uczyłaby reagować na nic.
import { useTranslation } from "react-i18next";
import { Eye, MousePointerClick, Sparkles, Target, TrendingUp } from "@/lib/lucide-shim";
import { AdminMetricTile, type MetricTone } from "@/components/admin/molecules/AdminMetricTile";
import {
  changePercent,
  movement,
  type Comparison,
  type SearchTotals,
} from "@/lib/analytics/gscPerformance";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";
import { searchFormat } from "./format";

const METRICS = {
  clicks: { icon: MousePointerClick, field: "clicks" },
  impressions: { icon: Eye, field: "impressions" },
  ctr: { icon: Target, field: "ctr" },
  position: { icon: TrendingUp, field: "position" },
  aiImpressions: { icon: Sparkles, field: "impressions" },
  aiClicks: { icon: Sparkles, field: "clicks" },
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
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {metrics.map(({ id, totals: { current, previous } }) => {
        const { icon, field } = METRICS[id];
        const show = (totals: SearchTotals): string =>
          field === "ctr"
            ? format.percent(totals.ctr)
            : field === "position"
              ? format.position(totals.position)
              : format.count(totals[field]);
        const before = t("adminSearchPerformance.before", { value: show(previous) });
        let hint = before;
        let tone: MetricTone = "neutral";
        if (field === "clicks" || field === "impressions") {
          const move = movement(current[field], previous[field]);
          const change = changePercent(current[field], previous[field]);
          if (move === "flat") hint = `${before} · ${t("adminSearchPerformance.noise")}`;
          else {
            tone = move === "up" ? "ok" : "warn";
            if (change !== null) hint = `${change > 0 ? "+" : ""}${change}% · ${before}`;
          }
        }
        return (
          <AdminMetricTile
            key={id}
            icon={icon}
            label={t(`adminSearchPerformance.metrics.${id}`)}
            value={show(current)}
            hint={hint}
            tone={tone}
          />
        );
      })}
    </div>
  );
}
