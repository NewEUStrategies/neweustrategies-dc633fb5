// Organizm: jak zmieniała się pozycja tej strony na frazę główną przez rok.
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { ExpandableNote } from "@/components/admin/seo/atoms/Expandable";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { searchFormat } from "@/components/admin/seo/search-performance/format";
import { PositionChart } from "@/components/admin/seo/search-performance/PositionChart";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { Market } from "@/lib/analytics/gscPerformance";
import { getKeyphraseHistory } from "@/lib/analytics/gscPerformance.functions";
import { positionSummary } from "@/lib/analytics/positionHistory";
import { analyticsGscHistoryKey } from "@/lib/analytics/queryKeys";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis";
import { useCurrentTenantId } from "@/lib/tenant";

/** Fraza jest polem formularza obok - nie pytamy Google po każdej literze. */
const SETTLE_MS = 800;

export function KeyphraseHistory({
  siteUrl,
  pageUrl,
  market,
  lang,
  keyphrase,
}: {
  siteUrl: string;
  pageUrl: string;
  market: Market;
  lang: AnalysisLang;
  keyphrase: string;
}) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const tenantId = useCurrentTenantId() ?? "";
  const read = useServerFn(getKeyphraseHistory);
  const phrase = useDebouncedValue(keyphrase.trim(), SETTLE_MS);
  const request = { siteUrl, pageUrl, market, lang, keyphrase: phrase };
  const query = useQuery({
    queryKey: analyticsGscHistoryKey(tenantId, request),
    enabled: Boolean(tenantId) && phrase !== "",
    staleTime: 30 * 60_000,
    queryFn: () => read({ data: request }),
  });
  if (phrase === "" || query.data === null) return null;
  const { data } = query;
  const summary = data && positionSummary(data.weeks);
  const title = t("adminSearchPerformance.history.title", { phrase });
  const facts = summary?.best
    ? [
        {
          id: "now",
          value: format.position(summary.now),
          hint: t("adminSearchPerformance.history.nowHint"),
        },
        {
          id: "best",
          value: format.position(summary.best.position),
          hint: format.date(summary.best.start),
        },
        { id: "yearAgo", value: format.position(summary.yearAgo), hint: null },
      ]
    : [];
  return (
    <section className="flex flex-col gap-3 rounded-[6px] border border-border p-4">
      <header>
        <div className="flex items-center gap-1">
          <h4 className="m-0 text-sm font-semibold">{title}</h4>
          <TermHelp term={title} text={t("adminSearchPerformance.history.help")} />
        </div>
        <p className="m-0 mt-0.5 text-xs text-muted-foreground">
          {t("adminSearchPerformance.history.hint")}
        </p>
      </header>
      {query.isError ? (
        <AdminLoadError
          className="p-4 text-sm"
          message={t("adminSearchPerformance.loadFailed")}
          retrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      ) : !data ? (
        <p className="m-0 text-sm text-muted-foreground">{t("adminSearchPerformance.loading")}</p>
      ) : facts.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">
          {t("adminSearchPerformance.history.empty")}
        </p>
      ) : (
        <>
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2">
            {facts.map(({ id, value, hint }) => (
              <div key={id}>
                <dt className="text-xs text-muted-foreground">
                  {t(`adminSearchPerformance.history.${id}`)}
                </dt>
                <dd className="m-0 flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold tabular-nums">{value}</span>
                  {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
                </dd>
              </div>
            ))}
          </dl>
          <PositionChart weeks={data.weeks} />
          <ExpandableNote
            label={t("adminSearchPerformance.history.queries", { n: data.queries.length })}
          >
            <ul className="m-0 list-none space-y-1 p-0">
              {data.queries.map((text) => (
                <li key={text} className="break-words">
                  {text}
                </li>
              ))}
            </ul>
          </ExpandableNote>
        </>
      )}
    </section>
  );
}
