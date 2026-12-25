// Opublikowane wpisy i strony najemcy, które czytelnik naprawdę może otworzyć,
// z publicznymi adresami. Wspólne dla mapy linków i cotygodniowego przeglądu.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ContentItem } from "@/lib/seo/contentScores";
import { configuredHomepagePageId } from "@/lib/seo/homepagePage";
import { readPagedRows } from "@/lib/server/pagedRows.server";
import { readPublishedPagePaths } from "@/lib/server/publishedPagePaths.server";
import { readHomepageReading } from "@/lib/server/sitemapEntries.server";

type DbClient = SupabaseClient<Database>;

export interface ContentInventory {
  items: ContentItem[];
  homepage: { id: string; slug: string } | null;
}

interface InventoryRow {
  id: string;
  slug: string;
  title_pl: string;
  title_en: string;
  published_at: string | null;
  updated_at: string;
  seo_noindex: boolean | null;
}

const item = (kind: ContentItem["kind"], row: InventoryRow, path: string): ContentItem => ({
  kind,
  id: row.id,
  title: { pl: row.title_pl, en: row.title_en },
  slug: row.slug,
  path,
  publishedAt: row.published_at,
  updatedAt: row.updated_at,
  noindex: row.seo_noindex ?? false,
});

export async function readContentInventory(
  admin: DbClient,
  tenantId: string,
): Promise<ContentInventory> {
  const [{ paths, pages: candidates }, reading, posts, pages] = await Promise.all([
    readPublishedPagePaths(admin, tenantId),
    readHomepageReading(admin, tenantId),
    readPagedRows((from, to) =>
      admin
        .from("posts")
        .select(
          "id, slug, title_pl, title_en, published_at, updated_at, seo_noindex, parent_page_id",
          { count: "exact" },
        )
        .eq("tenant_id", tenantId)
        .eq("status", "published")
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    readPagedRows((from, to) =>
      admin
        .from("pages")
        .select("id, slug, title_pl, title_en, published_at, updated_at, seo_noindex", {
          count: "exact",
        })
        .eq("tenant_id", tenantId)
        .eq("status", "published")
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  const homepageId = configuredHomepagePageId(reading, candidates);
  const homepage = candidates.find((page) => page.id === homepageId);
  return {
    // Strona bez ścieżki leży pod nieopublikowanym rodzicem: jej adres (i adresy
    // wpisów pod nią) kończy się błędem 404.
    items: [
      ...posts.data.flatMap((row) => {
        if (!row.parent_page_id) return [item("post", row, row.slug)];
        const parent = paths.get(row.parent_page_id);
        return parent === undefined ? [] : [item("post", row, `${parent}/${row.slug}`)];
      }),
      ...pages.data.flatMap((row) => {
        const path = row.id === homepageId ? "" : paths.get(row.id);
        return path === undefined ? [] : [item("page", row, path)];
      }),
    ],
    homepage: homepage ? { id: homepage.id, slug: homepage.slug } : null,
  };
}
