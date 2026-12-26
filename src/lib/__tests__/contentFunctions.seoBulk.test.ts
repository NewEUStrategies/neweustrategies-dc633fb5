// `bulkUpdateSeo` - tytuły i opisy SEO wielu treści naraz.
//
// CO MA TU DOWÓD: każda pozycja ma WŁASNY wynik (konflikt albo odmowa jednej
// nie zatrzymuje pozostałych), najemca pochodzi z profilu wołającego, zapis
// niesie wyłącznie pola SEO, a unieważnienie całej witryny leci raz na porcję.
// Blokady samego zapisu (`savePost`/`savePage`) mają testy w
// `contentFunctions.postUpdate.test.ts` i `contentFunctions.pages.test.ts`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BASE_TS,
  NEXT_TS,
  OTHER_POST_ID,
  PAGE_ID,
  POST_ID,
  TENANT,
  USER,
  contentClient,
  entityTable,
  ok,
  pageRow,
  postRow,
  type ContentClient,
  type ServerFnSpec,
} from "./contentFunctionsHarness";
import type { RecordedChain, SupabaseFromStub } from "@/test/supabaseChain";
import { SEO_BULK_BATCH } from "@/lib/seo/limits";

vi.mock("@tanstack/react-start", async () => {
  const { createServerFnStub } = await import("./contentFunctionsHarness");
  return { createServerFn: createServerFnStub, createMiddleware: () => ({}) };
});
vi.mock("@/integrations/supabase/require-staff", () => ({ requireStaff: {} }));

const server = vi.hoisted(() => ({ admin: null as unknown, purges: 0 }));

vi.mock("@/lib/server/rate-limit.server", async () => {
  const { vi: v } = await import("vitest");
  return { rateLimit: v.fn(async (_opts: unknown) => true) };
});
vi.mock("@/lib/server/audit.server", async () => {
  const { vi: v } = await import("vitest");
  return { recordAudit: v.fn(async (_client: unknown, _params: unknown) => undefined) };
});
vi.mock("@/lib/http/documentCache.server", () => ({
  purgeDocumentCacheForCurrentHost: async () => {
    server.purges += 1;
    return 0;
  },
}));
vi.mock("@/integrations/supabase/client.server", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const admin = supabaseFromStub();
  server.admin = admin;
  return { supabaseAdmin: { from: admin.from } };
});

import { bulkUpdateSeo } from "@/lib/content.functions";
import { rateLimit as rateLimitFn } from "@/lib/server/rate-limit.server";
import { recordAudit as recordAuditFn } from "@/lib/server/audit.server";
import "@/integrations/supabase/client.server";

const spec = bulkUpdateSeo as unknown as ServerFnSpec;
const rateLimit = rateLimitFn as unknown as ReturnType<typeof vi.fn>;
const recordAudit = recordAuditFn as unknown as ReturnType<typeof vi.fn>;
const admin = server.admin as SupabaseFromStub;

const item = (over: Record<string, unknown> = {}) => ({
  kind: "post",
  id: POST_ID,
  fields: { seo_title_pl: "Nowy tytuł" },
  baseUpdatedAt: BASE_TS,
  ...over,
});

async function run(items: unknown[], client: ContentClient) {
  const data = spec.validator?.({ items });
  return spec.handler?.({ data, context: { supabase: client.supabase, userId: USER } });
}

const idOf = (chain: RecordedChain) =>
  chain.calls.find((call) => call.method === "eq" && call.args[0] === "id")?.args[1];

/** Pre-read wierszy przez service_role: tylko te z najemcy wołającego. */
function rowsInTenant(...rows: Array<{ id: string; tenant_id: string }>) {
  return (chain: RecordedChain) => {
    const tenant = chain.calls.find((c) => c.args[0] === "tenant_id")?.args[1];
    return ok(rows.find((row) => row.id === idOf(chain) && row.tenant_id === tenant) ?? null);
  };
}

function scene() {
  const client = contentClient();
  admin.setResponse(
    "posts",
    rowsInTenant(
      postRow(),
      postRow({ id: OTHER_POST_ID, tenant_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }),
    ),
  );
  admin.setResponse("pages", rowsInTenant(pageRow()));
  client.db.setResponse("posts", entityTable());
  client.db.setResponse(
    "pages",
    entityTable({ updated: ok([{ id: PAGE_ID, updated_at: NEXT_TS }]) }),
  );
  return client;
}

const updatesOf = (client: ContentClient, table: string) =>
  client.db.chainsFor(table).filter((chain) => chain.has("update"));

beforeEach(() => {
  admin.reset();
  server.purges = 0;
  rateLimit.mockReset();
  rateLimit.mockResolvedValue(true);
  recordAudit.mockReset();
  recordAudit.mockResolvedValue(undefined);
});

describe("bulkUpdateSeo - zapis", () => {
  it("wpis i strona: osobne wyniki z nowym updated_at, zapis samych pól SEO", async () => {
    const client = scene();
    const fields = { seo_description_pl: "Opis strony", seo_title_en: null };
    await expect(
      run([item(), item({ kind: "page", id: PAGE_ID, fields })], client),
    ).resolves.toEqual({
      results: [
        { kind: "post", id: POST_ID, status: "saved", updatedAt: NEXT_TS },
        { kind: "page", id: PAGE_ID, status: "saved", updatedAt: NEXT_TS },
      ],
    });
    const [post] = updatesOf(client, "posts");
    expect(post?.argsOf("update")?.[0]).toEqual({ seo_title_pl: "Nowy tytuł" });
    // Atomowa blokada: UPDATE trafia tylko w wersję, którą redaktor widział.
    expect(post?.calls).toContainEqual({ method: "eq", args: ["updated_at", BASE_TS] });
    expect(updatesOf(client, "pages")[0]?.argsOf("update")?.[0]).toEqual(fields);
  });

  it("strony czyszczą całą witrynę RAZ na porcję, wpisy tylko swoje adresy", async () => {
    const client = scene();
    await run([item()], client);
    expect(server.purges).toBe(0);
    await run([item({ kind: "page", id: PAGE_ID }), item({ kind: "page", id: PAGE_ID })], client);
    expect(server.purges).toBe(1);
    const pageAudits = recordAudit.mock.calls
      .map(([, params]) => params as { action: string; documentPaths?: string[] })
      .filter((params) => params.action === "page.update");
    expect(pageAudits).toHaveLength(2);
    expect(pageAudits.every((params) => params.documentPaths?.length === 0)).toBe(true);
  });
});

describe("bulkUpdateSeo - odmowy", () => {
  it("konflikt jednej pozycji nie zatrzymuje drugiej", async () => {
    const client = scene();
    await expect(
      run([item({ baseUpdatedAt: NEXT_TS }), item({ kind: "page", id: PAGE_ID })], client),
    ).resolves.toEqual({
      results: [
        { kind: "post", id: POST_ID, status: "conflict" },
        { kind: "page", id: PAGE_ID, status: "saved", updatedAt: NEXT_TS },
      ],
    });
    expect(updatesOf(client, "posts")).toHaveLength(0);
  });

  it("cudzy obszar roboczy: odczyt zawężony do najemcy z PROFILU, brak zapisu", async () => {
    const client = scene();
    await expect(run([item({ id: OTHER_POST_ID })], client)).resolves.toEqual({
      results: [{ kind: "post", id: OTHER_POST_ID, status: "forbidden" }],
    });
    const [preread] = admin.chainsFor("posts");
    expect(preread?.calls).toContainEqual({ method: "eq", args: ["tenant_id", TENANT] });
    expect(updatesOf(client, "posts")).toHaveLength(0);
  });

  it("cicha odmowa RLS (0 wierszy bez błędu) to brak uprawnień, nie zapis", async () => {
    const client = scene();
    client.db.setResponse("posts", entityTable({ updated: ok([]), stillVisible: ok(null) }));
    await expect(run([item()], client)).resolves.toEqual({
      results: [{ kind: "post", id: POST_ID, status: "forbidden" }],
    });
  });

  it("opublikowany wpis z niepełnym oznaczeniem reklamy ma własny powód", async () => {
    const client = scene();
    admin.setResponse("posts", ok(postRow({ status: "published", is_sponsored: true })));
    await expect(run([item()], client)).resolves.toEqual({
      results: [{ kind: "post", id: POST_ID, status: "disclosure" }],
    });
  });

  it("nieznany błąd nie wynosi komunikatu bazy na zewnątrz", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const client = scene();
    client.db.setResponse("posts", {
      data: null,
      error: Object.assign(new Error("deadlock detected"), { name: "PostgrestError" }),
    });
    await expect(run([item()], client)).resolves.toEqual({
      results: [{ kind: "post", id: POST_ID, status: "error" }],
    });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("bulkUpdateSeo - wejście", () => {
  const parse = (items: unknown[]) => spec.validator?.({ items });

  it("porcja 1..SEO_BULK_BATCH pozycji", () => {
    expect(() => parse([])).toThrow();
    expect(() => parse(Array.from({ length: SEO_BULK_BATCH }, () => item()))).not.toThrow();
    expect(() => parse(Array.from({ length: SEO_BULK_BATCH + 1 }, () => item()))).toThrow();
  });

  it("limity pól jak w edytorze, wymagana wersja wiersza i co najmniej jedno pole", () => {
    expect(() => parse([item({ fields: { seo_title_pl: "x".repeat(161) } })])).toThrow();
    expect(() => parse([item({ fields: { seo_description_en: "x".repeat(321) } })])).toThrow();
    expect(() => parse([item({ fields: {} })])).toThrow();
    expect(() => parse([item({ baseUpdatedAt: undefined })])).toThrow();
  });

  it("obce pola nie przechodzą - tą drogą nie da się zmienić statusu ani najemcy", () => {
    expect(
      parse([item({ fields: { seo_title_pl: "A", status: "published" }, tenant_id: "x" })]),
    ).toEqual({ items: [item({ fields: { seo_title_pl: "A" } })] });
  });
});
