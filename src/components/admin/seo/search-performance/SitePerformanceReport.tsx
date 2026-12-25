// Organizm: wynik całego serwisu w Google w czterech widokach - wyniki, okazje
// (gdzie jest rezerwa i które strony ze sobą walczą), AI i Discover, mapy witryn.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { HintText } from "@/components/admin/seo/atoms/HintText";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getSitePerformance } from "@/lib/analytics/gscPerformance.functions";
import type { Opportunity, PageMovement, PageTotals } from "@/lib/analytics/gscPerformance";
import { analyticsGscSiteKey } from "@/lib/analytics/queryKeys";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";
import { pagePath, searchFormat, type PeriodChoice } from "./format";
import { PeriodControls } from "./PeriodControls";
import { ReportSection } from "./ReportSection";
import { SearchMetricTiles } from "./SearchMetricTiles";
import { SharedQueries } from "./SharedQueries";

function PageLink({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="break-words underline underline-offset-2 hover:text-foreground"
    >
      {pagePath(url)}
    </a>
  );
}

function Opportunities({ items }: { items: readonly Opportunity[] }) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-3 text-left font-medium">
              {t("adminSearchPerformance.colQuery")}
            </th>
            <th
              scope="col"
              aria-label={t("adminSearchPerformance.colPotential")}
              className="px-3 py-2 text-left font-medium"
            >
              <span className="flex items-center gap-1">
                {t("adminSearchPerformance.colPotential")}
                <TermHelp
                  term={t("adminSearchPerformance.colPotential")}
                  text={t("adminSearchPerformance.help.potential")}
                />
              </span>
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("adminSearchPerformance.metrics.position")}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("adminSearchPerformance.metrics.impressions")}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              {t("adminSearchPerformance.metrics.clicks")}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={`${item.query}\n${item.page}`}
              className="border-b border-border align-top last:border-0"
            >
              <th scope="row" className="min-w-[9rem] py-2.5 pr-3 text-left font-normal">
                <span className="font-medium">{item.query}</span>
                <span className="block text-xs text-muted-foreground">
                  <PageLink url={item.page} />
                </span>
              </th>
              <td className="min-w-[8rem] px-3 py-2.5">
                <span className="font-medium tabular-nums">
                  {t("adminSearchPerformance.potential", { clicks: format.count(item.potential) })}
                </span>
                <span className="block text-xs text-muted-foreground">
                  <HintText
                    text={t(`adminSearchPerformance.kind.${item.kind}`)}
                    hint={t(`adminSearchPerformance.kindHint.${item.kind}`)}
                  />
                </span>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {format.position(item.position)}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {format.count(item.impressions)}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{format.count(item.clicks)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Movements({ items }: { items: readonly PageMovement[] }) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  return (
    <ul className="m-0 list-none space-y-3 p-0 text-sm">
      {items.map(({ page, trend, totals: { current, previous } }) => (
        <li key={page}>
          <p className="m-0 font-medium">
            <PageLink url={page} />
          </p>
          <p className="m-0 mt-0.5 text-xs tabular-nums">
            {t(`adminSearchPerformance.trend.${trend}`)}
            {" · "}
            {t("adminSearchPerformance.metrics.clicks")} {format.count(previous.clicks)} →{" "}
            {format.count(current.clicks)}
            {" · "}
            {t("adminSearchPerformance.metrics.impressions")} {format.count(previous.impressions)} →{" "}
            {format.count(current.impressions)}
          </p>
          <p className="m-0 mt-0.5 text-xs text-muted-foreground">
            {t(`adminSearchPerformance.trendAction.${trend}`)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Strony z wyświetleniami i kliknięciami - dla źródeł bez pozycji i zapytań. */
function SourcePages({ items }: { items: readonly PageTotals[] }) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-3 text-left font-medium">
              {t("admin.gsc.page")}
            </th>
            {(["impressions", "clicks"] as const).map((metric) => (
              <th key={metric} scope="col" className="py-2 pl-3 text-right font-medium">
                {t(`adminSearchPerformance.metrics.${metric}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map(({ page, totals: { current, previous } }) => (
            <tr key={page} className="border-b border-border align-top last:border-0">
              <th scope="row" className="min-w-40 py-2.5 pr-3 text-left font-normal">
                <PageLink url={page} />
              </th>
              {(["impressions", "clicks"] as const).map((metric) => (
                <td key={metric} className="py-2.5 pl-3 text-right tabular-nums">
                  {format.count(current[metric])}
                  <span className="block text-[11px] text-muted-foreground">
                    {t("adminSearchPerformance.before", { value: format.count(previous[metric]) })}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const VIEWS = ["results", "opportunities", "sources", "sitemaps"] as const;

/** Wejście widoku: krótkie wygaszenie zamiast skoku, bez przesunięcia układu. */
const VIEW = "mt-0 flex flex-col gap-5 motion-safe:animate-in motion-safe:fade-in-0 duration-300";

export function SitePerformanceReport({
  tenantId,
  siteUrl,
  period,
  onPeriodChange,
  tables,
  sitemaps,
}: {
  tenantId: string;
  siteUrl: string;
  period: PeriodChoice;
  onPeriodChange: (next: PeriodChoice) => void;
  /** Najczęstsze zapytania i strony - pod wynikami. */
  tables: ReactNode;
  sitemaps: ReactNode;
}) {
  ensureI18n();
  const { t } = useTranslation();
  const read = useServerFn(getSitePerformance);
  const report = useQuery({
    queryKey: analyticsGscSiteKey(tenantId, { siteUrl, ...period }),
    enabled: Boolean(tenantId && siteUrl),
    staleTime: 30 * 60_000,
    queryFn: () => read({ data: { siteUrl, ...period } }),
  });
  const { data } = report;
  const pending = report.isError ? (
    <AdminLoadError
      className="rounded-[6px] border border-border bg-card p-4 text-sm"
      message={t("adminSearchPerformance.loadFailed")}
      retrying={report.isFetching}
      onRetry={() => void report.refetch()}
    />
  ) : (
    <p className="m-0 text-sm text-muted-foreground" role="status">
      {t("adminSearchPerformance.loading")}
    </p>
  );

  return (
    <Tabs defaultValue="results" className="flex flex-col gap-5">
      <PeriodControls value={period} onChange={onPeriodChange} periods={data?.periods} />
      <TabsList aria-label={t("admin.gsc.title")}>
        {VIEWS.map((view) => (
          <TabsTrigger key={view} value={view}>
            {t(`adminSearchPerformance.views.${view}`)}
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value="results" className={VIEW}>
        {data ? (
          <>
            <SearchMetricTiles
              metrics={[
                { id: "clicks", totals: data.totals },
                { id: "impressions", totals: data.totals },
                { id: "ctr", totals: data.totals },
                { id: "position", totals: data.totals },
                ...(data.branded
                  ? ([
                      { id: "nonBrandedClicks", totals: data.branded.other },
                      { id: "brandedClicks", totals: data.branded.brand },
                    ] as const)
                  : []),
              ]}
            />
            <ReportSection
              title={t("adminSearchPerformance.movementsTitle")}
              hint={t("adminSearchPerformance.movementsHint")}
              help={
                <TermHelp
                  term={t("adminSearchPerformance.movementsTitle")}
                  text={t("adminSearchPerformance.help.movements")}
                />
              }
              empty={data.movements.length === 0 && t("adminSearchPerformance.movementsEmpty")}
            >
              <Movements items={data.movements} />
            </ReportSection>
          </>
        ) : (
          pending
        )}
        {tables}
      </TabsContent>

      <TabsContent value="opportunities" className={VIEW}>
        {data ? (
          <>
            <ReportSection
              title={t("adminSearchPerformance.opportunitiesTitle")}
              hint={t("adminSearchPerformance.opportunitiesHint")}
              empty={
                data.opportunities.length === 0 && t("adminSearchPerformance.opportunitiesEmpty")
              }
            >
              <Opportunities items={data.opportunities} />
            </ReportSection>
            <ReportSection
              title={t("adminSearchPerformance.sharedTitle")}
              hint={t("adminSearchPerformance.sharedHint")}
              help={
                <TermHelp
                  term={t("adminSearchPerformance.sharedTitle")}
                  text={t("adminSearchPerformance.help.shared")}
                />
              }
              empty={data.shared.length === 0 && t("adminSearchPerformance.sharedEmpty")}
            >
              <SharedQueries items={data.shared} />
            </ReportSection>
          </>
        ) : (
          pending
        )}
      </TabsContent>

      <TabsContent value="sources" className={VIEW}>
        {data ? (
          <>
            <div className="flex flex-col gap-2">
              <SearchMetricTiles
                metrics={[
                  ...(data.ai
                    ? ([
                        { id: "aiImpressions", totals: data.ai },
                        { id: "aiClicks", totals: data.ai },
                      ] as const)
                    : []),
                  ...(data.discover
                    ? ([
                        { id: "discoverImpressions", totals: data.discover },
                        { id: "discoverClicks", totals: data.discover },
                      ] as const)
                    : []),
                ]}
              />
              <p className="m-0 text-xs text-muted-foreground">
                {t(
                  data.ai
                    ? "adminSearchPerformance.aiHint"
                    : "adminSearchPerformance.aiUnavailable",
                )}
              </p>
            </div>
            <div className="grid gap-5 xl:grid-cols-2">
              <ReportSection
                title={t("adminSearchPerformance.aiPagesTitle")}
                hint={t("adminSearchPerformance.aiPagesHint")}
                empty={
                  data.aiPages.length === 0 &&
                  t(
                    data.ai
                      ? "adminSearchPerformance.aiPagesEmpty"
                      : "adminSearchPerformance.sourceUnavailable",
                  )
                }
              >
                <SourcePages items={data.aiPages} />
              </ReportSection>
              <ReportSection
                title={t("adminSearchPerformance.discoverPagesTitle")}
                hint={t("adminSearchPerformance.discoverPagesHint")}
                empty={
                  data.discoverPages.length === 0 &&
                  t(
                    data.discover
                      ? "adminSearchPerformance.discoverPagesEmpty"
                      : "adminSearchPerformance.sourceUnavailable",
                  )
                }
              >
                <SourcePages items={data.discoverPages} />
              </ReportSection>
            </div>
          </>
        ) : (
          pending
        )}
      </TabsContent>

      <TabsContent value="sitemaps" className={VIEW}>
        {sitemaps}
      </TabsContent>
    </Tabs>
  );
}
