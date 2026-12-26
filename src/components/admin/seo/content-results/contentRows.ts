// Opublikowane wpisy i strony z publicznymi adresami, czytane sesją redaktora.
import { supabase } from "@/integrations/supabase/client";
import type { ContentItem } from "@/lib/seo/contentScores";

/** PostgREST oddaje najwyżej tyle wierszy naraz, więc czytamy stronami do końca. */
const PAGE = 1000;

const COLUMNS = "id, slug, title_pl, title_en, published_at, updated_at, seo_noindex";

async function fetchPosts(tenantId: string, from: number) {
  const { data, error } = await supabase
    .from("posts")
    .select(`${COLUMNS}, parent_page_id`)
    .eq("tenant_id", tenantId)
    .eq("status", "published")
    .is("deleted_at", null)
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("id")
    .range(from, from + PAGE - 1);
  if (error) throw error;
  return data;
}

async function fetchPages(tenantId: string, from: number) {
  const { data, error } = await supabase
    .from("pages")
    .select(COLUMNS)
    .eq("tenant_id", tenantId)
    .eq("status", "published")
    .is("deleted_at", null)
    .order("menu_order")
    .order("id")
    .range(from, from + PAGE - 1);
  if (error) throw error;
  return data;
}

async function everyRow<T>(fetch: (from: number) => Promise<T[]>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const page = await fetch(rows.length);
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

async function fetchPaths(pageIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(pageIds)];
  const paths = new Map<string, string>();
  for (let from = 0; from < ids.length; from += PAGE) {
    const { data, error } = await supabase.rpc("page_full_paths", {
      _page_ids: ids.slice(from, from + PAGE),
    });
    if (error) throw error;
    for (const row of data) paths.set(row.page_id, row.full_path);
  }
  return paths;
}

type SharedRow = Awaited<ReturnType<typeof fetchPages>>[number];

const shared = (row: SharedRow) => ({
  id: row.id,
  title: { pl: row.title_pl, en: row.title_en },
  slug: row.slug,
  publishedAt: row.published_at,
  updatedAt: row.updated_at,
  noindex: row.seo_noindex ?? false,
});

export async function fetchContentRows(
  tenantId: string,
  homepageId: string | null,
): Promise<ContentItem[]> {
  const [posts, pages] = await Promise.all([
    everyRow((from) => fetchPosts(tenantId, from)),
    everyRow((from) => fetchPages(tenantId, from)),
  ]);
  const paths = await fetchPaths([
    ...pages.map((row) => row.id),
    ...posts.flatMap((row) => row.parent_page_id ?? []),
  ]);
  return [
    ...posts.map((row): ContentItem => ({
      kind: "post",
      ...shared(row),
      path: [row.parent_page_id && paths.get(row.parent_page_id), row.slug]
        .filter(Boolean)
        .join("/"),
    })),
    ...pages.map((row): ContentItem => ({
      kind: "page",
      ...shared(row),
      path: row.id === homepageId ? "" : (paths.get(row.id) ?? row.slug),
    })),
  ];
}
