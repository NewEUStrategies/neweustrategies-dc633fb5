// Molekuła: adresy do poprawy i treści, w których stoją.
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Copy } from "@/lib/lucide-shim";
import { contentKey } from "@/lib/seo/contentScores";
import type { LinkedItem } from "@/lib/server/linkReport.server";
import { EditorLink } from "./EditorLink";
import type { LinkTarget } from "@/lib/seo/linkViews";

export function BrokenTargets({
  targets,
  items,
}: {
  targets: readonly LinkTarget[];
  items: readonly LinkedItem[];
}) {
  const { t } = useTranslation();
  const byKey = new Map(items.map((item) => [contentKey(item), item]));
  const copy = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      toast.success(t("adminLinkMap.copied"));
    } catch {
      toast.error(t("adminLinkMap.copyFailed"));
    }
  };
  return (
    <ul className="m-0 list-none p-0">
      {targets.map(({ path, moved, links }) => (
        <li key={path} className="border-b border-border px-4 py-3 last:border-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="m-0 min-w-0 break-all font-mono text-xs">
              {path}
              {moved && <span className="text-muted-foreground"> → {moved}</span>}
            </p>
            {moved ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={t("adminLinkMap.copyAddress", { path: moved })}
                onClick={() => void copy(moved)}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t("adminLinkMap.newAddress")}
              </Button>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link to="/admin/redirects" search={{ from: path }}>
                  {t("adminLinkMap.addRedirect")}
                </Link>
              </Button>
            )}
          </div>
          <ul className="m-0 mt-1.5 list-none space-y-1 p-0 text-sm">
            {links.map((link) => {
              const item = byKey.get(link.source);
              if (!item) return null;
              return (
                <li key={`${link.source}/${link.lang}`} className="leading-snug">
                  <EditorLink item={item} lang={link.lang} />{" "}
                  <span className="text-xs text-muted-foreground">
                    {link.lang.toUpperCase()}
                    {" · "}
                    {link.anchor
                      ? t("adminLinkMap.anchor", { text: link.anchor })
                      : t("adminLinkMap.anchorNone")}
                  </span>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}
