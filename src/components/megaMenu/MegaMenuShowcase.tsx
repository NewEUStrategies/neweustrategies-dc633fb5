// Mega menu - siatka układu „showcase" (karty i zwarte wiersze zamiast list).
import { memo } from "react";
import {
  MegaMenuColumnView,
  type MegaMenuColumn,
  type MegaMenuLang,
} from "@/components/megaMenu/MegaMenuColumn";

interface Props {
  columns: MegaMenuColumn[];
  lang: MegaMenuLang;
}

export const MegaMenuShowcase = memo(function MegaMenuShowcase({ columns, lang }: Props) {
  return (
    <div
      className="grid gap-6"
      style={{
        gridTemplateColumns: `repeat(${Math.min(Math.max(columns.length, 1), 4)}, minmax(0, 1fr))`,
      }}
    >
      {columns.map((col, i) => (
        <MegaMenuColumnView key={i} col={col} lang={lang} look="showcase" />
      ))}
    </div>
  );
});
MegaMenuShowcase.displayName = "MegaMenuShowcase";
