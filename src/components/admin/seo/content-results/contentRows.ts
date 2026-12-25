// Opublikowane wpisy i strony z tym, czego potrzebuje ocena poza samą treścią.
// Treść (`content_*`, `builder_data`, `blocks_data`) dociąga dopiero ocenianie,
// partiami - patrz `useScoreBatch.ts`.
import { supabase } from "@/integrations/supabase/client";
import { SEO_FIELDS_SELECT } from "@/lib/seo/fields";
import { SEO_CONTENT_LIMITS } from "@/lib/seo/seoContentQuery";
import type { ContentItem } from "@/lib/seo/contentScores";

/** Pola wiersza poza `ContentItem`, z których korzysta analiza. */
export interface ScoringFields {
  editor: string | null;
  excerpt: { pl: string | null; en: string | null };
  seoTitle: { pl: string | null; en: string | null };
  seoDescription: { pl: string | null; en: string | null };
  takeaways: { pl: readonly string[] | null; en: readonly string[] | null };
  /** Tylko wpisy: strona nie ma autora w układzie. */
  authorCount?: number;
}

export interface ContentRow extends ContentItem {
  fields: ScoringFields;
}

export interface ContentRows {
  rows: ContentRow[];
  /** Liczba w bazie; `null` = baza jej nie podała. */
  total: number | null;
}

const SHARED = `id, slug, editor, title_pl, title_en, excerpt_pl, excerpt_en, takeaways_pl, takeaways_en, published_at, updated_at, ${SEO_FIELDS_SELECT}`;

async function fetchPosts(tenantId: string) {
  const { data, error, count } = await supabase
    .from("posts")
    .select(`${SHARED}, author_id, parent_page_id`, { count: "exact" })
    .eq("tenant_id", tenantId)
    .eq("status", "published")
    .is("deleted_at", null)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(SEO_CONTENT_LIMITS.posts);
  if (error) throw error;
  return { data, count };
}

async function fetchPages(tenantId: string) {
  const { data, error, count } = await supabase
    .from("pages")
    .select(SHARED, { count: "exact" })
    .eq("tenant_id", tenantId)
    .eq("status", "published")
    .is("deleted_at", null)
    .order("menu_order")
    .limit(SEO_CONTENT_LIMITS.pages);
  if (error) throw error;
  return { data, count };
}

async function fetchPaths(pageIds: readonly string[]): Promise<Map<string, string>> {
  if (pageIds.length === 0) return new Map();
  const { data, error } = await supabase.rpc("page_full_paths", {
    _page_ids: [...new Set(pageIds)],
  });
  if (error) throw error;
  return new Map(data.map((row) => [row.page_id, row.full_path]));
}

type SharedRow = Awaited<ReturnType<typeof fetchPages>>["data"][number];

const shared = (row: SharedRow) => ({
  id: row.id,
  title: { pl: row.title_pl, en: row.title_en },
  slug: row.slug,
  publishedAt: row.published_at,
  updatedAt: row.updated_at,
  noindex: row.seo_noindex ?? false,
});

const fields = (row: SharedRow): ScoringFields => ({
  editor: row.editor,
  excerpt: { pl: row.excerpt_pl, en: row.excerpt_en },
  seoTitle: { pl: row.seo_title_pl, en: row.seo_title_en },
  seoDescription: { pl: row.seo_description_pl, en: row.seo_description_en },
  takeaways: { pl: row.takeaways_pl, en: row.takeaways_en },
});

export async function fetchContentRows(
  tenantId: string,
  homepageId: string | null,
): Promise<ContentRows> {
  const [posts, pages] = await Promise.all([fetchPosts(tenantId), fetchPages(tenantId)]);
  const paths = await fetchPaths([
    ...pages.data.map((row) => row.id),
    ...posts.data.flatMap((row) => row.parent_page_id ?? []),
  ]);
  return {
    rows: [
      ...posts.data.map((row): ContentRow => ({
        kind: "post",
        ...shared(row),
        path: [row.parent_page_id && paths.get(row.parent_page_id), row.slug]
          .filter(Boolean)
          .join("/"),
        fields: { ...fields(row), authorCount: row.author_id ? 1 : 0 },
      })),
      ...pages.data.map((row): ContentRow => ({
        kind: "page",
        ...shared(row),
        path: row.id === homepageId ? "" : (paths.get(row.id) ?? row.slug),
        fields: fields(row),
      })),
    ],
    total: posts.count === null || pages.count === null ? null : posts.count + pages.count,
  };
}
