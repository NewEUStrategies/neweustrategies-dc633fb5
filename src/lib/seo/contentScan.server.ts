// Czytanie opublikowanej treści przez serwer: linki wewnętrzne i ocena każdej
// wersji językowej, tym samym silnikiem co w edytorze. Kolejkę układa baza
// (`content_scan_due`), więc treść trafia tu po każdej zmianie tekstu, celów
// albo reguł silnika - bez otwierania czegokolwiek w panelu.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, TablesInsert } from "@/integrations/supabase/types";
import type { LocalizedBlocks } from "@/lib/blocks/types";
import { parseBuilderDoc } from "@/lib/builder/parse";
import { activeContent, type StoredContent } from "@/lib/content/contentEngine";
import { tenantPublicOrigin } from "@/lib/events/tenantPublicOrigin.server";
import {
  ENGINE_VERSION,
  extractOutline,
  outlineText,
  type AnalysisLang,
} from "@/lib/seo/contentAnalysis";
import {
  TARGETS_COLUMNS,
  targetsFromRow,
  type ContentTargets,
} from "@/lib/seo/contentAnalysis/targets";
import { contentKey, type ContentKey } from "@/lib/seo/contentScores";
import { SEO_FIELDS_SELECT } from "@/lib/seo/fields";
import { configuredHomepagePageId } from "@/lib/seo/homepagePage";
import { internalPath } from "@/lib/seo/linkMap";
import { scoreContent, type ScoringContext } from "@/lib/seo/scoreContent";
import { parseSeoSettings } from "@/lib/seo/settings";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { readPagedRows } from "@/lib/server/pagedRows.server";
import { readPublishedPagePaths } from "@/lib/server/publishedPagePaths.server";
import { readHomepageReading } from "@/lib/server/sitemapEntries.server";

type DbClient = SupabaseClient<Database>;

export interface ContentScanResult {
  scanned: number;
  /** Ile treści czekało przed tą porcją (razem z nią). */
  due: number;
  skipped?: "migration_pending";
}

const LANGS = ["pl", "en"] as const;
const ANCHOR_MAX = 200;
const PATH_MAX = 600;

const COLUMNS = `id, slug, editor, title_pl, title_en, excerpt_pl, excerpt_en, takeaways_pl, takeaways_en, published_at, updated_at, content_pl, content_en, builder_data, ${SEO_FIELDS_SELECT}`;

async function readPosts(admin: DbClient, tenantId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const { data, error } = await admin
    .from("posts")
    .select(`${COLUMNS}, blocks_data, author_id, parent_page_id`)
    .eq("tenant_id", tenantId)
    .in("id", ids);
  if (error) throw error;
  return data;
}

async function readPages(admin: DbClient, tenantId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const { data, error } = await admin
    .from("pages")
    .select(COLUMNS)
    .eq("tenant_id", tenantId)
    .in("id", ids);
  if (error) throw error;
  return data;
}

type PostRow = Awaited<ReturnType<typeof readPosts>>[number];
type PageRow = Awaited<ReturnType<typeof readPages>>[number];

interface TenantContext extends ScoringContext {
  origin: string;
  paths: ReadonlyMap<string, string>;
  homepageId: string | null;
}

async function readContext(admin: DbClient, tenantId: string): Promise<TenantContext> {
  const [origin, settings, reading, { paths, pages }, targets] = await Promise.all([
    tenantPublicOrigin(tenantId),
    admin
      .from("site_settings")
      .select("value")
      .eq("tenant_id", tenantId)
      .eq("key", "seo")
      .maybeSingle(),
    readHomepageReading(admin, tenantId),
    readPublishedPagePaths(admin, tenantId),
    readPagedRows((from, to) =>
      admin
        .from("content_seo_targets")
        .select(`entity_type, entity_id, ${TARGETS_COLUMNS}`, { count: "exact" })
        .eq("tenant_id", tenantId)
        .in("entity_type", ["post", "page"])
        .order("entity_type")
        .order("entity_id")
        .range(from, to),
    ),
  ]);
  if (settings.error) throw settings.error;
  return {
    origin,
    settings: parseSeoSettings(settings.data?.value),
    paths,
    homepageId: configuredHomepagePageId(reading, pages),
    targets: new Map<string, ContentTargets>(
      targets.data.map((row) => [`${row.entity_type}/${row.entity_id}`, targetsFromRow(row)]),
    ),
  };
}

interface Reading {
  scores: TablesInsert<"content_scores">[];
  links: TablesInsert<"content_links">[];
  scan: TablesInsert<"content_scans">;
}

const scanRow = (
  key: ContentKey,
  row: PostRow | PageRow,
  tenantId: string,
  scannedAt: string,
): Reading["scan"] => ({
  tenant_id: tenantId,
  entity_type: key.kind,
  entity_id: key.id,
  engine_version: ENGINE_VERSION,
  content_updated_at: row.updated_at,
  scanned_at: scannedAt,
});

const storedContent = (row: PostRow | PageRow): StoredContent => ({
  editor: row.editor,
  html: { pl: row.content_pl, en: row.content_en },
  blocks: ("blocks_data" in row ? row.blocks_data : null) as unknown as LocalizedBlocks | null,
  builder: row.builder_data === null ? null : parseBuilderDoc(row.builder_data),
});

/** Zapisany tekst jednej treści; pusty, gdy najemca jej nie ma. */
export async function readContentText(
  admin: DbClient,
  tenantId: string,
  { kind, id }: ContentKey,
  lang: AnalysisLang,
): Promise<string> {
  const [row] = await (kind === "post" ? readPosts : readPages)(admin, tenantId, [id]);
  return row ? outlineText(extractOutline(activeContent(storedContent(row), lang), lang)) : "";
}

/** Jedna treść: ocena i linki obu wersji językowych. */
function readContent(
  key: ContentKey,
  row: PostRow | PageRow,
  tenantId: string,
  context: TenantContext,
  scannedAt: string,
): Reading {
  const post = "parent_page_id" in row ? row : null;
  const homepage = key.kind === "page" && key.id === context.homepageId;
  const parent = post?.parent_page_id ? context.paths.get(post.parent_page_id) : undefined;
  const path = homepage
    ? "/"
    : `/${post ? [parent, row.slug].filter(Boolean).join("/") : (context.paths.get(row.id) ?? row.slug)}`;
  const title = { pl: row.title_pl, en: row.title_en };
  const content = storedContent(row);
  // Wersja angielska istnieje dopiero z własnym tytułem - bez niego strona
  // pokazuje polską.
  const langs: AnalysisLang[] = LANGS.filter((lang) => title[lang].trim() !== "");
  const hosts = [new URL(context.origin).hostname];
  const links = new Map<string, TablesInsert<"content_links">>();
  for (const lang of langs) {
    for (const link of extractOutline(activeContent(content, lang), lang).links) {
      const target = internalPath(link.href, hosts, path);
      if (target === null || target.length > PATH_MAX || links.has(`${lang}${target}`)) continue;
      links.set(`${lang}${target}`, {
        tenant_id: tenantId,
        source_type: key.kind,
        source_id: key.id,
        lang,
        target_path: target,
        anchor: link.text.slice(0, ANCHOR_MAX),
      });
    }
  }
  return {
    scores: langs.map((lang) => ({
      ...scoreContent(
        {
          ...key,
          slug: row.slug,
          homepage,
          noindex: row.seo_noindex ?? false,
          title,
          excerpt: { pl: row.excerpt_pl, en: row.excerpt_en },
          seoTitle: { pl: row.seo_title_pl, en: row.seo_title_en },
          seoDescription: { pl: row.seo_description_pl, en: row.seo_description_en },
          takeaways: { pl: row.takeaways_pl, en: row.takeaways_en },
          authorCount: post ? (post.author_id ? 1 : 0) : undefined,
          publishedAt: row.published_at,
          updatedAt: row.updated_at,
        },
        activeContent(content, lang),
        lang,
        context,
      ),
      tenant_id: tenantId,
    })),
    links: [...links.values()],
    scan: scanRow(key, row, tenantId, scannedAt),
  };
}

/** Zapis porcji. Stan czytania idzie ostatni: po awarii treść wraca do kolejki. */
async function save(admin: DbClient, tenantId: string, readings: readonly Reading[]) {
  const scores = readings.flatMap((r) => r.scores);
  if (scores.length > 0) {
    const { error } = await admin
      .from("content_scores")
      .upsert(scores, { onConflict: "entity_type,entity_id,lang,scored_on" });
    if (error) throw error;
  }
  for (const kind of ["post", "page"] as const) {
    const ids = readings.filter((r) => r.scan.entity_type === kind).map((r) => r.scan.entity_id);
    if (ids.length === 0) continue;
    const { error } = await admin
      .from("content_links")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("source_type", kind)
      .in("source_id", ids);
    if (error) throw error;
  }
  const links = readings.flatMap((r) => r.links);
  if (links.length > 0) {
    const { error } = await admin.from("content_links").insert(links);
    if (error) throw error;
  }
  const { error } = await admin.from("content_scans").upsert(
    readings.map((r) => r.scan),
    { onConflict: "entity_type,entity_id" },
  );
  if (error) throw error;
}

/**
 * Porcja kolejki. `tenantId` jest obowiązkowy dla każdego wołającego
 * z tożsamością użytkownika; `null` (wszyscy najemcy) ma jednego wołającego -
 * cron `jobsTick.server.ts`.
 */
export async function runContentScan(
  admin: DbClient,
  options: { tenantId: string | null; limit: number; deadlineAt: number },
): Promise<ContentScanResult> {
  // Przed odczytem celów: cel zmieniony w trakcie ma wrócić do kolejki.
  const scannedAt = new Date().toISOString();
  const { data: due, error } = await admin.rpc("content_scan_due", {
    p_engine_version: ENGINE_VERSION,
    p_limit: options.limit,
    ...(options.tenantId === null ? {} : { p_tenant_id: options.tenantId }),
  });
  if (isMigrationPending(error)) return { scanned: 0, due: 0, skipped: "migration_pending" };
  if (error) throw error;

  let scanned = 0;
  for (const tenantId of new Set(due.map((row) => row.tenant_id))) {
    const idsOf = (kind: ContentKey["kind"]) =>
      due
        .filter((row) => row.tenant_id === tenantId && row.entity_type === kind)
        .map((row) => row.entity_id);
    const [context, posts, pages] = await Promise.all([
      readContext(admin, tenantId),
      readPosts(admin, tenantId, idsOf("post")),
      readPages(admin, tenantId, idsOf("page")),
    ]);
    const rows: Array<[ContentKey, PostRow | PageRow]> = [
      ...posts.map((row): [ContentKey, PostRow] => [{ kind: "post", id: row.id }, row]),
      ...pages.map((row): [ContentKey, PageRow] => [{ kind: "page", id: row.id }, row]),
    ];
    const readings: Reading[] = [];
    for (const [key, row] of rows) {
      if (Date.now() >= options.deadlineAt) break;
      try {
        readings.push(readContent(key, row, tenantId, context, scannedAt));
      } catch (e) {
        // Uszkodzony dokument też wychodzi z kolejki - inaczej stałby na jej
        // początku i blokował pozostałe. Wróci po najbliższej zmianie treści.
        console.error("[content-scan] unreadable content", contentKey(key), e);
        readings.push({ scores: [], links: [], scan: scanRow(key, row, tenantId, scannedAt) });
      }
    }
    if (readings.length > 0) await save(admin, tenantId, readings);
    scanned += readings.length;
    if (Date.now() >= options.deadlineAt) break;
  }
  return { scanned, due: due[0]?.total ?? 0 };
}
