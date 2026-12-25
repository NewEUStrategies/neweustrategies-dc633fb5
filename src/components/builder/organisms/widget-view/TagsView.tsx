// Widget „Tagi": linki do archiwów tagów.
import { useQuery } from "@tanstack/react-query";
import { tagsQueryOptions } from "@/lib/builder/taxonomyQuery";
import type { WidgetContent } from "@/lib/builder/types";
import type { Lang } from "./frame";
import { TaxonomyChips } from "./TaxonomyChips";

export function TagsView({ c, lang }: { c: WidgetContent; lang: Lang }) {
  const { data, isError } = useQuery(tagsQueryOptions());
  return <TaxonomyChips c={c} lang={lang} base="tag" items={data} failed={isError} />;
}
