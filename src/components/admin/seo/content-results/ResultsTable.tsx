// Molekuła: treści z oceną i ruchem, sortowane po wybranej kolumnie.
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { SeoScorePill } from "@/components/admin/seo/SeoScorePill";
import { searchFormat } from "@/components/admin/seo/search-performance/format";
import { ChevronDown, ChevronUp } from "@/lib/lucide-shim";
import {
  SORT_KEYS,
  type ContentResult,
  type SortKey,
  type StoredScore,
} from "@/lib/seo/contentScores";
import { seoGrade } from "@/lib/seo/contentStatus";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis";
import { cn } from "@/lib/utils";

export interface Sort {
  key: SortKey;
  ascending: boolean;
}

const HELP: Record<SortKey, string> = {
  score: "adminContentResults.help.score",
  clicks: "adminSearchPerformance.help.clicks",
  impressions: "adminSearchPerformance.help.impressions",
  ai: "adminSearchPerformance.help.aiImpressions",
  discover: "adminSearchPerformance.help.discoverClicks",
};

function SortHeader({
  column,
  sort,
  onSort,
}: {
  column: SortKey;
  sort: Sort;
  onSort: (next: Sort) => void;
}) {
  const { t } = useTranslation();
  const active = sort.key === column;
  const Arrow = active && sort.ascending ? ChevronUp : ChevronDown;
  const title = t(`adminContentResults.columns.${column}`);
  // Po stronie przeciwnej do strzałki - liczby zostają równo pod nazwą kolumny.
  const help = <TermHelp term={title} text={t(HELP[column])} />;
  return (
    <th
      scope="col"
      // Bez tego nazwą kolumny byłby cały tekst wyjaśnienia, czytany przy każdej komórce.
      aria-label={title}
      aria-sort={active ? (sort.ascending ? "ascending" : "descending") : "none"}
      className={cn("p-0 font-medium", column === "score" ? "text-left" : "text-right")}
    >
      <span className={cn("flex items-center", column !== "score" && "justify-end")}>
        {column !== "score" && help}
        <button
          type="button"
          // Oceny zaczynają od najsłabszych, ruch od największego - tak się ich szuka.
          onClick={() =>
            onSort({ key: column, ascending: active ? !sort.ascending : column === "score" })
          }
          className={cn(
            "inline-flex items-center gap-1 py-2.5 hover:text-foreground",
            column === "score" ? "pl-3 pr-1" : "pl-1 pr-3",
            active && "text-foreground",
          )}
        >
          {title}
          <Arrow className={cn("h-3 w-3 shrink-0", !active && "opacity-0")} aria-hidden="true" />
        </button>
        {column === "score" && help}
      </span>
    </th>
  );
}

function ScoreCell({ stored }: { stored: StoredScore | null }) {
  const { t } = useTranslation();
  if (!stored) {
    return (
      <span className="text-xs text-muted-foreground">{t("adminContentResults.notScored")}</span>
    );
  }
  if (stored.score === null) {
    return <span className="text-xs text-muted-foreground">{t("adminContentResults.noText")}</span>;
  }
  const change = stored.previous === null ? 0 : stored.score - stored.previous;
  return (
    <>
      <SeoScorePill score={stored.score} grade={seoGrade(stored.score)} />
      {(change !== 0 || stored.stale) && (
        <span className="mt-0.5 block text-[11px] text-muted-foreground tabular-nums">
          {stored.stale
            ? t("adminContentResults.stale")
            : t("adminContentResults.scoreChange", { change: change > 0 ? `+${change}` : change })}
        </span>
      )}
    </>
  );
}

export function ResultsTable({
  rows,
  lang,
  sort,
  onSort,
  withTraffic,
}: {
  rows: readonly ContentResult[];
  lang: AnalysisLang;
  sort: Sort;
  onSort: (next: Sort) => void;
  withTraffic: boolean;
}) {
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  const columns = withTraffic ? SORT_KEYS : (["score"] as const);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-2.5 text-left font-medium">
              {t("adminContentResults.columns.title")}
            </th>
            {columns.map((column) => (
              <SortHeader key={column} column={column} sort={sort} onSort={onSort} />
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, path, score, traffic, trend, queue }) => (
            <tr
              key={`${item.kind}/${item.id}`}
              className="border-b border-border align-top transition-colors last:border-0 hover:bg-muted/30"
            >
              <th scope="row" className="min-w-[180px] px-4 py-3 text-left font-normal">
                <Link
                  to={item.kind === "post" ? "/admin/posts/$slug" : "/admin/pages/$slug"}
                  params={{ slug: item.slug }}
                  className="font-medium hover:underline"
                >
                  {item.title[lang] || item.slug}
                </Link>
                <span className="mt-0.5 block break-all text-xs text-muted-foreground">{path}</span>
                {withTraffic && queue !== "steady" && (
                  <span className="mt-1 block text-xs">
                    {t(`adminContentResults.queues.${queue}.label`)}
                    {queue === "losing" && (
                      <span className="text-muted-foreground">
                        {" · "}
                        {t(`adminSearchPerformance.trend.${trend}`)}
                      </span>
                    )}
                  </span>
                )}
              </th>
              <td className="min-w-[7rem] px-3 py-3">
                <ScoreCell stored={score} />
              </td>
              {withTraffic && (
                <>
                  <NumberCell
                    value={format.count(traffic.search.current.clicks)}
                    previous={format.count(traffic.search.previous.clicks)}
                  />
                  <NumberCell
                    value={format.count(traffic.search.current.impressions)}
                    previous={format.count(traffic.search.previous.impressions)}
                  />
                  <NumberCell
                    value={format.count(traffic.ai.current.impressions)}
                    previous={format.count(traffic.ai.previous.impressions)}
                  />
                  <NumberCell
                    value={format.count(traffic.discover.current.clicks)}
                    previous={format.count(traffic.discover.previous.clicks)}
                  />
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NumberCell({ value, previous }: { value: string; previous: string }) {
  const { t } = useTranslation();
  return (
    <td className="whitespace-nowrap px-3 py-3 pr-7 text-right tabular-nums">
      {value}
      <span className="block text-[11px] text-muted-foreground">
        {t("adminSearchPerformance.before", { value: previous })}
      </span>
    </td>
  );
}
