// Generates a Table of Contents from heading blocks within the document.
// Obsługuje trzy warianty kolumnowe (parytet z Foxiz):
// - col-1 → jedna kolumna (default)
// - col-2 → dwie kolumny (grid, płynny podział)
// - half  → połowa szerokości bloku treści
import { useTranslation } from "react-i18next";
import type { Block } from "@/lib/blocks/types";
import type { TocColumns } from "@/lib/toc/settings";
import { extractHeadingsFromBlockList } from "@/lib/toc/settings";
import { useAnchorScope } from "@/lib/footnotes/anchorScope";
import "@/lib/i18n-public";

interface Props {
  /** Płaska lista bloków dokumentu. `readonly`, żeby wywołujący mógł podać
   *  STABILNĄ referencję (`allBlocks`) - derywacja kotwic jest po niej cache'owana. */
  blocks: readonly Block[];
  title?: string;
  /** Minimalny poziom nagłówka (1 = H1, 2 = H2, ...). */
  minLevel?: number;
  /** Maksymalny poziom nagłówka. */
  maxLevel?: number;
  ordered?: boolean;
  sticky?: boolean;
  columns?: TocColumns;
  /** Accepted for caller compatibility; UI copy now follows the i18n language. */
  lang?: "pl" | "en";
}

export function TocBlockView({
  blocks,
  title,
  minLevel = 2,
  maxLevel = 3,
  ordered = false,
  sticky = false,
  columns = "col-1",
}: Props) {
  const { t } = useTranslation();
  const anchorScope = useAnchorScope();
  const L = t("blocksUi.tocTitle");
  const items = extractHeadingsFromBlockList(blocks).filter(
    (h) => h.level >= minLevel && h.level <= maxLevel,
  );

  if (!items.length) return null;
  const Tag = ordered ? "ol" : "ul";

  const wrapperCls = [
    "not-prose my-6 rounded-lg border border-border bg-muted/30 p-4",
    sticky ? "lg:sticky lg:top-24" : "",
    columns === "half" ? "md:max-w-[50%]" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const listCls = [
    "cms-toc-item m-0 pl-5",
    ordered ? "list-decimal" : "list-disc",
    columns === "col-2" ? "sm:columns-2 sm:gap-8 [&>li]:break-inside-avoid space-y-1" : "space-y-1",
  ]
    .filter(Boolean)
    .join(" ");

  const indent = (level: number) => (level - minLevel) * 12;

  return (
    <nav aria-label={title || L} className={wrapperCls}>
      <p className="cms-toc-kicker uppercase tracking-wider text-muted-foreground mb-2 font-semibold">
        {title || L}
      </p>
      <Tag className={listCls}>
        {items.map((it, i) => (
          <li key={`${it.anchor}-${i}`} style={{ marginLeft: indent(it.level) }}>
            <a
              href={`#${anchorScope}${it.anchor}`}
              className="text-foreground hover:text-primary no-underline"
            >
              {it.text}
            </a>
          </li>
        ))}
      </Tag>
    </nav>
  );
}
