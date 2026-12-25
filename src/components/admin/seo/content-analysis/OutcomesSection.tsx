// Organizm: co czytelnicy zrobili z tym tekstem - czytanie, powroty i konwersje
// w tej samej wizycie. Dane własne serwisu, tylko za zgodą na analitykę.
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import { changeNote, searchFormat } from "@/components/admin/seo/search-performance/format";
import { Clock, CreditCard, Eye, FileText, Mail, RefreshCw, Users } from "@/lib/lucide-shim";
import { useReadingTimeSettings } from "@/hooks/useReadingTimeSettings";
import { wpmForLang } from "@/lib/readingTime";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis";
import { fetchOutcomes } from "@/lib/seo/contentMeasurements";
import type { ContentKey } from "@/lib/seo/contentScores";
import { useCurrentTenantId } from "@/lib/tenant";

const COUNTS = [
  { id: "visits", icon: Eye },
  { id: "newsletter", icon: Mail },
  { id: "forms", icon: FileText },
  { id: "checkouts", icon: CreditCard },
] as const;

const clock = (ms: number): string => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export function OutcomesSection({
  entity,
  path,
  days,
  words,
  lang,
}: {
  entity: ContentKey;
  /** Ścieżka tej wersji językowej, z ukośnikiem. */
  path: string;
  days: number;
  words: number;
  lang: AnalysisLang;
}) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const tenantId = useCurrentTenantId() ?? "";
  const pace = wpmForLang(useReadingTimeSettings(), lang);
  const outcomes = useQuery({
    queryKey: ["content-outcomes", tenantId, entity.kind, entity.id, path, days],
    enabled: Boolean(tenantId),
    staleTime: 10 * 60_000,
    queryFn: () => fetchOutcomes(entity, path, days),
  });
  const { data } = outcomes;
  const named = (id: string) => {
    const label = t(`adminContentAnalysis.outcomes.metrics.${id}`);
    return { label, help: <TermHelp term={label} text={t(`adminContentAnalysis.help.${id}`)} /> };
  };
  return (
    <section className="flex flex-col gap-3">
      <header>
        <h4 className="m-0 text-sm font-semibold">{t("adminContentAnalysis.outcomes.title")}</h4>
        <p className="m-0 mt-0.5 text-xs text-muted-foreground">
          {t("adminContentAnalysis.outcomes.hint")}
        </p>
      </header>
      {outcomes.isError ? (
        <AdminLoadError
          className="p-4 text-sm"
          message={t("adminContentAnalysis.outcomes.loadError")}
          retrying={outcomes.isFetching}
          onRetry={() => void outcomes.refetch()}
        />
      ) : data === null ? (
        <p className="m-0 text-xs text-muted-foreground">
          {t("adminContentAnalysis.outcomes.unavailable")}
        </p>
      ) : (
        data && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 motion-safe:animate-in motion-safe:fade-in-0 duration-300">
            {COUNTS.map(({ id, icon }) => (
              <AdminMetricTile
                key={id}
                icon={icon}
                {...named(id)}
                value={format.count(data.current[id])}
                {...changeNote(
                  t,
                  data.current[id],
                  data.previous[id],
                  format.count(data.previous[id]),
                )}
              />
            ))}
            {entity.kind === "post" && (
              <>
                <AdminMetricTile
                  icon={Users}
                  {...named("readers")}
                  value={format.count(data.current.readers)}
                  {...changeNote(
                    t,
                    data.current.readers,
                    data.previous.readers,
                    format.count(data.previous.readers),
                  )}
                />
                <AdminMetricTile
                  icon={RefreshCw}
                  {...named("returning")}
                  value={
                    data.current.readers > 0
                      ? format.percent(data.current.returning / data.current.readers)
                      : null
                  }
                  hint={t("adminContentAnalysis.outcomes.returningHint", {
                    n: format.count(data.current.returning),
                  })}
                />
                <AdminMetricTile
                  icon={Clock}
                  {...named("dwell")}
                  value={
                    data.current.median_dwell_ms === null
                      ? null
                      : clock(data.current.median_dwell_ms)
                  }
                  hint={t("adminContentAnalysis.outcomes.dwellHint", {
                    expected: clock((words / pace) * 60_000),
                    n: format.count(data.current.timed),
                  })}
                />
              </>
            )}
          </div>
        )
      )}
    </section>
  );
}
