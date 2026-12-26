// Organizm: wyniki TEJ treści w Google - liczby, diagnoza z planem działania
// i zapytania, które naprawdę ją wyświetlają.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { PeriodControls } from "@/components/admin/seo/search-performance/PeriodControls";
import { SearchMetricTiles } from "@/components/admin/seo/search-performance/SearchMetricTiles";
import { SharedQueries } from "@/components/admin/seo/search-performance/SharedQueries";
import { DEFAULT_PERIOD, searchFormat } from "@/components/admin/seo/search-performance/format";
import { useAuth } from "@/hooks/useAuth";
import { listGscSites } from "@/lib/analytics/gsc.functions";
import {
  getContentPerformance,
  type ContentPerformance,
} from "@/lib/analytics/gscPerformance.functions";
import {
  DIAGNOSIS_TONE,
  diagnoseContent,
  FOCUS_QUERIES_MAX,
  propertyFor,
  type DiagnosisTone,
  type Market,
} from "@/lib/analytics/gscPerformance";
import { analyticsGscContentKey, analyticsGscSitesKey } from "@/lib/analytics/queryKeys";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis";
import { pathKey, type ContentKey } from "@/lib/seo/contentScores";
import { buildMatcher, matches } from "@/lib/seo/contentAnalysis/keyphrase";
import { useCurrentTenantId } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { ChangeEffectSection } from "./ChangeEffectSection";
import { KeyphraseHistory } from "./KeyphraseHistory";
import { OutcomesSection } from "./OutcomesSection";

interface Props {
  /** `null` - encja bez skutków czytania i dziennika zmian w bazie. */
  entity: ContentKey | null;
  /** Pełny adres treści w tej wersji językowej; `null` - brak publicznego adresu. */
  pageUrl: string | null;
  published: boolean;
  publishedAt: string | null;
  lang: AnalysisLang;
  /** Długość tekstu - z niej wynika spodziewany czas czytania. */
  words: number;
  keyphrase: string;
  onKeyphrase: (query: string) => void;
}

const Note = ({ children }: { children: string }) => (
  <p className="m-0 text-sm text-muted-foreground">{children}</p>
);

export function SearchPerformanceView(props: Props) {
  ensureI18n();
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Note>{t("adminContentAnalysis.google.adminOnly")}</Note>;
  if (!props.published) return <Note>{t("adminContentAnalysis.google.unpublished")}</Note>;
  if (!props.pageUrl) return <Note>{t("adminContentAnalysis.google.noProperty")}</Note>;
  return <Performance {...props} pageUrl={props.pageUrl} />;
}

function Performance(props: Props & { pageUrl: string }) {
  const { entity, pageUrl, words } = props;
  const { t } = useTranslation();
  const tenantId = useCurrentTenantId() ?? "";
  const listSites = useServerFn(listGscSites);
  const readPerformance = useServerFn(getContentPerformance);
  const [period, setPeriod] = useState(DEFAULT_PERIOD);

  const sites = useQuery({
    queryKey: analyticsGscSitesKey(tenantId),
    enabled: Boolean(tenantId),
    staleTime: 5 * 60_000,
    queryFn: () => listSites(),
  });
  const siteUrl = propertyFor(pageUrl, sites.data?.sites.map((s) => s.siteUrl) ?? []);
  const report = useQuery({
    queryKey: analyticsGscContentKey(tenantId, { siteUrl: siteUrl ?? "", pageUrl, ...period }),
    enabled: Boolean(tenantId && siteUrl),
    staleTime: 30 * 60_000,
    queryFn: () => readPerformance({ data: { siteUrl: siteUrl ?? "", pageUrl, ...period } }),
  });

  if (sites.isError) {
    return (
      <AdminLoadError
        className="p-4 text-sm"
        message={t("adminSearchPerformance.loadFailed")}
        retrying={sites.isFetching}
        onRetry={() => void sites.refetch()}
      />
    );
  }
  if (!sites.data) return <Note>{t("adminSearchPerformance.loading")}</Note>;
  // Skutki czytania to dane własne serwisu - nie zależą od konektora Google.
  const outcomes = entity && (
    <OutcomesSection
      entity={entity}
      path={pathKey(pageUrl) ?? "/"}
      days={period.days}
      words={words}
      lang={props.lang}
    />
  );
  if (!sites.data.configured || !siteUrl) {
    return (
      <div className="flex flex-col gap-6">
        <Note>
          {t(
            sites.data.configured
              ? "adminContentAnalysis.google.noProperty"
              : "adminSearchPerformance.notConfigured",
          )}
        </Note>
        {outcomes}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PeriodControls value={period} onChange={setPeriod} periods={report.data?.periods} />
      {report.isError ? (
        <AdminLoadError
          className="p-4 text-sm"
          message={t("adminSearchPerformance.loadFailed")}
          retrying={report.isFetching}
          onRetry={() => void report.refetch()}
        />
      ) : report.data ? (
        <Report {...props} siteUrl={siteUrl} market={period.market} data={report.data} />
      ) : (
        <Note>{t("adminSearchPerformance.loading")}</Note>
      )}
      {outcomes}
    </div>
  );
}

function Report({
  data,
  siteUrl,
  pageUrl,
  market,
  entity,
  publishedAt,
  lang,
  keyphrase,
  onKeyphrase,
}: { data: ContentPerformance; siteUrl: string; pageUrl: string; market: Market } & Omit<
  Props,
  "pageUrl" | "published" | "words"
>) {
  const { t } = useTranslation();
  const { totals, ai, discover, shared, daily } = data;
  return (
    <>
      <SearchMetricTiles
        metrics={[
          { id: "clicks", totals },
          { id: "impressions", totals },
          { id: "ctr", totals },
          { id: "position", totals },
          ...(ai
            ? ([
                { id: "aiImpressions", totals: ai },
                { id: "aiClicks", totals: ai },
              ] as const)
            : []),
          // Discover pokazuje niewielką część treści - pusty kafelek niczego nie mówi.
          ...(discover && discover.current.impressions + discover.previous.impressions > 0
            ? ([
                { id: "discoverImpressions", totals: discover },
                { id: "discoverClicks", totals: discover },
              ] as const)
            : []),
        ]}
      />
      <p className="m-0 text-xs text-muted-foreground">
        {t(ai ? "adminSearchPerformance.aiHint" : "adminSearchPerformance.aiUnavailable")}
      </p>
      <Diagnosis data={data} publishedAt={publishedAt} />
      {daily && entity && (
        <ChangeEffectSection
          entity={entity}
          lang={lang}
          daily={daily}
          endDate={data.periods.current.endDate}
        />
      )}
      <KeyphraseHistory {...{ siteUrl, pageUrl, market, lang, keyphrase }} />
      <Queries data={data} lang={lang} keyphrase={keyphrase} onKeyphrase={onKeyphrase} />
      {shared.length > 0 && (
        <section>
          <div className="flex items-center gap-1">
            <h4 className="m-0 text-sm font-semibold">{t("adminSearchPerformance.sharedTitle")}</h4>
            <TermHelp
              term={t("adminSearchPerformance.sharedTitle")}
              text={t("adminSearchPerformance.help.shared")}
            />
          </div>
          <p className="m-0 mb-2 mt-0.5 text-xs text-muted-foreground">
            {t("adminSearchPerformance.sharedHint")}
          </p>
          <SharedQueries items={shared} />
        </section>
      )}
    </>
  );
}

const TONE: Record<DiagnosisTone, string> = {
  good: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  watch: "bg-muted text-foreground",
  act: "bg-destructive/10 text-destructive",
  wait: "bg-muted text-muted-foreground",
};

function Diagnosis({
  data,
  publishedAt,
}: {
  data: ContentPerformance;
  publishedAt: string | null;
}) {
  const { t } = useTranslation();
  const id = diagnoseContent(data.totals, publishedAt, new Date());
  const tone = DIAGNOSIS_TONE[id];
  const base = `adminContentAnalysis.diagnoses.${id}`;
  const steps = t(`${base}.steps`, { returnObjects: true }) as string[];
  return (
    <section className="flex flex-col gap-2 rounded-[6px] border border-border p-4">
      <h4 className="m-0 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="sr-only">{t("adminContentAnalysis.google.diagnosis")}: </span>
        {t(`${base}.title`)}
        <span
          className={cn(
            "inline-flex items-center rounded-[6px] px-2 py-0.5 text-[11px] font-medium",
            TONE[tone],
          )}
        >
          {t(`adminContentAnalysis.tones.${tone}`)}
        </span>
      </h4>
      <p className="m-0 text-sm text-muted-foreground">{t(`${base}.why`)}</p>
      <p className="m-0 text-xs font-semibold">{t("adminContentAnalysis.google.nextSteps")}</p>
      <ol className="m-0 list-decimal space-y-1 pl-5 text-sm">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="m-0 text-xs text-muted-foreground">
        <span className="font-semibold">{t("adminContentAnalysis.google.review")}: </span>
        {t(`${base}.review`)}
      </p>
    </section>
  );
}

const QUERIES_SHOWN = 10;

function Queries({
  data,
  lang,
  keyphrase,
  onKeyphrase,
}: { data: ContentPerformance } & Pick<Props, "lang" | "keyphrase" | "onKeyphrase">) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const matcher = buildMatcher(lang, [keyphrase]);
  const isKeyphrase = (query: string) => matcher !== null && matches(matcher, query);
  const queries = [...data.queries].sort(
    (a, b) => b.totals.current.impressions - a.totals.current.impressions,
  );
  return (
    <section>
      <div className="flex items-center gap-1">
        <h4 className="m-0 text-sm font-semibold">{t("adminContentAnalysis.google.queries")}</h4>
        <TermHelp
          term={t("adminContentAnalysis.google.queries")}
          text={t("adminContentAnalysis.help.queries")}
        />
      </div>
      <p className="m-0 mt-0.5 text-xs text-muted-foreground">
        {queries.length === 0
          ? t("adminContentAnalysis.google.noQueries")
          : t("adminContentAnalysis.google.queriesHint", { max: FOCUS_QUERIES_MAX })}
      </p>
      {matcher && queries.length > 0 && !queries.some((q) => isKeyphrase(q.query)) && (
        <p className="m-0 mt-2 text-xs font-medium text-brand-ink dark:text-brand">
          {t("adminContentAnalysis.google.keyphraseAbsent", { phrase: keyphrase.trim() })}
        </p>
      )}
      {queries.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th scope="col" className="py-2 pr-3 text-left font-medium">
                  {t("adminSearchPerformance.colQuery")}
                </th>
                {(["clicks", "impressions", "position"] as const).map((metric) => (
                  <th
                    key={metric}
                    scope="col"
                    className="px-2 py-2 text-right last:pr-0 sm:px-3 font-medium"
                  >
                    {t(`adminSearchPerformance.metrics.${metric}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {queries.slice(0, QUERIES_SHOWN).map(({ query, totals: { current } }) => (
                <tr key={query} className="border-b border-border last:border-0">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="min-w-0 break-words">{query}</span>
                      {isKeyphrase(query) ? (
                        <span className="text-xs text-muted-foreground">
                          {t("adminContentAnalysis.google.isKeyphrase")}
                        </span>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onKeyphrase(query)}
                        >
                          {t("adminContentAnalysis.google.useAsKeyphrase")}
                        </Button>
                      )}
                    </div>
                  </th>
                  <td className="px-2 py-2 text-right last:pr-0 sm:px-3 tabular-nums">
                    {format.count(current.clicks)}
                  </td>
                  <td className="px-2 py-2 text-right last:pr-0 sm:px-3 tabular-nums">
                    {format.count(current.impressions)}
                  </td>
                  <td className="px-2 py-2 text-right last:pr-0 sm:px-3 tabular-nums">
                    {format.position(current.position)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
