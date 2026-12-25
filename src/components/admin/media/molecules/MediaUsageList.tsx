import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-media";
import { Link as RouterLink } from "@tanstack/react-router";
import { Link as LinkIcon } from "@/lib/lucide-shim";
import type { MediaUsageArea, MediaUsageItem } from "@/lib/media.functions";

interface MediaUsageListProps {
  isLoading: boolean;
  error: unknown;
  items: MediaUsageItem[] | undefined;
  /** Serwer przyciął listę trafień (`MEDIA_USAGE_LIMIT`). */
  truncated?: boolean;
}

/**
 * Molecule: renders where a media asset is used (posts / pages), with a deep
 * link into each editor. Handles loading / error / empty / list states.
 */
export function MediaUsageList({ isLoading, error, items, truncated }: MediaUsageListProps) {
  const { t } = useTranslation();
  const list = items ?? [];

  const areaLabel = (a: MediaUsageArea): string => {
    const map: Record<MediaUsageArea, string> = {
      cover: t("admin.media.usage.cover"),
      og: t("admin.media.usage.og"),
      audio: t("admin.media.usage.audio"),
      logo: t("admin.media.usage.logo"),
      excerpt: t("admin.media.usage.excerpt"),
      content: t("admin.media.usage.content"),
      builder: t("admin.media.usage.builder"),
      blocks: t("admin.media.usage.blocks"),
      layout: t("admin.media.usage.layout"),
    };
    return map[a];
  };

  return (
    <div className="p-3 text-xs">
      {isLoading && <p className="text-muted-foreground">{t("admin.loading")}</p>}
      {error != null && (
        <p className="text-destructive">{error instanceof Error ? error.message : String(error)}</p>
      )}
      {!isLoading && error == null && list.length === 0 && (
        <p className="text-muted-foreground">{t("admin.media.notUsed")}</p>
      )}
      {list.length > 0 && (
        <ul className="divide-y divide-border border border-border rounded-md overflow-hidden">
          {list.map((it) => (
            <li key={`${it.kind}-${it.id}`} className="p-2 hover:bg-muted/40 flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium truncate" title={it.title}>
                    {it.title}
                  </div>
                  <div className="text-[10px] text-muted-foreground flex items-center gap-1 flex-wrap">
                    <span className="uppercase font-semibold">
                      {it.kind === "post" ? t("admin.media.post") : t("admin.media.page")}
                    </span>
                    <span>·</span>
                    <span className="truncate">/{it.slug}</span>
                  </div>
                </div>
                <RouterLink
                  to={it.kind === "post" ? "/admin/posts/$slug" : "/admin/pages/$slug"}
                  params={{ slug: it.slug }}
                  className="shrink-0 inline-flex items-center gap-1 text-brand hover:underline"
                  title={t("admin.edit")}
                >
                  {t("admin.edit")}
                  <LinkIcon className="w-3 h-3" />
                </RouterLink>
              </div>
              <div className="flex flex-wrap gap-1">
                {it.where.map((a) => (
                  <span
                    key={a}
                    className="text-[9px] px-1.5 py-0.5 rounded-[6px] bg-muted text-muted-foreground uppercase tracking-wide"
                  >
                    {areaLabel(a)}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {truncated && list.length > 0 && (
        <p className="mt-2 text-muted-foreground">
          {t("admin.media.usageTruncated", { count: list.length })}
        </p>
      )}
    </div>
  );
}
