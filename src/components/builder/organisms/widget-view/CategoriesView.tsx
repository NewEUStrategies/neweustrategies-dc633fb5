// Widget „Kategorie": linki do archiwów kategorii.
import { useQuery } from "@tanstack/react-query";
import { categoriesQueryOptions } from "@/lib/builder/taxonomyQuery";
import type { WidgetContent } from "@/lib/builder/types";
import type { Lang } from "./frame";
import { TaxonomyChips } from "./TaxonomyChips";

export function CategoriesView({ c, lang }: { c: WidgetContent; lang: Lang }) {
  const { data, isError } = useQuery(categoriesQueryOptions());
  const items = data?.map(({ id, slug, name_pl, name_en }) => ({
    id,
    slug,
    name: (lang === "pl" ? name_pl || name_en : name_en || name_pl) || slug,
  }));
  return <TaxonomyChips c={c} lang={lang} base="category" items={items} failed={isError} />;
}
