// Organizm: wynik całego serwisu w Google - sumy z porównaniem, a pod nimi trzy
// kolejki pracy: gdzie jest rezerwa, co się zmieniło i które strony ze sobą walczą.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { getSitePerformance } from "@/lib/analytics/gscPerformance.functions";
import type { Opportunity, PageMovement } from "@/lib/analytics/gscPerformance";
import { analyticsGscSiteKey } from "@/lib/analytics/queryKeys";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";
import { pagePath, searchFormat, type PeriodChoice } from "./format";
import { PeriodControls } from "./PeriodControls";
import { SearchMetricTiles } from "./SearchMetricTiles";
import { SharedQueries } from "./SharedQueries";

function Section({
  title,
  hint,
  empty,
  children,
}: {
  title: string;
  hint: string;
  /** Zdanie zamiast treści, gdy nie ma czego pokazać. */
  empty: string | false;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[6px] border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h3 className="m-0 text-sm font-semibold">{title}</h3>
        <p className="m-0 mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </header>
      <div className="px-4 py-3">
        {empty ? <p className="m-0 text-sm text-muted-foreground">{empty}</p> : children}
      </div>
    </section>
  );
}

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
            <th scope="col" className="px-3 py-2 text-left font-medium">
              {t("adminSearchPerformance.colPotential")}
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
              <th scope="row" className="min-w-36 py-2.5 pr-3 text-left font-normal">
                <span className="font-medium">{item.query}</span>
                <span className="block text-xs text-muted-foreground">
                  <PageLink url={item.page} />
                </span>
              </th>
              <td className="min-w-32 px-3 py-2.5">
                <span className="font-medium tabular-nums">
                  {t("adminSearchPerformance.potential", { clicks: format.count(item.potential) })}
                </span>
                <span
                  className="block text-xs text-muted-foreground"
                  title={t(`adminSearchPerformance.kindHint.${item.kind}`)}
                >
                  {t(`adminSearchPerformance.kind.${item.kind}`)}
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

export function SitePerformanceReport({
  tenantId,
  siteUrl,
  period,
  onPeriodChange,
}: {
  tenantId: string;
  siteUrl: string;
  period: PeriodChoice;
  onPeriodChange: (next: PeriodChoice) => void;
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

  return (
    <div className="flex flex-col gap-5">
      <PeriodControls value={period} onChange={onPeriodChange} periods={data?.periods} />
      {report.isError ? (
        <AdminLoadError
          className="rounded-lg border border-border bg-card p-4 text-sm"
          message={t("adminSearchPerformance.loadFailed")}
          retrying={report.isFetching}
          onRetry={() => void report.refetch()}
        />
      ) : !data ? (
        <p className="m-0 text-sm text-muted-foreground">{t("adminSearchPerformance.loading")}</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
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
                ...(data.ai
                  ? ([
                      { id: "aiImpressions", totals: data.ai },
                      { id: "aiClicks", totals: data.ai },
                    ] as const)
                  : []),
              ]}
            />
            <p className="m-0 text-xs text-muted-foreground">
              {t(
                data.ai ? "adminSearchPerformance.aiHint" : "adminSearchPerformance.aiUnavailable",
              )}
            </p>
          </div>
          <Section
            title={t("adminSearchPerformance.opportunitiesTitle")}
            hint={t("adminSearchPerformance.opportunitiesHint")}
            empty={
              data.opportunities.length === 0 && t("adminSearchPerformance.opportunitiesEmpty")
            }
          >
            <Opportunities items={data.opportunities} />
          </Section>
          <div className="grid gap-5 xl:grid-cols-2">
            <Section
              title={t("adminSearchPerformance.movementsTitle")}
              hint={t("adminSearchPerformance.movementsHint")}
              empty={data.movements.length === 0 && t("adminSearchPerformance.movementsEmpty")}
            >
              <Movements items={data.movements} />
            </Section>
            <Section
              title={t("adminSearchPerformance.sharedTitle")}
              hint={t("adminSearchPerformance.sharedHint")}
              empty={data.shared.length === 0 && t("adminSearchPerformance.sharedEmpty")}
            >
              <SharedQueries items={data.shared} />
            </Section>
          </div>
        </>
      )}
    </div>
  );
}
