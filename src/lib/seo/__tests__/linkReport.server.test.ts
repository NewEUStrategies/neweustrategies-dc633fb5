// @vitest-environment node
// Dane mapy linków: co wchodzi do rozstrzygania i czyje to dane.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { buildRedirectIndex } from "@/lib/seo/redirects";
import { clearEdgeTtlCache } from "@/lib/ssrCache";
import {
  fail,
  ok,
  supabaseFromStub,
  type SupabaseFromStub,
  type SupabaseResult,
} from "@/test/supabaseChain";

vi.mock("@/lib/events/tenantPublicOrigin.server", () => ({
  tenantPublicOrigin: () => Promise.resolve("https://example.com"),
}));
vi.mock("@/lib/seo/redirects.server", () => ({
  getRedirectIndexForTenant: () =>
    Promise.resolve(
      buildRedirectIndex([
        { id: "r", source_path: "/stary", target_path: "/analizy/nato", status_code: 301 },
      ]),
    ),
}));
vi.mock("@/lib/server/publishedPagePaths.server", () => ({
  readPublishedPagePaths: () =>
    Promise.resolve({
      paths: new Map([
        ["blog", "analizy"],
        ["home", "main"],
      ]),
      pages: [
        { id: "home", slug: "main", parent_id: null },
        { id: "blog", slug: "analizy", parent_id: null },
      ],
    }),
}));
vi.mock("@/lib/server/sitemapEntries.server", () => ({
  readHomepageReading: () =>
    Promise.resolve({ homepage_mode: "static_page", homepage_page_id: "home" }),
}));

const { readLinkReport, readContentLinks } = await import("../linkReport.server");

const content = (id: string, slug: string, over: Record<string, unknown> = {}) => ({
  id,
  slug,
  title_pl: slug,
  title_en: "",
  published_at: "2026-01-10T00:00:00Z",
  updated_at: "2026-02-01T00:00:00Z",
  seo_noindex: null,
  ...over,
});
const link = (source_type: string, source_id: string, target_path: string) => ({
  source_type,
  source_id,
  lang: "pl",
  target_path,
  anchor: "tekst",
});

let db: SupabaseFromStub;
let due: SupabaseResult;
const admin = () =>
  ({ from: db.from, rpc: () => Promise.resolve(due) }) as unknown as SupabaseClient<Database>;
const set = (table: string, rows: unknown[]) =>
  db.setResponse(table, { ...ok(rows), count: rows.length });

beforeEach(() => {
  clearEdgeTtlCache();
  db = supabaseFromStub();
  due = ok([{ tenant_id: "t-1", entity_type: "post", entity_id: "x", total: 4 }]);
  set("posts", [
    content("nato", "nato", { parent_page_id: "blog" }),
    content("ukryty", "ukryty", { parent_page_id: "szkic" }),
  ]);
  set("pages", [content("home", "main"), content("blog", "analizy")]);
  set("content_links", [
    link("page", "home", "/stary"),
    link("page", "blog", "/analizy/nato"),
    link("page", "blog", "/nie-ma"),
    // Tekst zdjęty ze strony: jego linków nikt nie zobaczy.
    link("post", "zdjety", "/analizy/nato"),
  ]);
  set("menu_items", [
    { id: "1", href: "/analizy", item_type: "custom", ref_id: null },
    { id: "2", href: "", item_type: "page", ref_id: "home" },
    { id: "3", href: "https://bbc.com", item_type: "custom", ref_id: null },
  ]);
  set("content_seo_targets", [
    { entity_type: "post", entity_id: "nato", pillar: true, keyphrase_pl: "budżet NATO" },
    { entity_type: "page", entity_id: "blog", pillar: false, keyphrase_pl: "analizy polityczne" },
  ]);
});

describe("readLinkReport", () => {
  it("składa treści, które da się otworzyć, z linkami, menu i oznaczeniem filarowej", async () => {
    const report = await readLinkReport(admin(), "t-1");
    expect(
      report?.items.map(({ id, path, inbound, inMenu, pillar }) => [
        id,
        path,
        inbound,
        inMenu,
        pillar,
      ]),
    ).toEqual([
      ["nato", "analizy/nato", 2, false, true],
      ["home", "", 0, true, false],
      ["blog", "analizy", 0, true, false],
    ]);
    expect(report?.issues.map(({ path, status }) => [path, status])).toEqual([
      ["/nie-ma", "broken"],
      ["/stary", "redirect"],
    ]);
    expect(report?.waiting).toBe(4);
  });

  it("każdy odczyt jest zawężony do najemcy", async () => {
    await readLinkReport(admin(), "t-1");
    expect(db.chains).toHaveLength(5);
    for (const chain of db.chains) {
      expect(chain.calls).toContainEqual({
        method: "eq",
        args: [chain.table === "menu_items" ? "menus.tenant_id" : "tenant_id", "t-1"],
      });
    }
  });

  it("mapa jednego najemcy nie wychodzi z pamięci podręcznej drugiemu", async () => {
    await readLinkReport(admin(), "t-1");
    await readLinkReport(admin(), "t-1");
    expect(db.chainsFor("posts")).toHaveLength(1);
    await readLinkReport(admin(), "t-2");
    expect(db.chainsFor("posts")).toHaveLength(2);
  });

  it("baza bez migracji to `null`, a inny błąd jest błędem", async () => {
    due = fail("no function", "PGRST202");
    expect(await readLinkReport(admin(), "t-1")).toBeNull();
    clearEdgeTtlCache();
    due = fail("timeout", "57014");
    await expect(readLinkReport(admin(), "t-1")).rejects.toThrow("timeout");
  });
});

describe("readContentLinks", () => {
  it("linki przychodzące z bazy, a wychodzące z tekstu w edytorze", async () => {
    const links = await readContentLinks(admin(), "t-1", {
      key: "post/nato",
      path: "/analizy/nato",
      lang: "pl",
      texts: [],
      hrefs: ["/stary", "/analizy", "literowka", "https://bbc.com", "/events/szczyt"],
    });
    expect(links?.inbound.map((item) => item.id)).toEqual(["home", "blog"]);
    expect(links?.inMenu).toBe(false);
    expect(links?.issues).toEqual([
      { href: "/stary", status: "redirect", moved: "/analizy/nato" },
      { href: "literowka", status: "broken", moved: null },
    ]);
  });

  it("treści nazwane w tekście, do których jeszcze nie prowadzi", async () => {
    const read = async (over: { hrefs?: string[]; texts?: string[]; key?: string }) =>
      (
        await readContentLinks(admin(), "t-1", {
          key: "post/nowy",
          path: "/nowy",
          lang: "pl",
          hrefs: [],
          texts: ["Nasze analizy polityczne mówią, że budżetu NATO nie da się obronić."],
          ...over,
        })
      )?.opportunities.map(({ path, anchor }) => [path, anchor]);

    // Filarowa pierwsza, chociaż w zdaniu stoi druga; słowa w odmianie z tekstu.
    expect(await read({})).toEqual([
      ["/analizy/nato", "budżetu NATO"],
      ["/analizy", "analizy polityczne"],
    ]);
    // Link przez przekierowanie też już prowadzi do tej treści.
    expect(await read({ hrefs: ["/stary"] })).toEqual([["/analizy", "analizy polityczne"]]);
    expect(await read({ key: "post/nato" })).toEqual([["/analizy", "analizy polityczne"]]);
    expect(await read({ texts: ["Nic o tym."] })).toEqual([]);
  });
});
