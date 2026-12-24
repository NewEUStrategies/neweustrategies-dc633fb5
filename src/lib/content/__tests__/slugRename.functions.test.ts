// Zmiana adresu programu, podcastu i Web Story (`renameContentSlug`).
//
// Panele tych treści piszą wiersz wprost z przeglądarki, więc zmiana slugu
// opublikowanej treści nie zostawiała 301 i stary link oddawał 404. Pilnujemy:
//   1. stary adres czyta SERWER (nie przychodzi od klienta), z filtrem najemcy,
//   2. slug zmienia sesja użytkownika, a 0 wierszy to błąd bez reguły,
//   3. regułę pisze klient serwisowy, razem z poddrzewem (RSS, AMP),
//   4. szkic i niezmieniony slug reguły nie zostawiają.
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  POST_ID as ROW_ID,
  TENANT,
  USER,
  contentClient,
  fail,
  ok,
  type ContentClient,
  type ServerFnSpec,
} from "@/lib/__tests__/contentFunctionsHarness";
import type { RecordedChain, SupabaseFromStub, SupabaseResult } from "@/test/supabaseChain";
import type { SlugRenameKind } from "@/lib/content/slugRename";

vi.mock("@tanstack/react-start", async () => {
  const { createServerFnStub } = await import("@/lib/__tests__/contentFunctionsHarness");
  return { createServerFn: createServerFnStub, createMiddleware: () => ({}) };
});
vi.mock("@/integrations/supabase/require-staff", () => ({ requireStaff: {} }));

const server = vi.hoisted(() => ({
  admin: null as unknown,
  audit: vi.fn(async (_client: unknown, _params: unknown) => undefined),
  limit: vi.fn(async (_opts: unknown) => true),
}));
vi.mock("@/lib/server/rate-limit.server", () => ({ rateLimit: server.limit }));
vi.mock("@/lib/server/audit.server", () => ({ recordAudit: server.audit }));
vi.mock("@/integrations/supabase/client.server", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const admin = supabaseFromStub();
  server.admin = admin;
  return { supabaseAdmin: { from: admin.from } };
});

import { renameContentSlug } from "@/lib/content/slugRename.functions";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

void supabaseAdmin;
const admin = server.admin as SupabaseFromStub;
const spec = renameContentSlug as unknown as ServerFnSpec;

const CASES: ReadonlyArray<[SlugRenameKind, string, string]> = [
  ["program", "programs", "/programs"],
  ["podcast", "podcasts", "/podcast"],
  ["podcast_show", "podcast_shows", "/podcasts"],
  ["web_story", "web_stories", "/web-stories"],
];

function scene(
  table: string,
  status = "published",
  updated: SupabaseResult = ok([{ id: ROW_ID }]),
) {
  const client = contentClient();
  client.db.setResponse(table, (chain: RecordedChain) =>
    chain.has("update") ? updated : ok({ slug: "stary", status }),
  );
  return client;
}

async function rename(client: ContentClient, kind: SlugRenameKind, slug = "nowy") {
  const data = spec.validator?.({ kind, id: ROW_ID, slug });
  return spec.handler?.({ data, context: { supabase: client.supabase, userId: USER } });
}

beforeEach(() => {
  admin.reset();
  admin.setResponse("redirects", ok(null));
  server.audit.mockClear();
  server.limit.mockClear();
});

describe("renameContentSlug", () => {
  it.each(CASES)("%s: 301 ze starego adresu i całego poddrzewa", async (kind, table, prefix) => {
    const client = scene(table);
    await expect(rename(client, kind)).resolves.toEqual({ slug: "nowy", changed: true });

    const [read, write] = client.db.chainsFor(table);
    for (const chain of [read, write]) {
      expect(chain.calls.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
        ["id", ROW_ID],
        ["tenant_id", TENANT],
      ]);
    }
    expect(write.argsOf("update")).toEqual([{ slug: "nowy" }]);
    const rows = admin
      .chainsFor("redirects")
      .find((c) => c.has("upsert"))
      ?.argsOf("upsert")?.[0];
    expect(rows).toEqual([
      expect.objectContaining({
        tenant_id: TENANT,
        created_by: USER,
        status_code: 301,
        source_path: `${prefix}/stary`,
        target_path: `${prefix}/nowy`,
      }),
      expect.objectContaining({
        source_path: `${prefix}/stary/*`,
        target_path: `${prefix}/nowy/*`,
      }),
    ]);
    // Wpis audytu z przestrzeni `redirect.` unieważnia dokumenty obu adresów.
    expect(server.audit).toHaveBeenCalledWith(
      client.supabase,
      expect.objectContaining({
        action: "redirect.create",
        entityType: kind,
        entityId: ROW_ID,
        documentPaths: expect.arrayContaining([`${prefix}/stary`, `${prefix}/nowy`]),
      }),
    );
  });

  it("0 zmienionych wierszy (odmowa RLS) to błąd i brak reguły", async () => {
    const client = scene("podcasts", "published", ok([]));
    await expect(rename(client, "podcast")).rejects.toThrow("you do not have permission");
    expect(admin.chainsFor("redirects")).toHaveLength(0);
    expect(server.audit).not.toHaveBeenCalled();
  });

  it("zajęty slug: komunikat bazy, brak reguły", async () => {
    const client = scene("programs", "published", fail("duplicate key value", "23505"));
    await expect(rename(client, "program")).rejects.toThrow("duplicate key value");
    expect(admin.chainsFor("redirects")).toHaveLength(0);
  });

  it("wiersz niewidoczny dla użytkownika nie jest zapisywany", async () => {
    const client = contentClient();
    client.db.setResponse("web_stories", ok(null));
    await expect(rename(client, "web_story")).rejects.toThrow("Content not found");
    expect(client.db.chainsFor("web_stories").filter((c) => c.has("update"))).toHaveLength(0);
  });

  it("szkic zmienia slug bez reguły (stary adres nigdy nie był publiczny)", async () => {
    const client = scene("web_stories", "draft");
    await expect(rename(client, "web_story")).resolves.toEqual({ slug: "nowy", changed: true });
    expect(admin.chainsFor("redirects")).toHaveLength(0);
  });

  it("ten sam slug nie pisze niczego", async () => {
    const client = scene("programs");
    await expect(rename(client, "program", "stary")).resolves.toEqual({
      slug: "stary",
      changed: false,
    });
    expect(client.db.chainsFor("programs").filter((c) => c.has("update"))).toHaveLength(0);
  });

  it("walidator odrzuca slug, który nie jest segmentem adresu, i nieznany rodzaj", () => {
    expect(() => spec.validator?.({ kind: "program", id: ROW_ID, slug: "a/b" })).toThrow();
    expect(() => spec.validator?.({ kind: "program", id: ROW_ID, slug: "" })).toThrow();
    expect(() => spec.validator?.({ kind: "post", id: ROW_ID, slug: "a" })).toThrow();
  });

  it("przekroczony limit żądań niczego nie zmienia", async () => {
    server.limit.mockResolvedValueOnce(false);
    const client = scene("programs");
    await expect(rename(client, "program")).rejects.toThrow("Rate limit exceeded");
    expect(client.db.chainsFor("programs")).toHaveLength(0);
  });
});
