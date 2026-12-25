// Pola SEO wydarzenia, kategorii, programu i profilu autora na stronie publicznej
// (tabela `entity_seo`, migracja 20261226130000). Bez wiersza strona pokazuje
// to, co wyprowadza z treści encji.
import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { resolveRobotsMeta, resolveSeoText } from "@/lib/seo/fields";
import type { ContentHeadInput, Lang } from "@/lib/seo/meta";
import { loadResilient } from "@/lib/ssr/resilientLoad";

export const SEO_ENTITY_TYPES = ["event", "category", "program", "author"] as const;
export type SeoEntityType = (typeof SEO_ENTITY_TYPES)[number];
export type EntitySeo = Database["public"]["Functions"]["public_entity_seo"]["Returns"][number];

/** Postgres i PostgREST: funkcji jeszcze nie ma, bo kod wyprzedza migrację. */
const NOT_DEPLOYED: ReadonlySet<string> = new Set(["42883", "PGRST202"]);

/**
 * Odczyt po adresie, do odpalenia RÓWNOLEGLE z głównym odczytem loadera pod tym
 * samym terminem. Nigdy nie rzuca; `degraded` znaczy „nie wiemy" - strona idzie
 * bez nadpisań, ale jej dokument nie może zostać na długo w cache'u brzegu.
 */
export const loadEntitySeo = (
  queryClient: QueryClient,
  type: SeoEntityType,
  slug: string,
  deadlineAt: number,
) =>
  loadResilient(
    queryClient,
    {
      queryKey: ["entity-seo", type, slug],
      staleTime: 60_000,
      queryFn: async (): Promise<EntitySeo | null> => {
        const { data, error } = await supabase.rpc("public_entity_seo", {
          _entity_type: type,
          _slug: slug,
        });
        if (error && !NOT_DEPLOYED.has(error.code)) throw error;
        return data?.[0] ?? null;
      },
    },
    null,
    { deadlineAt, label: `entity-seo:${type}:${slug}` },
  );

/**
 * Nadpisania dla `buildContentHead` - tylko te, które redakcja ustawiła. Język
 * bez własnego tekstu zostaje przy wyprowadzonym, a zakaz indeksowania może
 * wyłącznie zaostrzyć regułę trasy.
 */
export function entitySeoHead(
  seo: EntitySeo | null | undefined,
  lang: Lang,
): Partial<Pick<ContentHeadInput, "title" | "documentTitle" | "description" | "robots">> {
  if (!seo) return {};
  const { title, description } = resolveSeoText(seo, lang, "", "");
  return {
    ...(title && { title, documentTitle: title }),
    ...(description && { description }),
    ...(seo.seo_noindex && { robots: resolveRobotsMeta(seo) }),
  };
}
