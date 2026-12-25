// Molekuła: podobne treści, z których warto podlinkować treść bez linków.
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { suggestInternalLinks } from "@/lib/seo/linkSuggestions.functions";
import type { LinkedItem } from "@/lib/server/linkReport.server";

export function LinkSources({ item, lang }: { item: LinkedItem; lang: "pl" | "en" }) {
  const { t } = useTranslation();
  const suggest = useServerFn(suggestInternalLinks);
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["seo-link-sources", item.kind, item.id],
    staleTime: 5 * 60_000,
    queryFn: () =>
      suggest({
        data: {
          postId: item.kind === "post" ? item.id : null,
          titlePl: item.title.pl,
          titleEn: item.title.en,
        },
      }),
  });
  if (isError) {
    return (
      <AdminLoadError
        className="mt-2 text-xs"
        message={t("adminLinkMap.sourcesError")}
        retrying={isFetching}
        onRetry={() => void refetch()}
      />
    );
  }
  return (
    <div className="mt-2 text-xs motion-safe:animate-in motion-safe:fade-in-0" role="status">
      <p className="m-0 text-muted-foreground">
        {t(
          !data
            ? "adminLinkMap.findingSources"
            : data.length === 0
              ? "adminLinkMap.noSources"
              : "adminLinkMap.sourcesIntro",
        )}
      </p>
      {data && data.length > 0 && (
        <ul className="m-0 mt-1 list-none space-y-1 p-0">
          {data.map((source) => (
            <li key={source.id}>
              <Link
                to="/admin/posts/$slug"
                params={{ slug: source.slug }}
                className="hover:underline"
              >
                {(lang === "en" && source.title_en) || source.title_pl || source.slug}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
