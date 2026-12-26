// Czytanie treści przez serwer: co trafia do bazy i w jakim zakresie.
// Silnik jest PRAWDZIWY - atrapą jest tylko baza.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ENGINE_VERSION } from "@/lib/seo/contentAnalysis";
import {
  fail,
  ok,
  supabaseFromStub,
  type RecordedChain,
  type SupabaseFromStub,
  type SupabaseResult,
} from "@/test/supabaseChain";

vi.mock("@/lib/events/tenantPublicOrigin.server", () => ({
  tenantPublicOrigin: () => Promise.resolve("https://example.com"),
}));
vi.mock("@/lib/server/publishedPagePaths.server", () => ({
  readPublishedPagePaths: () =>
    Promise.resolve({
      paths: new Map([["blog", "analizy"]]),
      noindex: new Set(),
      updatedAt: new Map(),
      pages: [{ id: "home", slug: "main", parent_id: null }],
    }),
}));

const { runContentScan } = await import("../contentScan.server");

const text = `<p>${"Rada przyjęła plan. ".repeat(80)}</p>`;
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  slug: id,
  editor: "richtext",
  title_pl: "Plan Rady",
  title_en: "",
  excerpt_pl: null,
  excerpt_en: null,
  takeaways_pl: null,
  takeaways_en: null,
  published_at: "2026-01-10T00:00:00Z",
  updated_at: "2026-02-01T00:00:00Z",
  content_pl: text,
  content_en: null,
  builder_data: null,
  seo_noindex: false,
  seo_title_pl: null,
  seo_title_en: null,
  seo_description_pl: null,
  seo_description_en: null,
  ...over,
});

let db: SupabaseFromStub;
let due: SupabaseResult;
let rpcArgs: unknown;
const admin = () =>
  ({
    from: db.from,
    rpc: (_name: string, args: unknown) => {
      rpcArgs = args;
      return Promise.resolve(due);
    },
  }) as unknown as SupabaseClient<Database>;
const run = (deadlineAt = Date.now() + 60_000, tenantId: string | null = "t-1") =>
  runContentScan(admin(), { tenantId, limit: 15, deadlineAt });
const written = (table: string, method: "upsert" | "insert") =>
  db
    .chainsFor(table)
    .filter((c) => c.has(method))
    .flatMap((c) => c.argsOf(method)?.[0] as Array<Record<string, unknown>>);
const entry = (entity_type: string, entity_id: string, tenant_id = "t-1") => ({
  tenant_id,
  entity_type,
  entity_id,
  total: 2,
});

beforeEach(() => {
  db = supabaseFromStub();
  due = ok([entry("post", "nato")]);
  db.setResponse(
    "posts",
    ok([row("nato", { author_id: "a", parent_page_id: "blog", blocks_data: null })]),
  );
  db.setResponse("pages", ok([]));
  db.setResponse("site_settings", ok(null));
  db.setResponse("content_seo_targets", { ...ok([]), count: 0 });
  for (const table of ["content_scores", "content_links", "content_scans"]) {
    db.setResponse(table, ok(null));
  }
});

describe("runContentScan", () => {
  it("ocenia treść, zapisuje jej linki i stan czytania - z najemcą z kolejki", async () => {
    db.setResponse(
      "posts",
      ok([
        row("nato", {
          author_id: "a",
          parent_page_id: "blog",
          blocks_data: null,
          content_pl: `${text}<p><a href="/analizy/plan">plan</a> <a href="https://example.com/en/analizy/plan#a">znowu</a> <a href="https://bbc.com">BBC</a> <a href="szczyt">szczyt</a></p>`,
        }),
      ]),
    );
    expect(await run()).toEqual({ scanned: 1, due: 2 });
    expect(rpcArgs).toEqual({ p_engine_version: ENGINE_VERSION, p_limit: 15, p_tenant_id: "t-1" });

    const [score, ...rest] = written("content_scores", "upsert");
    expect(rest).toEqual([]);
    expect(score).toMatchObject({ tenant_id: "t-1", entity_id: "nato", lang: "pl" });
    expect(score.score).toBeGreaterThan(0);
    const link = { tenant_id: "t-1", source_type: "post", source_id: "nato", lang: "pl" };
    expect(written("content_links", "insert")).toEqual([
      { ...link, target_path: "/analizy/plan", anchor: "plan" },
      // Adres względny liczy się od ścieżki wpisu `/analizy/nato`.
      { ...link, target_path: "/analizy/szczyt", anchor: "szczyt" },
    ]);
    expect(written("content_scans", "upsert")).toEqual([
      expect.objectContaining({
        tenant_id: "t-1",
        entity_id: "nato",
        engine_version: ENGINE_VERSION,
        content_updated_at: "2026-02-01T00:00:00Z",
      }),
    ]);
  });

  it("wersja angielska istnieje dopiero z własnym tytułem", async () => {
    due = ok([entry("page", "home")]);
    db.setResponse(
      "pages",
      ok([row("home", { title_en: "Home", content_en: "<p>Welcome to the site.</p>" })]),
    );
    await run();
    expect(written("content_scores", "upsert").map((s) => s.lang)).toEqual(["pl", "en"]);
  });

  it("stare linki znikają przed zapisem nowych, a stan czytania idzie ostatni", async () => {
    await run();
    const writes = db.chains
      .filter((c) => c.has("delete") || c.has("insert") || c.has("upsert"))
      .map((c) => c.table);
    expect(writes).toEqual(["content_scores", "content_links", "content_scans"]);
    const removed = db.chainsFor("content_links").find((c) => c.has("delete")) as RecordedChain;
    expect(removed.calls.map(({ method, args }) => [method, ...args])).toEqual([
      ["delete"],
      ["eq", "tenant_id", "t-1"],
      ["eq", "source_type", "post"],
      ["in", "source_id", ["nato"]],
    ]);
  });

  it("awaria zapisu ocen: treść zostaje w kolejce", async () => {
    db.setResponse("content_scores", fail("timeout"));
    await expect(run()).rejects.toThrow("timeout");
    expect(db.chainsFor("content_scans")).toEqual([]);
  });

  it("uszkodzony dokument wychodzi z kolejki i nie zatrzymuje pozostałych", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    due = ok([entry("post", "zly"), entry("post", "nato")]);
    const post = { author_id: null, parent_page_id: null, blocks_data: null };
    const broken = Object.defineProperty(row("zly", post), "content_pl", {
      get: () => {
        throw new Error("uszkodzony");
      },
    });
    db.setResponse("posts", ok([broken, row("nato", post)]));
    expect(await run()).toMatchObject({ scanned: 2 });
    expect(written("content_scans", "upsert").map((s) => s.entity_id)).toEqual(["zly", "nato"]);
    expect(written("content_scores", "upsert").map((s) => s.entity_id)).toEqual(["nato"]);
    expect(error).toHaveBeenCalled();
  });

  it("po terminie nie zaczyna kolejnej treści", async () => {
    expect(await run(Date.now() - 1)).toMatchObject({ scanned: 0 });
    expect(written("content_scans", "upsert")).toEqual([]);
  });

  it("cron: każdy najemca z własnym zakresem odczytu i zapisu", async () => {
    due = ok([entry("post", "nato", "t-1"), entry("post", "nato", "t-2")]);
    await run(undefined, null);
    expect(rpcArgs).not.toHaveProperty("p_tenant_id");
    const scope = (table: string) =>
      db
        .chainsFor(table)
        .filter((c) => c.has("select"))
        .map((c) => c.calls.find((x) => x.method === "eq" && x.args[0] === "tenant_id")?.args[1]);
    expect(scope("posts")).toEqual(["t-1", "t-2"]);
    expect(scope("content_seo_targets")).toEqual(["t-1", "t-2"]);
    expect(written("content_scans", "upsert").map((s) => s.tenant_id)).toEqual(["t-1", "t-2"]);
  });

  it("baza bez migracji: pominięcie, nie błąd ticku", async () => {
    due = fail("no function", "PGRST202");
    expect(await run()).toEqual({ scanned: 0, due: 0, skipped: "migration_pending" });
  });
});
