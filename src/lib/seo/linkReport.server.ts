// Dane mapy linków najemcy: opublikowane treści, ich linki, przekierowania
// i menu. Rozstrzyganie, czy link działa, robi czysty `lib/seo/linkMap.ts`.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { tenantPublicOrigin } from "@/lib/events/tenantPublicOrigin.server";
import { ENGINE_VERSION } from "@/lib/seo/contentAnalysis/norms";
import type { AnalysisLang } from "@/lib/seo/contentAnalysis/types";
import { contentKey, type ContentItem } from "@/lib/seo/contentScores";
import { anchorFinder, anchorPhrases } from "@/lib/seo/linkAnchor";
import {
  buildLinkMap,
  internalPath,
  resolveLink,
  type LinkIssue,
  type LinkMap,
  type LinkSite,
} from "@/lib/seo/linkMap";
import { getRedirectIndexForTenant } from "@/lib/seo/redirects.server";
import { edgeTtlCache } from "@/lib/ssrCache";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { readContentInventory } from "./contentInventory.server";
import { readPagedRows } from "@/lib/server/pagedRows.server";

type DbClient = SupabaseClient<Database>;

/** Tyle żyje policzona mapa: kilka osób w edytorach nie liczy jej za każdym razem. */
const TTL_MS = 60_000;

export interface LinkedItem extends ContentItem {
  /** Ile innych treści prowadzi tu linkiem w tekście. */
  inbound: number;
  inMenu: boolean;
  pillar: boolean;
}

export interface LinkReport {
  items: LinkedItem[];
  issues: LinkIssue[];
  /** Ile treści czeka jeszcze na przeczytanie - do tego czasu liczby są niepełne. */
  waiting: number;
}

interface SiteLinks {
  site: LinkSite;
  items: ContentItem[];
  map: LinkMap;
  inMenu: ReadonlySet<string>;
  pillars: ReadonlySet<string>;
  keyphrases: ReadonlyMap<string, Record<AnalysisLang, string | null>>;
  waiting: number;
}

async function readSiteLinks(admin: DbClient, tenantId: string): Promise<SiteLinks | null> {
  const due = await admin.rpc("content_scan_due", {
    p_engine_version: ENGINE_VERSION,
    p_tenant_id: tenantId,
    p_limit: 1,
  });
  if (isMigrationPending(due.error)) return null;
  if (due.error) throw due.error;

  const [origin, { items, homepage }, redirects, links, menu, targets] = await Promise.all([
    tenantPublicOrigin(tenantId),
    readContentInventory(admin, tenantId),
    getRedirectIndexForTenant(tenantId),
    readPagedRows((from, to) =>
      admin
        .from("content_links")
        .select("source_type, source_id, lang, target_path, anchor", { count: "exact" })
        .eq("tenant_id", tenantId)
        .order("source_type")
        .order("source_id")
        .order("lang")
        .order("target_path")
        .range(from, to),
    ),
    readPagedRows((from, to) =>
      admin
        .from("menu_items")
        .select("id, href, item_type, ref_id, menus!inner(tenant_id)", { count: "exact" })
        .eq("menus.tenant_id", tenantId)
        .order("id")
        .range(from, to),
    ),
    readPagedRows((from, to) =>
      admin
        .from("content_seo_targets")
        .select("entity_type, entity_id, pillar, keyphrase_pl, keyphrase_en", { count: "exact" })
        .eq("tenant_id", tenantId)
        .order("entity_type")
        .order("entity_id")
        .range(from, to),
    ),
  ]);

  const site: LinkSite = {
    byPath: new Map(items.map((item) => [`/${item.path}`, contentKey(item)])),
    movedBySlug: new Map([
      ...items
        .filter((item) => item.kind === "post")
        .map((item): [string, string] => [item.slug, `/${item.path}`]),
      ...(homepage ? [[homepage.slug, "/"] as [string, string]] : []),
    ]),
    redirects,
    hosts: [new URL(origin).hostname],
  };
  // Linki treści zdjętych ze strony zostają w bazie do ponownej publikacji.
  const published = new Set(items.map(contentKey));
  return {
    site,
    items,
    map: buildLinkMap(
      links.data.flatMap((row) => {
        const source = `${row.source_type}/${row.source_id}`;
        if (!published.has(source)) return [];
        const lang = row.lang === "en" ? "en" : "pl";
        return [{ source, lang, path: row.target_path, anchor: row.anchor }];
      }),
      site,
    ),
    inMenu: new Set(
      menu.data.flatMap((row) => {
        if (row.ref_id && (row.item_type === "page" || row.item_type === "post")) {
          return [`${row.item_type}/${row.ref_id}`];
        }
        const path = internalPath(row.href, site.hosts);
        return (path !== null && resolveLink(path, site).key) || [];
      }),
    ),
    pillars: new Set(
      targets.data.filter((row) => row.pillar).map((row) => `${row.entity_type}/${row.entity_id}`),
    ),
    keyphrases: new Map(
      targets.data.map((row) => [
        `${row.entity_type}/${row.entity_id}`,
        { pl: row.keyphrase_pl, en: row.keyphrase_en },
      ]),
    ),
    waiting: due.data[0]?.total ?? 0,
  };
}

const siteLinks = (admin: DbClient, tenantId: string): Promise<SiteLinks | null> =>
  // Bez oddawania starej wersji: po poprawce linku redakcja ma zobaczyć jej skutek.
  edgeTtlCache(`seo:links:${tenantId}`, TTL_MS, () => readSiteLinks(admin, tenantId), {
    serveStale: false,
  });

/** `null` = baza nie ma jeszcze tabel mapy linków. */
export async function readLinkReport(
  admin: DbClient,
  tenantId: string,
): Promise<LinkReport | null> {
  const data = await siteLinks(admin, tenantId);
  if (!data) return null;
  return {
    items: data.items.map((item) => {
      const key = contentKey(item);
      return {
        ...item,
        inbound: data.map.inbound.get(key)?.size ?? 0,
        inMenu: data.inMenu.has(key),
        pillar: data.pillars.has(key),
      };
    }),
    issues: data.map.issues,
    waiting: data.waiting,
  };
}

/** Treść, którą edytowany tekst już nazywa, ale do niej nie prowadzi. */
export interface LinkOpportunity {
  key: string;
  title: ContentItem["title"];
  path: string;
  /** Słowa w tekście, na których można postawić link. */
  anchor: string;
  pillar: boolean;
  inbound: number;
}

export interface ContentLinks {
  /** Treści, które prowadzą do tej, z tytułami. */
  inbound: ContentItem[];
  inMenu: boolean;
  /** Linki edytowanego tekstu, które wymagają poprawki. */
  issues: Array<{ href: string; status: "broken" | "redirect"; moved: string | null }>;
  opportunities: LinkOpportunity[];
}

export interface EditedText {
  key: string;
  /** Bieżąca ścieżka treści - punkt odniesienia dla linków względnych. */
  path: string;
  lang: AnalysisLang;
  hrefs: readonly string[];
  /** Akapity, na których wolno postawić link. */
  texts: readonly string[];
}

function findOpportunities(
  data: SiteLinks,
  { key: own, lang, texts }: EditedText,
  linked: ReadonlySet<string | null>,
): LinkOpportunity[] {
  const find = anchorFinder(texts, lang);
  const found = data.items.flatMap((item): LinkOpportunity[] => {
    const key = contentKey(item);
    if (key === own || item.path === "" || item.noindex || linked.has(key)) return [];
    const keyphrase = data.keyphrases.get(key)?.[lang] ?? null;
    for (const phrase of anchorPhrases({ keyphrase, title: item.title[lang] }, lang)) {
      const anchor = find(phrase);
      if (anchor) {
        const inbound = data.map.inbound.get(key)?.size ?? 0;
        const { title, path } = item;
        return [{ key, title, path: `/${path}`, anchor, pillar: data.pillars.has(key), inbound }];
      }
    }
    return [];
  });
  // Najpierw treści filarowe, potem te, do których prowadzi najmniej linków.
  return found.sort((a, b) => Number(b.pillar) - Number(a.pillar) || a.inbound - b.inbound);
}

/** Linki jednej treści: przychodzące z bazy, wychodzące i możliwe - prosto z edytora. */
export async function readContentLinks(
  admin: DbClient,
  tenantId: string,
  text: EditedText,
): Promise<ContentLinks | null> {
  const data = await siteLinks(admin, tenantId);
  if (!data) return null;
  const sources = data.map.inbound.get(text.key) ?? new Set<string>();
  const outgoing = text.hrefs.flatMap((href) => {
    const path = internalPath(href, data.site.hosts, text.path);
    return path === null ? [] : [{ href, ...resolveLink(path, data.site) }];
  });
  return {
    inbound: data.items.filter((item) => sources.has(contentKey(item))),
    inMenu: data.inMenu.has(text.key),
    issues: outgoing.flatMap(({ href, status, moved }) =>
      status === "broken" || status === "redirect" ? [{ href, status, moved }] : [],
    ),
    opportunities: findOpportunities(data, text, new Set(outgoing.map((link) => link.key))),
  };
}
