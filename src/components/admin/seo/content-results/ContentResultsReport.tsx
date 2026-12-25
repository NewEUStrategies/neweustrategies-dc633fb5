// Organizm: wszystkie opublikowane treści z oceną i ruchem. Odpowiada na trzy
// pytania: czym zająć się najpierw, czy treści czekają na ocenę i czy ta ocena
// w ogóle przewiduje ruch w tym serwisie.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminFilterChips } from "@/components/admin/molecules/AdminFilterChips";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import {
  changeNote,
  DEFAULT_PERIOD,
  searchFormat,
} from "@/components/admin/seo/search-performance/format";
import { PeriodControls } from "@/components/admin/seo/search-performance/PeriodControls";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { scoreValidity } from "@/lib/analytics/scoreValidity";
import { ensureI18n } from "@/lib/i18n-admin-content-results";
import { ensureI18n as ensureSearchI18n } from "@/lib/i18n-admin-search-performance";
import { Bot } from "lucide-react";
import { Gauge, MousePointerClick, Target } from "@/lib/lucide-shim";
import type { AnalysisLang, CheckGroup } from "@/lib/seo/contentAnalysis";
import {
  comparableForValidity,
  contentResults,
  GOOD_SCORE,
  QUEUES,
  scoreBacklog,
  sortResults,
  type ContentResult,
  type Queue,
  type StoredScore,
} from "@/lib/seo/contentScores";
import { DEFAULT_SEO_SETTINGS, SEO_SETTINGS_KEY, SeoSettingsSchema } from "@/lib/seo/settings";
import { useTenantPublicOrigin } from "@/lib/seo/useTenantPublicOrigin";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { ResultsTable, type Sort } from "./ResultsTable";
import { ScoreBacklog } from "./ScoreBacklog";
import { useContentResults } from "./useContentResults";
import { useScoreBatch } from "./useScoreBatch";
import { ValidityCard } from "./ValidityCard";

const NO_SCORES: ReadonlyMap<string, StoredScore> = new Map();
const GROUPS: readonly CheckGroup[] = ["seo", "aeo", "geo", "readability", "trust"];
const PAGE_SIZE = 20;

const sum = (rows: readonly ContentResult[], value: (row: ContentResult) => number): number =>
  rows.reduce((total, row) => total + value(row), 0);

export function ContentResultsReport({
  tenantId,
  canScore,
}: {
  tenantId: string;
  /** Zapis ocen wszystkich treści ma w bazie tylko redakcja i administracja. */
  canScore: boolean;
}) {
  ensureI18n();
  ensureSearchI18n();
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const [lang, setLang] = useState<AnalysisLang>("pl");
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [queue, setQueue] = useState<Queue | "all">("all");
  const [chosenSort, setSort] = useState<Sort | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);

  const settings = useSiteSetting(SEO_SETTINGS_KEY, DEFAULT_SEO_SETTINGS, SeoSettingsSchema);
  const origin = useTenantPublicOrigin();
  const { content, scores, traffic, trafficState, periods, retryTraffic, retryingTraffic } =
    useContentResults(tenantId, origin, period);
  const batch = useScoreBatch({ tenantId, settings, origin });

  const rows = content.data?.rows;
  const stored = scores.data ?? NO_SCORES;
  const results = useMemo(
    () => (rows ? contentResults(rows, lang, stored, traffic) : []),
    [rows, lang, stored, traffic],
  );
  const pending = useMemo(
    () => (rows && scores.data ? scoreBacklog(rows, scores.data) : []),
    [rows, scores.data],
  );
  const validity = useMemo(
    () => traffic && scoreValidity(comparableForValidity(results, traffic.period), GROUPS),
    [results, traffic],
  );

  if (content.isError || scores.isError) {
    return (
      <AdminLoadError
        className="rounded-[6px] border border-border bg-card p-4 text-sm"
        message={t("adminContentResults.loadError")}
        retrying={content.isFetching || scores.isFetching}
        onRetry={() => {
          if (content.isError) void content.refetch();
          if (scores.isError) void scores.refetch();
        }}
      />
    );
  }
  if (!content.data || scores.isPending) {
    return (
      <div className="flex flex-col gap-4" role="status">
        <span className="sr-only">{t("admin.loading")}</span>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {["score", "improve", "clicks", "ai"].map((tile) => (
            <Skeleton key={tile} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  const scored = results.flatMap((r) => r.score?.score ?? []);
  const weak = scored.filter((score) => score < GOOD_SCORE).length;
  const average =
    scored.length > 0 ? Math.round(scored.reduce((sum, n) => sum + n, 0) / scored.length) : null;
  const clicks = {
    current: sum(results, (r) => r.traffic.search.current.clicks),
    previous: sum(results, (r) => r.traffic.search.previous.clicks),
  };
  const ai = {
    current: sum(results, (r) => r.traffic.ai.current.impressions),
    previous: sum(results, (r) => r.traffic.ai.previous.impressions),
  };

  const visible = queue === "all" ? results : results.filter((r) => r.queue === queue);
  const sort: Sort =
    chosenSort ??
    (traffic ? { key: "impressions", ascending: false } : { key: "score", ascending: true });
  const sorted = sortResults(visible, sort.key, sort.ascending);
  const shownPage = Math.min(page, Math.max(1, Math.ceil(sorted.length / pageSize)));
  const hidden = content.data.total === null ? 0 : content.data.total - content.data.rows.length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodControls value={period} onChange={setPeriod} periods={periods} />
        <Tabs
          value={lang}
          onValueChange={(v) => {
            setLang(v === "en" ? "en" : "pl");
            setPage(1);
          }}
        >
          <TabsList className="w-auto" aria-label={t("adminContentResults.language")}>
            <TabsTrigger value="pl">PL</TabsTrigger>
            <TabsTrigger value="en">EN</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {trafficState === "failed" ? (
        <AdminLoadError
          className="rounded-[6px] border border-border bg-card p-4 text-sm"
          message={t("adminSearchPerformance.loadFailed")}
          retrying={retryingTraffic}
          onRetry={retryTraffic}
        />
      ) : (
        trafficState !== "ready" && (
          <p className="m-0 text-xs text-muted-foreground" role="status">
            {t(`adminContentResults.traffic.${trafficState}`)}
          </p>
        )
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <AdminMetricTile
          icon={Gauge}
          label={t("adminContentResults.tiles.average")}
          help={
            <TermHelp
              term={t("adminContentResults.tiles.average")}
              text={t("adminContentResults.help.average")}
            />
          }
          value={average}
          hint={t("adminContentResults.tiles.averageHint", {
            n: scored.length,
            total: results.length,
          })}
        />
        <AdminMetricTile
          icon={Target}
          label={t("adminContentResults.tiles.weak")}
          help={
            <TermHelp
              term={t("adminContentResults.tiles.weak")}
              text={t("adminContentResults.help.weak")}
            />
          }
          value={scored.length > 0 ? weak : null}
          hint={t("adminContentResults.tiles.weakHint", { min: GOOD_SCORE })}
        />
        <AdminMetricTile
          icon={MousePointerClick}
          label={t("adminSearchPerformance.metrics.clicks")}
          help={
            <TermHelp
              term={t("adminSearchPerformance.metrics.clicks")}
              text={t("adminSearchPerformance.help.clicks")}
            />
          }
          value={traffic && format.count(clicks.current)}
          {...(traffic &&
            changeNote(t, clicks.current, clicks.previous, format.count(clicks.previous)))}
        />
        <AdminMetricTile
          icon={Bot}
          label={t("adminSearchPerformance.metrics.aiImpressions")}
          help={
            <TermHelp
              term={t("adminSearchPerformance.metrics.aiImpressions")}
              text={t("adminSearchPerformance.help.aiImpressions")}
            />
          }
          value={traffic && format.count(ai.current)}
          {...(traffic && changeNote(t, ai.current, ai.previous, format.count(ai.previous)))}
        />
      </div>

      {scores.data === null && (
        <p className="m-0 rounded-[6px] border border-brand/40 bg-brand/5 px-4 py-3 text-sm">
          {t("adminContentResults.notDeployed")}
        </p>
      )}
      {canScore && <ScoreBacklog pending={pending} batch={batch} />}

      <section className="overflow-hidden rounded-[6px] border border-border bg-card">
        <header className="flex flex-col gap-3 border-b border-border px-4 py-3">
          <div>
            <div className="flex items-center gap-1">
              <h3 className="m-0 text-sm font-semibold">{t("adminContentResults.list.title")}</h3>
              {traffic && (
                <TermHelp
                  term={t("adminContentResults.list.filter")}
                  text={t("adminContentResults.help.queues")}
                  values={QUEUES.map((id) => ({
                    name: t(`adminContentResults.queues.${id}.label`),
                    meaning: t(`adminContentResults.help.queueWhen.${id}`),
                  }))}
                />
              )}
            </div>
            <p className="m-0 mt-0.5 text-xs text-muted-foreground">
              {t(
                queue === "all"
                  ? "adminContentResults.list.hint"
                  : `adminContentResults.queues.${queue}.action`,
              )}
            </p>
          </div>
          {traffic && (
            <AdminFilterChips
              label={t("adminContentResults.list.filter")}
              value={queue}
              onChange={(next) => {
                setQueue(next);
                setPage(1);
              }}
              options={[
                { id: "all", label: t("adminContentResults.list.all"), count: results.length },
                ...QUEUES.map((id) => ({
                  id,
                  label: t(`adminContentResults.queues.${id}.label`),
                  count: results.filter((r) => r.queue === id).length,
                })),
              ]}
            />
          )}
        </header>
        {sorted.length === 0 ? (
          <p className="m-0 px-4 py-6 text-sm text-muted-foreground">
            {t(
              results.length === 0
                ? "adminContentResults.list.emptyLang"
                : "adminContentResults.list.emptyQueue",
            )}
          </p>
        ) : (
          <div
            key={`${lang}/${queue}`}
            className="motion-safe:animate-in motion-safe:fade-in-0 duration-300"
          >
            <ResultsTable
              rows={sorted.slice((shownPage - 1) * pageSize, shownPage * pageSize)}
              lang={lang}
              sort={sort}
              onSort={(next) => {
                setSort(next);
                setPage(1);
              }}
              withTraffic={traffic !== null}
            />
            <AdminPagination
              page={shownPage}
              pageSize={pageSize}
              total={sorted.length}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        )}
        {hidden > 0 && (
          <p className="m-0 border-t border-border px-4 py-3 text-xs text-muted-foreground">
            {t("adminContentResults.list.truncated", {
              shown: content.data.rows.length,
              total: content.data.total,
            })}
          </p>
        )}
      </section>

      {validity && scores.data && <ValidityCard validity={validity} />}
    </div>
  );
}
