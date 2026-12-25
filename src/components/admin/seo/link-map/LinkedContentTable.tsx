// Molekuła: treści z liczbą linków, które do nich prowadzą.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { Button } from "@/components/ui/button";
import { Star } from "@/lib/lucide-shim";
import { formatDateShort } from "@/lib/i18n/format";
import { contentKey } from "@/lib/seo/contentScores";
import { PILLAR_NORMS } from "@/lib/seo/contentAnalysis/norms";
import type { LinkedItem } from "@/lib/server/linkReport.server";
import { cn } from "@/lib/utils";
import { EditorLink } from "./EditorLink";
import { LinkSources } from "./LinkSources";
import { pillarProblems } from "@/lib/seo/linkViews";

export function LinkedContentTable({
  items,
  onPillar,
}: {
  items: readonly LinkedItem[];
  onPillar: (item: LinkedItem) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith("en") ? "en" : "pl";
  const [open, setOpen] = useState<string | null>(null);
  const inbound = t("adminLinkMap.columnInbound");
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-muted-foreground">
        <tr className="border-b border-border">
          <th scope="col" className="px-4 py-2.5 text-left font-medium">
            {t("adminLinkMap.columnContent")}
          </th>
          <th scope="col" aria-label={inbound} className="px-4 py-2.5 font-medium">
            <span className="flex items-center justify-end">
              {inbound}
              <TermHelp term={inbound} text={t("adminLinkMap.help.inbound")} />
            </span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const key = contentKey(item);
          const title = item.title[lang] || item.title.pl || item.slug;
          return (
            <tr
              key={key}
              className="border-b border-border align-top transition-colors last:border-0 hover:bg-muted/30"
            >
              <th scope="row" className="px-4 py-3 text-left font-normal">
                <span className="flex items-start gap-2">
                  <button
                    type="button"
                    aria-pressed={item.pillar}
                    aria-label={t(
                      item.pillar ? "adminLinkMap.unmarkPillar" : "adminLinkMap.markPillar",
                      { title },
                    )}
                    onClick={() => onPillar(item)}
                    className="-m-1 inline-flex shrink-0 rounded-[6px] p-1 text-muted-foreground transition-colors hover:text-brand"
                  >
                    <Star
                      className={cn("h-4 w-4", item.pillar && "fill-brand text-brand")}
                      aria-hidden="true"
                    />
                  </button>
                  <span className="min-w-0">
                    <EditorLink item={item} lang={lang} />
                    <span className="mt-0.5 block break-all text-xs text-muted-foreground">
                      /{item.path}
                      {" · "}
                      {t("adminLinkMap.changed", {
                        date: formatDateShort(item.updatedAt, i18n.language),
                      })}
                    </span>
                    {item.pillar &&
                      pillarProblems(item).map((problem) => (
                        <span key={problem} className="mt-0.5 block text-xs text-destructive">
                          {t(`adminLinkMap.${problem}`, { min: PILLAR_NORMS.minInbound })}
                        </span>
                      ))}
                    {open === key && <LinkSources item={item} lang={lang} />}
                  </span>
                </span>
              </th>
              <td className="whitespace-nowrap px-4 py-3 text-right">
                <span className="tabular-nums">{item.inbound}</span>
                {item.inMenu && (
                  <span className="block text-xs text-muted-foreground">
                    {t("adminLinkMap.inMenu")}
                  </span>
                )}
                {item.inbound < PILLAR_NORMS.minInbound && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-expanded={open === key}
                    onClick={() => setOpen(open === key ? null : key)}
                    className="ml-auto mt-1.5 flex"
                  >
                    {t("adminLinkMap.findSources")}
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
