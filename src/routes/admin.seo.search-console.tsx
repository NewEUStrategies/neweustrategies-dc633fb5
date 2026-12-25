// /admin/seo/search-console - wyniki serwisu w Google dla wybranej właściwości:
// sumy z porównaniem okresów, kolejki pracy, mapy witryn i najczęstsze zapytania.
//
// SUMY LICZY GOOGLE (`getSitePerformance` bez wymiarów), nie ten ekran. Do
// 2026-12 kafelki sumowały 25 najczęstszych zapytań, więc pomijały cały długi
// ogon oraz zapytania, które Google ukrywa ze względu na prywatność.
//
// KLUCZE CACHE'U NIOSĄ NAJEMCĘ (`@/lib/analytics/queryKeys`). Serwer odsiewa
// listę właściwości i każde `siteUrl` per najemca, ale do 2026-10 trasa
// trzymała je pod `["gsc-sites"]` i `["gsc-queries", <właściwość>, …]` - klient
// react-query przeżywa zmianę obszaru roboczego, więc po przełączeniu panel
// rysował z cache'u właściwości i frazy POPRZEDNIEGO najemcy, bez jednego
// zapytania. Do czasu ustalenia najemcy nic się nie pobiera, a ekran mówi
// „ładowanie" - nie „brak właściwości".
import { adminPageHead } from "@/lib/adminPageHead";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listGscSites, queryGscAnalytics, type GscRow } from "@/lib/analytics/gsc.functions";
import { analyticsGscReportKey, analyticsGscSitesKey } from "@/lib/analytics/queryKeys";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { GscSitemapsCard } from "@/components/admin/seo/GscSitemapsCard";
import { SitePerformanceReport } from "@/components/admin/seo/search-performance/SitePerformanceReport";
import { DEFAULT_PERIOD, searchFormat } from "@/components/admin/seo/search-performance/format";
import { comparisonPeriods } from "@/lib/analytics/gscPerformance";
import { useCurrentTenantId } from "@/lib/tenant";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ExternalLink } from "@/lib/lucide-shim";

export const Route = createFileRoute("/admin/seo/search-console")({
  component: SearchConsolePanel,
  head: () =>
    adminPageHead("Search Console", "Zapytania, strony i mapy witryn widziane przez Google."),
});

function SearchConsolePanel() {
  const { t } = useTranslation();
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [siteUrl, setSiteUrl] = useState<string>("");

  const listSites = useServerFn(listGscSites);
  const runQuery = useServerFn(queryGscAnalytics);
  const tenantId = useCurrentTenantId();

  const sitesQuery = useQuery({
    // Ten sam wpis co widżet inspekcji URL i warsztat GSC w /admin/analytics/bi.
    queryKey: analyticsGscSitesKey(tenantId ?? ""),
    queryFn: () => listSites(),
    enabled: Boolean(tenantId),
    staleTime: 5 * 60_000,
  });
  // Wyłączone zapytanie ma `isLoading === false`, więc bez składnika
  // `!tenantId` ekran przed ustaleniem najemcy nie mówiłby nic - ani
  // „ładowanie", ani niczego, co odróżnia oczekiwanie od pustki.
  const sitesLoading = !tenantId || sitesQuery.isLoading;

  const effectiveSite = siteUrl || sitesQuery.data?.sites?.[0]?.siteUrl || "";
  // Te same dni, które porównuje raport - obie tabele mówią o tym samym okresie.
  const { startDate, endDate } = useMemo(
    () => comparisonPeriods(period.days, period.compare, new Date()).current,
    [period],
  );
  // Zapytania o raporty startują dopiero z najemcą ORAZ właściwością; ta druga
  // przychodzi z listy, więc w praktyce wynika z pierwszej - warunek stoi
  // jawnie, żeby wpis pod kluczem-zaślepką `""` nie mógł powstać nigdy.
  const reportsEnabled = Boolean(tenantId) && !!effectiveSite;

  const queriesQuery = useQuery({
    queryKey: analyticsGscReportKey(tenantId ?? "", {
      siteUrl: effectiveSite,
      dimension: "query",
      startDate,
      endDate,
      rowLimit: 25,
    }),
    enabled: reportsEnabled,
    queryFn: () =>
      runQuery({
        data: {
          siteUrl: effectiveSite,
          startDate,
          endDate,
          dimensions: ["query"],
          rowLimit: 25,
        },
      }),
  });

  const pagesQuery = useQuery({
    queryKey: analyticsGscReportKey(tenantId ?? "", {
      siteUrl: effectiveSite,
      dimension: "page",
      startDate,
      endDate,
      rowLimit: 25,
    }),
    enabled: reportsEnabled,
    queryFn: () =>
      runQuery({
        data: {
          siteUrl: effectiveSite,
          startDate,
          endDate,
          dimensions: ["page"],
          rowLimit: 25,
        },
      }),
  });

  const notConfigured = sitesQuery.data && sitesQuery.data.configured === false;
  const noSites =
    sitesQuery.data && sitesQuery.data.configured && sitesQuery.data.sites.length === 0;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="m-0 text-base font-semibold">{t("admin.gsc.title")}</h2>
        <p className="text-sm text-muted-foreground mt-1">{t("admin.gsc.subtitle")}</p>
      </div>

      {sitesLoading && <div className="text-sm text-muted-foreground">{t("admin.loading")}</div>}

      {sitesQuery.error && (
        <AdminLoadError
          className="rounded-lg border border-border bg-card p-4 text-sm"
          message={(sitesQuery.error as Error).message}
          retrying={sitesQuery.isFetching}
          onRetry={() => void sitesQuery.refetch()}
        />
      )}

      {notConfigured && (
        <div className="bg-brand/10 border border-brand/40 rounded-md p-4 text-sm">
          {t("admin.gsc.notConfigured")}
        </div>
      )}

      {noSites && (
        <div className="bg-brand/10 border border-brand/40 rounded-md p-4 text-sm">
          {t("admin.gsc.noSites")}
        </div>
      )}

      {!!sitesQuery.data?.sites?.length && (
        <div className="flex flex-wrap items-center gap-2">
          <Select value={effectiveSite} onValueChange={setSiteUrl}>
            <SelectTrigger className="w-full sm:w-80" aria-label={t("adminSeoHub.gscSite")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sitesQuery.data.sites.map((s) => (
                <SelectItem key={s.siteUrl} value={s.siteUrl}>
                  {s.siteUrl}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {effectiveSite && (
        <SitePerformanceReport
          tenantId={tenantId ?? ""}
          siteUrl={effectiveSite}
          period={period}
          onPeriodChange={setPeriod}
          // Mapy witryn w Google: stan każdego pliku i ponowne przesłanie
          // (akcja tylko dla admina - uzasadnienie w komponencie).
          sitemaps={<GscSitemapsCard siteUrl={effectiveSite} />}
          tables={
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              <GscTable
                title={t("admin.gsc.topQueries")}
                keyLabel={t("admin.gsc.query")}
                rows={queriesQuery.data?.rows ?? []}
                loading={queriesQuery.isLoading}
                error={queriesQuery.error as Error | null}
              />
              <GscTable
                title={t("admin.gsc.topPages")}
                keyLabel={t("admin.gsc.page")}
                rows={pagesQuery.data?.rows ?? []}
                loading={pagesQuery.isLoading}
                error={pagesQuery.error as Error | null}
                renderKey={(k) => (
                  <a
                    href={k}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-brand hover:underline"
                  >
                    <span className="truncate max-w-[320px]">{k}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
              />
            </div>
          }
        />
      )}

      <p className="text-xs text-muted-foreground">
        <Link to="/admin/seo" className="hover:text-brand hover:underline">
          ← {t("admin.gsc.backToSeo")}
        </Link>
      </p>
    </div>
  );
}

function GscTable({
  title,
  keyLabel,
  rows,
  loading,
  error,
  renderKey,
}: {
  title: string;
  keyLabel: string;
  rows: GscRow[];
  loading: boolean;
  error: Error | null;
  renderKey?: (k: string) => React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  return (
    <div className="bg-card border border-border rounded-[6px] overflow-hidden">
      <div className="px-4 py-3 border-b border-border">
        <h3 className="m-0 text-sm font-semibold">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/30 text-xs text-muted-foreground">
            <tr>
              <th className="p-2 text-left">{keyLabel}</th>
              <th className="p-2 text-right w-20">{t("admin.gsc.clicks")}</th>
              <th className="p-2 text-right w-20">{t("admin.gsc.impressions")}</th>
              <th className="p-2 text-right w-16">{t("admin.gsc.ctr")}</th>
              <th className="p-2 text-right w-16">{t("admin.gsc.positionShort")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  {t("admin.loading")}
                </td>
              </tr>
            )}
            {!loading && error && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-destructive">
                  {error.message}
                </td>
              </tr>
            )}
            {!loading && !error && !rows.length && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  {t("admin.gsc.noData")}
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const key = r.keys[0] ?? "";
              return (
                <tr key={`${key}-${i}`} className="hover:bg-muted/20">
                  <td className="p-2 max-w-[380px]">
                    <div className="truncate" title={key}>
                      {renderKey ? renderKey(key) : key}
                    </div>
                  </td>
                  <td className="p-2 text-right tabular-nums font-medium">
                    {format.count(r.clicks)}
                  </td>
                  <td className="p-2 text-right tabular-nums text-muted-foreground">
                    {format.count(r.impressions)}
                  </td>
                  <td className="p-2 text-right tabular-nums text-muted-foreground">
                    {format.percent(r.ctr)}
                  </td>
                  <td className="p-2 text-right tabular-nums text-muted-foreground">
                    {format.position(r.position)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
