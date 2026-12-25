// Lista etykiet z linkami do archiwów - wspólna dla widgetów „Kategorie" i „Tagi".
import { useTranslation } from "react-i18next";
import { AppLink } from "@/components/atoms/AppLink";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import type { WidgetContent } from "@/lib/builder/types";
import { asNum } from "@/lib/content-model/contentValue";
import { localizedPath } from "@/lib/i18n/localePath";
import type { Lang } from "./frame";

export interface TaxonomyChip {
  id: string;
  slug: string;
  name: string;
}

interface Props {
  c: WidgetContent;
  lang: Lang;
  base: "category" | "tag";
  /** `undefined` = jeszcze niewczytane. */
  items: TaxonomyChip[] | undefined;
  failed: boolean;
}

/**
 * Kolejność i limit liczy widok, nie zapytanie: wszystkie widgety na stronie
 * (i rozgrzewka SSR) dzielą jeden wpis z pełną listą.
 */
function visibleChips(items: TaxonomyChip[], c: WidgetContent, lang: Lang): TaxonomyChip[] {
  const ordered =
    c.order === "name" ? [...items].sort((a, b) => a.name.localeCompare(b.name, lang)) : items;
  const limit = Math.floor(asNum(c.limit, 0));
  return limit > 0 ? ordered.slice(0, limit) : ordered;
}

export function TaxonomyChips({ c, lang, base, items, failed }: Props) {
  const { t } = useTranslation();
  if (failed) return <CanvasHint>{t("builder.canvasHint.loadFailed")}</CanvasHint>;
  if (!items) return null;
  const chips = visibleChips(items, c, lang);
  if (chips.length === 0) {
    return (
      <CanvasHint>
        {t(base === "tag" ? "builder.canvasHint.tagsEmpty" : "builder.canvasHint.categoriesEmpty")}
      </CanvasHint>
    );
  }
  const isTag = base === "tag";
  return (
    <ul className={`m-0 flex list-none flex-wrap p-0 ${isTag ? "gap-1.5" : "gap-2"}`}>
      {chips.map((chip) => (
        <li key={chip.id}>
          <AppLink
            href={localizedPath(`/${base}/${chip.slug}`, lang)}
            className={
              isTag
                ? "block rounded-[6px] bg-muted px-2 py-0.5 text-xs transition hover:text-brand-ink"
                : "cms-meta block rounded-[6px] border border-border px-3 py-1 transition hover:border-brand hover:text-brand-ink"
            }
          >
            {isTag ? `#${chip.name}` : chip.name}
          </AppLink>
        </li>
      ))}
    </ul>
  );
}
