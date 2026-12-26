// Molekuła: zapytania, na które Google wystawia na przemian kilka stron serwisu.
import { useTranslation } from "react-i18next";
import type { SharedQuery } from "@/lib/analytics/gscPerformance";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";
import { pagePath, searchFormat } from "./format";

export function SharedQueries({ items }: { items: readonly SharedQuery[] }) {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const format = searchFormat(i18n.language);
  return (
    <ul className="m-0 list-none space-y-3 p-0 text-sm">
      {items.map(({ query, pages }) => (
        <li key={query}>
          <p className="m-0 font-medium">{query}</p>
          <ul className="m-0 mt-1 list-none space-y-0.5 p-0 text-xs text-muted-foreground">
            {pages.map((p) => (
              <li key={p.page} className="break-words">
                {t("adminSearchPerformance.sharedPage", {
                  page: pagePath(p.page),
                  position: format.position(p.position),
                  impressions: format.count(p.impressions),
                })}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
