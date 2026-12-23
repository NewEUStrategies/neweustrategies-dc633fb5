// Liczba odsłon bieżącego wpisu dla obu edytorów (bloki i widgety).
import { useQuery } from "@tanstack/react-query";
import { postViewCountQueryOptions } from "@/lib/builder/postViewCountQuery";
import { useCurrentPostCtx } from "@/lib/content-model/postContext";

/**
 * Licznik z kontekstu wpisu, a bez niego z bazy - tylko gdy ktoś go pokazuje.
 * `null` = jeszcze nieznany albo niedostępny: wtedy nie piszemy „0 wyświetleń".
 */
export function usePostViewCount(wanted: boolean): number | null {
  const ctx = useCurrentPostCtx();
  const known = typeof ctx?.viewCount === "number" ? ctx.viewCount : null;
  const { data } = useQuery({
    ...postViewCountQueryOptions(ctx?.id ?? ""),
    enabled: wanted && known === null && Boolean(ctx?.id),
  });
  return known ?? data ?? null;
}
